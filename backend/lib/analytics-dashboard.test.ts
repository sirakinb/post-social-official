import { describe, expect, it } from "vitest";
import { accountInsights, buildDashboard, buildUpCurve, cadenceBucket, postsKnownFrom, readIsStale, weekStart, type AccountRow, type FollowerRow, type InsightRow, type KnownRow, type PostRow } from "./analytics-dashboard";

const NOW = Date.parse("2026-10-16T12:00:00Z"); // a Friday
const DAY = 86_400_000;

const post = (id: string, over: Partial<PostRow>): PostRow => ({
  destination_id: id,
  post_id: `p-${id}`,
  platform: "instagram",
  connected_account_id: "ig",
  published_at: new Date(NOW - 2 * DAY).toISOString(),
  caption: "hello",
  live_url: null,
  account: "Maker",
  format: "photo",
  source: "public",
  fetched_at: new Date(NOW - 3600_000).toISOString(),
  next_fetch_at: new Date(NOW + 3600_000).toISOString(),
  ...over,
});
const accounts: AccountRow[] = [
  { id: "ig", platform: "instagram", display_name: "Maker", handle: "maker", avatar_url: null },
  { id: "li", platform: "linkedin", display_name: "Maker", handle: null, avatar_url: null },
];
const followers: FollowerRow[] = [
  { connected_account_id: "ig", day: "2026-09-10", followers: 900, source: "public" },
  { connected_account_id: "ig", day: "2026-10-09", followers: 950, source: "public" },
  { connected_account_id: "ig", day: "2026-10-16", followers: "1000", source: "public" },
];

describe("buildDashboard", () => {
  it("says an X account's followers need a card, instead of counting forever", () => {
    const x: AccountRow = { id: "x", platform: "x", display_name: "Maker", handle: "maker", avatar_url: null };
    const locked = buildDashboard({ now: NOW, days: 30, accounts: [x], followers: [], history: [], refreshesUsed: 0, posts: [], followersNeedCard: ["x"] });
    expect(locked.accounts[0]).toMatchObject({ followers: null, followers_note: "needs_card" });
    const open = buildDashboard({ now: NOW, days: 30, accounts: [x], followers: [], history: [], refreshesUsed: 0, posts: [] });
    expect(open.accounts[0].followers_note).toBeNull();
  });

  const dash = buildDashboard({
    now: NOW,
    days: 30,
    accounts,
    followers,
    history: [],
    refreshesUsed: 1,
    posts: [
      post("a", { likes: 40, comments: 10, views: null }),
      post("b", { likes: 80, comments: 20, published_at: new Date(NOW - 9 * DAY).toISOString(), format: "video", views: "3000" }),
      post("c", { platform: "linkedin", connected_account_id: "li", likes: 5, comments: 1 }),
      post("never-read", { fetched_at: null, likes: null }),
    ],
  });

  it("adds up only numbers that exist, with no invented views", () => {
    // The post whose numbers haven't been read yet is still a post: it adds to the count and to nothing else.
    expect(dash.summary).toMatchObject({ posts: 4, likes: 125, comments: 31, engagements: 156, views: 3000, followers: 1000 });
    expect(dash.posts.find((p) => p.destination_id === "never-read")).toMatchObject({ stats: {}, engagements: 0, engagement_rate: null });
    expect(dash.refreshes_left).toBe(2);
  });

  it("has no reach unless a platform's own API reported it", () => {
    expect(dash.summary.reach).toBeNull();
    expect(dash.posts.every((p) => p.reach === null)).toBe(true);
    const withReach = buildDashboard({
      now: NOW, days: 30, accounts, followers, history: [], refreshesUsed: 0,
      posts: [post("r1", { likes: 4, reach: "320", source: "official" }), post("r2", { likes: 2, reach: 80, source: "official" }), post("r3", { likes: 1 })],
    });
    // r3 has no reach, so a total would leave it out: no total, but each post keeps its own.
    expect(withReach.summary.reach).toBeNull();
    expect(withReach.posts.find((p) => p.destination_id === "r1")).toMatchObject({ reach: 320, source: "official" });
    expect(withReach.posts.find((p) => p.destination_id === "r3")!.reach).toBeNull();
    const allReach = buildDashboard({
      now: NOW, days: 30, accounts, followers, history: [], refreshesUsed: 0,
      posts: [post("r1", { likes: 4, reach: "320", source: "official" }), post("r2", { likes: 2, reach: 80, source: "official" })],
    });
    expect(allReach.summary.reach).toBe(400);
  });

  it("rates a post by its engagements over the followers its account had when it went out, and leaves it unrated without a count", () => {
    // Posted two days ago, when the count was 950 (it is 1,000 today): 50 / 950.
    const a = dash.posts.find((p) => p.destination_id === "a")!;
    expect(a).toMatchObject({ audience: 950, engagement_rate: 0.0526 });
    // Nine days ago the count was 900: 100 / 900.
    expect(dash.posts.find((p) => p.destination_id === "b")).toMatchObject({ audience: 900, engagement_rate: 0.1111 });
    expect(dash.posts.find((p) => p.destination_id === "c")!.engagement_rate).toBeNull();
    expect(dash.summary.engagement_rate).toBe(0.0811); // 150 engagements over 950 + 900
  });

  it("uses the earliest count known for a post from before counting began, so growth since doesn't shrink it", () => {
    const old = buildDashboard({ now: NOW, days: 90, accounts, followers, history: [], refreshesUsed: 0, posts: [post("old", { likes: 90, published_at: new Date(NOW - 60 * DAY).toISOString() })] });
    expect(old.posts[0]).toMatchObject({ audience: 900, engagement_rate: 0.1 });
  });

  it("lists every account with growth, and an account without counts still shows its posts", () => {
    const ig = dash.accounts.find((a) => a.id === "ig")!;
    expect(ig).toMatchObject({ followers: 1000, change_7_days: 50, change_30_days: 100, posts: 3, engagements: 150, source: "public" });
    const li = dash.accounts.find((a) => a.id === "li")!;
    expect(li).toMatchObject({ followers: null, change_30_days: null, posts: 1, engagements: 6 });
  });

  it("measures follower change over the period asked for, and says which days that is", () => {
    const over = (days: number) => buildDashboard({ now: NOW, days, accounts, followers, history: [], refreshesUsed: 0, posts: [] });
    expect(over(7)).toMatchObject({ period_start: "2026-10-09", period_end: "2026-10-16", summary: { follower_change: 50, follower_change_since: null } });
    expect(over(7).accounts[0]).toMatchObject({ change_in_period: 50, change_30_days: 100 });
    expect(over(30).accounts[0].change_in_period).toBe(100);
    expect(over(30).summary).toMatchObject({ follower_change: 100, follower_change_since: null });
    // Counting started 36 days ago, inside a 90-day period: the change runs from the first count.
    expect(over(90).accounts[0]).toMatchObject({ change_in_period: null, change_since_start: 100, tracking_since: "2026-09-10" });
    expect(over(90).summary).toMatchObject({ follower_change: 100, follower_change_since: "2026-09-10" });
  });

  it("groups by week, platform, format, hour and posting cadence", () => {
    expect(dash.weekly.at(-1)!.posts_by_platform).toEqual({ instagram: 2, linkedin: 1 });
    expect(dash.posts_by_platform[0]).toMatchObject({ platform: "instagram", posts: 3 });
    expect(dash.formats.map((f) => f.format)).toEqual(["video", "photo"]);
    expect(dash.best_times).toEqual([{ hour_of_week_utc: 60, posts: 2, engagement_rate: 0.0811, engagements: 150, audience: 1850 }]); // both went out Wednesday noon UTC
  });

  it("how often to post goes by whole weeks only, and counts every post in them", () => {
    const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
    // NOW is Friday Oct 16. The 30 days hold three whole weeks (from Sep 21, Sep 28 and Oct 5),
    // part of the week of Sep 14 and the week still running.
    const posts = [
      post("cut-start", { likes: 500, published_at: ago(29) }),
      post("w1", { likes: 30, published_at: ago(22) }),
      post("w3a", { likes: 10, published_at: ago(8) }),
      post("w3b", { likes: 10, published_at: ago(7) }),
      post("w3c", { likes: undefined, comments: undefined, published_at: ago(6) }), // no numbers yet: still a post that week
      post("running", { likes: 900, published_at: ago(1) }),
    ];
    const d = buildDashboard({ now: NOW, days: 30, accounts, followers, history: [], refreshesUsed: 0, posts });
    expect(d.cadence).toEqual([{ platform: "instagram", platform_name: "Instagram", buckets: [
      { bucket: "1-2", weeks: 1, posts: 1, engagement_rate: 0.0333 }, // 30 over the 900 followers of that week
      { bucket: "3-5", weeks: 1, posts: 3, engagement_rate: 0.0108 }, // 20 over 900 + 950
    ] }]);
    // The bars say which weeks the period only holds part of.
    expect(d.weekly.map((w) => w.cut)).toEqual(["start", null, null, null, "end"]);
    const week = buildDashboard({ now: NOW, days: 7, accounts, followers, history: [], refreshesUsed: 0, posts });
    expect(week.weekly.map((w) => w.cut)).toEqual(["start", "end"]);
    expect(week.cadence).toEqual([]);
  });

  it("knows when numbers were last read and next due", () => {
    expect(dash.updated_at).toBe(new Date(NOW - 3600_000).toISOString());
    expect(dash.next_update_at).toBe(new Date(NOW + 3600_000).toISOString());
  });
});

describe("the engagement rate of several posts", () => {
  // A big account with ordinary posts, and a 12-follower account with one lucky post.
  const two: AccountRow[] = [
    { id: "big", platform: "instagram", display_name: "Big", handle: "big", avatar_url: null },
    { id: "tiny", platform: "instagram", display_name: "Tiny", handle: "tiny", avatar_url: null },
  ];
  const counts: FollowerRow[] = [
    { connected_account_id: "big", day: "2026-10-16", followers: 5000, source: "official" },
    { connected_account_id: "tiny", day: "2026-10-16", followers: 12, source: "official" },
  ];
  const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
  const big = (id: string, days: number, over: Partial<PostRow> = {}) => post(id, { connected_account_id: "big", likes: 25, published_at: ago(days), ...over });
  const lucky = (id: string, days: number) => post(id, { connected_account_id: "tiny", likes: 63, published_at: ago(days), format: "video" });
  const dash = buildDashboard({
    now: NOW, days: 30, accounts: two, followers: counts, history: [], refreshesUsed: 0,
    posts: [big("b1", 9), big("b2", 9), big("b3", 9), big("b4", 9), lucky("t1", 9)],
    previousPosts: [big("o1", 40), lucky("o2", 40), lucky("o3", 41)],
    knownFrom: [{ connected_account_id: "big", from: NOW - 80 * DAY }, { connected_account_id: "tiny", from: NOW - 80 * DAY }],
  });

  it("weighs each post by its account's followers, so a tiny account can't run the figure", () => {
    // 163 engagements over 20,012 followers reached. A plain average of the posts' rates is 105%.
    expect(dash.summary.engagement_rate).toBe(0.0081);
    expect(dash.posts.find((p) => p.destination_id === "t1")!.engagement_rate).toBe(5.25); // the post's own rate stays
    expect(dash.weekly.at(-2)!.engagement_rate).toBe(0.0081); // the week before the one still running
    expect(dash.best_times).toEqual([{ hour_of_week_utc: 60, posts: 5, engagement_rate: 0.0081, engagements: 163, audience: 20012 }]);
    expect(dash.cadence[0].buckets).toEqual([{ bucket: "3-5", weeks: 1, posts: 5, engagement_rate: 0.0081 }]);
  });

  it("leaves one account's rate as the average of its posts", () => {
    expect(dash.accounts.find((a) => a.id === "big")!.engagement_rate).toBe(0.005);
    expect(dash.accounts.find((a) => a.id === "tiny")!.engagement_rate).toBe(5.25);
    expect(dash.formats).toEqual([{ format: "video", posts: 1, engagement_rate: 5.25 }, { format: "photo", posts: 4, engagement_rate: 0.005 }]);
  });

  it("compares periods the same way", () => {
    // Before: 151 engagements over 5,024 followers reached is 3%, where a plain average said 350%.
    expect(dash.comparison).toMatchObject({ current: { engagement_rate: 0.0081 }, previous: { engagement_rate: 0.0301 } });
  });
});

describe("this period against the one before", () => {
  const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
  const two: AccountRow[] = [
    { id: "ig", platform: "instagram", display_name: "Maker", handle: "maker", avatar_url: null },
    { id: "new", platform: "instagram", display_name: "Side project", handle: "side", avatar_url: null },
  ];
  const now = [
    post("n1", { likes: 30, views: 400, published_at: ago(3) }),
    post("n2", { likes: 30, views: 600, published_at: ago(10) }),
    post("x1", { connected_account_id: "new", likes: 500, views: 9000, published_at: ago(2) }),
  ];
  const before = [
    post("b1", { likes: 50, views: 800, published_at: ago(40) }),
    post("x0", { connected_account_id: "new", likes: 1, views: 10, published_at: ago(35) }), // all that is known of it
  ];
  const build = (knownFrom: Array<{ connected_account_id: string; from: number | null }> | undefined, previousPosts: PostRow[] | undefined = before) =>
    buildDashboard({ now: NOW, days: 30, accounts: two, followers, history: [], refreshesUsed: 0, posts: now, previousPosts, knownFrom });

  it("compares only the accounts whose posts are known for both periods, and names the rest", () => {
    const dash = build([{ connected_account_id: "ig", from: NOW - 80 * DAY }, { connected_account_id: "new", from: NOW - 36 * DAY }]);
    expect(dash.comparison).toMatchObject({
      period_start: "2026-08-17",
      period_end: "2026-09-16",
      accounts: 1,
      left_out: [{ id: "new", name: "Side project", handle: "side" }],
      current: { posts: 2, engagements: 60, views: 1000, engagement_rate: 0.0324 }, // over 950 + 900
      previous: { posts: 1, engagements: 50, views: 800, engagement_rate: 0.0556 }, // over the 900 of its time
    });
    // The headline numbers still cover every account.
    expect(dash.summary).toMatchObject({ posts: 3, engagements: 560, views: 10000 });
  });

  it("counts every account once all of them go back far enough", () => {
    const dash = build([{ connected_account_id: "ig", from: NOW - 80 * DAY }, { connected_account_id: "new", from: NOW - 60 * DAY }]);
    expect(dash.comparison).toMatchObject({ accounts: 2, left_out: [], current: { posts: 3, engagements: 560 }, previous: { posts: 2, engagements: 51 } });
  });

  it("makes no comparison when no account goes back far enough, or the earlier posts weren't read", () => {
    expect(build([{ connected_account_id: "ig", from: NOW - 59 * DAY }, { connected_account_id: "new", from: null }]).comparison).toBeNull();
    expect(build(undefined).comparison).toBeNull();
    const unread = buildDashboard({ now: NOW, days: 30, accounts: two, followers, history: [], refreshesUsed: 0, posts: now, knownFrom: [{ connected_account_id: "ig", from: NOW - 80 * DAY }] });
    expect(unread.comparison).toBeNull();
  });

  it("knows how far back an account's posts go", () => {
    const row = (over: Partial<KnownRow>): KnownRow => ({ connected_account_id: "ig", connected_at: ago(200), read: true, last_synced_at: ago(0), oldest_outside: ago(70), known_90: 40, ...over });
    // Fewer posts than one read takes: everything in the read's 90 days is known.
    expect(postsKnownFrom(row({}), NOW)).toBe(NOW - 90 * DAY);
    // Older posts that were kept push it further back.
    expect(postsKnownFrom(row({ oldest_outside: ago(150) }), NOW)).toBe(NOW - 150 * DAY);
    // A busy account: reads stop at the newest 100, so only back to the oldest post kept.
    expect(postsKnownFrom(row({ known_90: 130, oldest_outside: ago(55) }), NOW)).toBe(NOW - 55 * DAY);
    expect(postsKnownFrom(row({ known_90: 130, oldest_outside: null }), NOW)).toBeNull();
    // Not read for days (a login that stopped working): its newest posts are missing.
    expect(postsKnownFrom(row({ last_synced_at: ago(4) }), NOW)).toBeNull();
    expect(postsKnownFrom(row({ last_synced_at: ago(1) }), NOW)).toBe(NOW - 91 * DAY);
    // Not read through the platform at all (LinkedIn, X without a card), or never read so far
    // (it can't be, or hasn't been yet): its posts made here, from when it was connected.
    expect(postsKnownFrom(row({ last_synced_at: null }), NOW)).toBe(NOW - 200 * DAY);
    expect(postsKnownFrom(row({ read: false, last_synced_at: null, connected_at: new Date(NOW - 12 * DAY) }), NOW)).toBe(NOW - 12 * DAY);
  });

  it("says when an account's numbers have stopped coming in, and gives that as the reason it is left out", () => {
    expect(readIsStale({ read: true, last_synced_at: ago(4) }, NOW)).toBe(true);
    expect(readIsStale({ read: true, last_synced_at: ago(1) }, NOW)).toBe(false);
    expect(readIsStale({ read: false, last_synced_at: null }, NOW)).toBe(false);
    const dash = buildDashboard({
      now: NOW, days: 30, history: [], refreshesUsed: 0, posts: now, previousPosts: before, followers,
      accounts: [{ ...two[0], health: "connected" }, { ...two[1], health: "needs_attention" }],
      knownFrom: [
        { connected_account_id: two[0].id, from: NOW - 80 * DAY, read: true, last_read_at: ago(0), stale: false },
        { connected_account_id: two[1].id, from: null, read: true, last_read_at: ago(6), stale: true },
      ],
    });
    expect(dash.accounts.map((a) => [a.needs_reconnecting, a.read_stale, a.last_read_at])).toEqual([[false, false, ago(0)], [true, true, ago(6)]]);
    expect(dash.comparison!.left_out).toEqual([expect.objectContaining({ id: two[1].id, reason: "not_read" })]);
    // The follower count says which day it is from.
    expect(dash.accounts[0].followers_as_of).toBe(followers.filter((f) => f.connected_account_id === two[0].id).at(-1)!.day);
    // An account that is simply new is left out for that reason.
    const fresh = buildDashboard({ now: NOW, days: 30, history: [], refreshesUsed: 0, posts: now, previousPosts: before, followers, accounts: two,
      knownFrom: [{ connected_account_id: two[0].id, from: NOW - 80 * DAY, read: true }, { connected_account_id: two[1].id, from: NOW - 5 * DAY, read: true }] });
    expect(fresh.comparison!.left_out[0]).toMatchObject({ reason: "too_new" });
  });

  it("has a 15-day period", () => {
    expect(buildDashboard({ now: NOW, days: 15, accounts: two, followers, history: [], refreshesUsed: 0, posts: now }).period_start).toBe("2026-10-01");
  });
});

describe("helpers", () => {
  it("weeks start on Monday (UTC) and cadence falls in buckets", () => {
    expect(new Date(weekStart(NOW)).toISOString()).toBe("2026-10-12T00:00:00.000Z");
    expect([1, 3, 6, 11].map(cadenceBucket)).toEqual(["1-2", "3-5", "6-10", "11+"]);
  });
});

describe("buildUpCurve", () => {
  it("shows the share of 30-day engagements reached by each day, only from posts with 30 days of numbers", () => {
    const published = "2026-08-01T10:00:00.000Z";
    const history = [
      { destination_id: "old", day: "2026-08-01", likes: 50 },
      { destination_id: "old", day: "2026-08-02", likes: 70 },
      { destination_id: "old", day: "2026-08-03", likes: 80 },
      { destination_id: "old", day: "2026-08-07", likes: 90 },
      { destination_id: "old", day: "2026-08-14", likes: 95 },
      { destination_id: "old", day: "2026-08-30", likes: 100 },
      { destination_id: "young", day: "2026-08-01", likes: 5 },
    ];
    const curve = buildUpCurve([{ destination_id: "old", published_at: published }, { destination_id: "young", published_at: published }], history);
    expect(curve).toEqual([
      { day: 1, share: 0.5, posts: 1 },
      { day: 2, share: 0.7, posts: 1 },
      { day: 3, share: 0.8, posts: 1 },
      { day: 7, share: 0.9, posts: 1 },
      { day: 14, share: 0.95, posts: 1 },
      { day: 30, share: 1, posts: 1 },
    ]);
  });

  it("is empty until a post has 30 days of numbers", () => {
    expect(buildUpCurve([{ destination_id: "x", published_at: "2026-10-10T00:00:00Z" }], [{ destination_id: "x", day: "2026-10-10", likes: 1 }])).toBeNull();
  });
});

describe("whole-account analytics", () => {
  const insight = (day: string, over: Partial<InsightRow>): InsightRow => ({ connected_account_id: "ig", day, views: null, reach: null, profile_views: null, interactions: null, engaged: null, ...over });

  it("adds posts made outside Post Social to the totals and marks them", () => {
    const dash = buildDashboard({
      now: NOW,
      days: 30,
      accounts,
      followers,
      history: [],
      refreshesUsed: 0,
      posts: [post("ours", { likes: 10 }), post("outside:1", { post_id: "", likes: 30, source: "official", outside: true, live_url: "https://instagram.com/p/1" })],
    });
    expect(dash.posts.map((p) => [p.destination_id, p.outside])).toEqual([["ours", false], ["outside:1", true]]);
    expect(dash.summary.posts).toBe(2);
    expect(dash.summary.engagements).toBe(40);
    expect(dash.accounts.find((a) => a.id === "ig")).toMatchObject({ posts: 2, outside_posts: 1 });
  });

  it("says which accounts count only the posts made in Post Social", () => {
    const build = (knownFrom?: Array<{ connected_account_id: string; from: number | null; read?: boolean }>) =>
      buildDashboard({ now: NOW, days: 30, accounts, followers, history: [], refreshesUsed: 0, posts: [post("ours", { likes: 10 })], knownFrom });
    // LinkedIn isn't read through the platform: only what was posted here is known for it.
    const dash = build([{ connected_account_id: "ig", from: NOW - 80 * DAY, read: true }, { connected_account_id: "li", from: NOW - 80 * DAY, read: false }]);
    expect(dash.accounts.map((a) => [a.id, a.only_made_here])).toEqual([["ig", false], ["li", true]]);
    // Nothing is claimed where it isn't known.
    expect(build().accounts.every((a) => !a.only_made_here)).toBe(true);
    expect(build([{ connected_account_id: "li", from: null }]).accounts.every((a) => !a.only_made_here)).toBe(true);
  });

  it("carries a YouTube video's watch time and its id when the channel can be managed", () => {
    const dash = buildDashboard({
      now: NOW,
      days: 30,
      accounts: [],
      followers: [],
      history: [],
      refreshesUsed: 0,
      posts: [post("yt", { platform: "youtube", views: 900, watch_minutes: "410.5", avg_view_seconds: 42, avg_view_percent: "63.5", youtube_video_id: "a-b_c1" }), post("ig", { likes: 1 })],
    });
    expect(dash.posts.find((p) => p.destination_id === "yt")).toMatchObject({ watch_minutes: 410.5, avg_view_seconds: 42, avg_view_percent: 63.5, youtube_video_id: "a-b_c1" });
    expect(dash.posts.find((p) => p.destination_id === "ig")).toMatchObject({ watch_minutes: null, avg_view_seconds: null, youtube_video_id: null });
  });

  it("carries watch time for posts made outside Post Social too: an Instagram Reel and a YouTube video", () => {
    const dash = buildDashboard({
      now: NOW,
      days: 30,
      accounts: [],
      followers: [],
      history: [],
      refreshesUsed: 0,
      posts: [
        post("outside:reel", { post_id: "", outside: true, source: "official", views: 1200, watch_minutes: "126.90", avg_view_seconds: "8.5", avg_view_percent: null }),
        post("outside:video", { post_id: "", outside: true, source: "official", platform: "youtube", views: 900, watch_minutes: "640", avg_view_seconds: "43", avg_view_percent: "61.5" }),
      ],
    });
    expect(dash.posts.find((p) => p.destination_id === "outside:reel")).toMatchObject({ outside: true, watch_minutes: 126.9, avg_view_seconds: 8.5, avg_view_percent: null });
    expect(dash.posts.find((p) => p.destination_id === "outside:video")).toMatchObject({ outside: true, watch_minutes: 640, avg_view_seconds: 43, avg_view_percent: 61.5 });
  });

  it("says how many posts a rate covers: one without numbers has none", () => {
    const dash = buildDashboard({ now: NOW, days: 30, accounts, followers, history: [], refreshesUsed: 0, posts: [post("read", { likes: 10 }), post("unread", { likes: undefined, comments: undefined })] });
    const none = dash.posts.filter((p) => p.engagement_rate === null).length;
    expect(dash.summary.posts).toBe(2);
    expect(dash.summary.rated_posts).toBe(2 - none);
    expect(dash.accounts.find((a) => a.id === "ig")).toMatchObject({ posts: 2, rated_posts: 2 - none });
  });

  it("totals an account's own numbers and averages its reach per day", () => {
    expect(accountInsights([])).toBeNull();
    expect(accountInsights([insight("2026-10-14", {})])).toBeNull();
    expect(accountInsights([insight("2026-10-15", { views: 100, reach: 40, profile_views: 3, interactions: "12" }), insight("2026-10-14", { views: "50", reach: 20 })])).toEqual({
      days: 2,
      views: 150,
      profile_views: 3,
      interactions: 12,
      engaged: null,
      reach_per_day: 30,
      watch_minutes: null,
      subscribers_gained: null,
      subscribers_lost: null,
      since: "2026-10-14",
      until: "2026-10-15",
    });
    // A YouTube channel: what YouTube Analytics counts each day, added up over the period.
    expect(accountInsights([insight("2026-10-15", { views: 100, watch_minutes: "240", subscribers_gained: 5, subscribers_lost: 1 }), insight("2026-10-14", { watch_minutes: 60, subscribers_gained: 2 })])).toMatchObject({
      views: 100,
      watch_minutes: 300,
      subscribers_gained: 7,
      subscribers_lost: 1,
      reach_per_day: null,
    });
  });

  it("gives each account its insights for the period and its audience", () => {
    const dash = buildDashboard({
      now: NOW,
      days: 7,
      accounts,
      followers,
      history: [],
      refreshesUsed: 0,
      posts: [],
      insights: [insight("2026-10-15", { views: 100 }), insight("2026-09-01", { views: 999 })],
      audiences: [{ connected_account_id: "ig", breakdowns: { country: [{ label: "US", value: 5 }] }, fetched_at: "2026-10-15T00:00:00Z" }],
    });
    const ig = dash.accounts.find((a) => a.id === "ig")!;
    expect(ig.insights).toMatchObject({ days: 1, views: 100 });
    expect(ig.audience).toEqual({ country: [{ label: "US", value: 5 }] });
    expect(dash.accounts.find((a) => a.id === "li")).toMatchObject({ insights: null, audience: null });
  });
});
