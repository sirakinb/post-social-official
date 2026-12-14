import { describe, expect, it } from "vitest";
import { FETCHERS, type FetchContext } from "./platforms";
import { nextFetchAt } from "./runner";

type Route = (url: URL, init: RequestInit) => Response | undefined;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const denied = () => json({ error: { code: 10, message: "(#10) Application does not have permission for this action" } }, 400);

function ctx(platformId: string, routes: Route[], mediaType?: string, accountExternalId?: string): FetchContext & { calls: string[] } {
  const calls: string[] = [];
  return {
    platformId,
    mediaType,
    accountExternalId,
    token: async () => "tok",
    calls,
    http: (async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input));
      calls.push(`${init.method ?? "GET"} ${url.pathname}`);
      for (const route of routes) {
        const hit = route(url, init);
        if (hit) return hit;
      }
      return json({ error: { message: `unexpected ${url}` } }, 500);
    }) as typeof fetch,
  };
}

describe("Instagram stats", () => {
  it("reads likes and comments, plus views, shares and saves with the insights permission", async () => {
    const c = ctx("ig1", [
      (u) => (u.pathname === "/v25.0/ig1" ? json({ like_count: 12, comments_count: 3 }) : undefined),
      (u) => (u.pathname === "/v25.0/ig1/insights" ? json({ data: [{ name: "views", values: [{ value: 900 }] }, { name: "shares", values: [{ value: 4 }] }, { name: "saved", values: [{ value: 7 }] }, { name: "reach", values: [{ value: 700 }] }] }) : undefined),
    ]);
    expect(await FETCHERS.instagram(c)).toEqual({ likes: 12, comments: 3, views: 900, shares: 4, saves: 7, extra: { reach: 700 }, unavailable: [] });
  });

  const watchMetrics = "ig_reels_avg_watch_time,ig_reels_video_view_total_time";
  const reelBasics: Route[] = [
    (u) => (u.pathname === "/v25.0/ig1" ? json({ like_count: 12, comments_count: 3 }) : undefined),
    (u) => (u.pathname === "/v25.0/ig1/insights" && u.searchParams.get("metric") !== watchMetrics ? json({ data: [{ name: "views", values: [{ value: 900 }] }, { name: "reach", values: [{ value: 700 }] }] }) : undefined),
  ];

  it("adds a Reel's watch time, turning Instagram's milliseconds into minutes watched and seconds per view", async () => {
    const c = ctx("ig1", [
      ...reelBasics,
      (u) => (u.searchParams.get("metric") === watchMetrics ? json({ data: [{ name: "ig_reels_avg_watch_time", values: [{ value: 8_460 }] }, { name: "ig_reels_video_view_total_time", values: [{ value: 7_614_000 }] }] }) : undefined),
    ], "reel");
    expect(await FETCHERS.instagram(c)).toEqual({ likes: 12, comments: 3, views: 900, shares: undefined, saves: undefined, extra: { reach: 700, watch_minutes: 126.9, avg_view_seconds: 8.5 }, unavailable: [] });
  });

  it("keeps a Reel's other numbers when Instagram won't give its watch time, or gives only part of it", async () => {
    const refused = ctx("ig1", [...reelBasics, (u) => (u.searchParams.get("metric") === watchMetrics ? denied() : undefined)], "reel");
    expect(await FETCHERS.instagram(refused)).toMatchObject({ views: 900, extra: { reach: 700 }, unavailable: [] });
    const partial = ctx("ig1", [...reelBasics, (u) => (u.searchParams.get("metric") === watchMetrics ? json({ data: [{ name: "ig_reels_avg_watch_time", values: [{ value: 3_000 }] }] }) : undefined)], "reel");
    expect((await FETCHERS.instagram(partial)).extra).toEqual({ reach: 700, avg_view_seconds: 3 });
  });

  it("doesn't ask for watch time on photos and carousels, which have none", async () => {
    for (const mediaType of ["image", "carousel", undefined]) {
      const c = ctx("ig1", reelBasics, mediaType);
      await FETCHERS.instagram(c);
      expect(c.calls).toHaveLength(2);
    }
  });

  it("without the insights permission, says which numbers are missing instead of guessing", async () => {
    const c = ctx("ig1", [(u) => (u.pathname === "/v25.0/ig1" ? json({ like_count: 12, comments_count: 3 }) : undefined), (u) => (u.pathname.endsWith("/insights") ? denied() : undefined)]);
    expect(await FETCHERS.instagram(c)).toEqual({ likes: 12, comments: 3, extra: {}, unavailable: ["views", "shares", "saves"] });
  });
});

describe("Facebook stats", () => {
  it("reads reactions, comments and shares on a post, and views when allowed", async () => {
    const c = ctx("p_1", [
      (u) => (u.pathname === "/v25.0/p_1" ? json({ reactions: { summary: { total_count: 20 } }, comments: { summary: { total_count: 5 } }, shares: { count: 2 } }) : undefined),
      (u) => (u.pathname === "/v25.0/p_1/insights" && u.searchParams.get("metric") === "post_media_view" ? denied() : undefined),
      (u) => (u.pathname === "/v25.0/p_1/insights" ? json({ data: [{ name: "post_impressions", values: [{ value: 400 }] }] }) : undefined),
    ]);
    expect(await FETCHERS.facebook(c)).toEqual({ likes: 20, comments: 5, shares: 2, views: 400, extra: {}, unavailable: [] });
  });

  it("reads reach (people who saw the post) alongside views", async () => {
    const c = ctx("p_1", [
      (u) => (u.pathname === "/v25.0/p_1" ? json({ reactions: { summary: { total_count: 3 } }, comments: { summary: { total_count: 0 } } }) : undefined),
      (u) => (u.pathname === "/v25.0/p_1/insights" && u.searchParams.get("metric") === "post_media_view" ? json({ data: [{ name: "post_media_view", values: [{ value: 90 }] }] }) : undefined),
      (u) => (u.pathname === "/v25.0/p_1/insights" && u.searchParams.get("metric") === "post_total_media_view_unique" ? json({ data: [{ name: "post_total_media_view_unique", values: [{ value: 60 }] }] }) : undefined),
    ]);
    expect(await FETCHERS.facebook(c)).toEqual({ likes: 3, comments: 0, shares: 0, views: 90, extra: { reach: 60 }, unavailable: [] });
  });

  it("reads Reel plays from video insights", async () => {
    const c = ctx("v9", [
      (u) => (u.pathname === "/v25.0/v9" ? json({ likes: { summary: { total_count: 8 } }, comments: { summary: { total_count: 1 } } }) : undefined),
      (u) => (u.pathname === "/v25.0/v9/video_insights" ? json({ data: [{ name: "blue_reels_play_count", values: [{ value: 1500 }] }] }) : undefined),
    ], "reel");
    expect(await FETCHERS.facebook(c)).toMatchObject({ likes: 8, comments: 1, views: 1500, unavailable: [] });
  });

  it("leaves a reach of 0 out when the post was seen, trying Meta's old name first, and keeps it for a post nobody saw", async () => {
    const post = (views: number, reach: Record<string, number>): Route[] => [
      (u) => (u.pathname === "/v25.0/p_1" ? json({ reactions: { summary: { total_count: 3 } }, comments: { summary: { total_count: 0 } } }) : undefined),
      (u) => (u.pathname === "/v25.0/p_1/insights" && u.searchParams.get("metric") === "post_media_view" ? json({ data: [{ name: "post_media_view", values: [{ value: views }] }] }) : undefined),
      (u) => {
        const metric = u.searchParams.get("metric")!;
        return u.pathname === "/v25.0/p_1/insights" && u.searchParams.get("period") === "lifetime" && metric in reach ? json({ data: [{ name: metric, period: "lifetime", values: [{ value: reach[metric] }] }] }) : undefined;
      },
    ];
    // Facebook has no reach number for it: 80 views and "reached 0" would mislead.
    expect((await FETCHERS.facebook(ctx("p_1", post(80, { post_total_media_view_unique: 0 })))).extra).toEqual({});
    expect((await FETCHERS.facebook(ctx("p_1", post(80, { post_total_media_view_unique: 0, post_impressions_unique: 0 })))).extra).toEqual({});
    // The old name still has a number.
    expect((await FETCHERS.facebook(ctx("p_1", post(80, { post_total_media_view_unique: 0, post_impressions_unique: 55 })))).extra).toEqual({ reach: 55 });
    expect((await FETCHERS.facebook(ctx("p_1", post(0, { post_total_media_view_unique: 0 })))).extra).toEqual({ reach: 0 });
  });

  describe("a video's post", () => {
    const basic = (id: string) => (u: URL) => (u.pathname === `/v25.0/${id}` ? json({ likes: { summary: { total_count: 2 } }, comments: { summary: { total_count: 0 } } }) : undefined);
    // Each insights call answers only for the exact list of metrics it was asked.
    const insights = (path: string, answers: Record<string, Record<string, number>>) => (u: URL) => {
      const values = u.pathname === `/v25.0/${path}` ? answers[u.searchParams.get("metric")!] : undefined;
      return values ? json({ data: Object.entries(values).map(([name, value]) => ({ name, period: "lifetime", values: [{ value }] })) }) : undefined;
    };
    const pagePosts = (posts: unknown[]) => (u: URL) => (u.pathname === "/v25.0/page1/published_posts" ? json({ data: posts }) : undefined);
    const watchNames = "post_video_view_time,post_video_avg_time_watched";
    const watched = { post_video_view_time: 58_800, post_video_avg_time_watched: 2_600 };

    it("reads a new Reel's watch time from its post while the Reel itself has none yet", async () => {
      const reel = ctx("900", [
        basic("900"),
        insights("900/video_insights", { blue_reels_play_count: { blue_reels_play_count: 26 }, [watchNames]: { post_video_view_time: 0, post_video_avg_time_watched: 0 } }),
        pagePosts([
          { id: "page1_3", permalink_url: "https://www.facebook.com/photo/903", attachments: { data: [{ target: { id: "903" } }] } },
          { id: "page1_2", permalink_url: "https://www.facebook.com/reel/900/", attachments: { data: [{ target: { id: "900" } }] } },
          { id: "page1_1", permalink_url: "https://www.facebook.com/reel/899/", attachments: { data: [{ target: { id: "899" } }] } },
        ]),
        insights("page1_2/insights", { [watchNames]: watched, post_total_media_view_unique: { post_total_media_view_unique: 0 } }),
      ], "reel", "page1");
      // Facebook has no reach for Reels (it answers 0), so none is shown.
      expect(await FETCHERS.facebook(reel)).toEqual({ likes: 2, comments: 0, views: 26, extra: { watch_minutes: 0.98, avg_view_seconds: 2.6 }, unavailable: [] });
      expect(reel.calls).toContain("GET /v25.0/page1/published_posts");
    });

    it("finds the post by the number in the Reel's link, and takes the Reel's own post over a later one sharing it again", async () => {
      const reel = ctx("900", [
        basic("900"),
        insights("900/video_insights", { blue_reels_play_count: { blue_reels_play_count: 26 } }), // the watch-time call is refused
        pagePosts([
          { id: "page1_9", permalink_url: "https://www.facebook.com/page1/posts/9", attachments: { data: [{ target: { id: "900" } }] } },
          { id: "page1_2", permalink_url: "https://www.facebook.com/reel/900/", attachments: { data: [{}] } },
        ]),
        insights("page1_2/insights", { [watchNames]: watched }),
      ], "reel", "page1");
      expect((await FETCHERS.facebook(reel)).extra).toEqual({ watch_minutes: 0.98, avg_view_seconds: 2.6 });
    });

    it("doesn't look for the post of a Reel that has its watch time, or of one nobody played", async () => {
      const known = ctx("900", [basic("900"), insights("900/video_insights", { blue_reels_play_count: { blue_reels_play_count: 300 }, [watchNames]: { post_video_view_time: 7_614_000, post_video_avg_time_watched: 8_460 } })], "reel", "page1");
      expect(await FETCHERS.facebook(known)).toEqual({ likes: 2, comments: 0, views: 300, extra: { watch_minutes: 126.9, avg_view_seconds: 8.5 }, unavailable: [] });
      expect(known.calls).toEqual(["GET /v25.0/900", "GET /v25.0/900/video_insights", "GET /v25.0/900/video_insights"]);
      const unplayed = ctx("901", [basic("901"), insights("901/video_insights", { blue_reels_play_count: { blue_reels_play_count: 0 } })], "reel", "page1");
      expect(await FETCHERS.facebook(unplayed)).toEqual({ likes: 2, comments: 0, views: 0, extra: {}, unavailable: [] });
      expect(unplayed.calls).toEqual(["GET /v25.0/901", "GET /v25.0/901/video_insights"]);
    });

    it("keeps the plays when the post can't be found, the Page won't list its posts, or the post has no watch time either", async () => {
      const video = [basic("900"), insights("900/video_insights", { blue_reels_play_count: { blue_reels_play_count: 26 } })];
      const plays = { likes: 2, comments: 0, views: 26, extra: {}, unavailable: [] };
      expect(await FETCHERS.facebook(ctx("900", [...video, pagePosts([{ id: "page1_1", permalink_url: "https://www.facebook.com/reel/899/" }])], "reel", "page1"))).toEqual(plays);
      expect(await FETCHERS.facebook(ctx("900", [...video, (u) => (u.pathname.endsWith("/published_posts") ? denied() : undefined)], "reel", "page1"))).toEqual(plays);
      const reshared = ctx("900", [...video, pagePosts([{ id: "page1_2", permalink_url: "https://www.facebook.com/reel/900/" }]), insights("page1_2/insights", { [watchNames]: { post_video_view_time: 0, post_video_avg_time_watched: 0 } })], "reel", "page1");
      expect(await FETCHERS.facebook(reshared)).toEqual(plays);
    });

    it("reads a video's watch time by the other kind's names when its own have none: a short video Facebook turned into a Reel", async () => {
      const videoWatch = "total_video_view_total_time,total_video_avg_time_watched";
      // Sent as a plain video; Facebook made it a Reel and keeps its watch time under the Reel names.
      const video = ctx("800", [
        basic("800"),
        insights("800/video_insights", { total_video_views: { total_video_views: 29 }, [videoWatch]: { total_video_view_total_time: 0, total_video_avg_time_watched: 0 }, [watchNames]: watched }),
        pagePosts([{ id: "page1_8", permalink_url: "https://www.facebook.com/reel/800/", attachments: { data: [{ target: { id: "800" } }] } }]),
        insights("page1_8/insights", { post_total_media_view_unique: { post_total_media_view_unique: 0 } }),
      ], "video", "page1");
      expect(await FETCHERS.facebook(video)).toEqual({ likes: 2, comments: 0, views: 29, extra: { watch_minutes: 0.98, avg_view_seconds: 2.6 }, unavailable: [] });
      // The post was asked for reach only: the watch time was already known.
      expect(video.calls.filter((call) => call === "GET /v25.0/page1_8/insights").length).toBeLessThanOrEqual(2);

      // The other way round: sent as a Reel, kept under the video names. No post is needed.
      const reel = ctx("801", [
        basic("801"),
        insights("801/video_insights", { blue_reels_play_count: { blue_reels_play_count: 90 }, [watchNames]: { post_video_view_time: 0, post_video_avg_time_watched: 0 }, [videoWatch]: { total_video_view_total_time: 1_800_000, total_video_avg_time_watched: 20_000 } }),
      ], "reel", "page1");
      expect(await FETCHERS.facebook(reel)).toEqual({ likes: 2, comments: 0, views: 90, extra: { watch_minutes: 30, avg_view_seconds: 20 }, unavailable: [] });
      expect(reel.calls).toEqual(["GET /v25.0/801", "GET /v25.0/801/video_insights", "GET /v25.0/801/video_insights", "GET /v25.0/801/video_insights"]);
    });

    it("still reads the post when neither kind's names have a video's watch time", async () => {
      const videoWatch = "total_video_view_total_time,total_video_avg_time_watched";
      const video = ctx("802", [
        basic("802"),
        insights("802/video_insights", { total_video_views: { total_video_views: 29 }, [videoWatch]: { total_video_view_total_time: 0, total_video_avg_time_watched: 0 }, [watchNames]: { post_video_view_time: 0, post_video_avg_time_watched: 0 } }),
        pagePosts([{ id: "page1_9", permalink_url: "https://www.facebook.com/reel/802/", attachments: { data: [{ target: { id: "802" } }] } }]),
        insights("page1_9/insights", { [watchNames]: watched, post_total_media_view_unique: { post_total_media_view_unique: 0 } }),
      ], "video", "page1");
      expect((await FETCHERS.facebook(video)).extra).toEqual({ watch_minutes: 0.98, avg_view_seconds: 2.6 });
    });

    it("reads a plain video's plays and watch time by the Reel names when Facebook made it a Reel and has nothing under the video name", async () => {
      // Prod, 2026-12-14: sent as a plain video, no plays under the video name, so the read
      // stopped there and the watch time was never asked for.
      const notes: unknown[] = [];
      const made = ctx("820", [
        basic("820"),
        insights("820/video_insights", { blue_reels_play_count: { blue_reels_play_count: 29 }, [watchNames]: watched }),
        (u) => (u.pathname === "/v25.0/820/video_insights" ? json({ data: [] }) : undefined), // nothing under the video names
      ], "video", "page1");
      made.note = (message, details) => void notes.push({ message, details });
      expect(await FETCHERS.facebook(made)).toEqual({ likes: 2, comments: 0, views: 29, extra: { watch_minutes: 0.98, avg_view_seconds: 2.6 }, unavailable: [] });
      // Plays by the video name, plays by the Reel name, then the watch time by the Reel names:
      // it is a Reel from there on, so no post is looked for and nothing is logged.
      expect(made.calls).toEqual(["GET /v25.0/820", "GET /v25.0/820/video_insights", "GET /v25.0/820/video_insights", "GET /v25.0/820/video_insights"]);
      expect(notes).toEqual([]);

      // The same when Facebook refuses the video name outright instead of answering with nothing.
      const refused = ctx("821", [basic("821"), insights("821/video_insights", { blue_reels_play_count: { blue_reels_play_count: 29 }, [watchNames]: watched }), (u) => (u.pathname === "/v25.0/821/video_insights" ? denied() : undefined)], "video", "page1");
      expect(await FETCHERS.facebook(refused)).toMatchObject({ views: 29, extra: { watch_minutes: 0.98, avg_view_seconds: 2.6 }, unavailable: [] });

      // The other way round: sent as a Reel, kept as a plain video. Its reach is then read from its post.
      const videoWatch = "total_video_view_total_time,total_video_avg_time_watched";
      const kept = ctx("822", [
        basic("822"),
        insights("822/video_insights", { total_video_views: { total_video_views: 90 }, [videoWatch]: { total_video_view_total_time: 1_800_000, total_video_avg_time_watched: 20_000 } }),
        (u) => (u.pathname === "/v25.0/822/video_insights" ? json({ data: [] }) : undefined),
        pagePosts([{ id: "page1_7", permalink_url: "https://www.facebook.com/page1/videos/822/" }]),
        insights("page1_7/insights", { post_total_media_view_unique: { post_total_media_view_unique: 70 } }),
      ], "reel", "page1");
      expect(await FETCHERS.facebook(kept)).toEqual({ likes: 2, comments: 0, views: 90, extra: { reach: 70, watch_minutes: 30, avg_view_seconds: 20 }, unavailable: [] });
    });

    it("says in the log what Facebook answered when a video's plays can't be read under either name, and leaves the plays to be filled in", async () => {
      const notes: Array<{ message: string; details: Record<string, unknown> }> = [];
      const none = ctx("823", [basic("823"), (u) => (u.pathname === "/v25.0/823/video_insights" && u.searchParams.get("metric") === "total_video_views" ? json({ data: [] }) : undefined), (u) => (u.pathname === "/v25.0/823/video_insights" ? denied() : undefined)], "video", "page1");
      none.note = (message, details) => void notes.push({ message, details });
      expect(await FETCHERS.facebook(none)).toEqual({ likes: 2, comments: 0, extra: {}, unavailable: ["views"] });
      expect(notes).toEqual([
        {
          message: "facebook video's plays can't be read",
          details: {
            video: "823",
            sent_as: "video",
            asked: ["the video's plays, by the video name: no numbers", "the video's plays, by the reel name: refused ((#10) Application does not have permission for this action)"],
          },
        },
      ]);
      // A video nobody played is not asked twice: 0 is an answer.
      const unplayed = ctx("824", [basic("824"), insights("824/video_insights", { total_video_views: { total_video_views: 0 } })], "video", "page1");
      expect(await FETCHERS.facebook(unplayed)).toEqual({ likes: 2, comments: 0, views: 0, extra: {}, unavailable: [] });
      expect(unplayed.calls).toEqual(["GET /v25.0/824", "GET /v25.0/824/video_insights"]);
    });

    it("says in the log what Facebook answered when a played video ends up with no watch time, and never the access token", async () => {
      const videoWatch = "total_video_view_total_time,total_video_avg_time_watched";
      const noted = (c: FetchContext) => {
        const notes: Array<{ message: string; details: Record<string, unknown> }> = [];
        c.note = (message, details) => void notes.push({ message, details });
        return notes;
      };
      // Zeros under its own names, a refusal that quotes the token under the other's, and no
      // post on the Page carrying it.
      const lost = ctx("810", [
        basic("810"),
        insights("810/video_insights", { total_video_views: { total_video_views: 29 }, [videoWatch]: { total_video_view_total_time: 0, total_video_avg_time_watched: 0 } }),
        (u) => (u.pathname === "/v25.0/810/video_insights" ? json({ error: { code: 100, message: "(#100) Unsupported metric (sent with tok)" } }, 400) : undefined),
        pagePosts([{ id: "page1_1", permalink_url: "https://www.facebook.com/reel/899/" }, { id: "page1_2", permalink_url: "https://www.facebook.com/page1/posts/2" }]),
      ], "video", "page1");
      const notes = noted(lost);
      expect(await FETCHERS.facebook(lost)).toEqual({ likes: 2, comments: 0, views: 29, extra: {}, unavailable: [] });
      expect(notes).toEqual([
        {
          message: "facebook video has plays but no watch time",
          details: {
            video: "810",
            sent_as: "video",
            plays: 29,
            asked: [
              "the video's plays, by the video name: total_video_views=29",
              "the video, by video names: total_video_view_total_time=0, total_video_avg_time_watched=0",
              "the video, by reel names: refused ((#100) Unsupported metric (sent with [hidden]))",
              "the Page's posts: 2 listed, 0 carrying this video",
            ],
          },
        },
      ]);

      // The post is found and has no numbers either; the Page's list being refused is said too.
      const empty = ctx("811", [
        basic("811"),
        insights("811/video_insights", { blue_reels_play_count: { blue_reels_play_count: 26 }, [watchNames]: { post_video_view_time: 0, post_video_avg_time_watched: 0 }, [videoWatch]: {} }),
        pagePosts([{ id: "page1_3", permalink_url: "https://www.facebook.com/reel/811/" }]),
        insights("page1_3/insights", { [watchNames]: {} }),
      ], "reel", "page1");
      const emptyNotes = noted(empty);
      await FETCHERS.facebook(empty);
      expect(emptyNotes[0].details.asked).toEqual([
        "the video's plays, by the reel name: blue_reels_play_count=26",
        "the video, by reel names: post_video_view_time=0, post_video_avg_time_watched=0",
        "the video, by video names: no numbers",
        "the Page's posts: 1 listed, 1 carrying this video (its own has a reel link)",
        "its post, by reel names: no numbers",
      ]);
      const refusedList = ctx("812", [basic("812"), insights("812/video_insights", { blue_reels_play_count: { blue_reels_play_count: 26 } }), (u) => (u.pathname.endsWith("/published_posts") ? denied() : undefined)], "reel", "page1");
      const refusedNotes = noted(refusedList);
      await FETCHERS.facebook(refusedList);
      expect((refusedNotes[0].details.asked as string[]).at(-1)).toBe("the Page's posts: refused ((#10) Application does not have permission for this action)");

      // Nothing is said for a video with its watch time, or one nobody played.
      const known = ctx("813", [basic("813"), insights("813/video_insights", { blue_reels_play_count: { blue_reels_play_count: 300 }, [watchNames]: watched })], "reel", "page1");
      const unplayed = ctx("814", [basic("814"), insights("814/video_insights", { blue_reels_play_count: { blue_reels_play_count: 0 } })], "reel", "page1");
      const quiet = [noted(known), noted(unplayed)];
      await FETCHERS.facebook(known);
      await FETCHERS.facebook(unplayed);
      expect(quiet).toEqual([[], []]);
    });

    it("reads a video's reach from its post, which is the only place Facebook still keeps it", async () => {
      const videoWatch = "total_video_view_total_time,total_video_avg_time_watched";
      const video = ctx("700", [
        basic("700"),
        insights("700/video_insights", { total_video_views: { total_video_views: 90 }, [videoWatch]: { total_video_view_total_time: 1_800_000, total_video_avg_time_watched: 20_000 } }),
        pagePosts([{ id: "page1_7", permalink_url: "https://www.facebook.com/page1/videos/700/" }]),
        insights("page1_7/insights", { post_total_media_view_unique: { post_total_media_view_unique: 70 } }),
      ], "video", "page1");
      expect(await FETCHERS.facebook(video)).toEqual({ likes: 2, comments: 0, views: 90, extra: { reach: 70, watch_minutes: 30, avg_view_seconds: 20 }, unavailable: [] });
      // The names Facebook took off videos in 2026 are no longer asked.
      expect(video.calls.filter((call) => call.includes("video_insights"))).toHaveLength(2);
    });
  });

  describe("watch time", () => {
    const basic = (id: string) => (u: URL) => (u.pathname === `/v25.0/${id}` ? json({ likes: { summary: { total_count: 2 } }, comments: { summary: { total_count: 0 } } }) : undefined);
    // Each video_insights call answers only for the exact list of metrics it was asked.
    const insights = (id: string, answers: Record<string, Record<string, number>>) => (u: URL) => {
      const values = u.pathname === `/v25.0/${id}/video_insights` ? answers[u.searchParams.get("metric")!] : undefined;
      return values ? json({ data: Object.entries(values).map(([name, value]) => ({ name, period: "lifetime", values: [{ value }] })) }) : undefined;
    };

    it("adds a Reel's and a video's watch time, each by its own names, turning Facebook's milliseconds into minutes watched and seconds per view", async () => {
      const reel = ctx("r1", [basic("r1"), insights("r1", { blue_reels_play_count: { blue_reels_play_count: 300 }, "post_video_view_time,post_video_avg_time_watched": { post_video_view_time: 7_614_000, post_video_avg_time_watched: 8_460 } })], "reel");
      expect(await FETCHERS.facebook(reel)).toEqual({ likes: 2, comments: 0, views: 300, extra: { watch_minutes: 126.9, avg_view_seconds: 8.5 }, unavailable: [] });
      const video = ctx("v1", [basic("v1"), insights("v1", { total_video_views: { total_video_views: 90 }, "total_video_view_total_time,total_video_avg_time_watched": { total_video_view_total_time: 1_800_000, total_video_avg_time_watched: 20_000 } })], "video");
      expect(await FETCHERS.facebook(video)).toEqual({ likes: 2, comments: 0, views: 90, extra: { watch_minutes: 30, avg_view_seconds: 20 }, unavailable: [] });
    });

    it("keeps the plays when Facebook won't give the watch time, and shows nothing for a zero", async () => {
      const refused = ctx("r2", [basic("r2"), insights("r2", { blue_reels_play_count: { blue_reels_play_count: 40 } }), (u) => (u.pathname === "/v25.0/r2/video_insights" ? denied() : undefined)], "reel");
      expect(await FETCHERS.facebook(refused)).toEqual({ likes: 2, comments: 0, views: 40, extra: {}, unavailable: [] });
      // Facebook answers 0 for a video shared again from another Page.
      const zero = ctx("r3", [basic("r3"), insights("r3", { blue_reels_play_count: { blue_reels_play_count: 40 }, "post_video_view_time,post_video_avg_time_watched": { post_video_view_time: 0, post_video_avg_time_watched: 0 } })], "reel");
      expect(await FETCHERS.facebook(zero)).toEqual({ likes: 2, comments: 0, views: 40, extra: {}, unavailable: [] });
    });

    it("doesn't ask for watch time on posts that aren't videos", async () => {
      const c = ctx("p_1", [
        (u) => (u.pathname === "/v25.0/p_1" ? json({ reactions: { summary: { total_count: 3 } }, comments: { summary: { total_count: 0 } } }) : undefined),
        (u) => (u.pathname === "/v25.0/p_1/insights" ? json({ data: [{ name: u.searchParams.get("metric"), values: [{ value: 90 }] }] }) : undefined),
      ], "image");
      await FETCHERS.facebook(c);
      expect(c.calls.some((call) => call.includes("video_insights"))).toBe(false);
    });
  });

  it("keeps a video's views when its reach can't be read", async () => {
    const c = ctx("v2", [
      (u) => (u.pathname === "/v25.0/v2" ? json({ likes: { summary: { total_count: 1 } }, comments: { summary: { total_count: 0 } } }) : undefined),
      (u) => (u.pathname === "/v25.0/v2/video_insights" && u.searchParams.get("metric") === "total_video_views" ? json({ data: [{ name: "total_video_views", values: [{ value: 40 }] }] }) : undefined),
      (u) => (u.pathname === "/v25.0/v2/video_insights" ? denied() : undefined),
    ], "video");
    expect(await FETCHERS.facebook(c)).toEqual({ likes: 1, comments: 0, views: 40, extra: {}, unavailable: [] });
  });
});

describe("Threads, YouTube and TikTok stats", () => {
  it("Threads maps replies to comments and keeps reposts and quotes", async () => {
    const c = ctx("th1", [(u) => (u.pathname === "/v1.0/th1/insights" ? json({ data: ["views", "likes", "replies", "reposts", "quotes", "shares"].map((name, i) => ({ name, values: [{ value: (i + 1) * 10 }] })) }) : undefined)]);
    expect(await FETCHERS.threads(c)).toEqual({ views: 10, likes: 20, comments: 30, reposts: 40, quotes: 50, shares: 60, extra: {}, unavailable: [] });
  });

  it("YouTube reads public statistics, or reports them unavailable without the read permission", async () => {
    const ok = ctx("yt1", [(u) => (u.pathname === "/youtube/v3/videos" ? json({ items: [{ statistics: { viewCount: "321", likeCount: "9", commentCount: "2" } }] }) : undefined)]);
    expect(await FETCHERS.youtube(ok)).toEqual({ views: 321, likes: 9, comments: 2, extra: {}, unavailable: [] });
    const no = ctx("yt1", [() => json({ error: { code: 403, message: "Request had insufficient authentication scopes." } }, 403)]);
    expect(await FETCHERS.youtube(no)).toEqual({ extra: {}, unavailable: ["views", "likes", "comments"] });
  });

  it("YouTube says a video is gone when the channel can no longer see it", async () => {
    const gone = ctx("yt1", [(u) => (u.pathname === "/youtube/v3/videos" ? json({ items: [] }) : undefined)]);
    await expect(FETCHERS.youtube(gone)).rejects.toThrow(/not found/);
  });

  it("YouTube adds shares, watch time and subscribers from YouTube Analytics when it answers", async () => {
    let asked: URL | null = null;
    const c = ctx("yt-1_a", [
      (u) => (u.pathname === "/youtube/v3/videos" ? json({ items: [{ statistics: { viewCount: "321", likeCount: "9", commentCount: "2" } }] }) : undefined),
      (u) =>
        u.host === "youtubeanalytics.googleapis.com"
          ? ((asked = u),
            json({
              columnHeaders: ["estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage", "shares", "subscribersGained"].map((name) => ({ name })),
              rows: [[410, 42, 63.5, 7, 3]],
            }))
          : undefined,
    ]);
    expect(await FETCHERS.youtube(c)).toEqual({ views: 321, likes: 9, comments: 2, shares: 7, extra: { watch_minutes: 410, avg_view_seconds: 42, avg_view_percent: 63.5, subscribers_gained: 3 }, unavailable: [] });
    // The video's whole life, for the signed-in channel.
    expect(asked!.searchParams.get("ids")).toBe("channel==MINE");
    expect(asked!.searchParams.get("filters")).toBe("video==yt-1_a");
    expect(asked!.searchParams.get("startDate")).toBe("2005-02-14");
    // A report with no rows yet (a new video) changes nothing.
    const fresh = ctx("yt1", [
      (u) => (u.pathname === "/youtube/v3/videos" ? json({ items: [{ statistics: { viewCount: "1" } }] }) : undefined),
      (u) => (u.host === "youtubeanalytics.googleapis.com" ? json({ columnHeaders: [{ name: "shares" }] }) : undefined),
    ]);
    expect(await FETCHERS.youtube(fresh)).toEqual({ views: 1, likes: undefined, comments: undefined, extra: {}, unavailable: [] });
  });

  it("TikTok waits for an inbox post to be posted, then reads its stats by the real video id", async () => {
    const waiting = ctx("v_inbox_file~1", [(u) => (u.pathname === "/v2/post/publish/status/fetch/" ? json({ data: { status: "SEND_TO_USER_INBOX" }, error: { code: "ok" } }) : undefined)]);
    expect(await FETCHERS.tiktok(waiting)).toEqual({ extra: {}, unavailable: [], notYetPosted: true });
    const posted = ctx("v_inbox_file~1", [
      (u) => (u.pathname === "/v2/post/publish/status/fetch/" ? json({ data: { status: "PUBLISH_COMPLETE", publicaly_available_post_id: [7123] }, error: { code: "ok" } }) : undefined),
      (u, i) => (u.pathname === "/v2/video/query/" && JSON.parse(String(i.body)).filters.video_ids[0] === "7123" ? json({ data: { videos: [{ id: "7123", view_count: 50, like_count: 5, comment_count: 1, share_count: 2 }] }, error: { code: "ok" } }) : undefined),
    ]);
    expect(await FETCHERS.tiktok(posted)).toEqual({ views: 50, likes: 5, comments: 1, shares: 2, extra: {}, unavailable: [], resolvedId: "7123" });
  });
});

describe("refresh schedule", () => {
  const h = 3600_000;
  it("checks new posts hourly, then less often, and stops after 90 days", () => {
    const now = Date.parse("2026-10-05T12:00:00Z");
    expect(nextFetchAt(now - 2 * h, now)!.getTime()).toBe(now + h);
    expect(nextFetchAt(now - 3 * 24 * h, now)!.getTime()).toBe(now + 6 * h);
    expect(nextFetchAt(now - 10 * 24 * h, now)!.getTime()).toBe(now + 24 * h);
    expect(nextFetchAt(now - 60 * 24 * h, now)!.getTime()).toBe(now + 7 * 24 * h);
    expect(nextFetchAt(now - 91 * 24 * h, now)).toBeNull();
  });
});

describe("Bluesky stats", () => {
  it("reads likes, replies, reposts, quotes and bookmarks from Bluesky's public API by the post's address", async () => {
    const c = ctx("at://did:plc:abc/app.bsky.feed.post/xyz", [
      (url) => (url.pathname.endsWith("app.bsky.feed.getPosts") ? json({ posts: [{ likeCount: 9, replyCount: 2, repostCount: 3, quoteCount: 1, bookmarkCount: 4 }] }) : undefined),
    ]);
    expect(await FETCHERS.bluesky(c)).toMatchObject({ likes: 9, comments: 2, reposts: 3, quotes: 1, saves: 4, unavailable: [] });
    expect(c.calls).toEqual(["GET /xrpc/app.bsky.feed.getPosts"]);
  });

  it("a post that's gone reads as not found", async () => {
    const c = ctx("at://x", [(url) => (url.pathname.endsWith("getPosts") ? json({ posts: [] }) : undefined)]);
    await expect(FETCHERS.bluesky(c)).rejects.toThrow(/not found/);
  });
});

describe("X stats", () => {
  it("reads views, likes, replies, reposts, quotes and bookmarks with the account's own access", async () => {
    let auth = "";
    const c = ctx("1850000000000000001", [
      (url, init) => {
        if (url.pathname !== "/2/tweets/1850000000000000001") return undefined;
        auth = String((init.headers as Record<string, string>).Authorization);
        expect(url.searchParams.get("tweet.fields")).toBe("public_metrics");
        return json({ data: { id: "1850000000000000001", public_metrics: { impression_count: 1200, like_count: 40, reply_count: 5, retweet_count: 7, quote_count: 2, bookmark_count: 3 } } });
      },
    ]);
    expect(await FETCHERS.x(c)).toMatchObject({ views: 1200, likes: 40, comments: 5, reposts: 7, quotes: 2, saves: 3, unavailable: [] });
    expect(auth).toBe("Bearer tok");
    expect(c.calls).toEqual(["GET /2/tweets/1850000000000000001"]);
  });

  it("a deleted post (200 with errors and no data) reads as not found", async () => {
    const c = ctx("1", [(url) => (url.pathname === "/2/tweets/1" ? json({ errors: [{ detail: "Could not find tweet with id: [1]." }] }) : undefined)]);
    await expect(FETCHERS.x(c)).rejects.toThrow(/not found/);
  });

  it("expired access is flagged so the account is asked to reconnect", async () => {
    const c = ctx("1", [(url) => (url.pathname === "/2/tweets/1" ? json({ title: "Unauthorized", status: 401 }, 401) : undefined)]);
    await expect(FETCHERS.x(c)).rejects.toMatchObject({ expired: true });
  });
});

describe("X refresh schedule (lean)", () => {
  const h = 3600_000;
  it("reads on publishing, a day later, then every 7 days to 30 days, then stops", () => {
    const now = Date.parse("2026-12-20T12:00:00Z");
    expect(nextFetchAt(now - 2 * h, now, "lean")!.getTime()).toBe(now + 22 * h);
    expect(nextFetchAt(now - 25 * h, now, "lean")!.getTime()).toBe(now + 7 * 24 * h);
    expect(nextFetchAt(now - 10 * 24 * h, now, "lean")!.getTime()).toBe(now + 7 * 24 * h);
    expect(nextFetchAt(now - 31 * 24 * h, now, "lean")).toBeNull();
  });
});

describe("public refresh schedule", () => {
  it("reads public pages every 3 hours on day one, then daily, then weekly, and stops at 30 days", () => {
    const now = Date.parse("2026-10-16T12:00:00Z");
    const h = 3600_000;
    expect(nextFetchAt(now - 2 * h, now, "public")!.getTime()).toBe(now + 3 * h);
    expect(nextFetchAt(now - 3 * 24 * h, now, "public")!.getTime()).toBe(now + 24 * h);
    expect(nextFetchAt(now - 10 * 24 * h, now, "public")!.getTime()).toBe(now + 7 * 24 * h);
    expect(nextFetchAt(now - 31 * 24 * h, now, "public")).toBeNull();
  });
});

describe("LinkedIn stats", () => {
  const page = (platformId: string, routes: Route[]) => ({ ...ctx(platformId, routes), accountExternalId: "organization:101" });
  const member = (platformId: string, routes: Route[]) => ({ ...ctx(platformId, routes), accountExternalId: "m1" });

  it("reads a Page post's share statistics", async () => {
    let asked: URL | null = null;
    const c = page("urn:li:share:9", [
      (u) => (u.pathname === "/rest/organizationalEntityShareStatistics" ? ((asked = u), json({ elements: [{ totalShareStatistics: { impressionCount: 500, uniqueImpressionsCount: 320, likeCount: 12, commentCount: 3, shareCount: 2, clickCount: 40 } }] })) : undefined),
    ]);
    expect(await FETCHERS.linkedin(c)).toEqual({ views: 500, likes: 12, comments: 3, shares: 2, extra: { reach: 320, clicks: 40 }, unavailable: [] });
    expect(asked!.searchParams.get("organizationalEntity")).toBe("urn:li:organization:101");
    expect(asked!.search).toContain("shares=List(urn%3Ali%3Ashare%3A9)");
  });

  it("reads a member's post one number at a time, video posts by their ugcPost id", async () => {
    const counts: Record<string, number> = { IMPRESSION: 900, MEMBERS_REACHED: 610, REACTION: 25, COMMENT: 4, RESHARE: 1 };
    const entities = new Set<string>();
    const c = member("urn:li:ugcPost:7", [
      (u) => {
        if (u.pathname !== "/rest/memberCreatorPostAnalytics") return undefined;
        entities.add(u.searchParams.get("entity")!);
        return json({ elements: [{ count: counts[u.searchParams.get("queryType")!], metricType: u.searchParams.get("queryType") }] });
      },
    ]);
    expect(await FETCHERS.linkedin(c)).toEqual({ views: 900, likes: 25, comments: 4, shares: 1, extra: { reach: 610 }, unavailable: [] });
    expect([...entities]).toEqual(["(ugc:urn:li:ugcPost:7)"]);
  });

  it("leaves the numbers to the public reads for accounts without the permission", async () => {
    const c = member("urn:li:share:9", [(u) => (u.pathname.startsWith("/rest/") ? json({ message: "Not enough permissions to access" }, 403) : undefined)]);
    expect(await FETCHERS.linkedin(c)).toEqual({ extra: {}, unavailable: ["views", "likes", "comments", "shares"] });
  });

  it("stops on expired access instead of reporting nothing", async () => {
    const c = page("urn:li:share:9", [(u) => (u.pathname.startsWith("/rest/") ? json({ message: "Invalid access token" }, 401) : undefined)]);
    await expect(FETCHERS.linkedin(c)).rejects.toMatchObject({ expired: true });
  });
});
