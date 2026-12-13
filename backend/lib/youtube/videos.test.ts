// A YouTube channel after posting: playlists, and changing or deleting a video that is up.
import { describe, expect, it, vi } from "vitest";
import type { AgentCaller, Caller, Sql } from "../access";

vi.mock("../../../worker/src/credentials", () => ({ accountToken: vi.fn(async () => "TOKEN") }));

const { YOUTUBE_PERSON_ONLY, createYouTubePlaylist, deleteYouTubeVideo, getYouTubeVideo, listYouTubePlaylists, listYouTubeVideos, updateYouTubeVideo } = await import("./videos");
const { deleteYouTubePlaylist, listYouTubePlaylistVideos, moveInYouTubePlaylist, removeFromYouTubePlaylist, updateYouTubePlaylist } = await import("./playlists");
const { addYouTubeCaptions, deleteYouTubeCaptions, listYouTubeCaptions } = await import("./captions");
const { removeYouTubePlaylistCover, setYouTubePlaylistCover } = await import("./playlists");
const { createYouTubeChannelSection, deleteYouTubeChannelSection, getYouTubeChannel, listYouTubeChannelSections, removeYouTubeWatermark, setYouTubeBanner, setYouTubeWatermark, updateYouTubeChannel, updateYouTubeChannelSection } = await import("./channel");

const WORKSPACE = "00000000-0000-4000-8000-000000000002";
const ACCOUNT = "00000000-0000-4000-8000-0000000000aa";
const MANAGE = "https://www.googleapis.com/auth/youtube.force-ssl";
const agent = (extra: Partial<AgentCaller> = {}): AgentCaller => ({ kind: "key", credentialId: "k", workspaceId: WORKSPACE, actorId: "actor-1", mode: "live", displayName: "Key", entryPoint: "api", ...extra });
// Changes to a channel are made by a person in the web app; an agent can only read it.
const person = (): Caller => ({ userId: "user-1", displayName: "Aki", entryPoint: "ui" });
const setting = () => "";
const input = { workspace_id: WORKSPACE, account_id: ACCOUNT };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

// raw: what was sent when it wasn't JSON (a thumbnail's bytes, a subtitle file).
type Call = { method: string; url: URL; body: Record<string, any> | undefined; raw?: unknown; type?: string | null }; // eslint-disable-line @typescript-eslint/no-explicit-any
type Route = (call: Call) => Response | undefined;

function setup(routes: Route[], account: Record<string, unknown> | null = {}, usedUp = false, role = "owner") {
  const writes: Array<{ query: string; params: unknown[] }> = [];
  const calls: Call[] = [];
  const counted: unknown[][] = [];
  const sql = (async (query: string, params: unknown[] = []) => {
    if (query.includes("FROM public.workspace_members")) return [{ role, actor_id: "actor-1" }];
    if (query.includes("FROM public.connected_accounts")) return account ? [{ id: ACCOUNT, platform: "youtube", health: "connected", display_name: "Aki Builds", scopes: [MANAGE], ...account }] : [];
    if (query.includes("reserve_platform_call")) return (counted.push(params), [{ retry_at: usedUp ? "2026-12-09T00:00:00.000Z" : null }]);
    writes.push({ query, params });
    return [];
  }) as unknown as Sql;
  const http = (async (url: RequestInfo | URL, init: RequestInit = {}) => {
    const address = new URL(String(url));
    // Storage hands a thumbnail's bytes over on a signed link, with no YouTube token.
    if (address.hostname === "storage.example") return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    let body: Call["body"];
    try {
      body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    } catch {
      body = undefined;
    }
    const call: Call = { method: init.method ?? "GET", url: address, body, raw: body === undefined ? init.body : undefined, type: new Headers(init.headers).get("Content-Type") };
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

  it("lets a person change the channel, and an AI agent or the API only read it", async () => {
    const change = (caller: Caller, role = "owner") => updateYouTubeVideo(setup([], {}, false, role).deps, caller, { ...input, video_id: "a-b_c1", title: "New" });
    // YouTube's rule for apps: every change is made by the channel's owner, in the web app.
    for (const caller of [agent(), agent({ entryPoint: "mcp" }), agent({ kind: "grant" }), agent({ mode: "test" }), { userId: "user-1", displayName: "Aki", entryPoint: "api" } as Caller]) {
      const refused = setup([]);
      await expect(updateYouTubeVideo(refused.deps, caller, { ...input, video_id: "a-b_c1", title: "New" })).rejects.toMatchObject({ status: 403, message: YOUTUBE_PERSON_ONLY });
      await expect(deleteYouTubeVideo(refused.deps, caller, { ...input, video_id: "a-b_c1" })).rejects.toThrow(YOUTUBE_PERSON_ONLY);
      await expect(createYouTubePlaylist(refused.deps, caller, { ...input, title: "Tutorials" })).rejects.toThrow(YOUTUBE_PERSON_ONLY);
      // Refused before anything is read or sent.
      expect(refused.calls).toHaveLength(0);
      expect(refused.writes).toHaveLength(0);
    }
    await expect(change(person(), "reviewer")).rejects.toThrow("Reviewers cannot change YouTube videos.");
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
    const { playlist } = await createYouTubePlaylist(deps, person(), { ...input, title: " Tutorials ", privacy_status: "unlisted" });
    expect(playlist).toMatchObject({ id: "PLnew", title: "Tutorials", privacy_status: "unlisted", videos: 0 });
    expect(calls[0].body).toEqual({ snippet: { title: "Tutorials", description: "" }, status: { privacyStatus: "unlisted" } });
    expect(writes[0].query).toContain("INSERT INTO public.audit_events");
    expect(writes[0].params.slice(0, 6)).toEqual([WORKSPACE, "actor-1", "ui", "youtube.playlist_created", ACCOUNT, "Created the YouTube playlist Tutorials"]);
    await expect(createYouTubePlaylist(deps, person(), { ...input, title: "" })).rejects.toThrow("Add a title.");
    await expect(createYouTubePlaylist(deps, person(), { ...input, title: "A <b>" })).rejects.toThrow("can't contain < or >");
  });
});

describe("a video that is already up", () => {
  it("shows it as YouTube has it now, and only when it is on this channel", async () => {
    const { deps } = setup([mine, current()]);
    expect((await getYouTubeVideo(deps, agent(), { ...input, video_id: "a-b_c1" })).video).toEqual({
      id: "a-b_c1", url: "https://www.youtube.com/watch?v=a-b_c1", studio_url: "https://studio.youtube.com/video/a-b_c1/edit", title: "Old title", description: "Old words", tags: ["old"], category: "people",
      privacy_status: "public", publish_at: null, made_for_kids: false, published_at: "2026-12-01T10:00:00Z", thumbnail_url: "https://i.ytimg.com/vi/a-b_c1/hq.jpg", duration_seconds: null,
      contains_synthetic_media: null, paid_promotion: null, embeddable: true, public_stats_viewable: true, license: "youtube", language: "en", audio_language: null, recording_date: null, translations: {},
      views: 120, likes: 9, comments: 3,
    });
    await expect(getYouTubeVideo(setup([mine, current({}, "UCsomeone")]).deps, agent(), { ...input, video_id: "a-b_c1" })).rejects.toThrow("couldn't find that video on this channel");
    await expect(getYouTubeVideo(setup([mine, (c) => (c.url.pathname.endsWith("/videos") ? json({ items: [] }) : undefined)]).deps, agent(), { ...input, video_id: "a-b_c1" })).rejects.toThrow("couldn't find that video");
    await expect(getYouTubeVideo(deps, agent(), { ...input, video_id: "not an id" })).rejects.toThrow("video_id is missing or not a YouTube video id.");
  });

  it("changes only what was asked, sending the rest back as it was", async () => {
    const put: Route = (c) => (c.method === "PUT" ? json({ id: "a-b_c1", ...c.body }) : undefined);
    const { deps, calls, writes } = setup([mine, current(), put]);
    const { video } = await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", title: "New title", tags: ["#how to", "posting"] });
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
    await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", privacy_status: "unlisted", made_for_kids: true });
    const sent = calls.find((c) => c.method === "PUT")!;
    expect(sent.url.searchParams.get("part")).toBe("status");
    // The scheduled release goes with the video leaving private.
    expect(sent.body).toEqual({ id: "a-b_c1", status: { embeddable: true, license: "youtube", publicStatsViewable: true, privacyStatus: "unlisted", selfDeclaredMadeForKids: true } });
  });

  it("leaves 'made for kids' and a release time alone unless it is safe to send them back", async () => {
    const put: Route = (c) => (c.method === "PUT" ? json({ id: "a-b_c1", ...c.body }) : undefined);
    const status = async (now: Record<string, unknown>, fields: Record<string, unknown>) => {
      const { deps, calls } = setup([mine, current({ status: now }), put]);
      await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", ...fields });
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
    const result = await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", playlist_id: "PLabc123" });
    expect(result.added_to_playlist).toBe("PLabc123");
    expect(calls.filter((c) => c.method !== "GET").map((c) => [c.method, c.url.pathname, c.body])).toEqual([
      ["POST", "/youtube/v3/playlistItems", { snippet: { playlistId: "PLabc123", resourceId: { kind: "youtube#video", videoId: "a-b_c1" } } }],
    ]);
  });

  it("keeps and records the other changes when the playlist won't take the video", async () => {
    const put: Route = (c) => (c.method === "PUT" ? json({ id: "a-b_c1", ...c.body }) : undefined);
    const noPlaylist: Route = (c) => (c.url.pathname.endsWith("/playlistItems") ? json({ error: { message: "Playlist not found." } }, 404) : undefined);
    const { deps, writes } = setup([mine, current(), put, noPlaylist]);
    const result = await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", title: "New title", playlist_id: "PLgone" });
    expect(result.video.title).toBe("New title");
    expect(result).not.toHaveProperty("added_to_playlist");
    expect(result.playlist_error).toBe("The other changes were saved, but the video wasn't added to the playlist: YouTube couldn't find that playlist on this channel.");
    expect(JSON.parse(String(writes[0].params[6]))).toEqual({ video_id: "a-b_c1", changed: ["title"] });
    // Asked for the playlist alone, the refusal is the answer.
    await expect(updateYouTubeVideo(setup([mine, current(), noPlaylist]).deps, person(), { ...input, video_id: "a-b_c1", playlist_id: "PLgone" })).rejects.toThrow("couldn't find that playlist");
  });

  it("refuses what YouTube would refuse, before asking it", async () => {
    const { deps, calls } = setup([mine, current()]);
    const change = (fields: Record<string, unknown>) => updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", ...fields });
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
    expect(await deleteYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1" })).toEqual({ video_id: "a-b_c1", deleted: true });
    expect(calls.at(-1)!.url.searchParams.get("id")).toBe("a-b_c1");
    expect(writes[0].query).toContain("UPDATE public.inbox_comments SET deleted_at = now()");
    expect(writes[0].params).toEqual([ACCOUNT, "a-b_c1"]);
    // Nothing keeps linking to a video that is gone: the post's link, and its line in the channel's stats.
    expect(writes[1].query).toContain("UPDATE public.destinations SET live_url = NULL WHERE connected_account_id = $1 AND platform_request_id = $2");
    expect(writes[2].query).toContain("DELETE FROM public.account_posts WHERE connected_account_id = $1 AND platform_post_id = $2");
    expect([writes[1].params, writes[2].params]).toEqual([[ACCOUNT, "a-b_c1"], [ACCOUNT, "a-b_c1"]]);
    expect(writes[3].params.slice(3, 6)).toEqual(["youtube.video_deleted", ACCOUNT, "Deleted the YouTube video Old title"]);
    // Someone else's video is never deleted: it isn't found on this channel.
    const theirs = setup([mine, current({}, "UCsomeone")]);
    await expect(deleteYouTubeVideo(theirs.deps, person(), { ...input, video_id: "a-b_c1" })).rejects.toThrow("couldn't find that video");
    expect(theirs.calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("counts each change against the channel's day, and stops when the day's changes are used", async () => {
    const ok = setup([mine, current(), (c) => (c.method === "PUT" ? json({ id: "a-b_c1", ...c.body }) : undefined)]);
    await updateYouTubeVideo(ok.deps, person(), { ...input, video_id: "a-b_c1", title: "New" });
    expect(ok.counted).toEqual([[ACCOUNT, 30]]);
    await getYouTubeVideo(ok.deps, agent(), { ...input, video_id: "a-b_c1" });
    expect(ok.counted).toHaveLength(1); // looking costs nothing against the day
    const full = setup([mine, current()], {}, true);
    await expect(deleteYouTubeVideo(full.deps, person(), { ...input, video_id: "a-b_c1" })).rejects.toMatchObject({ status: 429, message: expect.stringContaining("30 changes on YouTube") });
    await expect(createYouTubePlaylist(full.deps, person(), { ...input, title: "Tutorials" })).rejects.toMatchObject({ status: 429 });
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

describe("a video's other settings", () => {
  const put: Route = (c) => (c.method === "PUT" && c.url.pathname.endsWith("/videos") ? json({ id: "a-b_c1", ...c.body }) : undefined);
  const soon = () => new Date(Date.now() + 3 * 3600_000).toISOString();

  it("keeps the spoken language when the title changes (YouTube would set it back to English)", async () => {
    const { deps, calls } = setup([mine, current({ snippet: { defaultAudioLanguage: "pt-BR" } }), put]);
    await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", title: "Novo" });
    expect(calls.find((c) => c.method === "PUT")!.body!.snippet).toMatchObject({ title: "Novo", defaultLanguage: "en", defaultAudioLanguage: "pt-BR" });
  });

  it("sets the declarations, embedding, license and languages, each in its own part", async () => {
    const { deps, calls, writes } = setup([mine, current(), put]);
    const { video } = await updateYouTubeVideo(deps, person(), {
      ...input, video_id: "a-b_c1", contains_synthetic_media: true, paid_promotion: true, embeddable: false, public_stats_viewable: false, license: "creative_commons", audio_language: "es", recording_date: "2026-11-30",
    });
    const sent = calls.find((c) => c.method === "PUT")!;
    expect(sent.url.searchParams.get("part")).toBe("snippet,status,recordingDetails,paidProductPlacementDetails");
    expect(sent.body!.snippet).toEqual({ title: "Old title", description: "Old words", categoryId: "22", tags: ["old"], defaultLanguage: "en", defaultAudioLanguage: "es" });
    expect(sent.body!.status).toEqual({ embeddable: false, license: "creativeCommon", publicStatsViewable: false, privacyStatus: "public", selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
    expect(sent.body!.recordingDetails).toEqual({ recordingDate: "2026-11-30T00:00:00.000Z" });
    expect(sent.body!.paidProductPlacementDetails).toEqual({ hasPaidProductPlacement: true });
    expect(video).toMatchObject({ contains_synthetic_media: true, paid_promotion: true, embeddable: false, public_stats_viewable: false, license: "creative_commons", audio_language: "es", recording_date: "2026-11-30" });
    expect(JSON.parse(String(writes[0].params[6])).changed).toEqual(["contains_synthetic_media", "paid_promotion", "embeddable", "public_stats_viewable", "license", "audio_language", "recording_date"]);
  });

  it("refuses values YouTube wouldn't take, before spending a change", async () => {
    const { deps, counted } = setup([mine, current(), put]);
    const change = (extra: Record<string, unknown>) => updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", ...extra });
    await expect(change({ license: "public domain" })).rejects.toThrow("license must be youtube or creative_commons.");
    await expect(change({ language: "English" })).rejects.toThrow("language must be a language code like en, es or pt-BR.");
    await expect(change({ recording_date: "last week" })).rejects.toThrow("recording_date must be a date like 2027-01-15.");
    await expect(change({ embeddable: "no" })).rejects.toThrow("embeddable must be true or false.");
    await expect(change({})).rejects.toThrow("Say what to change:");
    expect(counted).toEqual([]);
  });

  describe("YouTube's own scheduling", () => {
    it("plans a private video's release, and shows the time afterwards", async () => {
      const at = soon();
      const { deps, calls } = setup([mine, current({ status: { privacyStatus: "private" } }), put]);
      const { video } = await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", publish_at: at });
      expect(calls.find((c) => c.method === "PUT")!.body!.status).toMatchObject({ privacyStatus: "private", publishAt: at });
      expect(video).toMatchObject({ privacy_status: "private", publish_at: at });
    });

    it("only for a video that is private, at a time still to come", async () => {
      const { deps, calls } = setup([mine, current(), put]);
      await expect(updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", publish_at: soon() })).rejects.toThrow("YouTube can only schedule a video that is private and has never been public. This one is public.");
      await expect(updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", publish_at: new Date(Date.now() - 60_000).toISOString() })).rejects.toThrow("publish_at must be at least 5 minutes from now");
      await expect(updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", publish_at: "tomorrow at 9" })).rejects.toThrow("publish_at must be a time with a time zone");
      await expect(updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", publish_at: soon(), privacy_status: "public" })).rejects.toThrow("With publish_at the video stays private");
      expect(calls.some((c) => c.method === "PUT")).toBe(false);
    });

    it("calls a planned release off with null, leaving the video private", async () => {
      const { deps, calls } = setup([mine, current({ status: { privacyStatus: "private", publishAt: soon() } }), put]);
      const { video } = await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", publish_at: null });
      const status = calls.find((c) => c.method === "PUT")!.body!.status;
      expect(status.privacyStatus).toBe("private");
      expect("publishAt" in status).toBe(false);
      expect(video.publish_at).toBeNull();
    });
  });

  describe("a thumbnail from the media library", () => {
    const IMAGE = "00000000-0000-4000-8000-0000000000cc";
    const withImage = (routes: Route[], image: Record<string, unknown> | null = {}) => {
      const made = setup(routes);
      const sql = made.deps.sql;
      const withMedia = (async (query: string, params: unknown[] = []) =>
        query.includes("FROM public.media_assets") ? (image ? [{ storage_key: "k/thumb.jpg", mime_type: "image/jpeg", size_bytes: "4000", status: "ready", media_type: "image", ...image }] : []) : sql(query, params)) as unknown as Sql;
      return { ...made, deps: { ...made.deps, sql: withMedia, r2: { presignGet: async (key: string) => `https://storage.example/${key}` } as never } };
    };
    const setIt: Route = (c) => (c.url.pathname === "/upload/youtube/v3/thumbnails/set" ? json({ items: [{}] }) : undefined);

    it("is sent to YouTube as the picture itself", async () => {
      const { deps, calls, writes } = withImage([mine, current(), setIt]);
      const result = await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", thumbnail_media_id: IMAGE });
      const sent = calls.find((c) => c.url.pathname.endsWith("/thumbnails/set"))!;
      expect([sent.method, sent.url.searchParams.get("videoId"), sent.type]).toEqual(["POST", "a-b_c1", "image/jpeg"]);
      expect(new Uint8Array(sent.raw as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
      expect(result).toMatchObject({ thumbnail_changed: true });
      expect(JSON.parse(String(writes[0].params[6])).changed).toEqual(["thumbnail"]);
    });

    it("must be a ready JPEG or PNG from this workspace", async () => {
      const change = (image: Record<string, unknown> | null) => updateYouTubeVideo(withImage([mine, current(), setIt], image).deps, person(), { ...input, video_id: "a-b_c1", thumbnail_media_id: IMAGE });
      await expect(change(null)).rejects.toThrow("That thumbnail image was not found in this workspace's media.");
      await expect(change({ mime_type: "image/webp" })).rejects.toThrow("A thumbnail must be a JPEG or PNG image.");
      await expect(change({ media_type: "video", mime_type: "video/mp4" })).rejects.toThrow("A thumbnail must be a JPEG or PNG image.");
      await expect(change({ status: "processing" })).rejects.toThrow("isn't ready to use yet");
      await expect(change({ size_bytes: String(11 * 1024 * 1024) })).rejects.toThrow("at most 10 MB");
    });

    it("keeps the other changes when YouTube refuses the thumbnail, and says so", async () => {
      const refuse: Route = (c) => (c.url.pathname.endsWith("/thumbnails/set") ? json({ error: { message: "The authenticated user doesn't have permissions to upload and set custom video thumbnails.", errors: [{ reason: "forbidden" }] } }, 403) : undefined);
      const { deps } = withImage([mine, current(), put, refuse]);
      const result = await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", title: "New title", thumbnail_media_id: IMAGE });
      expect(result.video.title).toBe("New title");
      expect(result.thumbnail_error).toContain("The other changes were saved, but the thumbnail wasn't changed: YouTube refused:");
    });
  });
});

describe("a channel's videos", () => {
  const uploads: Route = (c) => (c.url.pathname.endsWith("/channels") ? json({ items: [{ id: "UCown", contentDetails: { relatedPlaylists: { uploads: "UUown" } } }] }) : undefined);
  const page: Route = (c) => (c.url.pathname.endsWith("/playlistItems") ? json({ items: [{ contentDetails: { videoId: "new_vid1" } }, { contentDetails: { videoId: "old_vid2" } }], nextPageToken: "NEXT" }) : undefined);
  const details: Route = (c) =>
    c.url.pathname.endsWith("/videos")
      ? json({
          items: [
            { id: "old_vid2", snippet: { title: "Two years ago", publishedAt: "2024-11-01T10:00:00Z" }, status: { privacyStatus: "public" }, contentDetails: { duration: "PT1H2M3S" }, statistics: { viewCount: "5000" } },
            { id: "new_vid1", snippet: { title: "This week" }, status: { privacyStatus: "private", publishAt: new Date(Date.now() + 86400_000).toISOString() }, contentDetails: { duration: "PT45S" } },
          ],
        })
      : undefined;

  it("lists every video, newest first, whatever its age or who can see it", async () => {
    const { deps, calls } = setup([uploads, page, details]);
    const result = await listYouTubeVideos(deps, agent(), { ...input, cursor: "PAGE2" });
    expect(result.videos.map((v) => [v.id, v.title, v.privacy_status, v.duration_seconds, v.views])).toEqual([["new_vid1", "This week", "private", 45, null], ["old_vid2", "Two years ago", "public", 3723, 5000]]);
    expect(result.videos[0].publish_at).not.toBeNull();
    expect(result.videos[1]).toMatchObject({ url: "https://www.youtube.com/watch?v=old_vid2", studio_url: "https://studio.youtube.com/video/old_vid2/edit", publish_at: null });
    expect(result.next_cursor).toBe("NEXT");
    const listed = calls.find((c) => c.url.pathname.endsWith("/playlistItems"))!;
    expect([listed.url.searchParams.get("playlistId"), listed.url.searchParams.get("pageToken")]).toEqual(["UUown", "PAGE2"]);
    expect(calls.find((c) => c.url.pathname.endsWith("/videos"))!.url.searchParams.get("id")).toBe("new_vid1,old_vid2");
  });

  it("is empty, not an error, for a channel with no uploads", async () => {
    const none: Route = (c) => (c.url.pathname.endsWith("/playlistItems") ? json({ error: { errors: [{ reason: "playlistNotFound" }] } }, 404) : undefined);
    expect(await listYouTubeVideos(setup([uploads, none]).deps, agent(), input)).toEqual({ videos: [], next_cursor: null });
  });
});

describe("looking after playlists", () => {
  const own = (channelId = "UCown"): Route => (c) =>
    c.method === "GET" && c.url.pathname.endsWith("/playlists") ? json({ items: [{ id: "PLone", snippet: { channelId, title: "Guides", description: "How-tos" }, status: { privacyStatus: "public" }, contentDetails: { itemCount: 2 } }] }) : undefined;
  const pl = { ...input, playlist_id: "PLone" };

  it("renames one, sending back what isn't changing", async () => {
    const put: Route = (c) => (c.method === "PUT" ? json({ id: "PLone", ...c.body }) : undefined);
    const { deps, calls, writes } = setup([mine, own(), put]);
    const { playlist } = await updateYouTubePlaylist(deps, person(), { ...pl, title: "Tutorials" });
    expect(calls.find((c) => c.method === "PUT")!.body).toEqual({ id: "PLone", snippet: { title: "Tutorials", description: "How-tos" }, status: { privacyStatus: "public" } });
    expect(playlist).toMatchObject({ id: "PLone", title: "Tutorials", privacy_status: "public", videos: 2 });
    expect(writes[0].params[3]).toBe("youtube.playlist_updated");
    await expect(updateYouTubePlaylist(deps, person(), pl)).rejects.toThrow("Say what to change: title, description or privacy_status.");
  });

  it("only touches a playlist that is this channel's own", async () => {
    const { deps, calls } = setup([mine, own("UCsomeone")]);
    await expect(deleteYouTubePlaylist(deps, person(), pl)).rejects.toThrow("YouTube couldn't find that playlist on this channel.");
    await expect(listYouTubePlaylistVideos(deps, agent(), pl)).rejects.toThrow("couldn't find that playlist");
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("deletes one and records it; an AI agent can't", async () => {
    const gone: Route = (c) => (c.method === "DELETE" ? new Response(null, { status: 204 }) : undefined);
    const { deps, calls, writes } = setup([mine, own(), gone]);
    expect(await deleteYouTubePlaylist(deps, person(), pl)).toEqual({ playlist_id: "PLone", deleted: true });
    expect(calls.find((c) => c.method === "DELETE")!.url.searchParams.get("id")).toBe("PLone");
    expect(writes[0].params.slice(3, 6)).toEqual(["youtube.playlist_deleted", ACCOUNT, "Deleted the YouTube playlist Guides"]);
    await expect(deleteYouTubePlaylist(deps, agent(), pl)).rejects.toThrow(YOUTUBE_PERSON_ONLY);
  });

  it("lists a playlist's videos in order", async () => {
    const items: Route = (c) => (c.url.pathname.endsWith("/playlistItems") ? json({ items: [{ id: "i1", snippet: { title: "First", position: 0 }, contentDetails: { videoId: "vid_one1" }, status: { privacyStatus: "public" } }] }) : undefined);
    const { deps } = setup([mine, own(), items]);
    expect(await listYouTubePlaylistVideos(deps, agent(), pl)).toEqual({ videos: [{ video_id: "vid_one1", url: "https://www.youtube.com/watch?v=vid_one1", title: "First", position: 0, privacy_status: "public" }], next_cursor: null });
  });

  it("takes a video out, and moves one, by finding its place in the playlist first", async () => {
    const entry: Route = (c) => (c.method === "GET" && c.url.pathname.endsWith("/playlistItems") ? json({ items: c.url.searchParams.get("videoId") === "vid_one1" ? [{ id: "ITEM1" }] : [] }) : undefined);
    const change: Route = (c) => (c.url.pathname.endsWith("/playlistItems") && c.method !== "GET" ? (c.method === "DELETE" ? new Response(null, { status: 204 }) : json(c.body)) : undefined);
    const { deps, calls } = setup([mine, own(), entry, change]);
    expect(await removeFromYouTubePlaylist(deps, person(), { ...pl, video_id: "vid_one1" })).toEqual({ playlist_id: "PLone", video_id: "vid_one1", removed: true });
    expect(calls.find((c) => c.method === "DELETE")!.url.searchParams.get("id")).toBe("ITEM1");
    expect(await moveInYouTubePlaylist(deps, person(), { ...pl, video_id: "vid_one1", position: 1 })).toEqual({ playlist_id: "PLone", video_id: "vid_one1", position: 1 });
    expect(calls.find((c) => c.method === "PUT")!.body).toEqual({ id: "ITEM1", snippet: { playlistId: "PLone", resourceId: { kind: "youtube#video", videoId: "vid_one1" }, position: 0 } });
    await expect(removeFromYouTubePlaylist(deps, person(), { ...pl, video_id: "vid_two22" })).rejects.toThrow("That video isn't in this playlist.");
    await expect(moveInYouTubePlaylist(deps, person(), { ...pl, video_id: "vid_one1", position: 0 })).rejects.toThrow("position must be a whole number: 1 puts the video first.");
  });
});

describe("a deleted video still listed in a playlist", () => {
  const own: Route = (c) => (c.method === "GET" && c.url.pathname.endsWith("/playlists") ? json({ items: [{ id: "PLone", snippet: { channelId: "UCown", title: "Guides" }, status: { privacyStatus: "public" } }] }) : undefined);

  it("is found by reading the playlist, since YouTube can't look a deleted video up", async () => {
    const items: Route = (c) => {
      if (c.method !== "GET" || !c.url.pathname.endsWith("/playlistItems")) return undefined;
      if (c.url.searchParams.get("videoId")) return json({ error: { errors: [{ reason: "videoNotFound" }] } }, 404);
      return json({ items: [{ id: "ITEM_live", contentDetails: { videoId: "vid_live1" } }, { id: "ITEM_gone", contentDetails: { videoId: "vid_gone2" } }] });
    };
    const gone: Route = (c) => (c.method === "DELETE" ? new Response(null, { status: 204 }) : undefined);
    const { deps, calls } = setup([mine, own, items, gone]);
    expect(await removeFromYouTubePlaylist(deps, person(), { ...input, playlist_id: "PLone", video_id: "vid_gone2" })).toMatchObject({ removed: true });
    expect(calls.find((c) => c.method === "DELETE")!.url.searchParams.get("id")).toBe("ITEM_gone");
    await expect(removeFromYouTubePlaylist(deps, person(), { ...input, playlist_id: "PLone", video_id: "vid_none3" })).rejects.toThrow("That video isn't in this playlist.");
  });
});

describe("subtitles", () => {
  const SRT = "1\n00:00:01,000 --> 00:00:04,000\nHello and welcome.\n";
  const vid = { ...input, video_id: "a-b_c1" };

  it("lists a video's tracks, telling the channel's from YouTube's automatic ones", async () => {
    const tracks: Route = (c) => (c.url.pathname.endsWith("/captions") ? json({ items: [{ id: "CAPTION_ID_1", snippet: { language: "en", name: "", trackKind: "standard", lastUpdated: "2026-12-01T00:00:00Z" } }, { id: "CAPTION_ID_2", snippet: { language: "en", trackKind: "ASR" } }] }) : undefined);
    const { deps, calls } = setup([tracks]);
    expect((await listYouTubeCaptions(deps, agent(), vid)).captions).toEqual([
      { id: "CAPTION_ID_1", language: "en", name: "", kind: "standard", draft: false, updated_at: "2026-12-01T00:00:00Z" },
      { id: "CAPTION_ID_2", language: "en", name: "", kind: "asr", draft: false, updated_at: null },
    ]);
    expect(calls[0].url.searchParams.get("videoId")).toBe("a-b_c1");
  });

  it("adds a track from a subtitle file's text, counted as several changes", async () => {
    const insert: Route = (c) => (c.url.pathname === "/upload/youtube/v3/captions" ? json({ id: "CAPTION_NEW1", snippet: { language: "es", name: "Español" } }) : undefined);
    const { deps, calls, counted, writes } = setup([insert]);
    const { caption } = await addYouTubeCaptions(deps, person(), { ...vid, language: "es", name: "Español", content: SRT });
    expect(caption).toMatchObject({ id: "CAPTION_NEW1", language: "es", name: "Español" });
    const sent = calls[0];
    expect(sent.type).toMatch(/^multipart\/related; boundary=postsocial-/);
    const body = new TextDecoder().decode(sent.raw as Uint8Array);
    expect(body).toContain('{"snippet":{"videoId":"a-b_c1","language":"es","name":"Español","isDraft":false}}');
    expect(body).toContain("00:00:01,000 --> 00:00:04,000\nHello and welcome.");
    expect(counted).toHaveLength(8);
    expect(writes[0].params[3]).toBe("youtube.captions_added");
  });

  it("refuses what isn't a subtitle file, before spending anything", async () => {
    const { deps, counted, calls } = setup([]);
    const add = (extra: Record<string, unknown>) => addYouTubeCaptions(deps, person(), { ...vid, language: "en", content: SRT, ...extra });
    await expect(add({ content: "Just the words, no times." })).rejects.toThrow("That doesn't look like a subtitle file.");
    await expect(add({ content: "   " })).rejects.toThrow("Add the subtitle file's text");
    await expect(add({ content: `${SRT}${"x".repeat(200_001)}` })).rejects.toThrow("at most 200,000 characters");
    await expect(add({ language: "Spanish" })).rejects.toThrow("language must be a language code");
    expect([counted, calls]).toEqual([[], []]);
  });

  it("deletes a track by its id", async () => {
    const gone: Route = (c) => (c.method === "DELETE" ? new Response(null, { status: 204 }) : undefined);
    const { deps, calls } = setup([gone]);
    expect(await deleteYouTubeCaptions(deps, person(), { ...input, caption_id: "CAPTION_ID_1" })).toEqual({ caption_id: "CAPTION_ID_1", deleted: true });
    expect(calls[0].url.searchParams.get("id")).toBe("CAPTION_ID_1");
    await expect(deleteYouTubeCaptions(deps, person(), { ...input, caption_id: "no" })).rejects.toThrow("caption_id is missing");
  });
});

// A picture in the media library, as the database and storage hand it over.
const IMAGE_ID = "00000000-0000-4000-8000-0000000000cc";
function withLibraryImage(routes: Route[], image: Record<string, unknown> | null = {}) {
  const made = setup(routes);
  const sql = made.deps.sql;
  const withMedia = (async (query: string, params: unknown[] = []) =>
    query.includes("FROM public.media_assets") ? (image ? [{ storage_key: "k/pic.png", mime_type: "image/png", size_bytes: "4000", status: "ready", media_type: "image", width: 800, height: 800, ...image }] : []) : sql(query, params)) as unknown as Sql;
  return { ...made, deps: { ...made.deps, sql: withMedia, r2: { presignGet: async (key: string) => `https://storage.example/${key}` } as never } };
}
const sentText = (call: Call) => new TextDecoder().decode(call.raw as Uint8Array);

describe("a planned release, after a change", () => {
  it("reads as called off even when YouTube's answer still carries the old time", async () => {
    const old = new Date(Date.now() + 3 * 3600_000).toISOString();
    // YouTube echoes the status it had, release time included.
    const stale: Route = (c) => (c.method === "PUT" ? json({ id: "a-b_c1", status: { privacyStatus: "private", publishAt: old } }) : undefined);
    const { deps } = setup([mine, current({ status: { privacyStatus: "private", publishAt: old } }), stale]);
    expect((await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", publish_at: null })).video.publish_at).toBeNull();
  });
});

describe("a video in other languages", () => {
  const put: Route = (c) => (c.method === "PUT" && c.url.pathname.endsWith("/videos") ? json({ id: "a-b_c1", ...c.body }) : undefined);
  const withFrench = (c: Call) =>
    c.method === "GET" && c.url.pathname.endsWith("/videos")
      ? json({ items: [{ id: "a-b_c1", snippet: { channelId: "UCown", title: "Old title", description: "Old words", categoryId: "22", defaultLanguage: "en" }, status: { privacyStatus: "public" }, localizations: { en: { title: "Old title", description: "Old words" }, fr: { title: "Ancien titre", description: "Vieux mots" } } }] })
      : undefined;

  it("shows the translations, leaving out the video's own language", async () => {
    const { deps } = setup([mine, withFrench]);
    expect((await getYouTubeVideo(deps, agent(), { ...input, video_id: "a-b_c1" })).video.translations).toEqual({ fr: { title: "Ancien titre", description: "Vieux mots" } });
  });

  it("adds one and removes one, sending the others back as they were", async () => {
    const { deps, calls, writes } = setup([mine, withFrench, put]);
    const { video } = await updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", translations: { es: { title: "Título", description: "Palabras" } } });
    const sent = calls.find((c) => c.method === "PUT")!;
    expect(sent.url.searchParams.get("part")).toBe("localizations");
    // The video's own words go along with the translations.
    expect(sent.body!.localizations).toEqual({ en: { title: "Old title", description: "Old words" }, fr: { title: "Ancien titre", description: "Vieux mots" }, es: { title: "Título", description: "Palabras" } });
    expect(Object.keys(video.translations)).toEqual(["fr", "es"]);
    expect(JSON.parse(String(writes[0].params[6])).changed).toEqual(["translations"]);

    const second = setup([mine, withFrench, put]);
    await updateYouTubeVideo(second.deps, person(), { ...input, video_id: "a-b_c1", translations: { fr: null } });
    // YouTube ignores an empty set: the last translation goes by sending only the video's own words.
    expect(second.calls.find((c) => c.method === "PUT")!.body!.localizations).toEqual({ en: { title: "Old title", description: "Old words" } });
    expect((await updateYouTubeVideo(setup([mine, withFrench, put]).deps, person(), { ...input, video_id: "a-b_c1", translations: { fr: null } })).video.translations).toEqual({});
    // YouTube's answer can still list the one just removed: the answer we give doesn't.
    const stale: Route = (c) => (c.method === "PUT" ? json({ id: "a-b_c1", localizations: { en: { title: "Old title", description: "Old words" }, fr: { title: "Ancien titre", description: "Vieux mots" } } }) : undefined);
    expect((await updateYouTubeVideo(setup([mine, withFrench, stale]).deps, person(), { ...input, video_id: "a-b_c1", translations: { fr: null } })).video.translations).toEqual({});
  });

  it("needs the video's own language first, and won't take that language as a translation", async () => {
    const noLanguage = setup([mine, current({ snippet: { defaultLanguage: undefined } }), put]);
    await expect(updateYouTubeVideo(noLanguage.deps, person(), { ...input, video_id: "a-b_c1", translations: { es: { title: "Título" } } })).rejects.toThrow("Say which language the video's own title and description are in");
    const { deps } = setup([mine, current(), put]);
    await expect(updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", translations: { en: { title: "Again" } } })).rejects.toThrow("en is the video's own language");
    await expect(updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", translations: { Spanish: { title: "x" } } })).rejects.toThrow("isn't a language code");
    await expect(updateYouTubeVideo(deps, person(), { ...input, video_id: "a-b_c1", translations: { es: {} } })).rejects.toThrow("Add a title for the es translation.");
    // Both together: the language is set in the same change as the first translation.
    const together = setup([mine, current({ snippet: { defaultLanguage: undefined } }), put]);
    await updateYouTubeVideo(together.deps, person(), { ...input, video_id: "a-b_c1", language: "en", translations: { es: { title: "Título" } } });
    expect(together.calls.find((c) => c.method === "PUT")!.url.searchParams.get("part")).toBe("snippet,localizations");
  });
});

describe("a playlist's cover", () => {
  const own: Route = (c) => (c.method === "GET" && c.url.pathname.endsWith("/playlists") ? json({ items: [{ id: "PLone", snippet: { channelId: "UCown", title: "Guides" }, status: { privacyStatus: "public" } }] }) : undefined);
  const pl = { ...input, playlist_id: "PLone", media_id: IMAGE_ID };

  it("is uploaded with the playlist it belongs to", async () => {
    const insert: Route = (c) => (c.method === "POST" && c.url.pathname === "/upload/youtube/v3/playlistImages" ? json({ id: "IMG1" }) : undefined);
    const { deps, calls, writes } = withLibraryImage([mine, own, insert]);
    expect(await setYouTubePlaylistCover(deps, person(), pl)).toEqual({ playlist_id: "PLone", cover_set: true });
    const sent = calls.find((c) => c.url.pathname.endsWith("/playlistImages"))!;
    expect(sent.type).toMatch(/^multipart\/related; boundary=/);
    expect(sentText(sent)).toContain('{"snippet":{"playlistId":"PLone","type":"hero"}}');
    expect(writes[0].params[3]).toBe("youtube.playlist_cover_set");
  });

  it("replaces the one it already has", async () => {
    const exists: Route = (c) => (c.method === "POST" && c.url.pathname.endsWith("/playlistImages") ? json({ error: { message: "An image of this type already exists.", errors: [{ reason: "imageTypeAlreadyExists" }] } }, 409) : undefined);
    const list: Route = (c) => (c.method === "GET" && c.url.pathname.endsWith("/playlistImages") ? json({ items: [{ id: "IMG_OLD", snippet: { type: "hero" } }] }) : undefined);
    const update: Route = (c) => (c.method === "PUT" && c.url.pathname.endsWith("/playlistImages") ? json({ id: "IMG_OLD" }) : undefined);
    const { deps, calls } = withLibraryImage([mine, own, exists, list, update]);
    await setYouTubePlaylistCover(deps, person(), pl);
    expect(sentText(calls.find((c) => c.method === "PUT")!)).toContain('{"id":"IMG_OLD"}');
  });

  it("must be square, and can be taken off again", async () => {
    await expect(setYouTubePlaylistCover(withLibraryImage([mine, own], { width: 1920, height: 1080 }).deps, person(), pl)).rejects.toThrow("A playlist cover must be square; this image is 1920 × 1080.");
    const list: Route = (c) => (c.method === "GET" && c.url.pathname.endsWith("/playlistImages") ? json({ items: [{ id: "IMG_OLD", snippet: { type: "hero" } }] }) : undefined);
    const gone: Route = (c) => (c.method === "DELETE" ? new Response(null, { status: 204 }) : undefined);
    const { deps, calls } = setup([mine, own, list, gone]);
    expect(await removeYouTubePlaylistCover(deps, person(), pl)).toEqual({ playlist_id: "PLone", cover_removed: true });
    expect(calls.find((c) => c.method === "DELETE")!.url.searchParams.get("id")).toBe("IMG_OLD");
    const none: Route = (c) => (c.method === "GET" && c.url.pathname.endsWith("/playlistImages") ? json({ items: [] }) : undefined);
    await expect(removeYouTubePlaylistCover(setup([mine, own, none]).deps, person(), pl)).rejects.toThrow("This playlist has no cover of its own.");
  });
});

describe("the channel itself", () => {
  const channelNow: Route = (c) =>
    c.method === "GET" && c.url.pathname.endsWith("/channels")
      ? json({ items: [{ id: "UCown", snippet: { title: "Aki Builds", customUrl: "@akibuilds" }, statistics: { subscriberCount: "1200", videoCount: "40" }, brandingSettings: { channel: { description: "About building", keywords: "ai build", country: "US", defaultLanguage: "en", unsubscribedTrailer: "vid_trail1", trackingAnalyticsAccountId: "UA-1" }, image: { bannerExternalUrl: "https://yt3.example/banner" } } }] })
      : undefined;

  it("shows its details", async () => {
    expect((await getYouTubeChannel(setup([channelNow]).deps, agent(), input)).channel).toEqual({
      id: "UCown", title: "Aki Builds", handle: "@akibuilds", url: "https://www.youtube.com/channel/UCown", description: "About building", keywords: "ai build", country: "US",
      trailer_video_id: "vid_trail1", banner_url: "https://yt3.example/banner", subscribers: 1200, videos: 40,
    });
  });

  it("changes one detail and sends the rest back, since YouTube clears what is left out", async () => {
    const put: Route = (c) => (c.method === "PUT" ? json({ id: "UCown", ...c.body }) : undefined);
    const { deps, calls, writes } = setup([channelNow, put]);
    const { channel } = await updateYouTubeChannel(deps, person(), { ...input, description: "New words" });
    const sent = calls.find((c) => c.method === "PUT")!;
    expect(sent.url.searchParams.get("part")).toBe("brandingSettings");
    expect(sent.body).toEqual({ id: "UCown", brandingSettings: { channel: { description: "New words", keywords: "ai build", country: "US", unsubscribedTrailer: "vid_trail1", defaultLanguage: "en", trackingAnalyticsAccountId: "UA-1" } } });
    expect(channel).toMatchObject({ description: "New words", keywords: "ai build", banner_url: "https://yt3.example/banner" });
    expect(writes[0].params[3]).toBe("youtube.channel_updated");
    await expect(updateYouTubeChannel(deps, person(), input)).rejects.toThrow("Say what to change: description, keywords, country or trailer_video_id.");
    await expect(updateYouTubeChannel(deps, person(), { ...input, country: "United States" })).rejects.toThrow("two-letter country code");
  });

  it("sets a banner that is the right shape, and refuses one that isn't before reading it", async () => {
    const banner: Route = (c) => (c.url.pathname === "/upload/youtube/v3/channelBanners/insert" ? json({ url: "https://yt3.example/new" }) : undefined);
    const good = withLibraryImage([banner], { width: 2560, height: 1440, mime_type: "image/jpeg" });
    expect(await setYouTubeBanner(good.deps, person(), { ...input, media_id: IMAGE_ID })).toEqual({ banner_set: true, banner_url: "https://yt3.example/new" });
    expect(good.calls[0].type).toBe("image/jpeg");
    await expect(setYouTubeBanner(withLibraryImage([banner], { width: 1280, height: 720 }).deps, person(), { ...input, media_id: IMAGE_ID })).rejects.toThrow("A banner must be at least 2048 × 1152 pixels; this image is 1280 × 720.");
    await expect(setYouTubeBanner(withLibraryImage([banner], { width: 3000, height: 3000 }).deps, person(), { ...input, media_id: IMAGE_ID })).rejects.toThrow("A banner must be 16:9");
    await expect(setYouTubeBanner(withLibraryImage([banner], { width: 2560, height: 1440, size_bytes: String(7 * 1024 * 1024) }).deps, person(), { ...input, media_id: IMAGE_ID })).rejects.toThrow("A banner image can be at most 6 MB.");
  });

  it("sets a square watermark with when it shows, and takes it off", async () => {
    const set: Route = (c) => (c.url.pathname === "/upload/youtube/v3/watermarks/set" ? new Response(null, { status: 204 }) : undefined);
    const made = withLibraryImage([channelNow, set]);
    expect(await setYouTubeWatermark(made.deps, person(), { ...input, media_id: IMAGE_ID, show: "last_seconds", seconds: 15 })).toEqual({ watermark_set: true });
    const sent = made.calls.find((c) => c.url.pathname.endsWith("/watermarks/set"))!;
    expect(sent.url.searchParams.get("channelId")).toBe("UCown");
    expect(sentText(sent)).toContain('{"timing":{"type":"offsetFromEnd","offsetMs":"15000"}}');
    const whole = withLibraryImage([channelNow, set]);
    await setYouTubeWatermark(whole.deps, person(), { ...input, media_id: IMAGE_ID });
    expect(sentText(whole.calls.find((c) => c.url.pathname.endsWith("/watermarks/set"))!)).toContain('{"timing":{"type":"offsetFromStart","offsetMs":"0"}}');
    await expect(setYouTubeWatermark(withLibraryImage([channelNow, set], { width: 800, height: 600 }).deps, person(), { ...input, media_id: IMAGE_ID })).rejects.toThrow("A watermark must be square");
    await expect(setYouTubeWatermark(made.deps, person(), { ...input, media_id: IMAGE_ID, show: "from_start" })).rejects.toThrow("seconds must be a number of seconds");

    const unset: Route = (c) => (c.url.pathname.endsWith("/watermarks/unset") ? new Response(null, { status: 204 }) : undefined);
    expect(await removeYouTubeWatermark(setup([channelNow, unset]).deps, person(), input)).toEqual({ watermark_removed: true });
    const none: Route = (c) => (c.url.pathname.endsWith("/watermarks/unset") ? json({ error: { errors: [{ reason: "notFound" }] } }, 404) : undefined);
    await expect(removeYouTubeWatermark(setup([channelNow, none]).deps, person(), input)).rejects.toThrow("One set in YouTube Studio has to be removed there.");
  });

  describe("its home page", () => {
    const sections: Route = (c) =>
      c.method === "GET" && c.url.pathname.endsWith("/channelSections")
        ? json({ items: [
            { id: "SEC_two2", snippet: { type: "singlePlaylist", title: "Start here", position: 1 }, contentDetails: { playlists: ["PLone"] } },
            // As YouTube really answers: lower case, and a kind it doesn't name for apps.
            { id: "SEC_one1", snippet: { type: "recentuploads", position: 0 } },
            { id: "SEC_shorts", snippet: { type: "channelsectiontypeundefined", position: 2 } },
          ] })
        : undefined;
    const write: Route = (c) => (c.url.pathname.endsWith("/channelSections") && c.method !== "GET" ? (c.method === "DELETE" ? new Response(null, { status: 204 }) : json(c.body)) : undefined);

    it("lists the sections in page order, in plain names", async () => {
      expect((await listYouTubeChannelSections(setup([sections]).deps, agent(), input)).sections).toEqual([
        { id: "SEC_one1", type: "recent_uploads", title: "", position: 1, playlist_ids: [], channel_ids: [] },
        { id: "SEC_two2", type: "single_playlist", title: "Start here", position: 2, playlist_ids: ["PLone"], channel_ids: [] },
        { id: "SEC_shorts", type: "other", title: "", position: 3, playlist_ids: [], channel_ids: [] },
      ]);
    });

    it("adds a section with what its type needs", async () => {
      const { deps, calls } = setup([sections, write]);
      await createYouTubeChannelSection(deps, person(), { ...input, type: "multiple_playlists", title: "Series", playlist_ids: ["PLone", "PLtwo"], position: 1 });
      const sent = calls.find((c) => c.method === "POST")!;
      expect(sent.url.searchParams.get("part")).toBe("snippet,contentDetails");
      expect(sent.body).toEqual({ snippet: { type: "multiplePlaylists", title: "Series", position: 0 }, contentDetails: { playlists: ["PLone", "PLtwo"] } });
      await expect(createYouTubeChannelSection(deps, person(), { ...input, type: "single_playlist" })).rejects.toThrow("needs exactly one playlist id");
      await expect(createYouTubeChannelSection(deps, person(), { ...input, type: "carousel" })).rejects.toThrow("type must be one of:");
      await expect(createYouTubeChannelSection(deps, person(), { ...input, type: "channels", channel_ids: ["nope"] })).rejects.toThrow("channel_ids must be YouTube channel ids");
    });

    it("moves a section without losing its heading or its playlist, and deletes one", async () => {
      const { deps, calls } = setup([sections, write]);
      await updateYouTubeChannelSection(deps, person(), { ...input, section_id: "SEC_two2", position: 1 });
      expect(calls.find((c) => c.method === "PUT")!.body).toEqual({ id: "SEC_two2", snippet: { type: "singlePlaylist", title: "Start here", position: 0 }, contentDetails: { playlists: ["PLone"] } });
      expect(await deleteYouTubeChannelSection(deps, person(), { ...input, section_id: "SEC_one1" })).toEqual({ section_id: "SEC_one1", deleted: true });
      await expect(deleteYouTubeChannelSection(deps, person(), { ...input, section_id: "SEC_gone9" })).rejects.toThrow("YouTube couldn't find that section on this channel.");
      await expect(updateYouTubeChannelSection(deps, person(), { ...input, section_id: "SEC_two2" })).rejects.toThrow("Say what to change:");
      await expect(updateYouTubeChannelSection(deps, person(), { ...input, section_id: "SEC_shorts", position: 1 })).rejects.toThrow("YouTube doesn't let apps change this kind of section");
    });
  });
});
