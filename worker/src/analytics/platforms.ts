// Reads one published post's stats from its platform. Each platform reports different
// numbers, and some need a read permission the account may not have granted yet; those
// are listed in `unavailable` and left out, never reported as zero.
import { parseJson } from "../json";
import type { Platform } from "../../../backend/lib/connections/platforms";
import { YOUTUBE_EPOCH, pacificDay, reportRows, reportUrl } from "./youtube-analytics";
import { LINKEDIN_API, LINKEDIN_VERSION, isLinkedInPage, linkedinAuthor } from "../../../backend/lib/connections/linkedin";

export type Counters = { views?: number; likes?: number; comments?: number; shares?: number; saves?: number; reposts?: number; quotes?: number };
export type MetricsResult = Counters & {
  extra: Record<string, number>;
  unavailable: Array<keyof Counters>;
  // The platform's id for the post, when it was only known later (TikTok inbox posts).
  resolvedId?: string;
  // The post is not live on the platform yet (e.g. still in the TikTok inbox).
  notYetPosted?: boolean;
};

export type FetchContext = {
  platformId: string;
  mediaType?: string; // from the destination's options
  accountExternalId?: string; // the connected account's platform id (a LinkedIn profile or Page)
  token: () => Promise<string>;
  http: typeof fetch;
  // Something worth a line in the worker's log about this read. Never the access token.
  note?: (message: string, details: Record<string, unknown>) => void;
};

const num = (value: unknown) => (value === undefined || value === null || value === "" || Number.isNaN(Number(value)) ? undefined : Number(value));

async function getJson(ctx: FetchContext, url: string, init: RequestInit = {}) {
  const response = await ctx.http(url, init);
  const text = await response.text();
  let body: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    body = text ? (parseJson(text) as typeof body) : {};
  } catch {
    // keep empty
  }
  const error = body.error && typeof body.error === "object" && body.error.code !== "ok" ? body.error : null;
  if (!response.ok || error) {
    const message = error?.message ?? `HTTP ${response.status}`;
    // TikTok answers a permission the account never granted with HTTP 401 too
    // (scope_not_authorized): that's a missing permission, not a login that stopped working.
    const missingPermission = error?.code === "scope_not_authorized";
    throw Object.assign(new Error(message), { status: response.status, expired: !missingPermission && (response.status === 401 || error?.code === 190 || error?.code === "access_token_invalid") });
  }
  return body;
}

// Meta insights: data[] of { name, values: [{ value }] } or { name, total_value: { value } }.
function insightValues(body: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const out: Record<string, number> = {};
  for (const item of (body.data ?? []) as Array<{ name: string; values?: Array<{ value: unknown }>; total_value?: { value: unknown } }>) {
    const value = num(item.total_value?.value ?? item.values?.[0]?.value);
    if (value !== undefined) out[item.name] = value;
  }
  return out;
}

const withToken = (url: string, token: string) => `${url}${url.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(token)}`;
const tryOr = async <T>(fn: () => Promise<T>): Promise<T | null> => fn().catch((error) => (error?.expired ? Promise.reject(error) : null));

async function instagram(ctx: FetchContext): Promise<MetricsResult> {
  const base = "https://graph.instagram.com/v25.0";
  const token = await ctx.token();
  const basic = await getJson(ctx, withToken(`${base}/${ctx.platformId}?fields=like_count,comments_count`, token));
  const result: MetricsResult = { likes: num(basic.like_count), comments: num(basic.comments_count), extra: {}, unavailable: [] };
  // Views, shares and saves need instagram_business_manage_insights.
  const insights = await tryOr(() => getJson(ctx, withToken(`${base}/${ctx.platformId}/insights?metric=views,reach,shares,saved,total_interactions`, token)));
  if (!insights) return { ...result, unavailable: ["views", "shares", "saves"] };
  const v = insightValues(insights);
  return {
    ...result,
    views: v.views,
    shares: v.shares,
    saves: v.saved,
    extra: { ...(v.reach !== undefined ? { reach: v.reach } : {}), ...(v.total_interactions !== undefined ? { total_interactions: v.total_interactions } : {}), ...(ctx.mediaType === "reel" ? await reelWatchTime(ctx, base, token) : {}) },
  };
}

// How long a Reel was watched: all the time it was played (replays included) and the average
// per play. Instagram counts both in milliseconds; they are kept in the units YouTube's
// numbers already use. They are asked for apart from a Reel's other numbers because
// Instagram still calls the total "in development": if it refuses these, the views and reach
// stay. Used for Reels sent through Post Social (here) and for every other Reel on the
// account (account.ts).
export const REEL_WATCH_METRICS = "ig_reels_avg_watch_time,ig_reels_video_view_total_time";
type WatchStats = { watch_minutes?: number; avg_view_seconds?: number };
function watchStats(totalMs: number | undefined, averageMs: number | undefined): WatchStats {
  const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;
  return {
    ...(totalMs !== undefined ? { watch_minutes: round(totalMs / 60_000, 2) } : {}),
    ...(averageMs !== undefined ? { avg_view_seconds: round(averageMs / 1000, 1) } : {}),
  };
}
export const reelWatchStats = (v: Record<string, number>): WatchStats => watchStats(v.ig_reels_video_view_total_time, v.ig_reels_avg_watch_time);

// Facebook's names for the same two numbers, also in milliseconds: one pair for Reels, one
// for a Page's other videos. Facebook answers 0 where it has none (a video shared again from
// another Page), which is left out rather than shown as "0 watched". Used for videos sent
// through Post Social (below) and for every other video on the Page (account.ts).
export const FB_PLAY_METRICS = { reel: "blue_reels_play_count", video: "total_video_views" } as const;
export const FB_WATCH_METRICS = { reel: "post_video_view_time,post_video_avg_time_watched", video: "total_video_view_total_time,total_video_avg_time_watched" } as const;
export const fbWatchStats = (v: Record<string, number>): WatchStats =>
  watchStats((v.post_video_view_time ?? v.total_video_view_total_time) || undefined, (v.post_video_avg_time_watched ?? v.total_video_avg_time_watched) || undefined);
async function reelWatchTime(ctx: FetchContext, base: string, token: string): Promise<Record<string, number>> {
  const insights = await tryOr(() => getJson(ctx, withToken(`${base}/${ctx.platformId}/insights?metric=${REEL_WATCH_METRICS}`, token)));
  return insights ? reelWatchStats(insightValues(insights)) : {};
}

// Reach (people who saw a post) is kept on the post only, under a name Meta has changed once.
// Facebook answers 0 where it has no number at all (every Reel since it took reach off
// Reels in 2026), so a 0 on a post that was seen is "not reported", never shown as 0.
export const FB_REACH_METRICS = ["post_total_media_view_unique", "post_impressions_unique"];
export const fbReachUrl = (base: string, postId: string, metric: string) => `${base}/${postId}/insights?metric=${metric}&period=lifetime`;
export const fbReach = (reach: number | undefined, views: number | undefined) => (reach !== undefined && (reach > 0 || !views) ? reach : undefined);
// A post's own insights know a video's watch time by the Reel names, and have a new Reel's
// before the video itself does.
export const fbPostWatchUrl = (base: string, postId: string) => `${base}/${postId}/insights?metric=${FB_WATCH_METRICS.reel}&period=lifetime`;
// The video, Reel or photo a Page post carries: named by its attachment, or by the number in
// a Reel's or a video's link. It is the id Post Social keeps for the videos it publishes.
type PagePost = { id?: unknown; permalink_url?: unknown; attachments?: { data?: Array<{ target?: { id?: unknown } }> } };
export function fbMediaId(post: PagePost): string | undefined {
  const attached = post.attachments?.data?.[0]?.target?.id;
  if (typeof attached === "string" || typeof attached === "number") return String(attached);
  return /\/(?:reel|videos)\/(\d+)/.exec(typeof post.permalink_url === "string" ? post.permalink_url : "")?.[1];
}

async function facebook(ctx: FetchContext): Promise<MetricsResult> {
  const base = "https://graph.facebook.com/v25.0";
  const token = await ctx.token();
  // One insights call: its numbers by name, or none when Facebook refuses it.
  const numbers = async (url: string) => {
    const body = await tryOr(() => getJson(ctx, withToken(url, token)));
    return body ? insightValues(body) : {};
  };
  const reachOf = async (postId: string, views: number): Promise<Record<string, number>> => {
    for (const metric of FB_REACH_METRICS) {
      const reach = fbReach((await numbers(fbReachUrl(base, postId, metric)))[metric], views);
      if (reach !== undefined) return { reach };
    }
    return {};
  };
  const video = ctx.mediaType === "reel" || ctx.mediaType === "video";
  if (video) {
    const basic = await getJson(ctx, withToken(`${base}/${ctx.platformId}?fields=likes.summary(true).limit(0),comments.summary(true).limit(0)`, token));
    const result: MetricsResult = { likes: num(basic.likes?.summary?.total_count), comments: num(basic.comments?.summary?.total_count), extra: {}, unavailable: [] };
    // What Facebook answered each time it was asked for plays or watch time, in words: kept
    // only to say so in the log when a video ends up without them (a refusal and "no numbers"
    // otherwise look the same from outside).
    const asked: string[] = [];
    const ask = async (what: string, url: string) => {
      try {
        const values = insightValues(await getJson(ctx, withToken(url, token)));
        const answer = Object.entries(values).map(([name, value]) => `${name}=${value}`).join(", ");
        asked.push(`${what}: ${answer || "no numbers"}`);
        return values;
      } catch (error) {
        if ((error as { expired?: boolean })?.expired) throw error;
        asked.push(`${what}: refused (${plainReason(error, token)})`);
        return {};
      }
    };
    // Plays need read_insights; Reels and videos each have their own name for them. Facebook
    // turns a short video sent as a plain video into a Reel, and then has its plays and watch
    // time under the Reel names only (prod, 2026-12-14: a video sent as a plain video had no
    // plays under the video name). So the kind it was sent as is asked first, then the other,
    // and the kind that answers is the kind it is from here on.
    const sentAs = ctx.mediaType === "reel" ? "reel" : "video";
    let kind: "reel" | "video" = sentAs;
    let views: number | undefined;
    for (const candidate of [sentAs, sentAs === "reel" ? "video" : "reel"] as const) {
      views = (await ask(`the video's plays, by the ${candidate} name`, `${base}/${ctx.platformId}/video_insights?metric=${FB_PLAY_METRICS[candidate]}`))[FB_PLAY_METRICS[candidate]];
      if (views !== undefined) {
        kind = candidate;
        break;
      }
    }
    if (views === undefined) {
      ctx.note?.("facebook video's plays can't be read", { video: ctx.platformId, sent_as: ctx.mediaType, asked });
      return { ...result, unavailable: ["views"] };
    }
    if (!views) return { ...result, views };
    const reel = kind === "reel";
    // How long it was watched, in calls of their own so that a refusal leaves the plays. Asked
    // by its own kind's names first, then the other's (as the Page read in account.ts does).
    const unknown = (w: WatchStats) => w.watch_minutes === undefined && w.avg_view_seconds === undefined;
    let watch: WatchStats = {};
    for (const names of reel ? (["reel", "video"] as const) : (["video", "reel"] as const)) {
      watch = fbWatchStats(await ask(`the video, by ${names} names`, `${base}/${ctx.platformId}/video_insights?metric=${FB_WATCH_METRICS[names]}`));
      if (!unknown(watch)) break;
    }
    // The rest is on the video's post: the watch time of a Reel too new for its video to have
    // it, and reach. Facebook has no reach for Reels, so one with its watch time needs no post.
    const waiting = unknown(watch);
    const post = waiting || !reel ? await fbPostOf(ctx, base, token, asked) : undefined;
    if (post && waiting) watch = fbWatchStats(await ask("its post, by reel names", fbPostWatchUrl(base, post)));
    if (unknown(watch)) ctx.note?.("facebook video has plays but no watch time", { video: ctx.platformId, sent_as: ctx.mediaType, plays: views, asked });
    return { ...result, views, extra: { ...(post ? await reachOf(post, views) : {}), ...watch } };
  }
  const basic = await getJson(ctx, withToken(`${base}/${ctx.platformId}?fields=reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares`, token));
  const result: MetricsResult = {
    likes: num(basic.reactions?.summary?.total_count),
    comments: num(basic.comments?.summary?.total_count),
    shares: num(basic.shares?.count) ?? 0, // Facebook omits `shares` when there are none
    extra: {},
    unavailable: [],
  };
  // Views need read_insights. Meta has been renaming these metrics, so try the new name
  // first, then the old one.
  let views: number | undefined;
  for (const metric of ["post_media_view", "post_impressions"]) {
    views = (await numbers(`${base}/${ctx.platformId}/insights?metric=${metric}`))[metric];
    if (views !== undefined) break;
  }
  if (views === undefined) return { ...result, unavailable: ["views"] };
  return { ...result, views, extra: await reachOf(ctx.platformId, views) };
}

// The Page post that carries a video Post Social published, which is known here by the
// video's id only: looked for among the Page's latest posts. `asked` takes a line saying how
// the search went, for the log.
async function fbPostOf(ctx: FetchContext, base: string, token: string, asked: string[] = []): Promise<string | undefined> {
  if (!ctx.accountExternalId) {
    asked.push("the Page's posts: not asked (the Page's id isn't known)");
    return undefined;
  }
  let listed: PagePost[];
  try {
    const body = await getJson(ctx, withToken(`${base}/${ctx.accountExternalId}/published_posts?fields=id,permalink_url,attachments{target}&limit=50`, token));
    listed = (body?.data ?? []) as PagePost[];
  } catch (error) {
    if ((error as { expired?: boolean })?.expired) throw error;
    asked.push(`the Page's posts: refused (${plainReason(error, token)})`);
    return undefined;
  }
  // Newest first: the oldest post carrying the video is its own, a later one shares it again.
  const carrying = listed.filter((p) => fbMediaId(p) === ctx.platformId);
  const post = carrying.pop();
  const link = typeof post?.permalink_url === "string" ? post.permalink_url : "";
  const kind = /\/reel\//.test(link) ? "a reel link" : /\/videos\//.test(link) ? "a video link" : "another kind of link";
  asked.push(`the Page's posts: ${listed.length} listed, ${carrying.length + (post ? 1 : 0)} carrying this video${post ? ` (its own has ${kind})` : ""}`);
  return post?.id === undefined ? undefined : String(post.id);
}

// Why a call was refused, short enough for a log line and never with the access token in it.
function plainReason(error: unknown, token: string) {
  const message = error instanceof Error ? error.message : String(error);
  const hidden = message.replace(/access_token=[^&\s"]+/g, "access_token=[hidden]");
  return (token ? hidden.split(token).join("[hidden]") : hidden).slice(0, 160);
}

async function threads(ctx: FetchContext): Promise<MetricsResult> {
  const token = await ctx.token();
  // Every Threads number needs threads_manage_insights.
  const insights = await tryOr(() => getJson(ctx, withToken(`https://graph.threads.net/v1.0/${ctx.platformId}/insights?metric=views,likes,replies,reposts,quotes,shares`, token)));
  if (!insights) return { extra: {}, unavailable: ["views", "likes", "comments", "reposts", "quotes", "shares"] };
  const v = insightValues(insights);
  return { views: v.views, likes: v.likes, comments: v.replies, reposts: v.reposts, quotes: v.quotes, shares: v.shares, extra: {}, unavailable: [] };
}

async function youtube(ctx: FetchContext): Promise<MetricsResult> {
  const token = await ctx.token();
  const headers = { Authorization: `Bearer ${token}` };
  // Needs youtube.readonly; the upload permission alone cannot read statistics.
  const body = await tryOr(() => getJson(ctx, `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(ctx.platformId)}`, { headers }));
  if (!body) return { extra: {}, unavailable: ["views", "likes", "comments"] };
  // The channel can always see its own videos, private ones too: none means it was deleted.
  if (Array.isArray(body.items) && !body.items.length) throw new Error("Video not found on YouTube.");
  const stats = body.items?.[0]?.statistics ?? {};
  const result: MetricsResult = { views: num(stats.viewCount), likes: num(stats.likeCount), comments: num(stats.commentCount), extra: {}, unavailable: [] };
  // What only YouTube Analytics counts, over the video's whole life: shares, how long it was
  // watched and the subscribers it brought. It runs two to three days behind and may not
  // answer at all (a brand new video, or the report refused), so it only ever adds numbers.
  const report = await tryOr(() =>
    getJson(ctx, reportUrl({ startDate: YOUTUBE_EPOCH, endDate: pacificDay(Date.now()), metrics: "estimatedMinutesWatched,averageViewDuration,averageViewPercentage,shares,subscribersGained", filters: `video==${ctx.platformId}` }), { headers }),
  );
  const [row] = reportRows(report);
  if (!row) return result;
  const extra = { watch_minutes: num(row.estimatedMinutesWatched), avg_view_seconds: num(row.averageViewDuration), avg_view_percent: num(row.averageViewPercentage), subscribers_gained: num(row.subscribersGained) };
  return { ...result, shares: num(row.shares), extra: Object.fromEntries(Object.entries(extra).filter(([, value]) => value !== undefined)) as Record<string, number> };
}

async function tiktok(ctx: FetchContext): Promise<MetricsResult> {
  const api = "https://open.tiktokapis.com/v2";
  const token = await ctx.token();
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" };
  let videoId = ctx.platformId;
  let resolvedId: string | undefined;
  // Inbox posts are known by their publish id until the creator posts them from TikTok.
  if (!/^\d+$/.test(videoId)) {
    const status = await getJson(ctx, `${api}/post/publish/status/fetch/`, { method: "POST", headers, body: JSON.stringify({ publish_id: videoId }) });
    const posted = (status.data?.publicaly_available_post_id ?? []) as Array<string | number>;
    if (!posted.length) return { extra: {}, unavailable: [], notYetPosted: true };
    videoId = String(posted[0]);
    resolvedId = videoId;
  }
  // Needs video.list.
  const body = await tryOr(() =>
    getJson(ctx, `${api}/video/query/?fields=id,view_count,like_count,comment_count,share_count`, { method: "POST", headers, body: JSON.stringify({ filters: { video_ids: [videoId] } }) }),
  );
  if (!body) return { extra: {}, unavailable: ["views", "likes", "comments", "shares"], resolvedId };
  // An answer without the video: TikTok no longer has it (or no longer shows it to the account).
  if (Array.isArray(body.data?.videos) && !body.data.videos.length) throw new Error("video_not_found");
  const video = body.data?.videos?.[0] ?? {};
  return { views: num(video.view_count), likes: num(video.like_count), comments: num(video.comment_count), shares: num(video.share_count), extra: {}, unavailable: [], resolvedId };
}

// LinkedIn, through the Community Management app. A Page's post: one call to its share
// statistics (rw_organization_admin). A member's post: one call per number to the creator
// analytics (r_member_postAnalytics). Accounts connected through the original app have
// neither permission, so their numbers are left to the public reads.
const LINKEDIN_ALL: Array<keyof Counters> = ["views", "likes", "comments", "shares"];
async function linkedin(ctx: FetchContext): Promise<MetricsResult> {
  const token = await ctx.token();
  const headers = { Authorization: `Bearer ${token}`, "LinkedIn-Version": LINKEDIN_VERSION, "X-Restli-Protocol-Version": "2.0.0" };
  const urn = ctx.platformId;
  const ugc = urn.startsWith("urn:li:ugcPost:");
  if (!ugc && !urn.startsWith("urn:li:share:")) return { extra: {}, unavailable: LINKEDIN_ALL };

  if (isLinkedInPage(ctx.accountExternalId)) {
    const org = encodeURIComponent(linkedinAuthor(ctx.accountExternalId!));
    const body = await tryOr(() => getJson(ctx, `${LINKEDIN_API}/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${org}&${ugc ? "ugcPosts" : "shares"}=List(${encodeURIComponent(urn)})`, { headers }));
    const stats = body?.elements?.[0]?.totalShareStatistics;
    if (!stats) return { extra: {}, unavailable: LINKEDIN_ALL };
    const reach = num(stats.uniqueImpressionsCount);
    const clicks = num(stats.clickCount);
    return {
      views: num(stats.impressionCount),
      likes: num(stats.likeCount),
      comments: num(stats.commentCount),
      shares: num(stats.shareCount),
      extra: { ...(reach !== undefined ? { reach } : {}), ...(clicks !== undefined ? { clicks } : {}) },
      unavailable: [],
    };
  }

  const entity = `(${ugc ? "ugc" : "share"}:${encodeURIComponent(urn)})`;
  const total = async (metric: string) => {
    const body = await getJson(ctx, `${LINKEDIN_API}/memberCreatorPostAnalytics?q=entity&entity=${entity}&queryType=${metric}&aggregation=TOTAL`, { headers });
    return num(body.elements?.[0]?.count) ?? 0;
  };
  // The first read tells whether this account may read its stats at all.
  const views = await tryOr(() => total("IMPRESSION"));
  if (views === null) return { extra: {}, unavailable: LINKEDIN_ALL };
  const [reach, likes, comments, shares] = await Promise.all(["MEMBERS_REACHED", "REACTION", "COMMENT", "RESHARE"].map((metric) => tryOr(() => total(metric))));
  return {
    views,
    likes: likes ?? undefined,
    comments: comments ?? undefined,
    shares: shares ?? undefined,
    extra: reach === null ? {} : { reach },
    unavailable: [likes === null && "likes", comments === null && "comments", shares === null && "shares"].filter(Boolean) as Array<keyof Counters>,
  };
}

// Bluesky's public API is free and needs no permission: likes, replies, reposts, quotes
// and bookmarks for the post's at:// address. Bluesky has no view counts.
export const BLUESKY_APPVIEW = "https://public.api.bsky.app/xrpc";
async function bluesky(ctx: FetchContext): Promise<MetricsResult> {
  const body = await getJson(ctx, `${BLUESKY_APPVIEW}/app.bsky.feed.getPosts?uris=${encodeURIComponent(ctx.platformId)}`);
  const post = body.posts?.[0];
  if (!post) throw new Error("Post not found on Bluesky");
  return { likes: num(post.likeCount), comments: num(post.replyCount), reposts: num(post.repostCount), quotes: num(post.quoteCount), saves: num(post.bookmarkCount), extra: {}, unavailable: [] };
}

// X's API with the account's own access (tweet.read): views (impressions), likes, replies,
// reposts, quotes and bookmarks. X charges $0.005 per post read, counted once per post per
// UTC day however often it's read, so X posts are read on their own lean schedule
// (nextFetchAt "lean").
export const X_API = "https://api.x.com/2";
async function x(ctx: FetchContext): Promise<MetricsResult> {
  const token = await ctx.token();
  const body = await getJson(ctx, `${X_API}/tweets/${encodeURIComponent(ctx.platformId)}?tweet.fields=public_metrics`, { headers: { Authorization: `Bearer ${token}` } });
  // A deleted post comes back as 200 with errors[] and no data.
  const m = body.data?.public_metrics;
  if (!m) throw new Error("Post not found on X");
  return {
    views: num(m.impression_count),
    likes: num(m.like_count),
    comments: num(m.reply_count),
    reposts: num(m.retweet_count),
    quotes: num(m.quote_count),
    saves: num(m.bookmark_count),
    extra: {},
    unavailable: [],
  };
}

export const FETCHERS: Record<Platform, (ctx: FetchContext) => Promise<MetricsResult>> = { instagram, facebook, threads, youtube, tiktok, linkedin, bluesky, x };
