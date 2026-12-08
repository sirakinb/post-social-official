import { beforeEach, describe, expect, it } from "vitest";
import type { Sql } from "../../../backend/lib/access";
import type { InboxDeps } from "./runner";
import { catchUpYouTubeComments, purgeYouTubeComments, resetYouTubeInbox, sendYouTube } from "./youtube";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const CHANNEL = { id: "acc-1", workspace_id: "w1", platform: "youtube", display_name: "YouTube channel" };
const CHANNEL_ID = "UCown";
const ago = (hours: number) => new Date(NOW - hours * 3600_000).toISOString();

type Route = (url: URL, init: RequestInit) => Response | undefined;

function deps(routes: Route[], rows: { comment?: Record<string, unknown>; accounts?: unknown[] } = {}) {
  const writes: Array<{ query: string; params: unknown[] }> = [];
  const calls: Array<{ method: string; url: URL; body: unknown }> = [];
  const sql = (async (query: string, params: unknown[] = []) => {
    if (query.includes("FROM public.connected_accounts a") && query.includes("a.platform = 'youtube'") && query.startsWith("SELECT")) return rows.accounts ?? [CHANNEL];
    if (query.includes("SELECT platform_comment_id, platform_post_id, parent_comment_id")) return rows.comment ? [rows.comment] : [];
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
  const d: InboxDeps = { sql, setting: (name) => (name === "INBOX_WORKSPACES" ? "w1" : ""), linkBase: "https://x", http, token: async () => "tok" };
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
    expect(writes.some((w) => w.query.includes("SET replied_at = now()"))).toBe(true);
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

  it("refuses DMs and tells an old connection to reconnect", async () => {
    const { d } = deps([], { comment: stored });
    await expect(sendYouTube(d, CHANNEL, { kind: "private_reply", comment_id: "row-1", text: "hi" })).rejects.toThrow("YouTube has no DMs for apps");
    const old = deps([() => json({ error: { message: "Insufficient Permission", errors: [{ reason: "insufficientPermissions" }] } }, 403)], { comment: stored });
    await expect(sendYouTube(old.d, CHANNEL, { kind: "comment_reply", comment_id: "row-1", text: "hi" })).rejects.toThrow("Reconnect YouTube");
  });
});
