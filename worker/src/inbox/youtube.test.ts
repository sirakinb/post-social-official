import { beforeEach, describe, expect, it } from "vitest";
import type { Sql } from "../../../backend/lib/access";
import type { InboxDeps } from "./runner";
import { catchUpYouTubeComments, purgeYouTubeComments, resetYouTubeInbox, sendYouTube } from "./youtube";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const CHANNEL = { id: "acc-1", workspace_id: "w1", platform: "youtube", display_name: "YouTube channel" };
const CHANNEL_ID = "UCown";
const ago = (hours: number) => new Date(NOW - hours * 3600_000).toISOString();

type Route = (url: URL, init: RequestInit) => Response | undefined;

// rules: keyword automations left on the channel from before. Nothing may act on them.
type Rows = { comment?: Record<string, unknown>; accounts?: unknown[]; rules?: unknown[]; actionsUsedUp?: boolean };

function deps(routes: Route[], rows: Rows = {}, settings: Record<string, string> = {}) {
  const writes: Array<{ query: string; params: unknown[] }> = [];
  const calls: Array<{ method: string; url: URL; body: unknown }> = [];
  const sql = (async (query: string, params: unknown[] = []) => {
    if (query.includes("FROM public.connected_accounts a") && query.includes("a.platform = 'youtube'") && query.startsWith("SELECT")) return rows.accounts ?? [CHANNEL];
    if (query.includes("SELECT platform_comment_id, platform_post_id, parent_comment_id")) return rows.comment ? [rows.comment] : [];
    if (query.includes("'youtube_comment_action'")) return [{ retry_at: rows.actionsUsedUp ? "2026-12-09T00:00:00.000Z" : null }];
    if (query.includes("FROM public.comment_automations")) return rows.rules ?? [];
    writes.push({ query, params });
    return [];
  }) as unknown as Sql;
  const http = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ method: init.method ?? "GET", url, body: init.body ? JSON.parse(String(init.body)) : undefined });
    for (const route of routes) {
      const hit = route(url, init);
      if (hit) return hit;
    }
    return new Response(JSON.stringify({ error: { message: "unexpected" } }), { status: 500 });
  }) as typeof fetch;
  const d: InboxDeps = { sql, setting: (name) => settings[name] ?? (name === "INBOX_WORKSPACES" ? "w1" : ""), linkBase: "https://x", http, token: async () => "tok", random: () => 0 };
  return { d, writes, calls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const mine: Route = (u) => (u.pathname.endsWith("/channels") ? json({ items: [{ id: CHANNEL_ID }] }) : undefined);
const comment = (id: string, author: string, text: string, hours: number, extra: Record<string, unknown> = {}) => ({
  id,
  snippet: { videoId: "vid1", authorDisplayName: `@${author}`, authorChannelId: { value: `UC${author}` }, textDisplay: text, publishedAt: ago(hours), ...extra },
});
const thread = (top: ReturnType<typeof comment>, replies: Array<ReturnType<typeof comment>> = [], total = replies.length) => ({
  id: top.id,
  snippet: { videoId: "vid1", topLevelComment: top, totalReplyCount: total },
  ...(replies.length ? { replies: { comments: replies } } : {}),
});
const threads = (published: unknown[], held: unknown[] = []): Route => (u) =>
  u.pathname.endsWith("/commentThreads") ? json({ items: u.searchParams.get("moderationStatus") === "heldForReview" ? held : published }) : undefined;
const inserted = (writes: Array<{ query: string; params: unknown[] }>) => writes.filter((w) => w.query.includes("INSERT INTO public.inbox_comments"));

describe("YouTube comments", () => {
  beforeEach(() => resetYouTubeInbox());

  it("reads the channel's published and held comments, with the channel's own replies marked", async () => {
    const own = comment("c1.r1", "own", "Thanks!", 1, { parentId: "c1", authorChannelId: { value: CHANNEL_ID } });
    const { d, writes, calls } = deps([
      mine,
      threads(
        [thread(comment("c1", "fan", "Great video", 2), [own]), thread(comment("old", "fan", "Too old to keep", 31 * 24))],
        [thread(comment("c2", "spammer", "Buy now", 3, { moderationStatus: "heldForReview" }))],
      ),
    ]);
    expect(await catchUpYouTubeComments(d, () => NOW)).toBe(3);
    const lists = calls.filter((c) => c.url.pathname.endsWith("/commentThreads"));
    expect(lists.map((c) => c.url.searchParams.get("moderationStatus"))).toEqual(["heldForReview", "published"]);
    expect(lists[0].url.searchParams.get("allThreadsRelatedToChannelId")).toBe(CHANNEL_ID);
    expect(lists[0].url.searchParams.get("textFormat")).toBe("plainText");
    // comment id, video, parent, commenter, handle, text, own, hidden
    expect(inserted(writes).map((w) => w.params.slice(2, 10))).toEqual([
      ["c2", "vid1", null, "UCspammer", "spammer", "Buy now", false, true],
      ["c1", "vid1", null, "UCfan", "fan", "Great video", false, false],
      ["c1.r1", "vid1", "c1", CHANNEL_ID, "own", "Thanks!", true, false],
    ]);
    // The channel's reply marks the comment it answered as replied.
    const replied = writes.find((w) => w.query.includes("SET replied_at = $3"));
    expect(replied?.params.slice(0, 2)).toEqual(["acc-1", "c1"]);
  });

  it("asks for the channel once, and for a long thread's replies only when the count changes", async () => {
    const few = [comment("c1.r9", "fan", "latest", 1, { parentId: "c1" })];
    const all = [...few, comment("c1.r1", "other", "first", 5, { parentId: "c1" })];
    const { d, writes, calls } = deps([
      mine,
      threads([thread(comment("c1", "fan", "Great video", 6), few, 2)]),
      (u) => (u.pathname.endsWith("/comments") && u.searchParams.get("parentId") === "c1" ? json({ items: all }) : undefined),
    ]);
    expect(await catchUpYouTubeComments(d, () => NOW)).toBe(3);
    expect(await catchUpYouTubeComments(d, () => NOW)).toBe(2);
    expect(calls.filter((c) => c.url.pathname.endsWith("/channels"))).toHaveLength(1);
    expect(calls.filter((c) => c.url.pathname.endsWith("/comments"))).toHaveLength(1);
    expect(inserted(writes).slice(0, 3).map((w) => w.params[2])).toEqual(["c1", "c1.r9", "c1.r1"]);
  });

  it("reads a channel with no comment in a week hourly", async () => {
    const reads = (calls: Array<{ url: URL }>) => calls.filter((c) => c.url.pathname.endsWith("/commentThreads")).length;
    const quiet = deps([mine, threads([thread(comment("c1", "fan", "Nice", 8 * 24))])]);
    await catchUpYouTubeComments(quiet.d, () => NOW);
    expect(reads(quiet.calls)).toBe(2);
    await catchUpYouTubeComments(quiet.d, () => NOW + 15 * 60_000);
    await catchUpYouTubeComments(quiet.d, () => NOW + 45 * 60_000);
    expect(reads(quiet.calls)).toBe(2);
    await catchUpYouTubeComments(quiet.d, () => NOW + 60 * 60_000);
    expect(reads(quiet.calls)).toBe(4);

    // A comment in the last week keeps the channel on every sweep.
    resetYouTubeInbox();
    const active = deps([mine, threads([thread(comment("c1", "fan", "Nice", 3 * 24))])]);
    await catchUpYouTubeComments(active.d, () => NOW);
    await catchUpYouTubeComments(active.d, () => NOW + 15 * 60_000);
    expect(reads(active.calls)).toBe(4);
  });

  it("reads on when a whole page of threads is newer than the last read (a busy video)", async () => {
    let page = 0;
    const busy: Route = (u) => {
      if (!u.pathname.endsWith("/commentThreads") || u.searchParams.get("moderationStatus") !== "published") return u.pathname.endsWith("/commentThreads") ? json({ items: [] }) : undefined;
      page = u.searchParams.get("pageToken") === "P2" ? 2 : 1;
      // Page 1 holds only brand new threads; page 2 reaches back before the last read.
      return page === 1 ? json({ items: [thread(comment("new", "fan", "Wow", 0.01))], nextPageToken: "P2" }) : json({ items: [thread(comment("older", "fan", "First", 5))], nextPageToken: "P3" });
    };
    const { d, calls } = deps([mine, busy]);
    const published = () => calls.filter((c) => c.url.pathname.endsWith("/commentThreads") && c.url.searchParams.get("moderationStatus") === "published").map((c) => c.url.searchParams.get("pageToken"));
    // The first read of a channel takes one page.
    await catchUpYouTubeComments(d, () => NOW - 3600_000);
    expect(published()).toEqual([null]);
    // The next one sees a full page of new threads and reads the page behind it, then stops.
    await catchUpYouTubeComments(d, () => NOW);
    expect(published()).toEqual([null, null, "P2"]);
  });

  it("asks which channel again after a reconnect, which can sign in a different one", async () => {
    const first = deps([mine, threads([])], { accounts: [{ ...CHANNEL, last_connected_at: "2026-12-01T00:00:00Z" }] });
    await catchUpYouTubeComments(first.d, () => NOW);
    const again = deps([mine, threads([])], { accounts: [{ ...CHANNEL, last_connected_at: "2026-12-08T00:00:00Z" }] });
    await catchUpYouTubeComments(again.d, () => NOW + 2 * 3600_000);
    expect(again.calls.filter((c) => c.url.pathname.endsWith("/channels"))).toHaveLength(1);
  });

  it("reads nothing where the inbox is off", async () => {
    const { d, calls } = deps([]);
    d.setting = () => "";
    expect(await catchUpYouTubeComments(d, () => NOW)).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it("stops until midnight Pacific when the day's units are used up", async () => {
    const { d, calls } = deps([mine, (u) => (u.pathname.endsWith("/commentThreads") ? json({ error: { message: "Quota", errors: [{ reason: "quotaExceeded" }] } }, 403) : undefined)], {
      accounts: [CHANNEL, { ...CHANNEL, id: "acc-2" }],
    });
    expect(await catchUpYouTubeComments(d, () => NOW)).toBe(0);
    // The second channel isn't tried, and neither is the next sweep that day.
    expect(calls).toHaveLength(2);
    expect(await catchUpYouTubeComments(d, () => NOW + 3600_000)).toBe(0);
    expect(calls).toHaveLength(2);
    // 12:00 UTC is 04:00 in Los Angeles: reading starts again after 08:01 UTC the next day.
    await catchUpYouTubeComments(d, () => NOW + 21 * 3600_000);
    expect(calls.length).toBeGreaterThan(2);
  });

  it("removes comments after 30 days, and a disconnected channel's at once", async () => {
    const queries: string[] = [];
    const sql = (async (query: string) => {
      queries.push(query);
      return [{ id: "1" }, { id: "2" }];
    }) as unknown as Sql;
    expect(await purgeYouTubeComments(sql)).toBe(2);
    expect(queries[0]).toContain("a.platform = 'youtube'");
    expect(queries[0]).toContain("interval '30 days'");
    expect(queries[0]).toContain("a.health = 'disconnected'");
    // What an automation's activity kept of the comment goes under the same rule; the line stays.
    expect(queries[1]).toContain("UPDATE public.automation_runs r SET comment_text = NULL, commenter_username = NULL, commenter_id = NULL");
    expect(queries[1]).toContain("interval '30 days'");
    expect(queries[1]).toContain("a.health = 'disconnected'");
  });
});

describe("YouTube inbox actions", () => {
  beforeEach(() => resetYouTubeInbox());
  const stored = { platform_comment_id: "c1", platform_post_id: "vid1", parent_comment_id: null, workspace_id: "w1", from_account: false };

  it("replies under the comment and keeps the reply", async () => {
    const { d, writes, calls } = deps([(u, init) => (u.pathname.endsWith("/comments") && init.method === "POST" ? json({ id: "c1.new", snippet: { authorChannelId: { value: CHANNEL_ID } } }) : undefined)], { comment: stored });
    await sendYouTube(d, CHANNEL, { kind: "comment_reply", comment_id: "row-1", text: "Thank you" });
    expect(calls[0].body).toEqual({ snippet: { parentId: "c1", textOriginal: "Thank you" } });
    expect(inserted(writes)[0].params).toEqual(["w1", "acc-1", "c1.new", "vid1", "c1", CHANNEL_ID, "Thank you"]);
    expect(writes.find((w) => w.query.includes("SET replied_at = coalesce(replied_at, now())"))?.params).toEqual(["acc-1", "c1"]);
  });

  it("answers a reply under the thread's top comment", async () => {
    const { d, calls } = deps([(u, init) => (u.pathname.endsWith("/comments") && init.method === "POST" ? json({ id: "c1.new" }) : undefined)], {
      comment: { ...stored, platform_comment_id: "c1.r1", parent_comment_id: "c1" },
    });
    await sendYouTube(d, CHANNEL, { kind: "comment_reply", comment_id: "row-2", text: "Hi" });
    expect((calls[0].body as { snippet: { parentId: string } }).snippet.parentId).toBe("c1");
  });

  it("hides by holding for review and shows again by publishing", async () => {
    const ok: Route = (u) => (u.pathname.endsWith("/comments/setModerationStatus") ? new Response(null, { status: 204 }) : undefined);
    const { d, writes, calls } = deps([ok], { comment: stored });
    await sendYouTube(d, CHANNEL, { kind: "hide_comment", comment_id: "row-1", text: null });
    await sendYouTube(d, CHANNEL, { kind: "unhide_comment", comment_id: "row-1", text: null });
    expect(calls.map((c) => [c.method, c.url.searchParams.get("id"), c.url.searchParams.get("moderationStatus")])).toEqual([
      ["POST", "c1", "heldForReview"],
      ["POST", "c1", "published"],
    ]);
    expect(writes.filter((w) => w.query.includes("SET hidden")).map((w) => w.params[1])).toEqual([true, false]);
  });

  it("removes someone's comment by rejecting it, and deletes the channel's own reply", async () => {
    const ok: Route = () => new Response(null, { status: 204 });
    const theirs = deps([ok], { comment: stored });
    await sendYouTube(theirs.d, CHANNEL, { kind: "delete_comment", comment_id: "row-1", text: null });
    expect([theirs.calls[0].method, theirs.calls[0].url.pathname, theirs.calls[0].url.searchParams.get("moderationStatus")]).toEqual(["POST", "/youtube/v3/comments/setModerationStatus", "rejected"]);
    expect(theirs.writes.some((w) => w.query.includes("SET deleted_at = now()"))).toBe(true);

    const ours = deps([ok], { comment: { ...stored, platform_comment_id: "c1.r1", parent_comment_id: "c1", from_account: true } });
    await sendYouTube(ours.d, CHANNEL, { kind: "delete_comment", comment_id: "row-3", text: null });
    expect([ours.calls[0].method, ours.calls[0].url.pathname, ours.calls[0].url.searchParams.get("id")]).toEqual(["DELETE", "/youtube/v3/comments", "c1.r1"]);
  });

  it("lets a comment already gone on YouTube leave the inbox, and keeps one YouTube refused to remove", async () => {
    const gone = deps([() => json({ error: { message: "Not found", errors: [{ reason: "commentNotFound" }] } }, 404)], { comment: { ...stored, from_account: true } });
    await sendYouTube(gone.d, CHANNEL, { kind: "delete_comment", comment_id: "row-1", text: null });
    expect(gone.writes.some((w) => w.query.includes("SET deleted_at = now()"))).toBe(true);

    const refused = deps([() => json({ error: { message: "Could not process", errors: [{ reason: "processingFailure" }] } }, 400)], { comment: stored });
    await expect(sendYouTube(refused.d, CHANNEL, { kind: "delete_comment", comment_id: "row-1", text: null })).rejects.toThrow("Could not process");
    expect(refused.writes).toHaveLength(0);
  });

  it("stops a channel that has used its day's replies, hides and removals", async () => {
    const { d, calls } = deps([() => json({ id: "x" })], { comment: stored, actionsUsedUp: true });
    await expect(sendYouTube(d, CHANNEL, { kind: "comment_reply", comment_id: "row-1", text: "hi" })).rejects.toThrow("today's limit for YouTube replies, hides and removals");
    expect(calls).toHaveLength(0);
  });

  it("never sends a reply, hide or removal that an AI agent queued", async () => {
    for (const kind of ["comment_reply", "hide_comment", "unhide_comment", "delete_comment"]) {
      const { d, writes, calls } = deps([mine], { comment: { platform_comment_id: "c1", platform_post_id: "vid1", parent_comment_id: null, workspace_id: "w1", from_account: false } });
      await expect(sendYouTube(d, CHANNEL, { kind, comment_id: "row-1", text: "Thanks", sent_by: "agent" })).rejects.toThrow("a person replies to, hides and removes comments themselves");
      // Refused before the day's count is touched and before anything goes to YouTube.
      expect(calls).toEqual([]);
      expect(writes).toEqual([]);
    }
  });

  it("refuses DMs and tells an old connection to reconnect", async () => {
    const { d } = deps([], { comment: stored });
    await expect(sendYouTube(d, CHANNEL, { kind: "private_reply", comment_id: "row-1", text: "hi" })).rejects.toThrow("YouTube has no DMs for apps");
    const old = deps([() => json({ error: { message: "Insufficient Permission", errors: [{ reason: "insufficientPermissions" }] } }, 403)], { comment: stored });
    await expect(sendYouTube(old.d, CHANNEL, { kind: "comment_reply", comment_id: "row-1", text: "hi" })).rejects.toThrow("Reconnect YouTube");
  });
});

// YouTube's API policies want the channel's owner to consent to each reply before it is posted
// (Google's review of 2026-12-11), so nothing is ever answered automatically on YouTube.
describe("YouTube keyword automations", () => {
  beforeEach(() => resetYouTubeInbox());

  it("never answers a comment by itself, even when a matching automation was left on the channel", async () => {
    const rule = { id: "rule-1", workspace_id: "w1", platform_post_id: null, keywords: ["guide"], match_mode: "word", exclude_keywords: [], created_at: ago(72), updated_at: ago(24), comment_reply: "Here you go {username}", comment_reply_variations: [], repeat_mode: "every_comment" };
    const posted: Route = (u, init) => (u.pathname.endsWith("/comments") && init.method === "POST" ? json({ id: "c1.auto" }) : undefined);
    const { d, writes, calls } = deps([mine, threads([thread(comment("c1", "fan", "Send the GUIDE please", 1))]), posted], { rules: [rule] });
    expect(await catchUpYouTubeComments(d, () => NOW)).toBe(1);
    await catchUpYouTubeComments(d, () => NOW + 900_000);
    // The comment is in the inbox for a person to answer, and nothing was sent to YouTube.
    expect(inserted(writes).length).toBeGreaterThan(0);
    expect(calls.filter((c) => c.method !== "GET")).toEqual([]);
    expect(writes.filter((w) => w.query.includes("automation_runs"))).toEqual([]);
  });
});
