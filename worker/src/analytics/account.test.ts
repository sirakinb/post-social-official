import { describe, expect, it } from "vitest";
import type { Sql } from "../../../backend/lib/access";
import { ACCOUNT_READERS, purgeYouTubeStats, runAccountSweep, type AccountRead, type ReadContext } from "./account";

const NOW = Date.UTC(2026, 10, 21, 12, 0, 0); // Nov 21, 2026 12:00 UTC
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

// A fake platform: answers by the first route whose pattern matches the URL; unmatched URLs
// fail like a permission the account hasn't granted (HTTP 400).
function fakeHttp(routes: Array<[RegExp, unknown, number?]>) {
  const calls: string[] = [];
  const http = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const route = routes.find(([pattern]) => pattern.test(url));
    if (!route) return new Response(JSON.stringify({ error: { message: "(#10) Application does not have permission", code: 10 } }), { status: 400 });
    return new Response(JSON.stringify(route[1]), { status: route[2] ?? 200 });
  }) as typeof fetch;
  return { http, calls };
}
const ctx = (http: typeof fetch, externalId = "acct", withAudience = false): ReadContext => ({ externalId, token: async () => "tok", http, now: NOW, withAudience });

describe("reading a whole Instagram account", () => {
  it("brings every recent post with its numbers, the account's day and its audience", async () => {
    const { http, calls } = fakeHttp([
      [/\/me\/media\?/, { data: [
        { id: "m1", caption: "Launch day", media_type: "VIDEO", media_product_type: "REELS", permalink: "https://instagram.com/p/m1", timestamp: ago(2), like_count: 40, comments_count: 5 },
        { id: "m2", caption: "Old carousel", media_type: "CAROUSEL_ALBUM", permalink: "https://instagram.com/p/m2", timestamp: ago(60), like_count: 9, comments_count: 1 },
        { id: "m3", caption: "Too old", media_type: "IMAGE", timestamp: ago(120) },
      ] }],
      [/\/m1\/insights/, { data: [{ name: "views", values: [{ value: 1200 }] }, { name: "reach", values: [{ value: 900 }] }, { name: "shares", values: [{ value: 7 }] }, { name: "saved", values: [{ value: 3 }] }] }],
      [/\/me\?fields=followers_count/, { followers_count: 5100 }],
      [/metric=reach,views,profile_views/, { data: [{ name: "reach", total_value: { value: 800 } }, { name: "views", total_value: { value: 2500 } }, { name: "profile_views", total_value: { value: 41 } }, { name: "total_interactions", total_value: { value: 120 } }, { name: "accounts_engaged", total_value: { value: 60 } }] }],
      [/breakdown=country/, { data: [{ total_value: { breakdowns: [{ results: [{ dimension_values: ["US"], value: 300 }, { dimension_values: ["NG"], value: 120 }] }] } }] }],
      [/breakdown=gender/, { data: [{ total_value: { breakdowns: [{ results: [{ dimension_values: ["F"], value: 200 }, { dimension_values: ["M"], value: 180 }] }] } }] }],
    ]);
    const read = await ACCOUNT_READERS.instagram!(ctx(http, "ig1", true));
    expect(read.posts.map((p) => [p.platformPostId, p.format, p.likes, p.views, p.reach, p.shares, p.saves])).toEqual([
      ["m1", "video", 40, 1200, 900, 7, 3],
      // Older than 30 days: no insights of its own on most reads (see the next test).
      ["m2", "carousel", 9, undefined, undefined, undefined, undefined],
    ]);
    expect(calls.filter((c) => c.includes("/insights?metric=views")).length).toBeGreaterThan(0);
    expect(read.followers).toBe(5100);
    expect(read.insights).toEqual({ day: "2026-11-20", reach: 800, views: 2500, profileViews: 41, interactions: 120, engaged: 60 });
    expect(read.audience).toEqual({ country: [{ label: "US", value: 300 }, { label: "NG", value: 120 }], gender: [{ label: "F", value: 200 }, { label: "M", value: 180 }] });
  });

  describe("posts older than 30 days", () => {
    const media = { data: [{ id: "old1", caption: "Old", media_type: "IMAGE", timestamp: ago(60), like_count: 9, comments_count: 1 }] };
    const routes: Array<[RegExp, unknown]> = [[/\/me\/media\?/, media], [/\/old1\/insights/, { data: [{ name: "views", values: [{ value: 700 }] }] }]];
    const asked = async (over: Partial<ReadContext>) => {
      const { http, calls } = fakeHttp(routes);
      const read = await ACCOUNT_READERS.instagram!({ ...ctx(http, "ig1"), ...over });
      return { views: read.posts[0].views, asked: calls.some((c) => c.includes("/old1/insights")) };
    };

    it("get their views the first time the account is read, and whenever they were stored without", async () => {
      // Twelve hours on, so the weekly turn below isn't what asked.
      const off = (await Promise.all([0, 1].map((k) => asked({ now: NOW + k * 12 * 3600_000 })))).findIndex((r) => !r.asked);
      const now = NOW + off * 12 * 3600_000;
      expect(await asked({ now })).toEqual({ views: undefined, asked: false });
      expect(await asked({ now, firstRead: true })).toEqual({ views: 700, asked: true });
      expect(await asked({ now, unmeasured: new Set(["old1"]) })).toEqual({ views: 700, asked: true });
      expect(await asked({ now, unmeasured: new Set(["other"]) })).toEqual({ views: undefined, asked: false });
    });

    it("are read again once a week, so their numbers keep moving", async () => {
      const reads = await Promise.all(Array.from({ length: 14 }, (_, k) => asked({ now: NOW + k * 12 * 3600_000 })));
      expect(reads.filter((r) => r.asked)).toHaveLength(1);
    });

    it("stop being asked for on an account that refuses every insights call", async () => {
      const many = { data: Array.from({ length: 12 }, (_, k) => ({ id: `n${k}`, media_type: "IMAGE", timestamp: ago(1), like_count: 1, comments_count: 0 })) };
      const { http, calls } = fakeHttp([[/\/me\/media\?/, many]]);
      await ACCOUNT_READERS.instagram!(ctx(http, "ig1"));
      expect(calls.filter((c) => c.includes("/insights?metric=views"))).toHaveLength(5);
    });
  });

  describe("watch time", () => {
    const media = { data: [
      { id: "r1", caption: "Posted in the Instagram app", media_type: "VIDEO", media_product_type: "REELS", timestamp: ago(2), like_count: 40, comments_count: 5 },
      { id: "p1", caption: "A photo", media_type: "IMAGE", media_product_type: "FEED", timestamp: ago(3), like_count: 4, comments_count: 0 },
    ] };
    const basics = { data: [{ name: "views", values: [{ value: 1200 }] }, { name: "reach", values: [{ value: 900 }] }] };

    it("reads how long every Reel on the account was watched, turning Instagram's milliseconds into minutes and seconds", async () => {
      const { http, calls } = fakeHttp([
        [/\/me\/media\?/, media],
        [/\/r1\/insights\?metric=ig_reels_avg_watch_time,ig_reels_video_view_total_time/, { data: [{ name: "ig_reels_avg_watch_time", values: [{ value: 8_460 }] }, { name: "ig_reels_video_view_total_time", values: [{ value: 7_614_000 }] }] }],
        [/\/(r1|p1)\/insights\?metric=views/, basics],
      ]);
      const read = await ACCOUNT_READERS.instagram!(ctx(http, "ig1"));
      expect(read.posts.map((p) => [p.platformPostId, p.views, p.watchMinutes, p.avgViewSeconds])).toEqual([
        ["r1", 1200, 126.9, 8.5],
        ["p1", 1200, undefined, undefined],
      ]);
      // A photo has no watch time, so it isn't asked for.
      expect(calls.filter((c) => c.includes("ig_reels_avg_watch_time"))).toHaveLength(1);
      expect(calls.some((c) => c.includes("/p1/insights?metric=ig_reels"))).toBe(false);
    });

    it("keeps a Reel's views and reach when Instagram won't give its watch time", async () => {
      const { http } = fakeHttp([[/\/me\/media\?/, media], [/\/(r1|p1)\/insights\?metric=views/, basics]]); // the watch-time call is refused
      const read = await ACCOUNT_READERS.instagram!(ctx(http, "ig1"));
      expect(read.posts[0]).toMatchObject({ platformPostId: "r1", views: 1200, reach: 900 });
      expect(read.posts[0].watchMinutes).toBeUndefined();
      expect(read.posts[0].avgViewSeconds).toBeUndefined();
    });
  });

  it("still brings posts when the account hasn't granted the insights permission", async () => {
    const { http } = fakeHttp([
      [/\/me\/media\?/, { data: [{ id: "m1", media_type: "IMAGE", timestamp: ago(1), like_count: 3, comments_count: 0 }] }],
      [/\/me\?fields=followers_count/, { followers_count: 10 }],
    ]);
    const read = await ACCOUNT_READERS.instagram!(ctx(http));
    expect(read.posts).toHaveLength(1);
    expect(read.posts[0]).toMatchObject({ likes: 3, comments: 0 });
    expect(read.posts[0].views).toBeUndefined();
    expect(read.insights).toBeNull();
    expect(read.audience).toBeNull();
  });

  it("stops the whole read when the login has expired", async () => {
    const { http } = fakeHttp([[/\/me\/media\?/, { error: { message: "Session has expired", code: 190 } }, 400]]);
    await expect(ACCOUNT_READERS.instagram!(ctx(http))).rejects.toMatchObject({ expired: true });
  });
});

describe("reading a whole Facebook Page", () => {
  it("reads the Page's posts, tries Meta's new metric names then the old ones, and its day", async () => {
    const { http } = fakeHttp([
      [/published_posts/, { data: [
        { id: "pg_1", message: "Hello", created_time: ago(1), permalink_url: "https://facebook.com/pg_1", attachments: { data: [{ media_type: "photo" }] }, reactions: { summary: { total_count: 12 } }, comments: { summary: { total_count: 2 } } },
        { id: "pg_2", created_time: ago(3), attachments: { data: [{ media_type: "video_inline" }] }, reactions: { summary: { total_count: 4 } }, comments: { summary: { total_count: 0 } }, shares: { count: 1 } },
      ] }],
      // New names only on pg_1; pg_2 answers to the old ones.
      [/pg_1\/insights\?metric=post_media_view/, { data: [{ name: "post_media_view", values: [{ value: 300 }] }] }],
      [/pg_1\/insights\?metric=post_total_media_view_unique/, { data: [{ name: "post_total_media_view_unique", values: [{ value: 200 }] }] }],
      [/pg_2\/insights\?metric=post_impressions&/, { data: [{ name: "post_impressions", values: [{ value: 80 }] }] }],
      [/pg_2\/insights\?metric=post_impressions_unique/, { data: [{ name: "post_impressions_unique", values: [{ value: 60 }] }] }],
      [/page1\?fields=followers_count/, { followers_count: 900 }],
      [/page1\/insights\?metric=page_media_view&/, { data: [{ name: "page_media_view", values: [{ value: 1500 }] }] }],
      [/page1\/insights\?metric=page_post_engagements&/, { data: [{ name: "page_post_engagements", values: [{ value: 70 }] }] }],
    ]);
    const read = await ACCOUNT_READERS.facebook!(ctx(http, "page1"));
    expect(read.posts.map((p) => [p.platformPostId, p.format, p.likes, p.comments, p.shares, p.views, p.reach])).toEqual([
      ["pg_1", "photo", 12, 2, 0, 300, 200],
      ["pg_2", "video", 4, 0, 1, 80, 60],
    ]);
    expect(read.followers).toBe(900);
    expect(read.insights).toEqual({ day: "2026-11-20", views: 1500, reach: undefined, interactions: 70, profileViews: undefined });
    expect(read.audience).toBeNull();
  });
});

describe("reading a whole Facebook Page: reach", () => {
  it("leaves a reach of 0 empty on a post that was seen (Facebook has no reach for Reels), and keeps a real number", async () => {
    const post = (id: string, more: Record<string, unknown>) => ({ id, created_time: ago(2), reactions: { summary: { total_count: 1 } }, comments: { summary: { total_count: 0 } }, ...more });
    const seen = (id: string, views: number): [RegExp, unknown] => [new RegExp(`${id}/insights\\?metric=post_media_view`), { data: [{ name: "post_media_view", values: [{ value: views }] }] }];
    const reach = (id: string, name: string, value: number): [RegExp, unknown] => [new RegExp(`${id}/insights\\?metric=${name}&period=lifetime`), { data: [{ name, period: "lifetime", values: [{ value }] }] }];
    const { http, calls } = fakeHttp([
      [/published_posts/, { data: [
        post("pg_reel", { permalink_url: "https://www.facebook.com/reel/900/", attachments: { data: [{ media_type: "video", target: { id: "900" } }] } }),
        post("pg_photo", { attachments: { data: [{ media_type: "photo" }] } }),
        post("pg_old_name", { attachments: { data: [{ media_type: "photo" }] } }),
        post("pg_real", { attachments: { data: [{ media_type: "photo" }] } }),
        post("pg_unseen", { attachments: { data: [{ media_type: "photo" }] } }),
      ] }],
      seen("pg_reel", 258), seen("pg_photo", 80), seen("pg_old_name", 40), seen("pg_real", 300), seen("pg_unseen", 0),
      reach("pg_reel", "post_total_media_view_unique", 0),
      reach("pg_photo", "post_total_media_view_unique", 0), reach("pg_photo", "post_impressions_unique", 0),
      reach("pg_old_name", "post_total_media_view_unique", 0), reach("pg_old_name", "post_impressions_unique", 31),
      reach("pg_real", "post_total_media_view_unique", 200),
      reach("pg_unseen", "post_total_media_view_unique", 0),
    ]);
    const read = await ACCOUNT_READERS.facebook!(ctx(http, "page1"));
    expect(read.posts.map((p) => [p.platformPostId, p.views, p.reach])).toEqual([
      ["pg_reel", 258, undefined],
      ["pg_photo", 80, undefined],
      ["pg_old_name", 40, 31],
      ["pg_real", 300, 200],
      ["pg_unseen", 0, 0],
    ]);
    // A real number ends the search: the old name isn't asked.
    expect(calls.some((c) => c.includes("pg_real/insights?metric=post_impressions_unique"))).toBe(false);
  });
});

describe("reading a whole Facebook Page: which posts are ours", () => {
  it("names each post's video, Reel or photo, the id Post Social keeps for the videos and Reels it publishes", async () => {
    const post = (id: string, more: Record<string, unknown>) => ({ id, created_time: ago(2), reactions: { summary: { total_count: 1 } }, comments: { summary: { total_count: 0 } }, ...more });
    const { http } = fakeHttp([
      [/published_posts/, { data: [
        post("page1_10", { permalink_url: "https://www.facebook.com/reel/900/", attachments: { data: [{ media_type: "video", target: { id: "900" } }] } }),
        // No id on the attachment: a Reel's link carries it.
        post("page1_11", { permalink_url: "https://www.facebook.com/reel/901/", attachments: { data: [{ media_type: "video" }] } }),
        post("page1_12", { permalink_url: "https://www.facebook.com/page/videos/902/", attachments: { data: [{ media_type: "video", target: { id: 902 } }] } }),
        post("page1_13", { permalink_url: "https://www.facebook.com/photo/903", attachments: { data: [{ media_type: "photo", target: { id: "903" } }] } }),
        // A text post carries nothing, and one whose attachment is the post itself adds nothing.
        post("page1_14", { permalink_url: "https://www.facebook.com/page/posts/14" }),
        post("page1_15", { permalink_url: "https://www.facebook.com/page/posts/15", attachments: { data: [{ media_type: "link", target: { id: "page1_15" } }] } }),
      ] }],
    ]);
    const read = await ACCOUNT_READERS.facebook!(ctx(http, "page1"));
    expect(read.posts.map((p) => [p.platformPostId, p.mediaId])).toEqual([
      ["page1_10", "900"], ["page1_11", "901"], ["page1_12", "902"], ["page1_13", "903"], ["page1_14", undefined], ["page1_15", undefined],
    ]);
  });
});

describe("reading a whole Facebook Page: watch time", () => {
  const post = (id: string, more: Record<string, unknown>) => ({ id, created_time: ago(2), reactions: { summary: { total_count: 1 } }, comments: { summary: { total_count: 0 } }, ...more });
  const views = (id: string): [RegExp, unknown] => [new RegExp(`${id}/insights\\?metric=post_media_view`), { data: [{ name: "post_media_view", values: [{ value: 500 }] }] }];
  const ms = (total: string, average: string, totalMs: number, averageMs: number) => ({ data: [{ name: total, period: "lifetime", values: [{ value: totalMs }] }, { name: average, period: "lifetime", values: [{ value: averageMs }] }] });

  it("reads how long every Reel and video on the Page was watched, from the video itself, in minutes and seconds", async () => {
    const { http, calls } = fakeHttp([
      [/published_posts\?fields=[^&]*attachments\{media_type,target\}/, { data: [
        post("pg_reel", { permalink_url: "https://www.facebook.com/reel/900/", attachments: { data: [{ media_type: "video", target: { id: "900" } }] } }),
        post("pg_video", { permalink_url: "https://www.facebook.com/page/videos/901/", attachments: { data: [{ media_type: "video", target: { id: "901" } }] } }),
        post("pg_photo", { permalink_url: "https://www.facebook.com/photo/902", attachments: { data: [{ media_type: "photo", target: { id: "902" } }] } }),
      ] }],
      views("pg_reel"), views("pg_video"), views("pg_photo"),
      [/\/900\/video_insights\?metric=post_video_view_time,post_video_avg_time_watched/, ms("post_video_view_time", "post_video_avg_time_watched", 7_614_000, 8_460)],
      [/\/901\/video_insights\?metric=total_video_view_total_time,total_video_avg_time_watched/, ms("total_video_view_total_time", "total_video_avg_time_watched", 1_800_000, 20_000)],
    ]);
    const read = await ACCOUNT_READERS.facebook!(ctx(http, "page1"));
    expect(read.posts.map((p) => [p.platformPostId, p.format, p.views, p.watchMinutes, p.avgViewSeconds])).toEqual([
      ["pg_reel", "video", 500, 126.9, 8.5],
      ["pg_video", "video", 500, 30, 20],
      ["pg_photo", "photo", 500, undefined, undefined],
    ]);
    // One call each: a Reel is asked by the Reel names first, another video by the video names. A photo isn't asked.
    expect(calls.filter((c) => /video_insights|post_video_view_time/.test(c)).map((c) => c.replace(/^GET https:\/\/graph\.facebook\.com\/v25\.0\//, "").replace(/&access_token=.*/, ""))).toEqual([
      "900/video_insights?metric=post_video_view_time,post_video_avg_time_watched",
      "901/video_insights?metric=total_video_view_total_time,total_video_avg_time_watched",
    ]);
  });

  it("finds a Reel's video by the number in its link, tries the other names, then the post's own insights", async () => {
    const { http } = fakeHttp([
      [/published_posts/, { data: [
        // A Reel whose link doesn't say so: the video names come back empty, the Reel names answer.
        post("pg_a", { permalink_url: "https://www.facebook.com/page/posts/1", attachments: { data: [{ media_type: "video", target: { id: "910" } }] } }),
        // No video id on the attachment: a Reel's link carries it.
        post("pg_b", { permalink_url: "https://www.facebook.com/reel/911/", attachments: { data: [{ media_type: "video" }] } }),
        // No video id anywhere: only the post's own insights are left.
        post("pg_f", { permalink_url: "https://www.facebook.com/page/posts/2", attachments: { data: [{ media_type: "video" }] } }),
      ] }],
      views("pg_a"), views("pg_b"), views("pg_f"),
      [/\/911\/video_insights\?metric=post_video_view_time/, ms("post_video_view_time", "post_video_avg_time_watched", 240_000, 4_000)],
      [/\/910\/video_insights\?metric=total_video_view_total_time/, { data: [] }],
      [/\/910\/video_insights\?metric=post_video_view_time/, ms("post_video_view_time", "post_video_avg_time_watched", 600_000, 5_000)],
      [/pg_f\/insights\?metric=post_video_view_time,post_video_avg_time_watched&period=lifetime/, ms("post_video_view_time", "post_video_avg_time_watched", 120_000, 3_000)],
    ]);
    const read = await ACCOUNT_READERS.facebook!(ctx(http, "page1"));
    expect(read.posts.map((p) => [p.platformPostId, p.watchMinutes, p.avgViewSeconds])).toEqual([["pg_a", 10, 5], ["pg_b", 4, 4], ["pg_f", 2, 3]]);
  });

  it("keeps a video's views when Facebook won't give its watch time or has none (a zero), and skips it when views can't be read", async () => {
    const { http, calls } = fakeHttp([
      [/published_posts/, { data: [
        post("pg_c", { permalink_url: "https://www.facebook.com/reel/920/", attachments: { data: [{ media_type: "video", target: { id: "920" } }] } }),
        post("pg_d", { permalink_url: "https://www.facebook.com/reel/921/", attachments: { data: [{ media_type: "video", target: { id: "921" } }] } }),
        post("pg_e", { permalink_url: "https://www.facebook.com/reel/922/", attachments: { data: [{ media_type: "video", target: { id: "922" } }] } }),
      ] }],
      views("pg_c"), views("pg_d"), // pg_e: no insights at all
      [/\/921\/video_insights\?metric=post_video_view_time/, ms("post_video_view_time", "post_video_avg_time_watched", 0, 0)],
    ]);
    const read = await ACCOUNT_READERS.facebook!(ctx(http, "page1"));
    expect(read.posts.map((p) => [p.platformPostId, p.views, p.watchMinutes, p.avgViewSeconds])).toEqual([
      ["pg_c", 500, undefined, undefined],
      ["pg_d", 500, undefined, undefined],
      ["pg_e", undefined, undefined, undefined],
    ]);
    expect(calls.some((c) => c.includes("/922/video_insights") || c.includes("pg_e/insights?metric=post_video_view_time"))).toBe(false);
  });
});

describe("reading a whole Threads account", () => {
  it("skips reposts, reads recent posts' insights, the account's day and followers", async () => {
    const { http } = fakeHttp([
      [/\/me\/threads\?/, { data: [
        { id: "t1", text: "Thought", media_type: "TEXT_POST", permalink: "https://threads.net/t1", timestamp: ago(1) },
        { id: "t2", media_type: "REPOST_FACADE", timestamp: ago(1) },
      ] }],
      [/t1\/insights/, { data: [{ name: "views", values: [{ value: 400 }] }, { name: "likes", values: [{ value: 20 }] }, { name: "replies", values: [{ value: 4 }] }, { name: "reposts", values: [{ value: 2 }] }, { name: "quotes", values: [{ value: 1 }] }, { name: "shares", values: [{ value: 0 }] }] }],
      [/threads_insights\?metric=followers_count/, { data: [{ name: "followers_count", total_value: { value: 250 } }] }],
      [/threads_insights\?metric=views,likes/, { data: [{ name: "views", values: [{ value: 100 }, { value: 50 }] }, { name: "likes", total_value: { value: 9 } }, { name: "replies", total_value: { value: 3 } }] }],
    ]);
    const read = await ACCOUNT_READERS.threads!(ctx(http));
    expect(read.posts).toEqual([{ platformPostId: "t1", publishedAt: ago(1), caption: "Thought", permalink: "https://threads.net/t1", format: "text", views: 400, likes: 20, comments: 4, reposts: 2, quotes: 1, shares: 0 }]);
    expect(read.followers).toBe(250);
    expect(read.insights).toEqual({ day: "2026-11-20", views: 150, interactions: 12 });
  });
});

describe("reading every TikTok video", () => {
  it("pages through video.list until 90 days back", async () => {
    let page = 0;
    const http = (async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toContain("/v2/video/list/");
      expect(JSON.parse(String(init?.body)).max_count).toBe(20);
      page++;
      const body = page === 1
        ? { data: { videos: [{ id: "v1", video_description: "Clip", create_time: Math.floor(Date.parse(ago(5)) / 1000), share_url: "https://tiktok.com/v1", view_count: 1000, like_count: 50, comment_count: 4, share_count: 2 }], has_more: true, cursor: 123 }, error: { code: "ok" } }
        : { data: { videos: [{ id: "v0", create_time: Math.floor(Date.parse(ago(100)) / 1000) }], has_more: true, cursor: 99 }, error: { code: "ok" } };
      return new Response(JSON.stringify(body));
    }) as typeof fetch;
    const read = await ACCOUNT_READERS.tiktok!(ctx(http));
    expect(read.posts).toEqual([{ platformPostId: "v1", publishedAt: ago(5), caption: "Clip", permalink: "https://tiktok.com/v1", format: "video", views: 1000, likes: 50, comments: 4, shares: 2 }]);
    expect(page).toBe(2);
    expect(read.followers).toBeNull();
  });

  it("treats TikTok's 401 for a permission the account never granted as missing permission, not an expired login", async () => {
    const http = (async () => new Response(JSON.stringify({ data: {}, error: { code: "scope_not_authorized", message: "The user did not authorize the scope required for completing this request." } }), { status: 401 })) as unknown as typeof fetch;
    expect((await ACCOUNT_READERS.tiktok!(ctx(http))).posts).toEqual([]);
    const expired = (async () => new Response(JSON.stringify({ data: {}, error: { code: "access_token_invalid", message: "expired" } }), { status: 401 })) as unknown as typeof fetch;
    // A login that really expired still stops the read (and waits for a reconnect).
    await expect(ACCOUNT_READERS.tiktok!(ctx(expired))).rejects.toMatchObject({ expired: true });
  });

  it("says the account can't be read when it hasn't allowed video.list, instead of passing as read with no posts", async () => {
    const { http } = fakeHttp([]);
    expect(await ACCOUNT_READERS.tiktok!(ctx(http))).toEqual({ posts: [], cannotRead: expect.stringMatching(/hasn't been allowed to read this account's videos/) });
  });

  it("fails the whole read when TikTok doesn't answer, so a partial list is never taken for all of it", async () => {
    const down = fakeHttp([[/video\/list/, { error: { code: "internal_error", message: "try later" } }, 500]]);
    await expect(ACCOUNT_READERS.tiktok!(ctx(down.http))).rejects.toThrow("try later");
    let page = 0;
    const half = (async () => (page++ === 0
      ? new Response(JSON.stringify({ data: { videos: [{ id: "1", create_time: Math.floor((NOW - 86_400_000) / 1000) }], has_more: true, cursor: 5 }, error: { code: "ok" } }))
      : new Response("{}", { status: 503 }))) as typeof fetch;
    await expect(ACCOUNT_READERS.tiktok!(ctx(half))).rejects.toThrow("HTTP 503");
  });
});

describe("reading a whole Bluesky account", () => {
  it("reads the author feed, leaving out reposts of other people's posts", async () => {
    const { http } = fakeHttp([
      [/getAuthorFeed\?actor=did%3Aplc%3Aabc/, { feed: [
        { post: { uri: "at://did:plc:abc/app.bsky.feed.post/3k1", record: { text: "Hi sky", createdAt: ago(2) }, likeCount: 8, replyCount: 1, repostCount: 2, quoteCount: 0, embed: { $type: "app.bsky.embed.images#view", images: [{}] } } },
        { reason: { $type: "app.bsky.feed.defs#reasonRepost" }, post: { uri: "at://did:plc:other/app.bsky.feed.post/9", record: { createdAt: ago(1) } } },
      ] }],
    ]);
    const read = await ACCOUNT_READERS.bluesky!(ctx(http, "did:plc:abc"));
    expect(read.posts).toEqual([{ platformPostId: "at://did:plc:abc/app.bsky.feed.post/3k1", publishedAt: ago(2), caption: "Hi sky", permalink: "https://bsky.app/profile/did%3Aplc%3Aabc/post/3k1", format: "photo", likes: 8, comments: 1, reposts: 2, quotes: 0, saves: undefined }]);
  });
});

describe("captions kept from a platform", () => {
  it("are cut by whole characters, so no half emoji or NUL reaches the database", async () => {
    const long = `${"a".repeat(199)}\u{1F600}tail`;
    const { http } = fakeHttp([[/getAuthorFeed/, { feed: [
      { post: { uri: "at://did:plc:abc/app.bsky.feed.post/1", record: { text: long, createdAt: ago(1) } } },
      { post: { uri: "at://did:plc:abc/app.bsky.feed.post/2", record: { text: "nul\u0000 here", createdAt: ago(2) } } },
    ] }]]);
    const read = await ACCOUNT_READERS.bluesky!(ctx(http, "did:plc:abc"));
    expect(read.posts[0].caption).toBe(`${"a".repeat(199)}\u{1F600}`);
    expect(read.posts[1].caption).toBe("nul here");
    // What Postgres refuses inside JSON: a surrogate without its pair.
    expect(JSON.stringify(read.posts)).not.toMatch(/\\ud83d(?!\\ud)/i);
  });
});

describe("reading a whole X account", () => {
  const tweet = (id: string, days: number, over: Record<string, unknown> = {}) => ({ id, text: `Post ${id}`, created_at: ago(days), public_metrics: { impression_count: 900, like_count: 12, reply_count: 3, retweet_count: 2, quote_count: 1, bookmark_count: 4 }, ...over });

  it("the first time, brings the last 90 days without replies or reposts, each with its numbers and kind", async () => {
    const { http, calls } = fakeHttp([[/\/users\/42\/tweets\?/, {
      data: [tweet("300", 1, { attachments: { media_keys: ["m1"] } }), tweet("200", 5, { attachments: { media_keys: ["m2", "m3"] } }), tweet("100", 40)],
      includes: { media: [{ media_key: "m1", type: "video" }, { media_key: "m2", type: "photo" }, { media_key: "m3", type: "photo" }] },
    }]]);
    const read = await ACCOUNT_READERS.x!({ ...ctx(http, "42"), firstRead: true, newestId: "250", known: [], budget: 400 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("max_results=100&exclude=retweets,replies&start_time=");
    expect(calls[0]).not.toContain("since_id");
    expect(read.posts.map((p) => [p.platformPostId, p.format])).toEqual([["300", "video"], ["200", "carousel"], ["100", "text"]]);
    expect(read.posts[0]).toMatchObject({ publishedAt: ago(1), caption: "Post 300", permalink: "https://x.com/i/web/status/300", views: 900, likes: 12, comments: 3, reposts: 2, quotes: 1, saves: 4 });
    // X charges for each post it returned.
    expect(read.reads).toBe(3);
    expect(read.followers).toBeNull();
  });

  it("afterwards asks only for newer posts, and reads a stored post again once it has passed a refresh day", async () => {
    const { http, calls } = fakeHttp([
      [/\/users\/42\/tweets\?/, { data: [tweet("900", 0)] }],
      [/\/tweets\?ids=/, { data: [tweet("500", 2)], errors: [{ resource_type: "tweet", resource_id: "400", title: "Not Found Error" }] }],
    ]);
    const known = [
      { id: "500", publishedAt: ago(2), fetchedAt: ago(1.5) }, // a day old since: due
      { id: "400", publishedAt: ago(8), fetchedAt: ago(6) }, // passed day 7 since: due, but X no longer has it
      { id: "300", publishedAt: ago(5), fetchedAt: ago(3) }, // read after day 1, day 7 not reached: not due
      { id: "200", publishedAt: ago(45), fetchedAt: ago(10) }, // read after day 30: done
    ];
    const read = await ACCOUNT_READERS.x!({ ...ctx(http, "42"), firstRead: false, newestId: "800", known, budget: 400 });
    expect(calls[0]).toContain("since_id=800");
    expect(calls[0]).not.toContain("start_time");
    expect(calls[1]).toContain("/tweets?ids=500,400&");
    expect(read.posts.map((p) => p.platformPostId)).toEqual(["900", "500"]);
    expect(read.gone).toEqual(["400"]);
    expect(read.reads).toBe(2); // the post that is gone was not returned, so not charged
  });

  it("stays inside the reads the account has left", async () => {
    const page = { data: [tweet("900", 0), tweet("901", 0), tweet("902", 0)] };
    const known = [{ id: "500", publishedAt: ago(2), fetchedAt: ago(1.5) }, { id: "501", publishedAt: ago(3), fetchedAt: ago(2.5) }];
    const some = fakeHttp([[/\/users\/42\/tweets\?/, page], [/\/tweets\?ids=/, { data: [tweet("500", 2)] }]]);
    const read = await ACCOUNT_READERS.x!({ ...ctx(some.http, "42"), newestId: "800", known, budget: 4 });
    // X's smallest page is 5; three came back, which leaves one read for the newest post due.
    expect(some.calls[0]).toContain("max_results=5&");
    expect(some.calls[1]).toContain("/tweets?ids=500&");
    expect(read.reads).toBe(4);
    const none = fakeHttp([]);
    expect(await ACCOUNT_READERS.x!({ ...ctx(none.http, "42"), newestId: "800", known, budget: 0 })).toMatchObject({ posts: [], reads: 0 });
    expect(none.calls).toHaveLength(0);
  });

  it("stops the whole read when the login has expired", async () => {
    const { http } = fakeHttp([[/\/users\/42\/tweets\?/, { title: "Unauthorized", status: 401 }, 401]]);
    await expect(ACCOUNT_READERS.x!({ ...ctx(http, "42"), firstRead: true, budget: 400 })).rejects.toMatchObject({ expired: true });
  });
});

describe("reading a whole YouTube channel", () => {
  const table = (names: string[], rows: unknown[][]) => ({ columnHeaders: names.map((name) => ({ name })), rows });
  const channel = { items: [{ id: "UCown", snippet: { title: "Aki Builds", customUrl: "@akibuilds" }, statistics: { subscriberCount: "1520", hiddenSubscriberCount: false }, contentDetails: { relatedPlaylists: { uploads: "UUown" } } }] };
  const uploads = { items: [
    { contentDetails: { videoId: "v-1", videoPublishedAt: ago(2) } },
    { contentDetails: { videoId: "v_2", videoPublishedAt: ago(40) } },
    { contentDetails: { videoId: "old", videoPublishedAt: ago(120) } },
  ], nextPageToken: "MORE" };
  const videos = { items: [
    { id: "v-1", snippet: { title: "Launch day", publishedAt: ago(2) }, statistics: { viewCount: "900", likeCount: "40", commentCount: "5" } },
    { id: "v_2", snippet: { title: "How to post", publishedAt: ago(40) }, statistics: { viewCount: "120", likeCount: "9" } },
  ] };

  it("brings every video with its numbers, the channel's days, subscribers, viewers and where views come from", async () => {
    const { http, calls } = fakeHttp([
      [/\/channels\?part=snippet,statistics,contentDetails&mine=true/, channel],
      [/\/playlistItems\?/, uploads],
      [/\/videos\?part=snippet,statistics&id=v-1,v_2$/, videos],
      [/dimensions=video/, table(["video", "views", "shares", "estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage"], [["v-1", 900, 12, 640, 43, 61.5], ["v_2", 120, 0, 0, 0, 0]])],
      [/dimensions=day/, table(["day", "views", "estimatedMinutesWatched", "likes", "comments", "shares", "subscribersGained", "subscribersLost"], [["2026-11-17", 300, 410, 20, 3, 4, 6, 1], ["2026-11-18", 250, 380, 11, 0, 2, 3, 0]])],
      [/dimensions=ageGroup/, table(["ageGroup", "viewerPercentage"], [["age25-34", 55.5], ["age18-24", 30], ["age65-", 14.5]])],
      [/dimensions=gender/, table(["gender", "viewerPercentage"], [["male", 60], ["female", 38], ["user_specified", 2]])],
      [/dimensions=country/, table(["country", "views"], [["US", 700], ["NG", 200], ["ZZ", 50]])],
      [/dimensions=insightTrafficSourceType/, table(["insightTrafficSourceType", "views"], [["SHORTS", 600], ["YT_SEARCH", 250], ["NEW_KIND", 10]])],
    ]);
    const read = await ACCOUNT_READERS.youtube!(ctx(http, "workspace:w1", true));
    expect(read.posts).toEqual([
      // Every video on the channel carries its watch time, however it was uploaded.
      { platformPostId: "v-1", publishedAt: ago(2), caption: "Launch day", permalink: "https://www.youtube.com/watch?v=v-1", format: "video", views: 900, likes: 40, comments: 5, shares: 12, watchMinutes: 640, avgViewSeconds: 43, avgViewPercent: 61.5 },
      { platformPostId: "v_2", publishedAt: ago(40), caption: "How to post", permalink: "https://www.youtube.com/watch?v=v_2", format: "video", views: 120, likes: 9, comments: undefined, shares: 0, watchMinutes: 0, avgViewSeconds: 0, avgViewPercent: 0 },
    ]);
    expect(calls.find((c) => c.includes("dimensions=video"))).toContain("metrics=views,shares,estimatedMinutesWatched,averageViewDuration,averageViewPercentage&dimensions=video");
    expect(read.insightDays).toEqual([
      { day: "2026-11-17", views: 300, interactions: 27, watchMinutes: 410, subscribersGained: 6, subscribersLost: 1 },
      { day: "2026-11-18", views: 250, interactions: 13, watchMinutes: 380, subscribersGained: 3, subscribersLost: 0 },
    ]);
    expect(read.followers).toBe(1520);
    expect(read.profile).toEqual({ handle: "akibuilds", displayName: "Aki Builds", id: "UCown" });
    expect(read.audience).toEqual({
      age: [{ label: "25-34", value: 55.5 }, { label: "18-24", value: 30 }, { label: "65+", value: 14.5 }],
      gender: [{ label: "M", value: 60 }, { label: "F", value: 38 }, { label: "U", value: 2 }],
      country: [{ label: "US", value: 700 }, { label: "NG", value: 200 }], // "ZZ" is a country YouTube couldn't tell
      traffic: [{ label: "Shorts feed", value: 600 }, { label: "YouTube search", value: 250 }, { label: "new kind", value: 10 }],
    });
    // The video older than 90 days ended the list: no second page of uploads was read.
    expect(calls.filter((c) => c.includes("/playlistItems?"))).toHaveLength(1);
    // Reports cover the 90-day window, in Pacific days.
    expect(calls.find((c) => c.includes("dimensions=day"))).toContain("startDate=2026-08-23&endDate=2026-11-21");
    expect(calls.every((c) => !c.includes("tok"))).toBe(true); // the access goes in a header
  });

  it("keeps the videos' own numbers when YouTube Analytics doesn't answer, and skips the audience until it is due", async () => {
    const { http, calls } = fakeHttp([[/\/channels\?/, { items: [{ ...channel.items[0], statistics: { hiddenSubscriberCount: true } }] }], [/\/playlistItems\?/, { items: uploads.items.slice(0, 1) }], [/\/videos\?/, { items: videos.items.slice(0, 1) }]]);
    const read = await ACCOUNT_READERS.youtube!(ctx(http));
    expect(read.posts.map((p) => [p.platformPostId, p.views, p.shares])).toEqual([["v-1", 900, undefined]]);
    expect(read.insightDays).toEqual([]);
    expect(read.audience).toBeNull();
    expect(read.followers).toBeNull(); // the channel hides its subscriber count
    expect(calls.some((c) => c.includes("ageGroup"))).toBe(false);
  });

  it("says once, with Google's reason, when the stats reports are refused", async () => {
    const off = { error: { code: 403, message: "YouTube Analytics API has not been used in project 1 before or it is disabled." } };
    const { http } = fakeHttp([[/\/channels\?/, channel], [/\/playlistItems\?/, { items: uploads.items.slice(0, 1) }], [/\/videos\?/, { items: videos.items.slice(0, 1) }], [/youtubeanalytics/, off, 403]]);
    const notes: Array<[string, unknown]> = [];
    const read = await ACCOUNT_READERS.youtube!({ ...ctx(http, "workspace:w1", true), note: (message, details) => notes.push([message, details]) });
    expect(read.posts).toHaveLength(1);
    expect(read.followers).toBe(1520);
    expect(notes).toEqual([["youtube stats report refused", { reason: off.error.message }]]);

    // Reports that answer, even with no rows, are not a refusal.
    const quiet = fakeHttp([[/\/channels\?/, channel], [/\/playlistItems\?/, { items: [] }], [/youtubeanalytics/, table(["day", "views"], [])]]);
    notes.length = 0;
    await ACCOUNT_READERS.youtube!({ ...ctx(quiet.http), note: (message, details) => notes.push([message, details]) });
    expect(notes).toEqual([]);
  });

  it("says the channel can't be read when it was connected with the upload permission only", async () => {
    const { http, calls } = fakeHttp([]);
    expect(await ACCOUNT_READERS.youtube!(ctx(http))).toEqual({ posts: [], cannotRead: expect.stringMatching(/hasn't been allowed to read this channel/) });
    expect(calls).toHaveLength(1);
    // YouTube not answering is a failed read, not a channel that can't be read.
    const down = fakeHttp([[/channels\?/, {}, 503]]);
    await expect(ACCOUNT_READERS.youtube!(ctx(down.http))).rejects.toThrow("HTTP 503");
  });

  it("stops the whole read when the login has expired", async () => {
    const { http } = fakeHttp([[/\/channels\?/, { error: { code: 401, message: "Invalid Credentials" } }, 401]]);
    await expect(ACCOUNT_READERS.youtube!(ctx(http))).rejects.toMatchObject({ expired: true });
  });
});

// A stand-in for the database: the claimed accounts and every write.
function fakeDb(claimed: Array<Record<string, unknown>>) {
  const writes: Array<{ query: string; params: unknown[] }> = [];
  const sql = (async (query: string, params: unknown[] = []) => {
    if (query.includes("RETURNING s.connected_account_id")) return claimed;
    writes.push({ query, params });
    return [];
  }) as unknown as Sql;
  return { sql, writes };
}
const ACCOUNT = { connected_account_id: "a1", workspace_id: "w1", platform: "instagram", external_account_id: "ig1", display_name: "Maker", audience_synced_at: null };

describe("the whole-account sweep", () => {
  it("saves posts (never ones Post Social published), the day's numbers, the audience and the official follower count", async () => {
    const db = fakeDb([ACCOUNT]);
    const read: AccountRead = {
      posts: [{ platformPostId: "m1", publishedAt: ago(1), caption: "x", permalink: null, format: "video", likes: 3, watchMinutes: 126.9, avgViewSeconds: 8.5 }],
      insights: { day: "2026-11-20", views: 10, reach: 5 },
      audience: { age: [{ label: "25-34", value: 10 }] },
      followers: 77,
    };
    let askedAudience: boolean | undefined;
    const n = await runAccountSweep({
      sql: db.sql,
      setting: () => "",
      platforms: ["instagram", "x"],
      readers: { instagram: async (c) => ((askedAudience = c.withAudience), read) },
      token: async () => "tok",
      now: () => NOW,
    });
    expect(n).toBe(1);
    expect(askedAudience).toBe(true);
    const posts = db.writes.find((w) => w.query.includes("INSERT INTO public.account_posts"))!;
    // One of ours is known by the id kept at publishing: the post's own, or its video's (a Facebook video or Reel).
    const ours = "EXISTS (SELECT 1 FROM public.destinations d WHERE d.connected_account_id = $1 AND d.platform_request_id IN (p->>'platformPostId', p->>'mediaId'))";
    expect(posts.query).toContain(`WHERE NOT ${ours}`);
    expect(JSON.parse(String(posts.params[3]))).toEqual(read.posts);
    // A copy of one of ours saved by an earlier read is removed first, so it isn't listed twice.
    const removed = db.writes.find((w) => w.query.includes("DELETE FROM public.account_posts o USING jsonb_array_elements"))!;
    expect(removed.query).toContain(`o.connected_account_id = $1 AND o.platform_post_id = p->>'platformPostId' AND ${ours}`);
    expect(removed.params).toEqual(["a1", JSON.stringify(read.posts)]);
    expect(db.writes.indexOf(removed)).toBeLessThan(db.writes.indexOf(posts));
    // Watch time is saved with the post, and a read that didn't get it keeps what was there.
    expect(posts.query).toContain("(p->>'watchMinutes')::numeric, (p->>'avgViewSeconds')::numeric, (p->>'avgViewPercent')::numeric");
    expect(posts.query).toContain("watch_minutes = coalesce(EXCLUDED.watch_minutes, account_posts.watch_minutes)");
    expect(db.writes.find((w) => w.query.includes("INSERT INTO public.account_insight_days") && w.query.includes("VALUES"))!.params).toEqual(["a1", "w1", "2026-11-20", 10, 5, null, null, null]);
    expect(db.writes.find((w) => w.query.includes("account_audiences"))!.params[2]).toBe(JSON.stringify(read.audience));
    const followers = db.writes.find((w) => w.query.includes("account_follower_days"))!;
    expect(followers.query).toContain("source = 'official'");
    expect(followers.params).toEqual(["a1", "w1", 77]);
    const done = db.writes.at(-1)!;
    expect(done.query).toContain("last_synced_at = now()");
    expect(done.params[1]).toBe(new Date(NOW + 12 * 3600_000).toISOString());
    expect(done.params[2]).toBe(true); // the audience was read: not due again for a week
  });

  it("leaves the audience due when the read got nothing, so a reconnect brings it on the next read", async () => {
    const db = fakeDb([{ ...ACCOUNT, platform: "youtube", external_account_id: "workspace:w1", display_name: "YouTube channel" }]);
    const logged: Array<[string, unknown]> = [];
    await runAccountSweep({
      sql: db.sql,
      setting: () => "",
      platforms: ["youtube"],
      readers: { youtube: async (c) => (c.note?.("youtube stats report refused", { reason: "off" }), { posts: [] }) },
      token: async () => "tok",
      now: () => NOW,
      log: (message, details) => logged.push([message, details]),
    });
    expect(db.writes.at(-1)!.params[2]).toBe(false);
    // A reader's note reaches the worker's log with the account it is about.
    expect(logged).toEqual([["youtube stats report refused", { account: "a1", reason: "off" }]]);
  });

  it("saves a YouTube channel's days in one go and its real name and handle, once known", async () => {
    const db = fakeDb([{ ...ACCOUNT, platform: "youtube", external_account_id: "workspace:w1", display_name: "YouTube channel" }]);
    const read: AccountRead = {
      posts: [],
      insightDays: [{ day: "2026-11-17", views: 300, interactions: 27, watchMinutes: 410, subscribersGained: 6, subscribersLost: 1 }, { day: "2026-11-18", views: 250 }],
      followers: 1520,
      profile: { handle: "akibuilds", displayName: "Aki Builds", id: "UCaki" },
    };
    expect(await runAccountSweep({ sql: db.sql, setting: () => "", platforms: ["youtube"], readers: { youtube: async () => read }, token: async () => "tok", now: () => NOW })).toBe(1);
    const days = db.writes.find((w) => w.query.includes("INSERT INTO public.account_insight_days") && w.query.includes("jsonb_array_elements"))!;
    // A later answer corrects a day, but never blanks a number it didn't bring.
    expect(days.query).toContain("watch_minutes = coalesce(EXCLUDED.watch_minutes, account_insight_days.watch_minutes)");
    expect(days.params.slice(0, 2)).toEqual(["a1", "w1"]);
    expect(JSON.parse(String(days.params[2]))).toEqual(read.insightDays);
    const profile = db.writes.find((w) => w.query.includes("UPDATE public.connected_accounts SET"))!;
    // Only the placeholders are replaced: a name or handle already learned stays.
    expect(profile.query).toContain("coalesce(handle, '') IN ('', 'youtube')");
    expect(profile.query).toContain("display_name IN ('', 'YouTube channel')");
    expect(profile.params).toEqual(["a1", "akibuilds", "Aki Builds"]);
    // Saved under its workspace's id until now, it gets its own, making room for a second channel.
    expect(db.writes.find((w) => w.query.includes("SET external_account_id = $2"))!.params).toEqual(["a1", "UCaki"]);
    expect(db.writes.find((w) => w.query.includes("account_follower_days"))!.params).toEqual(["a1", "w1", 1520]);
  });

  it("does nothing where no whole-account platform is switched on", async () => {
    const db = fakeDb([ACCOUNT]);
    expect(await runAccountSweep({ sql: db.sql, setting: () => "", platforms: ["linkedin"], now: () => NOW })).toBe(0);
    expect(db.writes).toHaveLength(0);
  });

  describe("an X account, where every post read costs money", () => {
    const X = { ...ACCOUNT, platform: "x", external_account_id: "42", last_synced_at: "2026-11-20T12:00:00Z", reads_month: "2026-11-01", reads_used: 120 };
    // Answers the two lookups the sweep makes before an X read.
    const xDb = (claimed: Record<string, unknown>) => {
      const db = fakeDb([claimed]);
      const sql = (async (query: string, params: unknown[] = []) => {
        if (query.includes("SELECT platform_post_id AS id, published_at, fetched_at")) return [{ id: "500", published_at: "2026-11-19T12:00:00Z", fetched_at: "2026-11-19T12:00:00Z" }];
        if (query.includes("max(t.id::numeric)")) return [{ id: "800" }];
        return db.sql(query, params);
      }) as unknown as Sql;
      return { ...db, sql };
    };

    it("is only read for workspaces that pay, once a day, counting what X charged for", async () => {
      const db = xDb(X);
      let seen: ReadContext | undefined;
      const read: AccountRead = { posts: [{ platformPostId: "900", publishedAt: ago(0), caption: "new", permalink: null, format: "text", likes: 1 }], reads: 3, gone: ["400"] };
      expect(await runAccountSweep({ sql: db.sql, setting: () => "", platforms: ["x"], readers: { x: async (c) => ((seen = c), read) }, token: async () => "tok", now: () => NOW })).toBe(1);
      // Free workspaces get no schedule, and one that stopped paying is no longer picked up.
      const paying = (alias: string) => `(${alias}.platform <> 'x' OR EXISTS (\n  SELECT 1 FROM (SELECT coalesce((SELECT p.plan_id FROM public.workspace_plans p WHERE p.workspace_id = ${alias}.workspace_id), 'tester') AS plan) pl`;
      expect(db.writes[0].query).toContain(paying("a"));
      expect(seen).toMatchObject({ externalId: "42", firstRead: false, newestId: "800", budget: 280, known: [{ id: "500", publishedAt: "2026-11-19T12:00:00.000Z", fetchedAt: "2026-11-19T12:00:00.000Z" }] });
      const counted = db.writes.find((w) => w.query.includes("reads_used = (CASE WHEN reads_month = $2::date THEN reads_used ELSE 0 END) + $3"))!;
      expect(counted.params).toEqual(["a1", "2026-11-01", 3]);
      expect(db.writes.find((w) => w.query.startsWith("DELETE FROM public.account_posts WHERE connected_account_id = $1 AND platform_post_id = ANY"))!.params).toEqual(["a1", ["400"]]);
      expect(db.writes.at(-1)!.params.slice(0, 2)).toEqual(["a1", new Date(NOW + 24 * 3600_000).toISOString()]);
    });

    it("starts a new month with the full limit, and brings 90 days the first time", async () => {
      const db = xDb({ ...X, last_synced_at: null, reads_month: "2026-10-01", reads_used: 400 });
      let seen: ReadContext | undefined;
      await runAccountSweep({ sql: db.sql, setting: () => "", platforms: ["x"], readers: { x: async (c) => ((seen = c), { posts: [], reads: 0 }) }, token: async () => "tok", now: () => NOW });
      expect(seen).toMatchObject({ firstRead: true, budget: 400 });
    });

    it("waits for the next month once the limit is used up, without marking the account as read", async () => {
      const db = xDb({ ...X, reads_used: 400 });
      let called = false;
      expect(await runAccountSweep({ sql: db.sql, setting: () => "", platforms: ["x"], readers: { x: async () => ((called = true), { posts: [] }) }, token: async () => "tok", now: () => NOW })).toBe(1);
      expect(called).toBe(false);
      const wait = db.writes.at(-1)!;
      expect(wait.query).not.toContain("last_synced_at");
      expect(wait.params).toEqual(["a1", "This month's limit of X post reads is used up. Reads start again on 2026-12-01.", "2026-12-01T00:00:00.000Z"]);
    });
  });

  it("asks again for days of the last week that have no account numbers, and saves what comes back", async () => {
    const db = fakeDb([{ ...ACCOUNT, last_synced_at: "2026-11-20T12:00:00Z" }]);
    const sql = (async (query: string, params: unknown[] = []) => (query.includes("generate_series") ? [{ day: "2026-11-18" }, { day: "2026-11-16" }] : db.sql(query, params))) as unknown as Sql;
    let seen: ReadContext | undefined;
    const read: AccountRead = { posts: [], insights: { day: "2026-11-20", views: 10 }, insightDays: [{ day: "2026-11-18", views: 7, reach: 4, profileViews: 2, interactions: 1, engaged: 1 }] };
    await runAccountSweep({ sql, setting: () => "", platforms: ["instagram"], readers: { instagram: async (c) => ((seen = c), read) }, token: async () => "tok", now: () => NOW });
    expect(seen!.missingDays).toEqual(["2026-11-18", "2026-11-16"]);
    const filled = db.writes.find((w) => w.query.includes("INSERT INTO public.account_insight_days") && w.query.includes("jsonb_array_elements"))!;
    expect(filled.query).toContain("(d->>'reach')::bigint, (d->>'profileViews')::bigint");
    expect(JSON.parse(String(filled.params[2]))).toEqual(read.insightDays);
    // The day's own save keeps a number a second read couldn't get.
    expect(db.writes.find((w) => w.query.includes("INSERT INTO public.account_insight_days") && w.query.includes("VALUES"))!.query).toContain("views = coalesce(EXCLUDED.views, account_insight_days.views)");
  });

  it("reads a missed day with the same calls as yesterday's, a few at a time", async () => {
    const { http, calls } = fakeHttp([
      [/\/me\/media\?/, { data: [] }],
      [/metric=reach,views,profile_views/, { data: [{ name: "views", total_value: { value: 2500 } }] }],
    ]);
    const read = await ACCOUNT_READERS.instagram!({ ...ctx(http, "ig1"), missingDays: ["2026-11-18", "2026-11-17", "2026-11-16", "2026-11-15"] });
    expect(read.insights).toMatchObject({ day: "2026-11-20", views: 2500 });
    expect(read.insightDays!.map((d) => d.day)).toEqual(["2026-11-18", "2026-11-17", "2026-11-16"]); // three a read
    const since = (day: string) => `since=${Date.parse(`${day}T00:00:00Z`) / 1000}&until=${Date.parse(`${day}T00:00:00Z`) / 1000 + 86_400}`;
    expect(calls.filter((c) => c.includes("metric=reach,views,profile_views")).map((c) => /since=\d+&until=\d+/.exec(c)![0])).toEqual(["2026-11-20", "2026-11-18", "2026-11-17", "2026-11-16"].map(since));
  });

  it("records why an account can't be read, without marking it as read", async () => {
    const db = fakeDb([{ ...ACCOUNT, platform: "tiktok" }]);
    expect(await runAccountSweep({ sql: db.sql, setting: () => "", platforms: ["tiktok"], readers: { tiktok: async () => ({ posts: [], cannotRead: "Reconnect it." }) }, token: async () => "tok", now: () => NOW })).toBe(1);
    const last = db.writes.at(-1)!;
    expect(last.query).not.toContain("last_synced_at");
    expect(last.params).toEqual(["a1", "Reconnect it.", new Date(NOW + 12 * 3600_000).toISOString()]);
    expect(db.writes.some((w) => w.query.includes("INSERT INTO public.account_posts"))).toBe(false);
  });

  it("tells the reader which stored posts have no views yet, and removes posts the platform stopped listing", async () => {
    const db = fakeDb([{ ...ACCOUNT, last_synced_at: "2026-11-20T12:00:00Z" }]);
    const sql = (async (query: string, params: unknown[] = []) => (query.includes("views IS NULL") ? [{ id: "m9" }] : db.sql(query, params))) as unknown as Sql;
    let seen: ReadContext | undefined;
    const read: AccountRead = { posts: [{ platformPostId: "m1", publishedAt: ago(1), caption: null, permalink: null, format: "photo" }, { platformPostId: "m2", publishedAt: ago(20), caption: null, permalink: null, format: "photo" }] };
    await runAccountSweep({ sql, setting: () => "", platforms: ["instagram"], readers: { instagram: async (c) => ((seen = c), read) }, token: async () => "tok", now: () => NOW });
    expect(seen).toMatchObject({ firstRead: false });
    expect([...seen!.unmeasured!]).toEqual(["m9"]);
    // Only inside the stretch this read covered (back to its oldest post), and only after three days unlisted.
    const removed = db.writes.find((w) => w.query.includes("fetched_at < now() - make_interval(days => $3)"))!;
    expect(removed.query).toContain("published_at > $2::timestamptz");
    expect(removed.params).toEqual(["a1", ago(20), 3]);
  });

  it("waits a day after an expired login, a few hours after any other failure", async () => {
    for (const [error, hours] of [[Object.assign(new Error("expired"), { expired: true }), 24], [new Error("HTTP 500"), 6]] as const) {
      const db = fakeDb([ACCOUNT]);
      const n = await runAccountSweep({ sql: db.sql, setting: () => "", platforms: ["instagram"], readers: { instagram: async () => Promise.reject(error) }, token: async () => "t", now: () => NOW });
      expect(n).toBe(0);
      const update = db.writes.at(-1)!;
      expect(update.query).toContain("last_error = $2");
      expect(update.params).toEqual(["a1", error.message, new Date(NOW + hours * 3600_000).toISOString()]);
    }
  });
});

describe("YouTube's stored numbers", () => {
  it("are removed once they stop being refreshed for 30 days, and at once for a disconnected channel", async () => {
    const queries: string[] = [];
    const sql = (async (query: string) => (queries.push(query), [{ n: 2 }])) as unknown as Sql;
    expect(await purgeYouTubeStats(sql)).toBe(6);
    expect(queries.map((q) => q.match(/DELETE FROM public\.(\w+)/)![1])).toEqual(["account_posts", "account_insight_days", "account_audiences", "account_follower_days"]);
    // The daily subscriber count is history while the channel is connected: it goes only on disconnect.
    expect(queries[3]).toContain("a.health = 'disconnected'");
    expect(queries[3]).not.toContain("30 days");
    for (const q of queries.slice(0, 3)) {
      expect(q).toContain("a.platform = 'youtube'");
      expect(q).toContain("a.health = 'disconnected'");
      expect(q).toContain("fetched_at < now() - interval '30 days'");
    }
  });
});
