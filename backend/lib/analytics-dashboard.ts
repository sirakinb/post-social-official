// Everything the Analytics page shows, in one read: headline numbers, engagement over time,
// posting volume, each account's followers and growth, each post's results, the best times
// and formats, how often to post, and how engagement builds up after posting.
//
// Only numbers a platform reported are used: a post or account with no number for
// something adds nothing to it (no invented zeros), so totals cover what exists.
import { ApiError, membership, type Caller, type Sql } from "./access";
import { xNeedsCard } from "./x-billing";
import { publicHandle } from "./connections/handles";
import { DISPLAY_NAMES, type Platform } from "./connections/platforms";
import { YOUTUBE_MANAGE_SCOPE } from "./connections/youtube-access";

export const DASHBOARD_PERIODS = { last_7_days: 7, last_15_days: 15, last_30_days: 30, last_90_days: 90 } as const;
export const REFRESHES_PER_DAY = 3;
const COUNTERS = ["views", "likes", "comments", "shares", "saves", "reposts", "quotes"] as const;
type Counter = (typeof COUNTERS)[number];
export type Stats = Partial<Record<Counter, number>>;
export type Source = "official" | "public" | "mixed";
export type Format = "video" | "carousel" | "photo" | "text";

export type PostRow = {
  destination_id: string;
  post_id: string;
  platform: Platform;
  connected_account_id: string;
  published_at: string;
  caption: string | null;
  live_url: string | null;
  account: string;
  format: Format;
  source: Source | null;
  reach?: number | string | null; // people who saw it, where the platform's own API reports it
  fetched_at: string | null;
  next_fetch_at: string | null;
  // How long it was watched, over its life: minutes watched, and how long and how much of it
  // people watch on average (YouTube videos; Instagram Reels and Facebook videos, without
  // the percent).
  watch_minutes?: number | string | null;
  avg_view_seconds?: number | string | null;
  avg_view_percent?: number | string | null;
  // Posted on the account outside Post Social (whole-account analytics, account_posts).
  outside?: boolean;
  // A YouTube video's id, when its channel allowed managing it: the video can then be changed
  // or deleted from here (backend/lib/youtube/videos.ts).
  youtube_video_id?: string | null;
} & Partial<Record<Counter, number | string | null>>;

export type AccountRow = { id: string; platform: Platform; display_name: string; handle: string | null; avatar_url: string | null; health?: string | null };
export type FollowerRow = { connected_account_id: string; day: string; followers: number | string; source: "official" | "public" };
export type DayRow = { destination_id: string; day: string } & Partial<Record<Counter, number | string | null>>;
// One day of an account's own numbers, and its latest audience (whole-account analytics).
// watch_minutes, subscribers_gained and subscribers_lost are YouTube's (YouTube Analytics).
type Count = number | string | null;
export type InsightRow = {
  connected_account_id: string;
  day: string;
  views: Count;
  reach: Count;
  profile_views: Count;
  interactions: Count;
  engaged: Count;
  watch_minutes?: Count;
  subscribers_gained?: Count;
  subscribers_lost?: Count;
};
export type Breakdown = Array<{ label: string; value: number }>;
// traffic: where a YouTube channel's views came from.
export type AudienceRow = { connected_account_id: string; breakdowns: Partial<Record<"age" | "gender" | "country" | "city" | "traffic", Breakdown>>; fetched_at: string };

const DAY = 86_400_000;
// One read of an account takes its newest 100 posts from the last 90 days (MAX_POSTS and
// LOOKBACK_DAYS in worker/src/analytics/account.ts). Change them together.
const READ_POSTS = 100;
const READ_DAYS = 90;
// Accounts are read twice a day. One not read for this long (a login that stopped working)
// is missing its newest posts, so it can't be compared either.
const READ_STALE_DAYS = 3;

// What is known about how far back an account's posts go.
export type KnownRow = {
  connected_account_id: string;
  connected_at: string | Date;
  read: boolean; // its posts are read through the platform's own API, and have been at least once
  last_synced_at: string | Date | null;
  oldest_outside: string | Date | null; // the oldest post kept that was made outside Post Social
  known_90: number | string; // posts known from the last 90 days, made here or outside
};

// The moment from which every post on an account is known, or null when that can't be said.
// A comparison with an earlier period only counts accounts known from before that period:
// anything else would show a jump that is really just missing history.
// Whether an account that is read through its platform hasn't been for READ_STALE_DAYS: its
// newest posts and numbers are missing (a login that stopped working, or a limit used up).
export const readIsStale = (row: Pick<KnownRow, "read" | "last_synced_at">, now = Date.now()) =>
  Boolean(row.read && row.last_synced_at && now - new Date(row.last_synced_at).getTime() > READ_STALE_DAYS * DAY);

export function postsKnownFrom(row: KnownRow, now = Date.now()): number | null {
  const at = (value: string | Date) => new Date(value).getTime();
  // Not read through the platform (LinkedIn, and X without a card): only posts made here exist for it, in any
  // period, and those are complete from the day it was connected.
  if (!row.read || !row.last_synced_at) return at(row.connected_at);
  if (now - at(row.last_synced_at) > READ_STALE_DAYS * DAY) return null; // its newest posts are missing
  const oldest = row.oldest_outside ? at(row.oldest_outside) : null;
  // Fewer posts than one read takes: the last read saw them all, so everything back to the
  // start of its window is known (and further, when older posts were kept).
  if (Number(row.known_90) < READ_POSTS) return Math.min(at(row.last_synced_at) - READ_DAYS * DAY, oldest ?? Infinity);
  // A busy account: each read stops at the newest 100, so the oldest post kept marks how far
  // back is known.
  return oldest;
}

const round = (n: number, digits = 4) => Math.round(n * 10 ** digits) / 10 ** digits;

export function statsOf(row: Partial<Record<Counter, number | string | null>>): Stats {
  const out: Stats = {};
  for (const key of COUNTERS) if (row[key] !== null && row[key] !== undefined) out[key] = Number(row[key]);
  return out;
}

// Every interaction the platform reported: likes, comments, shares, reposts, quotes, saves.
export const engagementsOf = (s: Stats) => (s.likes ?? 0) + (s.comments ?? 0) + (s.shares ?? 0) + (s.reposts ?? 0) + (s.quotes ?? 0) + (s.saves ?? 0);
const hasEngagement = (s: Stats) => ["likes", "comments", "shares", "reposts", "quotes", "saves"].some((k) => s[k as Counter] !== undefined);

// Monday 00:00 UTC of the week holding `ms`.
export function weekStart(ms: number) {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
}
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function cadenceBucket(postsInWeek: number) {
  if (postsInWeek <= 2) return "1-2";
  if (postsInWeek <= 5) return "3-5";
  if (postsInWeek <= 10) return "6-10";
  return "11+";
}
export const CADENCE_BUCKETS = ["1-2", "3-5", "6-10", "11+"] as const;
// Points on the build-up curve, in days after posting.
export const BUILD_UP_DAYS = [1, 2, 3, 7, 14, 30] as const;

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

export function buildDashboard(input: {
  now: number;
  days: number;
  posts: PostRow[];
  accounts: AccountRow[];
  followers: FollowerRow[];
  history: DayRow[]; // day-by-day numbers for the build-up curve
  refreshesUsed: number;
  // Platforms whose follower counts need a card here (X: paid reads, so paying workspaces only).
  followersNeedCard?: Platform[];
  insights?: InsightRow[]; // each account's daily numbers in the period
  audiences?: AudienceRow[];
  // For the comparison with the period just before: that period's posts, and from when each
  // account's posts are known (postsKnownFrom). Without both there is no comparison.
  previousPosts?: PostRow[];
  // read: false for an account whose own posts aren't read through its platform (LinkedIn, and
  // X on a workspace without a card):
  // only the posts made in Post Social are known for it.
  // last_read_at: when the platform last answered for the whole account. stale: that was too
  // long ago for its newest posts to be there.
  knownFrom?: Array<{ connected_account_id: string; from: number | null; read?: boolean; last_read_at?: string | null; stale?: boolean }>;
}) {
  const { now, days } = input;
  const since = now - days * DAY;

  // Each account's follower counts, oldest first.
  const series = new Map<string, Array<{ day: string; followers: number; source: string }>>();
  for (const f of [...input.followers].sort((a, b) => a.day.localeCompare(b.day))) {
    const list = series.get(f.connected_account_id) ?? [];
    list.push({ day: f.day, followers: Number(f.followers), source: f.source });
    series.set(f.connected_account_id, list);
  }
  const followersOn = (id: string, dayIso: string) => {
    const list = series.get(id);
    if (!list?.length) return undefined;
    let found = list[0].followers;
    for (const point of list) if (point.day <= dayIso) found = point.followers;
    return found;
  };

  // Posts with numbers; a post's rate is its engagements over the followers its account had
  // on the day it went out (the earliest count known, for a post from before counting began).
  // Dividing every post by today's count would make an account's older posts look weaker
  // the more it has grown since, and its chart climb for that reason alone.
  // A post whose numbers haven't been read yet is still a post: it counts toward how many
  // went out, with no numbers, the same as list_analytics counts it.
  const build = (rows: PostRow[]) => rows
    .map((p) => {
      const stats = statsOf(p);
      const engagements = engagementsOf(stats);
      const followers = followersOn(p.connected_account_id, isoDay(Date.parse(p.published_at)));
      const rate = followers && hasEngagement(stats) ? engagements / followers : null;
      return {
        destination_id: p.destination_id,
        post_id: p.post_id,
        platform: p.platform,
        platform_name: DISPLAY_NAMES[p.platform],
        account_id: p.connected_account_id,
        account: p.account,
        caption: p.caption ?? "",
        live_url: p.live_url,
        format: p.format,
        published_at: p.published_at,
        stats,
        reach: p.reach === null || p.reach === undefined ? null : Number(p.reach),
        watch_minutes: numberOrNull(p.watch_minutes),
        avg_view_seconds: numberOrNull(p.avg_view_seconds),
        avg_view_percent: numberOrNull(p.avg_view_percent),
        engagements,
        // The followers the rate is taken over; null when the account has no count.
        audience: followers ?? null,
        engagement_rate: rate === null ? null : round(rate),
        source: (p.source ?? "official") as Source,
        outside: Boolean(p.outside),
        youtube_video_id: p.youtube_video_id ?? null,
      };
    })
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
  const posts = build(input.posts);

  // The rate of a group of posts: their engagements added up, over the followers they went
  // out to (each post counts its account's followers). A plain average of the posts' own
  // rates lets a tiny account run the figure: 5 likes on 12 followers is 42%, and a handful
  // of those once turned a workspace's 0.7% into 13%. For one account this is the same as the
  // average of its posts. null when no post in the group can be rated.
  const rateOf = (list: typeof posts) => {
    let engagements = 0;
    let audience = 0;
    for (const p of list) {
      if (p.engagement_rate === null) continue;
      engagements += p.engagements;
      audience += p.audience ?? 0;
    }
    return audience ? round(engagements / audience) : null;
  };
  const rated = (list: typeof posts) => list.filter((p) => p.engagement_rate !== null);

  const sum = (key: Counter) => posts.reduce((total, p) => total + (p.stats[key] ?? 0), 0);
  // The headline numbers of a set of posts, worked out one way for this period, the period
  // before, and the summary.
  const totalsOf = (list: typeof posts) => {
    const reached = list.filter((p) => p.reach !== null);
    return {
      posts: list.length,
      engagements: list.reduce((t, p) => t + p.engagements, 0),
      engagement_rate: rateOf(list),
      views: list.some((p) => p.stats.views !== undefined) ? list.reduce((t, p) => t + (p.stats.views ?? 0), 0) : null,
      // Summed per post, so someone who saw two posts counts twice. Only when every post
      // reports reach: a total missing some posts (Facebook Reels have none) would mislead.
      reach: list.length && reached.length === list.length ? reached.reduce((t, p) => t + p.reach!, 0) : null,
    };
  };
  const totals = totalsOf(posts);

  // Weeks in the period, oldest first.
  const weeks: number[] = [];
  for (let w = weekStart(since); w <= now; w += 7 * DAY) weeks.push(w);
  const weekly = weeks.map((w) => {
    const inWeek = posts.filter((p) => weekStart(Date.parse(p.published_at)) === w);
    const total = (key: Counter) => inWeek.reduce((t, p) => t + (p.stats[key] ?? 0), 0);
    return {
      week_start: isoDay(w),
      // A week the period only holds part of: it began before the period did ("start"), or is
      // still running ("end"). Its bar is lower than a whole week's for that reason alone.
      cut: w < since && w + 7 * DAY > now ? ("both" as const) : w < since ? ("start" as const) : w + 7 * DAY > now ? ("end" as const) : null,
      likes: total("likes"),
      comments: total("comments"),
      shares: total("shares") + total("reposts") + total("quotes"),
      saves: total("saves"),
      views: total("views"),
      // The week's rated posts together, like the summary's; null when none are rated.
      engagement_rate: rateOf(inWeek),
      posts_by_platform: inWeek.reduce<Record<string, number>>((acc, p) => ((acc[p.platform] = (acc[p.platform] ?? 0) + 1), acc), {}),
    };
  });

  const postsByPlatform = Object.entries(posts.reduce<Record<string, number>>((acc, p) => ((acc[p.platform] = (acc[p.platform] ?? 0) + 1), acc), {}))
    .map(([platform, count]) => ({ platform: platform as Platform, platform_name: DISPLAY_NAMES[platform as Platform], posts: count }))
    .sort((a, b) => b.posts - a.posts);

  // Accounts: followers now, growth, and how their posts did. Accounts with no follower
  // count yet still list their posts; the page shows what each has.
  const madeHereOnly = new Set((input.knownFrom ?? []).filter((k) => k.read === false).map((k) => k.connected_account_id));
  const coverage = new Map((input.knownFrom ?? []).map((k) => [k.connected_account_id, k]));
  const accounts = input.accounts.map((a) => {
    const list = series.get(a.id) ?? [];
    const now7 = isoDay(now - 7 * DAY);
    const now30 = isoDay(now - 30 * DAY);
    const periodStart = isoDay(since);
    const current = list.at(-1)?.followers;
    const change = (fromIso: string) => {
      if (current === undefined || !list.length || list[0].day > fromIso) return null;
      const before = followersOn(a.id, fromIso);
      return before === undefined ? null : current - before;
    };
    const mine = posts.filter((p) => p.account_id === a.id);
    return {
      id: a.id,
      platform: a.platform,
      platform_name: DISPLAY_NAMES[a.platform],
      name: a.display_name,
      handle: publicHandle(a.platform, a.handle),
      avatar_url: a.avatar_url,
      followers: current ?? null,
      // Why there's no count: "needs_card" when it's only read for workspaces with a card.
      followers_note: current === undefined && input.followersNeedCard?.includes(a.platform) ? ("needs_card" as const) : null,
      change_7_days: change(now7),
      change_30_days: change(now30),
      // Over the period asked for, like the posts and engagements beside it. null when the
      // counts start inside the period: change_since_start then says what is known.
      change_in_period: change(periodStart),
      // Since the first saved count, when the counts start inside the period.
      change_since_start: current !== undefined && list.length > 1 ? current - list[0].followers : null,
      tracking_since: list[0]?.day ?? null,
      posts: mine.length,
      engagements: mine.reduce((t, p) => t + p.engagements, 0),
      engagement_rate: rateOf(mine),
      // How many of those posts the rate covers: one with no numbers, or no follower count to
      // divide by, has no rate.
      rated_posts: rated(mine).length,
      source: list.at(-1)?.source ?? (mine[0]?.source ?? null),
      history: list.filter((point) => point.day >= isoDay(since)).map((point) => ({ day: point.day, followers: point.followers })),
      insights: accountInsights((input.insights ?? []).filter((d) => d.connected_account_id === a.id && d.day >= isoDay(since))),
      audience: input.audiences?.find((au) => au.connected_account_id === a.id)?.breakdowns ?? null,
      outside_posts: mine.filter((p) => p.outside).length,
      // Only the posts made in Post Social are known for this account: its platform's other
      // posts aren't read, so posts, engagements and the rate above leave them out.
      only_made_here: madeHereOnly.has(a.id),
      // The login stopped working: nothing new is read until the account is reconnected.
      needs_reconnecting: a.health === "needs_attention",
      // When the platform last answered for the whole account (null when it isn't read that
      // way), and whether that is too long ago for the numbers to be current.
      last_read_at: coverage.get(a.id)?.last_read_at ?? null,
      read_stale: Boolean(coverage.get(a.id)?.stale),
      // The day the follower count is from: it is the latest saved, which may not be today.
      followers_as_of: list.at(-1)?.day ?? null,
    };
  });
  const followersTotal = accounts.reduce((t, a) => t + (a.followers ?? 0), 0);
  const followerChange = accounts.reduce((t, a) => t + (a.change_in_period ?? a.change_since_start ?? 0), 0);
  // When an account's counts start inside the period, its change runs from its first count.
  const shortHistory = accounts.filter((a) => a.change_in_period === null && a.tracking_since).map((a) => a.tracking_since!).sort();

  // Best times: the rate of the posts that went out in each hour of the week (UTC; the page
  // shifts it to local time). engagements and audience (the followers those posts went out
  // to) let the page join hours into wider slots without losing the weighting.
  const hours = new Map<number, typeof posts>();
  for (const p of rated(posts)) {
    const d = new Date(p.published_at);
    const slot = ((d.getUTCDay() + 6) % 7) * 24 + d.getUTCHours();
    hours.set(slot, [...(hours.get(slot) ?? []), p]);
  }
  const bestTimes = [...hours.entries()]
    .map(([hour, list]) => ({
      hour_of_week_utc: hour,
      posts: list.length,
      engagement_rate: rateOf(list)!,
      engagements: list.reduce((t, p) => t + p.engagements, 0),
      audience: list.reduce((t, p) => t + (p.audience ?? 0), 0),
    }))
    .sort((a, b) => a.hour_of_week_utc - b.hour_of_week_utc);

  const byFormat = new Map<Format, typeof posts>();
  for (const p of rated(posts)) byFormat.set(p.format, [...(byFormat.get(p.format) ?? []), p]);
  const formats = [...byFormat.entries()].map(([format, list]) => ({ format, posts: list.length, engagement_rate: rateOf(list)! })).sort((a, b) => b.engagement_rate - a.engagement_rate);

  // How often to post: whole weeks (Monday to Sunday, UTC) grouped by how many posts went out
  // on a platform that week. A week the period cuts short would be sorted by a count that is
  // only part of it, so those are left out, and every post counts toward the size of its week,
  // rated or not. The rate is that of the rated posts from those weeks.
  const wholeWeek = (w: number) => w >= since && w + 7 * DAY <= now;
  const cadence = postsByPlatform.map(({ platform, platform_name }) => {
    const byWeek = new Map<number, typeof posts>();
    for (const p of posts) {
      if (p.platform !== platform) continue;
      const w = weekStart(Date.parse(p.published_at));
      if (wholeWeek(w)) byWeek.set(w, [...(byWeek.get(w) ?? []), p]);
    }
    const lists = [...byWeek.values()];
    return {
      platform,
      platform_name,
      buckets: CADENCE_BUCKETS.map((b) => {
        const weeksIn = lists.filter((l) => cadenceBucket(l.length) === b);
        return { bucket: b, weeks: weeksIn.length, posts: weeksIn.flat().length, engagement_rate: rateOf(weeksIn.flat()) };
      }).filter((b): b is typeof b & { engagement_rate: number } => b.weeks > 0 && b.engagement_rate !== null),
    };
  }).filter((c) => c.buckets.length);

  // This period against the one just before it, over the accounts whose posts are known for
  // the whole of both. The rest are named in left_out: a newly connected account has no
  // earlier numbers, and counting it would show growth that is only missing history.
  const earlier = now - 2 * days * DAY;
  const known = new Map((input.knownFrom ?? []).map((k) => [k.connected_account_id, k.from]));
  const compared = new Set(input.accounts.filter((a) => { const from = known.get(a.id); return from !== null && from !== undefined && from <= earlier; }).map((a) => a.id));
  const comparison = input.previousPosts && compared.size
    ? {
        period_start: isoDay(earlier),
        period_end: isoDay(since),
        accounts: compared.size,
        // The newest posts are still collecting engagement while the earlier period's have
        // finished, so over a short period a drop in engagement or views may be only that.
        still_collecting: days < 30,
        // Why each is left out: its numbers stopped coming in ("not_read": reconnect it), or
        // they don't go back far enough yet ("too_new").
        left_out: accounts.filter((a) => !compared.has(a.id)).map((a) => ({ id: a.id, platform: a.platform, name: a.name, handle: a.handle, reason: a.needs_reconnecting || a.read_stale ? ("not_read" as const) : ("too_new" as const) })),
        current: totalsOf(posts.filter((p) => compared.has(p.account_id))),
        previous: totalsOf(build(input.previousPosts).filter((p) => compared.has(p.account_id))),
      }
    : null;

  const fetched = input.posts.map((p) => p.fetched_at).filter(Boolean) as string[];
  const upcoming = input.posts.map((p) => p.next_fetch_at).filter(Boolean) as string[];
  return {
    days,
    // The first and last day the numbers cover (UTC).
    period_start: isoDay(since),
    period_end: isoDay(now),
    updated_at: fetched.length ? fetched.sort().at(-1)! : null,
    next_update_at: upcoming.length ? upcoming.sort()[0] : null,
    refreshes_left: Math.max(0, REFRESHES_PER_DAY - input.refreshesUsed),
    summary: {
      engagement_rate: totals.engagement_rate,
      rated_posts: rated(posts).length, // the posts that rate covers
      engagements: totals.engagements,
      followers: accounts.some((a) => a.followers !== null) ? followersTotal : null,
      follower_change: accounts.some((a) => a.followers !== null) ? followerChange : null,
      // Followers gained or lost over the period. follower_change_since is the earliest day
      // it is measured from, when some account's counts start inside the period.
      follower_change_since: shortHistory[0] ?? null,
      posts: totals.posts,
      views: totals.views,
      reach: totals.reach,
      likes: sum("likes"),
      comments: sum("comments"),
      shares: sum("shares") + sum("reposts") + sum("quotes"),
      saves: sum("saves"),
    },
    comparison,
    weekly,
    posts_by_platform: postsByPlatform,
    accounts,
    posts,
    best_times: bestTimes,
    // Each rated post as [published (seconds since 1970, UTC), engagements, audience], so the
    // page can put it in the hour it went out in the viewer's own time. An hour of the week
    // in UTC can't be turned into local time across a clock change: a post made at 9 every
    // morning would land in two slots.
    rated_times: rated(posts).map((p) => [Math.floor(Date.parse(p.published_at) / 1000), p.engagements, p.audience ?? 0] as [number, number, number]),
    formats,
    cadence,
    build_up: buildUpCurve(input.posts, input.history),
  };
}

// How engagement builds up: for posts with 30 days of history, the share of their 30-day
// engagements reached by day N, and how many posts that is from. null until there are such posts.
export function buildUpCurve(posts: Array<{ destination_id: string; published_at: string }>, history: DayRow[]) {
  const byPost = new Map<string, DayRow[]>();
  for (const h of history) byPost.set(h.destination_id, [...(byPost.get(h.destination_id) ?? []), h]);
  const shares = BUILD_UP_DAYS.map(() => [] as number[]);
  for (const p of posts) {
    const rows = (byPost.get(p.destination_id) ?? []).sort((a, b) => a.day.localeCompare(b.day));
    const start = Date.parse(p.published_at.slice(0, 10));
    // The last saved total on or before day N. Day 1 is the UTC day it went out, so it holds
    // anything from a few minutes to 24 hours.
    const at = (n: number) => {
      let value: number | undefined;
      for (const r of rows) if (Date.parse(r.day) - start <= (n - 1) * DAY) value = engagementsOf(statsOf(r));
      return value;
    };
    const final = rows.length && Date.parse(rows.at(-1)!.day) - start >= 29 * DAY ? at(30) : undefined;
    if (!final) continue;
    BUILD_UP_DAYS.forEach((n, i) => {
      const value = at(n);
      if (value !== undefined) shares[i].push(Math.min(1, value / final));
    });
  }
  return shares.every((list) => list.length) ? BUILD_UP_DAYS.map((n, i) => ({ day: n, share: round(mean(shares[i])!, 3), posts: shares[i].length })) : null;
}

// An account's own numbers over the period: totals of what the platform counted each day,
// and reach as a daily average (people reached on different days can be the same people, so
// adding days up would overcount). null when the account has no such numbers.
export function accountInsights(days: InsightRow[]) {
  if (!days.length) return null;
  const total = (key: keyof Omit<InsightRow, "connected_account_id" | "day">) => {
    const values = days.map((d) => d[key]).filter((v) => v !== null && v !== undefined).map(Number);
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  const reachDays = days.filter((d) => d.reach !== null && d.reach !== undefined);
  const result = {
    days: days.length,
    views: total("views"),
    profile_views: total("profile_views"),
    interactions: total("interactions"),
    engaged: total("engaged"),
    reach_per_day: reachDays.length ? Math.round(reachDays.reduce((t, d) => t + Number(d.reach), 0) / reachDays.length) : null,
    // YouTube: minutes its videos were watched, and subscribers gained and lost, over the period.
    watch_minutes: total("watch_minutes"),
    subscribers_gained: total("subscribers_gained"),
    subscribers_lost: total("subscribers_lost"),
    // The first and last day counted: a platform that reports late (YouTube, by 2 to 3 days)
    // is missing the newest days, not the oldest.
    since: days.reduce((first, d) => (d.day < first ? d.day : first), days[0].day),
    until: days.reduce((last, d) => (d.day > last ? d.day : last), days[0].day),
  };
  return [result.views, result.profile_views, result.interactions, result.engaged, result.reach_per_day, result.watch_minutes, result.subscribers_gained, result.subscribers_lost].some((v) => v !== null) ? result : null;
}

const numberOrNull = (value: unknown) => (value === null || value === undefined || value === "" || Number.isNaN(Number(value)) ? null : Number(value));

export type Dashboard = ReturnType<typeof buildDashboard>;

export async function analyticsDashboard(sql: Sql, caller: Caller, platforms: Platform[], input: { workspace_id: string; period?: unknown; platform?: unknown }) {
  await membership(sql, caller, input.workspace_id, false);
  const period = (input.period || "last_30_days") as keyof typeof DASHBOARD_PERIODS;
  if (!Object.hasOwn(DASHBOARD_PERIODS, period)) throw new ApiError(400, `period must be one of: ${Object.keys(DASHBOARD_PERIODS).join(", ")}.`);
  const platform = input.platform ? String(input.platform) : null;
  if (platform && !platforms.includes(platform as Platform)) throw new ApiError(400, `Stats are available for: ${platforms.map((p) => DISPLAY_NAMES[p]).join(", ")}.`);
  const enabled = platforms.length ? platforms : ["none"];
  const days = DASHBOARD_PERIODS[period];

  // The reads don't depend on each other (followers only on the accounts), so they run at once.
  // Posts published from `from` days ago up to `to` days ago: made through Post Social, and
  // made outside it on the same accounts (read through the platform's own API).
  const readPosts = async (from: number, to: number) => (await Promise.all([
    sql<PostRow>(
      `SELECT m.destination_id, m.post_id, m.platform, m.connected_account_id, m.published_at, m.views, m.likes, m.comments, m.shares,
         m.saves, m.reposts, m.quotes, m.source, m.fetched_at, m.next_fetch_at, left(p.caption, 200) AS caption, d.live_url,
         CASE WHEN m.extra->>'reach' ~ '^[0-9]+$' THEN (m.extra->>'reach')::bigint END AS reach,
         CASE WHEN m.extra->>'watch_minutes' ~ '^[0-9.]+$' THEN (m.extra->>'watch_minutes')::numeric END AS watch_minutes,
         CASE WHEN m.extra->>'avg_view_seconds' ~ '^[0-9.]+$' THEN (m.extra->>'avg_view_seconds')::numeric END AS avg_view_seconds,
         CASE WHEN m.extra->>'avg_view_percent' ~ '^[0-9.]+$' THEN (m.extra->>'avg_view_percent')::numeric END AS avg_view_percent,
         a.display_name AS account,
         -- A video deleted from YouTube has lost its link, and can't be edited either.
         CASE WHEN m.platform = 'youtube' AND $5 = ANY(a.scopes) AND d.live_url IS NOT NULL THEN d.platform_request_id END AS youtube_video_id,
         CASE WHEN EXISTS (SELECT 1 FROM public.post_media pm JOIN public.media_assets ma ON ma.id = pm.media_asset_id WHERE pm.post_id = m.post_id AND ma.media_type = 'video') THEN 'video'
              WHEN (SELECT count(*) FROM public.post_media pm WHERE pm.post_id = m.post_id) > 1 THEN 'carousel'
              WHEN EXISTS (SELECT 1 FROM public.post_media pm WHERE pm.post_id = m.post_id) THEN 'photo'
              ELSE 'text' END AS format
       FROM public.post_metrics m
       JOIN public.posts p ON p.id = m.post_id
       JOIN public.destinations d ON d.id = m.destination_id
       JOIN public.connected_accounts a ON a.id = m.connected_account_id
       WHERE m.workspace_id = $1 AND m.platform = ANY($2::text[]) AND ($3::text IS NULL OR m.platform = $3)
         AND m.published_at >= now() - make_interval(days => $4) AND m.published_at < now() - make_interval(days => $6)
         -- A post that is no longer on its platform (deleted there) is left out of everything,
         -- and so are the posts of an account that was disconnected: it isn't listed on the
         -- page, so its posts would make the totals more than the accounts add up to.
         AND m.gone_at IS NULL AND a.health <> 'disconnected'
       ORDER BY m.published_at DESC LIMIT 3000`,
      [input.workspace_id, enabled, platform, from, YOUTUBE_MANAGE_SCOPE, to],
    ),
    sql<PostRow>(
      `SELECT 'outside:' || o.id AS destination_id, '' AS post_id, o.platform, o.connected_account_id, o.published_at, o.views, o.likes, o.comments,
         o.shares, o.saves, o.reposts, o.quotes, o.source, o.fetched_at, NULL AS next_fetch_at, o.caption, o.permalink AS live_url, o.reach,
         o.watch_minutes, o.avg_view_seconds, o.avg_view_percent,
         a.display_name AS account, o.format, true AS outside,
         CASE WHEN o.platform = 'youtube' AND $5 = ANY(a.scopes) THEN o.platform_post_id END AS youtube_video_id
       FROM public.account_posts o
       JOIN public.connected_accounts a ON a.id = o.connected_account_id
       WHERE o.workspace_id = $1 AND o.platform = ANY($2::text[]) AND ($3::text IS NULL OR o.platform = $3) AND a.health <> 'disconnected'
         AND o.published_at >= now() - make_interval(days => $4) AND o.published_at < now() - make_interval(days => $6)
       ORDER BY o.published_at DESC LIMIT 3000`,
      [input.workspace_id, enabled, platform, from, YOUTUBE_MANAGE_SCOPE, to],
    ),
  ])).flat();

  const [posts, previousPosts, insights, audiences, { accounts, followers, known }, history, [{ used }]] = await Promise.all([
    readPosts(days, 0),
    readPosts(2 * days, days),
    sql<InsightRow>(
      `SELECT connected_account_id, to_char(day, 'YYYY-MM-DD') AS day, views, reach, profile_views, interactions, engaged,
         watch_minutes, subscribers_gained, subscribers_lost
       FROM public.account_insight_days WHERE workspace_id = $1 AND day >= (now() - make_interval(days => $2))::date`,
      [input.workspace_id, days],
    ),
    sql<AudienceRow>(`SELECT connected_account_id, breakdowns, fetched_at FROM public.account_audiences WHERE workspace_id = $1`, [input.workspace_id]),
    (async () => {
      const accounts = await sql<AccountRow>(
        `SELECT id, platform, display_name, nullif(handle, '') AS handle, avatar_url, health FROM public.connected_accounts
         WHERE workspace_id = $1 AND platform = ANY($2::text[]) AND ($3::text IS NULL OR platform = $3) AND health <> 'disconnected'
         ORDER BY created_at`,
        [input.workspace_id, enabled, platform],
      );
      const followers = await sql<FollowerRow>(
        `SELECT connected_account_id, to_char(day, 'YYYY-MM-DD') AS day, followers, source FROM public.account_follower_days
         WHERE workspace_id = $1 AND connected_account_id = ANY($2::uuid[]) AND day >= (now() - make_interval(days => $3))::date
         ORDER BY day`,
        // Twice the period, so the earlier period's posts find the count of their own time too.
        [input.workspace_id, accounts.map((a) => a.id), 2 * Math.max(days, 30) + 1],
      );
      // How far back each account's posts are known, for the comparison with the period before.
      const known = await sql<KnownRow>(
        `SELECT a.id AS connected_account_id, a.created_at AS connected_at, (s.last_synced_at IS NOT NULL) AS read, s.last_synced_at,
           (SELECT min(o.published_at) FROM public.account_posts o WHERE o.connected_account_id = a.id) AS oldest_outside,
           (SELECT count(*) FROM public.account_posts o WHERE o.connected_account_id = a.id AND o.published_at >= now() - make_interval(days => $3))
             + (SELECT count(*) FROM public.post_metrics m WHERE m.connected_account_id = a.id AND m.gone_at IS NULL AND m.published_at >= now() - make_interval(days => $3)) AS known_90
         FROM public.connected_accounts a
         LEFT JOIN public.account_stats_syncs s ON s.connected_account_id = a.id
         WHERE a.workspace_id = $1 AND a.id = ANY($2::uuid[])`,
        [input.workspace_id, accounts.map((a) => a.id), READ_DAYS],
      );
      return { accounts, followers, known };
    })(),
    // Day-by-day numbers for the build-up curve, from the newest 300 posts old enough to have 30 days.
    sql<DayRow>(
      `SELECT h.destination_id, to_char(h.day, 'YYYY-MM-DD') AS day, h.views, h.likes, h.comments, h.shares, h.saves, h.reposts, h.quotes
       FROM public.post_metric_days h
       WHERE h.destination_id IN (
         SELECT m.destination_id FROM public.post_metrics m
         WHERE m.workspace_id = $1 AND m.platform = ANY($2::text[]) AND ($3::text IS NULL OR m.platform = $3)
           AND m.published_at < now() - interval '30 days' AND m.published_at >= now() - interval '120 days'
         ORDER BY m.published_at DESC LIMIT 300)
       ORDER BY h.destination_id, h.day`,
      [input.workspace_id, enabled, platform],
    ),
    sql<{ used: string }>(
      `SELECT count(*) AS used FROM public.analytics_refreshes WHERE workspace_id = $1 AND requested_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
      [input.workspace_id],
    ),
  ]);
  // The build-up curve needs those older posts' published times.
  const older = history.length
    ? await sql<{ destination_id: string; published_at: string }>(
        `SELECT destination_id, published_at FROM public.post_metrics WHERE destination_id = ANY($1::uuid[])`,
        [[...new Set(history.map((h) => h.destination_id))]],
      )
    : [];
  const followersNeedCard: Platform[] = enabled.includes("x") && (await xNeedsCard(sql, input.workspace_id)) ? ["x"] : [];
  const knownFrom = known.map((k) => ({
    connected_account_id: k.connected_account_id,
    from: postsKnownFrom(k),
    read: Boolean(k.read),
    last_read_at: k.last_synced_at ? new Date(k.last_synced_at).toISOString() : null,
    stale: readIsStale(k),
  }));
  const dashboard = buildDashboard({ now: Date.now(), days, posts, accounts, followers, history: [], refreshesUsed: Number(used), followersNeedCard, insights, audiences, previousPosts, knownFrom });
  dashboard.build_up = buildUpCurve(older.map((o) => ({ ...o, published_at: new Date(o.published_at).toISOString() })), history);
  return { period, platforms: platforms.map((p) => ({ platform: p, platform_name: DISPLAY_NAMES[p] })), ...dashboard };
}
