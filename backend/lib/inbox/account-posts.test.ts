// The post list an automation is picked from: read live from the platform, any post on the
// account, with the access token kept on the server (PEN-40).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller, Sql } from "../access";

vi.mock("../../../worker/src/credentials", () => ({ accountToken: vi.fn(async () => "TOKEN") }));
vi.mock("../access", async (actual) => ({ ...(await actual<object>()), membership: vi.fn(async () => ({ role: "owner", actor_id: "actor" })) }));

const { decodeCursor, encodeCursor, liveAccountPosts, postOnAccount, PAGE_SIZE } = await import("./account-posts");
const { automationPosts, createAutomation } = await import("./automations");

const WORKSPACE = "00000000-0000-4000-8000-000000000002";
const ACCOUNT = "00000000-0000-4000-8000-0000000000aa";
const account = (platform: string) => ({ id: ACCOUNT, platform, display_name: "Still Meditation", external_account_id: "1234" });
const noSql = (async () => []) as unknown as Sql;
const setting = () => "";
const reply = (body: unknown, status = 200) => vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const called = (http: typeof fetch) => new URL(String((http as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]));

describe("paging cursor", () => {
  it("keeps only paging values, never the access token", () => {
    const cursor = encodeCursor("https://graph.instagram.com/v25.0/1/media?access_token=SECRET&fields=id&limit=24&after=QVFI");
    expect(decodeCursor(cursor)).toEqual([["after", "QVFI"]]);
    expect(atob(cursor!.replace(/-/g, "+").replace(/_/g, "/"))).not.toContain("SECRET");
    expect(encodeCursor("https://graph.facebook.com/v25.0/1/published_posts?until=170&__paging_token=enc_x&access_token=S")).not.toBeNull();
  });

  it("ignores anything that isn't one of our cursors", () => {
    expect(decodeCursor("not a cursor!")).toEqual([]);
    expect(decodeCursor(btoa(JSON.stringify([["access_token", "x"], ["fields", "id,secret"], ["after", "ok"]])))).toEqual([["after", "ok"]]);
    expect(decodeCursor(undefined)).toEqual([]);
    // Facebook's cursors are long (about 800 characters) and must survive the round trip.
    const long = "Q".repeat(802);
    expect(decodeCursor(encodeCursor(`https://graph.facebook.com/v25.0/1/published_posts?after=${long}&access_token=S`))).toEqual([["after", long]]);
    expect(encodeCursor(undefined)).toBeNull();
  });
});

describe("liveAccountPosts", () => {
  it("lists Instagram posts with a picture, whatever made them", async () => {
    const http = reply({
      data: [
        { id: "111", caption: "A reel", media_type: "VIDEO", media_product_type: "REELS", permalink: "https://www.instagram.com/reel/a/", thumbnail_url: "https://cdn.example/t.jpg", media_url: "https://cdn.example/v.mp4", timestamp: "2026-11-20T10:00:00+0000" },
        { id: "222", media_type: "CAROUSEL_ALBUM", permalink: "https://www.instagram.com/p/b/", media_url: "https://cdn.example/c.jpg", timestamp: "2026-11-19T10:00:00+0000" },
        { id: "bad id", media_type: "IMAGE", timestamp: "2026-11-18T10:00:00+0000" },
      ],
      paging: { next: "https://graph.instagram.com/v25.0/1/media?access_token=TOKEN&after=NEXT" },
    });
    const page = await liveAccountPosts({ sql: noSql, setting, http }, account("instagram"));
    expect(page.posts).toEqual([
      { platform_post_id: "111", caption: "A reel", published_at: "2026-11-20T10:00:00.000Z", live_url: "https://www.instagram.com/reel/a/", thumbnail_url: "https://cdn.example/t.jpg", format: "video" },
      { platform_post_id: "222", caption: null, published_at: "2026-11-19T10:00:00.000Z", live_url: "https://www.instagram.com/p/b/", thumbnail_url: "https://cdn.example/c.jpg", format: "carousel" },
    ]);
    expect(decodeCursor(page.next_cursor)).toEqual([["after", "NEXT"]]);
    const url = called(http);
    expect(url.origin + url.pathname).toBe("https://graph.instagram.com/v25.0/me/media");
    expect(url.searchParams.get("limit")).toBe(String(PAGE_SIZE));
    expect(url.searchParams.get("access_token")).toBe("TOKEN");
  });

  it("reads a Facebook Page's posts by its Page id and pages on with a cursor", async () => {
    const http = reply({ data: [{ id: "1234_9", message: "Hello", created_time: "2026-11-01T00:00:00+0000", permalink_url: "https://www.facebook.com/1234/posts/9", full_picture: "https://cdn.example/p.jpg", attachments: { data: [{ media_type: "photo" }] } }] });
    const page = await liveAccountPosts({ sql: noSql, setting, http }, account("facebook"), encodeCursor("https://x.example/?until=170&__paging_token=enc"));
    expect(page.posts[0]).toMatchObject({ platform_post_id: "1234_9", caption: "Hello", format: "photo", thumbnail_url: "https://cdn.example/p.jpg" });
    expect(page.next_cursor).toBeNull();
    const url = called(http);
    expect(url.pathname).toBe("/v25.0/1234/published_posts");
    expect(url.searchParams.get("until")).toBe("170");
    expect(url.searchParams.get("__paging_token")).toBe("enc");
  });

  it("leaves out Threads reposts, which can't carry an automation", async () => {
    const http = reply({ data: [{ id: "31", media_type: "REPOST_FACADE", timestamp: "2026-11-02T00:00:00+0000" }, { id: "32", text: "Mine", media_type: "TEXT_POST", permalink: "https://www.threads.net/@a/post/x", timestamp: "2026-11-01T00:00:00+0000" }] });
    const page = await liveAccountPosts({ sql: noSql, setting, http }, account("threads"));
    expect(page.posts.map((p) => [p.platform_post_id, p.format])).toEqual([["32", "text"]]);
  });

  it("lists a YouTube channel's videos from its uploads, with the access in a header", async () => {
    const urls: URL[] = [];
    const http = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      urls.push(url);
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer TOKEN");
      if (url.pathname.endsWith("/channels")) return new Response(JSON.stringify({ items: [{ id: "UCown", contentDetails: { relatedPlaylists: { uploads: "UUown" } } }] }));
      return new Response(JSON.stringify({
        items: [
          { snippet: { title: "How to post", publishedAt: "2026-12-01T10:00:00Z", thumbnails: { medium: { url: "https://i.ytimg.com/vi/a-b_c1/mqdefault.jpg" } } }, contentDetails: { videoId: "a-b_c1", videoPublishedAt: "2026-12-01T09:00:00Z" } },
          { snippet: { title: "No id" }, contentDetails: {} },
        ],
        nextPageToken: "PAGE2",
      }));
    }) as unknown as typeof fetch;
    const page = await liveAccountPosts({ sql: noSql, setting, http }, account("youtube"), encodeCursor("https://x.example/?after=PAGE1"));
    expect(page.posts).toEqual([
      { platform_post_id: "a-b_c1", caption: "How to post", published_at: "2026-12-01T09:00:00.000Z", live_url: "https://www.youtube.com/watch?v=a-b_c1", thumbnail_url: "https://i.ytimg.com/vi/a-b_c1/mqdefault.jpg", format: "video" },
    ]);
    expect(decodeCursor(page.next_cursor)).toEqual([["after", "PAGE2"]]);
    expect(urls[1].pathname).toBe("/youtube/v3/playlistItems");
    expect(urls[1].searchParams.get("playlistId")).toBe("UUown");
    expect(urls[1].searchParams.get("pageToken")).toBe("PAGE1");
    expect(urls.every((u) => !u.search.includes("TOKEN"))).toBe(true);
  });

  it("throws when the platform refuses, so the caller can fall back", async () => {
    await expect(liveAccountPosts({ sql: noSql, setting, http: reply({ error: { message: "expired" } }, 400) }, account("instagram"))).rejects.toThrow();
    await expect(liveAccountPosts({ sql: noSql, setting, http: reply({}) }, account("linkedin"))).rejects.toThrow();
  });
});

describe("postOnAccount", () => {
  it("tells a Facebook post by its Page id without asking Facebook", async () => {
    const http = reply({});
    expect(await postOnAccount({ sql: noSql, setting, http }, account("facebook"), "1234_9")).toBe(true);
    expect(await postOnAccount({ sql: noSql, setting, http }, account("facebook"), "9999_9")).toBe(false);
    expect(http).not.toHaveBeenCalled();
  });

  it("tells a YouTube video by the channel it names", async () => {
    const http = (owner: string | null, status = 200) => vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/channels")) return new Response(JSON.stringify({ items: [{ id: "UCown", contentDetails: { relatedPlaylists: { uploads: "UUown" } } }] }));
      return new Response(JSON.stringify(status === 200 ? { items: owner ? [{ snippet: { channelId: owner } }] : [] } : { error: { message: "down" } }), { status });
    }) as unknown as typeof fetch;
    expect(await postOnAccount({ sql: noSql, setting, http: http("UCown") }, account("youtube"), "a-b_c1")).toBe(true);
    expect(await postOnAccount({ sql: noSql, setting, http: http("UCsomeone") }, account("youtube"), "a-b_c1")).toBe(false);
    expect(await postOnAccount({ sql: noSql, setting, http: http(null) }, account("youtube"), "gone")).toBe(false);
    expect(await postOnAccount({ sql: noSql, setting, http: http(null, 500) }, account("youtube"), "a-b_c1")).toBeNull();
  });

  it("says no only when the platform clearly says the post isn't there", async () => {
    expect(await postOnAccount({ sql: noSql, setting, http: reply({ id: "111" }) }, account("instagram"), "111")).toBe(true);
    expect(await postOnAccount({ sql: noSql, setting, http: reply({ error: { code: 100 } }, 400) }, account("instagram"), "999")).toBe(false);
    expect(await postOnAccount({ sql: noSql, setting, http: reply({ error: { code: 190 } }, 400) }, account("threads"), "999")).toBeNull();
    const down = vi.fn(async () => { throw new Error("timeout"); }) as unknown as typeof fetch;
    expect(await postOnAccount({ sql: noSql, setting, http: down }, account("instagram"), "999")).toBeNull();
  });
});

describe("automationPosts", () => {
  const caller: Caller = { userId: "u", displayName: "Owner", entryPoint: "ui" };
  const inbox = { all: true, workspaces: [] };
  let queries: string[];
  const sql = (destinations: unknown[], saved: unknown[] = []) =>
    (async (text: string) => {
      queries.push(text);
      if (text.includes("FROM public.connected_accounts")) return [{ id: ACCOUNT, platform: "instagram", health: "connected", display_name: "Still Meditation", external_account_id: "1234" }];
      if (text.includes("platform_request_id = ANY")) return destinations;
      return saved;
    }) as unknown as Sql;
  beforeEach(() => {
    queries = [];
  });

  it("returns the platform's own list, marking which posts went out through Post Social", async () => {
    const http = reply({ data: [{ id: "111", media_type: "IMAGE", media_url: "https://cdn.example/1.jpg", timestamp: "2026-11-20T10:00:00+0000" }, { id: "222", media_type: "IMAGE", timestamp: "2026-11-19T10:00:00+0000" }] });
    const result = await automationPosts({ sql: sql([{ platform_request_id: "222", post_id: "post-2" }]), inbox, setting, http }, caller, { workspace_id: WORKSPACE, account_id: ACCOUNT });
    expect(result.source).toBe("live");
    expect(result.posts.map((p) => [p.platform_post_id, p.post_id, p.outside])).toEqual([["111", null, true], ["222", "post-2", false]]);
  });

  it("falls back to the posts on file when the platform can't be read, or there are no secrets here", async () => {
    const saved = [{ platform_post_id: "5", post_id: null, outside: true }];
    const failing = await automationPosts({ sql: sql([], saved), inbox, setting, http: reply({ error: {} }, 500) }, caller, { workspace_id: WORKSPACE, account_id: ACCOUNT });
    expect(failing).toMatchObject({ source: "saved", posts: saved, next_cursor: null });
    const noSecrets = await automationPosts({ sql: sql([], saved), inbox }, caller, { workspace_id: WORKSPACE, account_id: ACCOUNT });
    expect(noSecrets.source).toBe("saved");
    const pastTheEnd = await automationPosts({ sql: sql([], saved), inbox }, caller, { workspace_id: WORKSPACE, account_id: ACCOUNT, cursor: "abc" });
    expect(pastTheEnd.posts).toEqual([]);
  });
});

describe("YouTube automations", () => {
  const caller: Caller = { userId: "u", displayName: "Owner", entryPoint: "ui" };
  const inbox = { all: true, workspaces: [] };
  const manage = "https://www.googleapis.com/auth/youtube.force-ssl";
  function sql(scopes: string[]) {
    const inserts: unknown[][] = [];
    const run = (async (text: string, params: unknown[] = []) => {
      if (text.includes("FROM public.connected_accounts")) return [{ id: ACCOUNT, platform: "youtube", health: "connected", display_name: "YouTube channel", external_account_id: "workspace:w", scopes }];
      if (text.includes("count(*)")) return [{ count: 0 }];
      if (text.includes("INSERT INTO public.comment_automations")) {
        inserts.push(params);
        return [{ id: "auto-1" }];
      }
      return [];
    }) as unknown as Sql;
    return { run, inserts };
  }
  const input = { workspace_id: WORKSPACE, account_id: ACCOUNT, name: "Free guide", keywords: ["guide"], platform_post_id: "a-b_c1" };

  it("needs the channel to have allowed managing comments", async () => {
    await expect(createAutomation({ sql: sql(["https://www.googleapis.com/auth/youtube.upload"]).run, inbox }, caller, { ...input, comment_reply: "Here it is" })).rejects.toThrow("Reconnect YouTube");
  });

  it("answers with the public reply only, on a video whose id holds a hyphen", async () => {
    const db = sql([manage]);
    await expect(createAutomation({ sql: db.run, inbox }, caller, input)).rejects.toThrow("YouTube has no DMs for apps, so a YouTube automation needs the public reply.");
    await createAutomation({ sql: db.run, inbox }, caller, { ...input, comment_reply: "Here it is", dm_message: "ignored", dm_buttons: [{ label: "Go", url: "https://example.com" }] });
    // workspace, account, name, video, our post, keywords, match, excluded, DM, DM variations, buttons, reply
    expect(db.inserts[0].slice(3, 12)).toEqual(["a-b_c1", null, ["guide"], "word", [], "", [], "[]", "Here it is"]);
  });
});
