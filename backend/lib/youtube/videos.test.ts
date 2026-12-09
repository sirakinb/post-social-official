// A YouTube channel after posting: playlists, and changing or deleting a video that is up.
import { describe, expect, it, vi } from "vitest";
import type { AgentCaller, Caller, Sql } from "../access";

vi.mock("../../../worker/src/credentials", () => ({ accountToken: vi.fn(async () => "TOKEN") }));

const { createYouTubePlaylist, deleteYouTubeVideo, getYouTubeVideo, listYouTubePlaylists, updateYouTubeVideo } = await import("./videos");

const WORKSPACE = "00000000-0000-4000-8000-000000000002";
const ACCOUNT = "00000000-0000-4000-8000-0000000000aa";
const MANAGE = "https://www.googleapis.com/auth/youtube.force-ssl";
const agent = (extra: Partial<AgentCaller> = {}): AgentCaller => ({ kind: "key", credentialId: "k", workspaceId: WORKSPACE, actorId: "actor-1", mode: "live", displayName: "Key", entryPoint: "api", ...extra });
const setting = () => "";
const input = { workspace_id: WORKSPACE, account_id: ACCOUNT };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Call = { method: string; url: URL; body: Record<string, any> | undefined }; // eslint-disable-line @typescript-eslint/no-explicit-any
type Route = (call: Call) => Response | undefined;

function setup(routes: Route[], account: Record<string, unknown> | null = {}, usedUp = false) {
  const writes: Array<{ query: string; params: unknown[] }> = [];
  const calls: Call[] = [];
  const counted: unknown[][] = [];
  const sql = (async (query: string, params: unknown[] = []) => {
    if (query.includes("FROM public.connected_accounts")) return account ? [{ id: ACCOUNT, platform: "youtube", health: "connected", display_name: "Aki Builds", scopes: [MANAGE], ...account }] : [];
    if (query.includes("reserve_platform_call")) return (counted.push(params), [{ retry_at: usedUp ? "2026-12-09T00:00:00.000Z" : null }]);
    writes.push({ query, params });
    return [];
  }) as unknown as Sql;
  const http = (async (url: RequestInfo | URL, init: RequestInit = {}) => {
    const call = { method: init.method ?? "GET", url: new URL(String(url)), body: init.body ? JSON.parse(String(init.body)) : undefined };
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer TOKEN");
    calls.push(call);
    for (const route of routes) {
      const hit = route(call);
      if (hit) return hit;
    }
    return json({ error: { message: "unexpected" } }, 500);
  }) as typeof fetch;
  return { deps: { sql, setting, http }, writes, calls, counted };
}

const mine: Route = (c) => (c.url.pathname.endsWith("/channels") ? json({ items: [{ id: "UCown" }] }) : undefined);
const current = (extra: { snippet?: Record<string, unknown>; status?: Record<string, unknown> } = {}, channelId = "UCown"): Route => (c) =>
  c.method === "GET" && c.url.pathname.endsWith("/videos")
    ? json({
        items: [{
          id: "a-b_c1",
          snippet: { channelId, title: "Old title", description: "Old words", categoryId: "22", tags: ["old"], defaultLanguage: "en", publishedAt: "2026-12-01T10:00:00Z", thumbnails: { high: { url: "https://i.ytimg.com/vi/a-b_c1/hq.jpg" } }, ...extra.snippet },
          status: { privacyStatus: "public", embeddable: true, license: "youtube", publicStatsViewable: true, selfDeclaredMadeForKids: false, uploadStatus: "processed", ...extra.status },
          statistics: { viewCount: "120", likeCount: "9", commentCount: "3" },
        }],
      })
    : undefined;

describe("who may manage a YouTube channel", () => {
  it("needs a YouTube channel in the caller's workspace that allowed managing it", async () => {
    await expect(listYouTubePlaylists(setup([], null).deps, agent(), input)).rejects.toThrow("That account was not found in this workspace.");
    await expect(listYouTubePlaylists(setup([], { platform: "instagram" }).deps, agent(), input)).rejects.toThrow("isn't a YouTube channel");
    await expect(listYouTubePlaylists(setup([], { health: "disconnected" }).deps, agent(), input)).rejects.toThrow("Reconnect it first");
    await expect(listYouTubePlaylists(setup([], { scopes: ["https://www.googleapis.com/auth/youtube.upload"] }).deps, agent(), input)).rejects.toThrow("Reconnect YouTube and allow it.");
    // A key for another workspace never reaches the account.
    const other = setup([]);
    await expect(listYouTubePlaylists(other.deps, agent({ workspaceId: "00000000-0000-4000-8000-000000000009" }), input)).rejects.toThrow("That workspace was not found.");
    expect(other.calls).toHaveLength(0);
  });

  it("lets reviewers, read-only apps and test keys look but not change", async () => {
    const change = (caller: Caller) => updateYouTubeVideo(setup([]).deps, caller, { ...input, video_id: "a-b_c1", title: "New" });
    await expect(change(agent({ role: "reviewer" }))).rejects.toThrow("Reviewers cannot change YouTube videos.");
    await expect(change(agent({ readOnly: true }))).rejects.toThrow("read only");
    await expect(change(agent({ mode: "test" }))).rejects.toThrow("Test keys cannot change a YouTube channel.");
    const read = setup([(c) => (c.url.pathname.endsWith("/playlists") ? json({ items: [] }) : undefined)]);
    await expect(listYouTubePlaylists(read.deps, agent({ mode: "test", role: "reviewer" }), input)).resolves.toEqual({ playlists: [], next_cursor: null });
  });
});

describe("playlists", () => {
  it("lists the channel's playlists a page at a time", async () => {
    const { deps, calls } = setup([(c) => (c.url.pathname.endsWith("/playlists") ? json({ items: [{ id: "PLabc123", snippet: { title: "Tutorials", description: "How to" }, status: { privacyStatus: "public" }, contentDetails: { itemCount: 4 } }], nextPageToken: "PAGE2" }) : undefined)]);
    expect(await listYouTubePlaylists(deps, agent(), { ...input, cursor: "PAGE1" })).toEqual({
      playlists: [{ id: "PLabc123", title: "Tutorials", description: "How to", privacy_status: "public", videos: 4, url: "https://www.youtube.com/playlist?list=PLabc123" }],
      next_cursor: "PAGE2",
    });
    expect(calls[0].url.searchParams.get("mine")).toBe("true");
    expect(calls[0].url.searchParams.get("pageToken")).toBe("PAGE1");
  });

  it("creates one and records who did", async () => {
    const { deps, calls, writes } = setup([(c) => (c.method === "POST" && c.url.pathname.endsWith("/playlists") ? json({ id: "PLnew", snippet: c.body!.snippet, status: c.body!.status, contentDetails: { itemCount: 0 } }) : undefined)]);
    const { playlist } = await createYouTubePlaylist(deps, agent(), { ...input, title: " Tutorials ", privacy_status: "unlisted" });
    expect(playlist).toMatchObject({ id: "PLnew", title: "Tutorials", privacy_status: "unlisted", videos: 0 });
    expect(calls[0].body).toEqual({ snippet: { title: "Tutorials", description: "" }, status: { privacyStatus: "unlisted" } });
    expect(writes[0].query).toContain("INSERT INTO public.audit_events");
    expect(writes[0].params.slice(0, 6)).toEqual([WORKSPACE, "actor-1", "api", "youtube.playlist_created", ACCOUNT, "Created the YouTube playlist Tutorials"]);
    await expect(createYouTubePlaylist(deps, agent(), { ...input, title: "" })).rejects.toThrow("Add a title.");
    await expect(createYouTubePlaylist(deps, agent(), { ...input, title: "A <b>" })).rejects.toThrow("can't contain < or >");
  });
});

describe("a video that is already up", () => {
  it("shows it as YouTube has it now, and only when it is on this channel", async () => {
    const { deps } = setup([mine, current()]);
    expect((await getYouTubeVideo(deps, agent(), { ...input, video_id: "a-b_c1" })).video).toEqual({
      id: "a-b_c1", url: "https://www.youtube.com/watch?v=a-b_c1", title: "Old title", description: "Old words", tags: ["old"], category: "people",
      privacy_status: "public", made_for_kids: false, published_at: "2026-12-01T10:00:00Z", thumbnail_url: "https://i.ytimg.com/vi/a-b_c1/hq.jpg", views: 120, likes: 9, comments: 3,
    });
    await expect(getYouTubeVideo(setup([mine, current({}, "UCsomeone")]).deps, agent(), { ...input, video_id: "a-b_c1" })).rejects.toThrow("couldn't find that video on this channel");
    await expect(getYouTubeVideo(setup([mine, (c) => (c.url.pathname.endsWith("/videos") ? json({ items: [] }) : undefined)]).deps, agent(), { ...input, video_id: "a-b_c1" })).rejects.toThrow("couldn't find that video");
    await expect(getYouTubeVideo(deps, agent(), { ...input, video_id: "not an id" })).rejects.toThrow("video_id is missing or not a YouTube video id.");
  });

  it("changes only what was asked, sending the rest back as it was", async () => {
    const put: Route = (c) => (c.method === "PUT" ? json({ id: "a-b_c1", ...c.body }) : undefined);
    const { deps, calls, writes } = setup([mine, current(), put]);
    const { video } = await updateYouTubeVideo(deps, agent(), { ...input, video_id: "a-b_c1", title: "New title", tags: ["#how to", "posting"] });
    const sent = calls.find((c) => c.method === "PUT")!;
    expect(sent.url.searchParams.get("part")).toBe("snippet"); // who can see it is left alone
    expect(sent.body).toEqual({ id: "a-b_c1", snippet: { title: "New title", description: "Old words", categoryId: "22", tags: ["how to", "posting"], defaultLanguage: "en" } });
    expect(video).toMatchObject({ title: "New title", tags: ["how to", "posting"], privacy_status: "public", views: 120 });
    expect(writes[0].params.slice(3, 6)).toEqual(["youtube.video_updated", ACCOUNT, "Changed the YouTube video New title"]);
    expect(JSON.parse(String(writes[0].params[6]))).toEqual({ video_id: "a-b_c1", changed: ["title", "tags"] });
  });

  it("changes who can see it without touching the title, and keeps YouTube's other settings", async () => {
    const put: Route = (c) => (c.method === "PUT" ? json({ id: "a-b_c1", ...c.body }) : undefined);
    const { deps, calls } = setup([mine, current({ status: { publishAt: "2027-01-01T00:00:00Z", privacyStatus: "private" } }), put]);
    await updateYouTubeVideo(deps, agent(), { ...input, video_id: "a-b_c1", privacy_status: "unlisted", made_for_kids: true });
    const sent = calls.find((c) => c.method === "PUT")!;
    expect(sent.url.searchParams.get("part")).toBe("status");
    // The scheduled release goes with the video leaving private.
    expect(sent.body).toEqual({ id: "a-b_c1", status: { embeddable: true, license: "youtube", publicStatsViewable: true, privacyStatus: "unlisted", selfDeclaredMadeForKids: true } });
  });

  it("leaves 'made for kids' and a release time alone unless it is safe to send them back", async () => {
    const put: Route = (c) => (c.method === "PUT" ? json({ id: "a-b_c1", ...c.body }) : undefined);
    const status = async (now: Record<string, unknown>, fields: Record<string, unknown>) => {
      const { deps, calls } = setup([mine, current({ status: now }), put]);
      await updateYouTubeVideo(deps, agent(), { ...input, video_id: "a-b_c1", ...fields });
      return calls.find((c) => c.method === "PUT")!.body!.status as Record<string, unknown>;
    };
    // YouTube said nothing about kids (it may have decided by itself): nothing is declared for it.
    expect(await status({ selfDeclaredMadeForKids: undefined, privacyStatus: "public" }, { privacy_status: "unlisted" })).not.toHaveProperty("selfDeclaredMadeForKids");
    // A release time still ahead stays with a video that stays private...
    const ahead = new Date(Date.now() + 86_400_000).toISOString();
    expect(await status({ privacyStatus: "private", publishAt: ahead }, { made_for_kids: true })).toMatchObject({ privacyStatus: "private", publishAt: ahead });
    // ...and one already past is never sent back: YouTube would publish the video at once.
    expect(await status({ privacyStatus: "private", publishAt: "2026-01-01T00:00:00Z" }, { made_for_kids: true })).not.toHaveProperty("publishAt");
  });

  it("adds it to a playlist, on its own or with other changes", async () => {
    const add: Route = (c) => (c.method === "POST" && c.url.pathname.endsWith("/playlistItems") ? json({ id: "item-1" }) : undefined);
    const { deps, calls } = setup([mine, current(), add]);
    const result = await updateYouTubeVideo(deps, agent(), { ...input, video_id: "a-b_c1", playlist_id: "PLabc123" });
    expect(result.added_to_playlist).toBe("PLabc123");
    expect(calls.filter((c) => c.method !== "GET").map((c) => [c.method, c.url.pathname, c.body])).toEqual([
      ["POST", "/youtube/v3/playlistItems", { snippet: { playlistId: "PLabc123", resourceId: { kind: "youtube#video", videoId: "a-b_c1" } } }],
    ]);
  });

  it("keeps and records the other changes when the playlist won't take the video", async () => {
    const put: Route = (c) => (c.method === "PUT" ? json({ id: "a-b_c1", ...c.body }) : undefined);
    const noPlaylist: Route = (c) => (c.url.pathname.endsWith("/playlistItems") ? json({ error: { message: "Playlist not found." } }, 404) : undefined);
    const { deps, writes } = setup([mine, current(), put, noPlaylist]);
    const result = await updateYouTubeVideo(deps, agent(), { ...input, video_id: "a-b_c1", title: "New title", playlist_id: "PLgone" });
    expect(result.video.title).toBe("New title");
    expect(result).not.toHaveProperty("added_to_playlist");
    expect(result.playlist_error).toBe("The other changes were saved, but the video wasn't added to the playlist: YouTube couldn't find that playlist on this channel.");
    expect(JSON.parse(String(writes[0].params[6]))).toEqual({ video_id: "a-b_c1", changed: ["title"] });
    // Asked for the playlist alone, the refusal is the answer.
    await expect(updateYouTubeVideo(setup([mine, current(), noPlaylist]).deps, agent(), { ...input, video_id: "a-b_c1", playlist_id: "PLgone" })).rejects.toThrow("couldn't find that playlist");
  });

  it("refuses what YouTube would refuse, before asking it", async () => {
    const { deps, calls } = setup([mine, current()]);
    const change = (fields: Record<string, unknown>) => updateYouTubeVideo(deps, agent(), { ...input, video_id: "a-b_c1", ...fields });
    await expect(change({})).rejects.toThrow("Say what to change");
    await expect(change({ title: "  " })).rejects.toThrow("A YouTube video needs a title.");
    await expect(change({ title: "x".repeat(101) })).rejects.toThrow("Keep a title to 100 characters.");
    await expect(change({ description: "a <script>" })).rejects.toThrow("can't contain < or >");
    await expect(change({ tags: Array.from({ length: 60 }, (_, i) => `keyword${i}`) })).rejects.toThrow("at most 500 characters");
    await expect(change({ category: "cooking" })).rejects.toThrow("category must be one of");
    await expect(change({ privacy_status: "friends" })).rejects.toThrow("public, unlisted or private");
    await expect(change({ made_for_kids: "yes" })).rejects.toThrow("made_for_kids must be true or false.");
    await expect(change({ playlist_id: "no spaces allowed" })).rejects.toThrow("playlist_id must be");
    expect(calls).toHaveLength(0);
  });

  it("deletes it for good, clears its comments from the inbox and records who did", async () => {
    const { deps, calls, writes } = setup([mine, current(), (c) => (c.method === "DELETE" ? new Response(null, { status: 204 }) : undefined)]);
    expect(await deleteYouTubeVideo(deps, agent(), { ...input, video_id: "a-b_c1" })).toEqual({ video_id: "a-b_c1", deleted: true });
    expect(calls.at(-1)!.url.searchParams.get("id")).toBe("a-b_c1");
    expect(writes[0].query).toContain("UPDATE public.inbox_comments SET deleted_at = now()");
    expect(writes[0].params).toEqual([ACCOUNT, "a-b_c1"]);
    expect(writes[1].params.slice(3, 6)).toEqual(["youtube.video_deleted", ACCOUNT, "Deleted the YouTube video Old title"]);
    // Someone else's video is never deleted: it isn't found on this channel.
    const theirs = setup([mine, current({}, "UCsomeone")]);
    await expect(deleteYouTubeVideo(theirs.deps, agent(), { ...input, video_id: "a-b_c1" })).rejects.toThrow("couldn't find that video");
    expect(theirs.calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("counts each change against the channel's day, and stops when the day's changes are used", async () => {
    const ok = setup([mine, current(), (c) => (c.method === "PUT" ? json({ id: "a-b_c1", ...c.body }) : undefined)]);
    await updateYouTubeVideo(ok.deps, agent(), { ...input, video_id: "a-b_c1", title: "New" });
    expect(ok.counted).toEqual([[ACCOUNT, 30]]);
    await getYouTubeVideo(ok.deps, agent(), { ...input, video_id: "a-b_c1" });
    expect(ok.counted).toHaveLength(1); // looking costs nothing against the day
    const full = setup([mine, current()], {}, true);
    await expect(deleteYouTubeVideo(full.deps, agent(), { ...input, video_id: "a-b_c1" })).rejects.toMatchObject({ status: 429, message: expect.stringContaining("30 changes on YouTube") });
    await expect(createYouTubePlaylist(full.deps, agent(), { ...input, title: "Tutorials" })).rejects.toMatchObject({ status: 429 });
    expect(full.calls.some((c) => c.method !== "GET")).toBe(false);
  });

  it("says what to do when YouTube refuses", async () => {
    const refusing = (body: unknown, status: number) => getYouTubeVideo(setup([() => json(body, status)]).deps, agent(), { ...input, video_id: "a-b_c1" });
    await expect(refusing({ error: { message: "Quota", errors: [{ reason: "quotaExceeded" }] } }, 403)).rejects.toMatchObject({ status: 429, message: expect.stringContaining("midnight Pacific") });
    await expect(refusing({ error: { message: "Invalid Credentials" } }, 401)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("Reconnect YouTube") });
    await expect(refusing({ error: { message: "Insufficient Permission", errors: [{ reason: "insufficientPermissions" }] } }, 403)).rejects.toMatchObject({ status: 409 });
    await expect(refusing({ error: { message: "The <b>video</b> is locked", errors: [{ reason: "forbidden" }] } }, 403)).rejects.toMatchObject({ status: 403, message: "YouTube refused: The video is locked" });
    await expect(refusing({ error: { message: "Backend Error" } }, 500)).rejects.toMatchObject({ status: 502 });
  });
});
