// Whole-account analytics (PEN-29 to PEN-32): each connected account's own recent posts,
// including ones made outside Post Social, its daily account-level numbers and its audience,
// read through the platform's own API with the permissions it approved. Every account is
// read about twice a day. Numbers an account can't read yet (it connected before the
// platform approved Post Social, so it hasn't granted the insights permission) are left
// out, never reported as zero; posts still come in with what the account can read.
import type { Sql } from "../../../backend/lib/access";
import type { Platform, Settings } from "../../../backend/lib/connections/platforms";
import { X_IMPORT } from "../../../backend/lib/pricing";
import { purgeYouTubeStats } from "../../../backend/lib/youtube/stored";
import { accountToken } from "../credentials";
import { parseJson } from "../json";
import { PAYING_WORKSPACE } from "./followers";
import { BLUESKY_APPVIEW, X_API, FB_REACH_METRICS, FB_WATCH_METRICS, REEL_WATCH_METRICS, fbMediaId, fbPostWatchUrl, fbReach, fbReachUrl, fbWatchStats, reelWatchStats } from "./platforms";
import { TRAFFIC_SOURCES, pacificDay, reportRows, reportUrl } from "./youtube-analytics";

export { purgeYouTubeStats };

export type Format = "video" | "carousel" | "photo" | "text";
export type AccountPost = {
  platformPostId: string;
  // The id of what the post carries, where it has one of its own (a Facebook post's video,
  // Reel or photo). Post Social keeps that id, not the post's, for the Facebook videos and
  // Reels it publishes, so it is how one of ours is recognised among the Page's posts.
  mediaId?: string;
  publishedAt: string; // ISO
  caption: string | null;
  permalink: string | null;
  format: Format;
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  reposts?: number;
  quotes?: number;
  reach?: number;
  // How long it was watched, where the platform says: YouTube videos, and Instagram Reels
  // and Facebook videos (no percent).
  watchMinutes?: number;
  avgViewSeconds?: number;
  avgViewPercent?: number;
};
// watchMinutes, subscribersGained and subscribersLost are YouTube's.
export type InsightDay = { day: string; views?: number; reach?: number; profileViews?: number; interactions?: number; engaged?: number; watchMinutes?: number; subscribersGained?: number; subscribersLost?: number };
export type Breakdown = Array<{ label: string; value: number }>;
// traffic: where views came from (YouTube).
export type Audience = Partial<Record<"age" | "gender" | "country" | "city" | "traffic", Breakdown>>;
// insightDays: several days at once, for a platform that reports late and revises (YouTube).
// profile: the account's real name, handle and id, when a read reveals them (a YouTube
// channel connected before 2026-12-28 was saved without them).
export type AccountRead = {
  posts: AccountPost[];
  insights?: InsightDay | null;
  insightDays?: InsightDay[];
  audience?: Audience | null;
  followers?: number | null;
  profile?: { handle?: string | null; displayName?: string | null; id?: string | null };
  // X only. reads: how many posts the platform returned, each of which it charges for.
  // gone: stored posts the platform no longer has, to be removed.
  reads?: number;
  gone?: string[];
  // The account can't be read at all (a permission it never granted): the reason, in plain
  // words. Nothing is saved, and the account is not marked as read, so the page treats it as
  // one whose only known posts are those made in Post Social.
  cannotRead?: string;
};

export type ReadContext = {
  externalId: string; // the account's platform id
  token: () => Promise<string>;
  http: typeof fetch;
  now: number;
  withAudience: boolean; // audience changes slowly: read it about once a week
  note?: (message: string, details?: Record<string, unknown>) => void; // goes to the worker's log
  // X only, where every post read costs money. firstRead: nothing was read before, so the
  // last 90 days are brought in; afterwards only posts newer than newestId. known: the posts
  // made outside Post Social already stored, so each is read again only when it is due.
  // budget: post reads the account has left this month.
  // firstRead is set for every platform. unmeasured: the stored posts that have no views yet
  // (Instagram, Facebook, Threads), which get their insights before anything else is repeated.
  firstRead?: boolean;
  unmeasured?: Set<string>;
  // Days of the last week (UTC, newest first) with no account numbers saved, for the
  // platforms that are asked one day at a time (Instagram, Facebook, Threads).
  missingDays?: string[];
  newestId?: string | null;
  known?: Array<{ id: string; publishedAt: string; fetchedAt: string }>;
  budget?: number;
};

// The platforms read here, when their stats are switched on (ANALYTICS_PLATFORMS). X only
// for workspaces that pay (PAYING_WORKSPACE), within a monthly limit of reads (X_IMPORT).
export const WHOLE_ACCOUNT_PLATFORMS: Platform[] = ["instagram", "facebook", "threads", "tiktok", "bluesky", "youtube", "x"];

const DAY = 24 * 3600_000;
const HOUR = 3600_000;
const SYNC_EVERY_MS = 12 * HOUR; // how often an account is read
const LOOKBACK_DAYS = 90;
const MAX_POSTS = 100;
// Per-post insights cost one call each, so not every post gets them on every read: the
// newest INSIGHT_POSTS from the last INSIGHT_DAYS always; up to BACKFILL_POSTS a read that
// were stored without them (posts older than that when the account was first read), until
// none are left; and every other post once a week, on the read its id falls on, so an older
// post's numbers keep moving instead of freezing at the age it left the newest 30.
const INSIGHT_POSTS = 30;
const INSIGHT_DAYS = 30;
const BACKFILL_POSTS = 30;
const OLDER_EVERY_READS = 14; // a week, at two reads a day

const num = (value: unknown) => (value === undefined || value === null || value === "" || Number.isNaN(Number(value)) ? undefined : Number(value));
// The first 200 characters, counted as characters: cutting by code unit can leave half an
// emoji at the end, and a NUL can't be stored, and Postgres refuses either inside JSON.
const clip = (text: unknown) => {
  if (typeof text !== "string") return null;
  const clean = text.replaceAll("\u0000", "").trim();
  return clean ? Array.from(clean).slice(0, 200).join("").trim() : null;
};
const withToken = (url: string, token: string) => `${url}${url.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(token)}`;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
async function getJson(http: typeof fetch, url: string, init: RequestInit = {}): Promise<Json> {
  const response = await http(url, init);
  const text = await response.text();
  let body: Json = {};
  try {
    body = text ? (parseJson(text) as Json) : {};
  } catch {
    // keep empty
  }
  const error = body.error && typeof body.error === "object" && body.error.code !== "ok" ? body.error : null;
  if (!response.ok || error) {
    const message = String(error?.message ?? `HTTP ${response.status}`);
    // TikTok answers a permission the account never granted with HTTP 401 too
    // (scope_not_authorized): that's a missing permission, not a login that stopped working.
    const missingPermission = error?.code === "scope_not_authorized";
    throw Object.assign(new Error(message), { status: response.status, expired: !missingPermission && (response.status === 401 || error?.code === 190 || error?.code === "access_token_invalid") });
  }
  return body;
}
// A read the account may not be allowed (a permission it hasn't granted): null instead of an
// error. An expired login still stops the whole read.
const tryOr = async <T>(fn: () => Promise<T>): Promise<T | null> => fn().catch((error) => (error?.expired ? Promise.reject(error) : null));
// The platform refused the call itself (a permission the account hasn't granted), as against
// a login that stopped working or a platform that didn't answer.
const wasRefused = (error: unknown) => {
  const e = error as { expired?: boolean; status?: number };
  return !e?.expired && [400, 401, 403].includes(Number(e?.status));
};

// Meta insights: data[] of { name, values: [{ value }] } or { name, total_value: { value } };
// a series (values per day) is added up.
function insightValues(body: Json) {
  const out: Record<string, number> = {};
  for (const item of (body.data ?? []) as Array<{ name: string; values?: Array<{ value: unknown }>; total_value?: { value: unknown } }>) {
    const total = num(item.total_value?.value);
    const series = (item.values ?? []).map((v) => num(v.value)).filter((v): v is number => v !== undefined);
    const value = total ?? (series.length ? series.reduce((a, b) => a + b, 0) : undefined);
    if (value !== undefined) out[item.name] = value;
  }
  return out;
}

// Meta's demographic insights: total_value.breakdowns[0].results[] of { dimension_values, value }.
function breakdownOf(body: Json): Breakdown | null {
  const results = body.data?.[0]?.total_value?.breakdowns?.[0]?.results as Array<{ dimension_values?: unknown[]; value?: unknown }> | undefined;
  if (!Array.isArray(results)) return null;
  const list = results
    .map((r) => ({ label: String(r.dimension_values?.[0] ?? ""), value: num(r.value) ?? 0 }))
    .filter((r) => r.label && r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);
  return list.length ? list : null;
}

const sinceUnix = (ctx: ReadContext) => Math.floor((ctx.now - LOOKBACK_DAYS * DAY) / 1000);
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
// Account numbers are read for yesterday (UTC), a whole day the platform has finished counting.
const yesterday = (ctx: ReadContext) => {
  const start = Date.UTC(new Date(ctx.now).getUTCFullYear(), new Date(ctx.now).getUTCMonth(), new Date(ctx.now).getUTCDate()) - DAY;
  return { day: isoDay(start), since: Math.floor(start / 1000), until: Math.floor((start + DAY) / 1000) };
};
type DayRange = ReturnType<typeof yesterday>;
// Days of the last week with no account numbers saved (the read failed that day, or the
// account wasn't connected yet): up to MISSED_DAYS of them are asked for again on each read,
// so a total over a period isn't short of days it could have had.
const MISSED_DAYS = 3;
const missedDays = (ctx: ReadContext): DayRange[] =>
  (ctx.missingDays ?? []).slice(0, MISSED_DAYS).map((day) => {
    const start = Date.parse(`${day}T00:00:00Z`);
    return { day, since: Math.floor(start / 1000), until: Math.floor((start + DAY) / 1000) };
  });
const recent = (ctx: ReadContext, publishedAt: string) => ctx.now - Date.parse(publishedAt) < INSIGHT_DAYS * DAY;
type InsightCalls = { recent: number; backfill: number; got: number; refused: number };
const noCalls = (): InsightCalls => ({ recent: 0, backfill: 0, got: 0, refused: 0 });
// Whether this post gets its own insights on this read (see INSIGHT_POSTS above).
function wantsInsights(ctx: ReadContext, post: Pick<AccountPost, "platformPostId" | "publishedAt">, calls: InsightCalls): boolean {
  // An account that hasn't granted the insights permission refuses every call: stop asking.
  if (calls.refused >= 5 && !calls.got) return false;
  if (recent(ctx, post.publishedAt) && calls.recent < INSIGHT_POSTS) return Boolean(++calls.recent);
  if ((ctx.firstRead || ctx.unmeasured?.has(post.platformPostId)) && calls.backfill < BACKFILL_POSTS) return Boolean(++calls.backfill);
  const slot = [...post.platformPostId].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % OLDER_EVERY_READS;
  return slot === Math.floor(ctx.now / SYNC_EVERY_MS) % OLDER_EVERY_READS;
}
const answered = (calls: InsightCalls, ok: boolean) => void (ok ? calls.got++ : calls.refused++);

// Follows a Graph list's paging.next until it reaches the lookback window or MAX_POSTS.
async function graphList(ctx: ReadContext, firstUrl: string, dateField: string): Promise<Json[]> {
  const out: Json[] = [];
  let url: string | null = firstUrl;
  const oldest = ctx.now - LOOKBACK_DAYS * DAY;
  while (url && out.length < MAX_POSTS) {
    const page: Json = await getJson(ctx.http, url);
    const items = (page.data ?? []) as Json[];
    for (const item of items) {
      if (Date.parse(String(item[dateField])) < oldest) return out;
      out.push(item);
      if (out.length >= MAX_POSTS) return out;
    }
    url = items.length ? (page.paging?.next ?? null) : null;
  }
  return out;
}

// ---------- Instagram (Instagram login, graph.instagram.com) ----------
const IG = "https://graph.instagram.com/v25.0";
const igFormat = (type: unknown, product: unknown): Format =>
  type === "CAROUSEL_ALBUM" ? "carousel" : type === "VIDEO" || product === "REELS" ? "video" : type === "IMAGE" ? "photo" : "photo";

async function instagram(ctx: ReadContext): Promise<AccountRead> {
  const token = await ctx.token();
  const media = await graphList(ctx, withToken(`${IG}/me/media?fields=id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count&limit=50`, token), "timestamp");
  const posts: AccountPost[] = [];
  const calls = noCalls();
  for (const m of media) {
    const post: AccountPost = {
      platformPostId: String(m.id),
      publishedAt: new Date(String(m.timestamp)).toISOString(),
      caption: clip(m.caption),
      permalink: typeof m.permalink === "string" ? m.permalink : null,
      format: igFormat(m.media_type, m.media_product_type),
      likes: num(m.like_count),
      comments: num(m.comments_count),
    };
    // Views, reach, shares and saves need instagram_business_manage_insights.
    if (wantsInsights(ctx, post, calls)) {
      const insights = await tryOr(() => getJson(ctx.http, withToken(`${IG}/${post.platformPostId}/insights?metric=views,reach,shares,saved`, token)));
      answered(calls, Boolean(insights));
      if (insights) {
        const v = insightValues(insights);
        Object.assign(post, { views: v.views, reach: v.reach, shares: v.shares, saves: v.saved });
        // A Reel's watch time, in a call of its own so that a refusal leaves the numbers above.
        if (m.media_product_type === "REELS") {
          const watch = await tryOr(() => getJson(ctx.http, withToken(`${IG}/${post.platformPostId}/insights?metric=${REEL_WATCH_METRICS}`, token)));
          const w = watch ? reelWatchStats(insightValues(watch)) : {};
          Object.assign(post, { watchMinutes: w.watch_minutes, avgViewSeconds: w.avg_view_seconds });
        }
      }
    }
    posts.push(post);
  }
  const profile = await tryOr(() => getJson(ctx.http, withToken(`${IG}/me?fields=followers_count`, token)));
  const dayOf = async (y: DayRange): Promise<InsightDay | null> => {
    const daily = await tryOr(() =>
      getJson(ctx.http, withToken(`${IG}/me/insights?metric=reach,views,profile_views,total_interactions,accounts_engaged&period=day&metric_type=total_value&since=${y.since}&until=${y.until}`, token)),
    );
    const v = daily ? insightValues(daily) : null;
    return v && Object.keys(v).length ? { day: y.day, reach: v.reach, views: v.views, profileViews: v.profile_views, interactions: v.total_interactions, engaged: v.accounts_engaged } : null;
  };
  const insights = await dayOf(yesterday(ctx));
  const insightDays: InsightDay[] = [];
  for (const missed of missedDays(ctx)) insightDays.push(...[await dayOf(missed)].filter((d): d is InsightDay => d !== null));
  let audience: Audience | null = null;
  if (ctx.withAudience) {
    audience = {};
    for (const breakdown of ["age", "gender", "country", "city"] as const) {
      const body = await tryOr(() => getJson(ctx.http, withToken(`${IG}/me/insights?metric=follower_demographics&period=lifetime&metric_type=total_value&breakdown=${breakdown}`, token)));
      const list = body ? breakdownOf(body) : null;
      if (list) audience[breakdown] = list;
    }
    if (!Object.keys(audience).length) audience = null;
  }
  return {
    posts,
    followers: num(profile?.followers_count) ?? null,
    insights,
    insightDays,
    audience,
  };
}

// ---------- Facebook Pages (graph.facebook.com, the Page's own access) ----------
const FB = "https://graph.facebook.com/v25.0";
const fbFormat = (type: unknown): Format => {
  const t = String(type ?? "").toLowerCase();
  return t.includes("video") || t.includes("reel") ? "video" : t === "album" ? "carousel" : t.includes("photo") ? "photo" : "text";
};

// Meta keeps renaming Page metrics, so each is tried by its current name, then the old one.
async function fbMetric(ctx: ReadContext, token: string, path: string, names: string[], query = "") {
  for (const name of names) {
    const body = await tryOr(() => getJson(ctx.http, withToken(`${FB}/${path}/insights?metric=${name}${query}`, token)));
    const value = body ? insightValues(body)[name] : undefined;
    if (value !== undefined) return value;
  }
  return undefined;
}

// How many people saw a post. Facebook answers 0 where it has no number (every Reel), which
// is left empty rather than shown as "reached nobody" next to the post's views.
async function fbPostReach(ctx: ReadContext, token: string, postId: string, views: number) {
  for (const name of FB_REACH_METRICS) {
    const body = await tryOr(() => getJson(ctx.http, withToken(fbReachUrl(FB, postId, name), token)));
    const reach = fbReach(body ? insightValues(body)[name] : undefined, views);
    if (reach !== undefined) return reach;
  }
  return undefined;
}

// How long a Page's video or Reel was watched. Facebook keeps these numbers on the video
// (found through the post's attachment, or the number in a Reel's link), under one pair of
// names for Reels and another for other videos; a post's own insights know the Reel pair
// too, which is what is left to ask when the video can't be found or won't answer. The
// first answer with a number is kept.
async function fbWatchTime(ctx: ReadContext, token: string, postId: string, videoId: string | undefined, reel: boolean): Promise<{ watchMinutes?: number; avgViewSeconds?: number }> {
  const onVideo = (kind: "reel" | "video") => `${FB}/${videoId}/video_insights?metric=${FB_WATCH_METRICS[kind]}`;
  const urls = [
    ...(videoId ? (reel ? [onVideo("reel"), onVideo("video")] : [onVideo("video"), onVideo("reel")]) : []),
    fbPostWatchUrl(FB, postId),
  ];
  for (const url of urls) {
    const body = await tryOr(() => getJson(ctx.http, withToken(url, token)));
    const w = body ? fbWatchStats(insightValues(body)) : {};
    if (w.watch_minutes !== undefined || w.avg_view_seconds !== undefined) return { watchMinutes: w.watch_minutes, avgViewSeconds: w.avg_view_seconds };
  }
  return {};
}

async function facebook(ctx: ReadContext): Promise<AccountRead> {
  const token = await ctx.token();
  const items = await graphList(
    ctx,
    withToken(
      `${FB}/${ctx.externalId}/published_posts?fields=id,message,created_time,permalink_url,attachments{media_type,target},reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares&since=${sinceUnix(ctx)}&limit=50`,
      token,
    ),
    "created_time",
  );
  const posts: AccountPost[] = [];
  const calls = noCalls();
  for (const p of items) {
    // The video, Reel or photo the post carries: named by the attachment, or by a Reel's link.
    const permalink = typeof p.permalink_url === "string" ? p.permalink_url : null;
    const inLink = /\/reel\/(\d+)/.exec(permalink ?? "")?.[1];
    const mediaId = fbMediaId(p);
    const post: AccountPost = {
      platformPostId: String(p.id),
      ...(mediaId && mediaId !== String(p.id) ? { mediaId } : {}),
      publishedAt: new Date(String(p.created_time)).toISOString(),
      caption: clip(p.message),
      permalink,
      format: fbFormat(p.attachments?.data?.[0]?.media_type),
      likes: num(p.reactions?.summary?.total_count),
      comments: num(p.comments?.summary?.total_count),
      shares: num(p.shares?.count) ?? 0, // Facebook leaves `shares` out when there are none
    };
    // Views and reach need read_insights.
    if (wantsInsights(ctx, post, calls)) {
      post.views = await fbMetric(ctx, token, post.platformPostId, ["post_media_view", "post_impressions"]);
      answered(calls, post.views !== undefined);
      if (post.views !== undefined) post.reach = await fbPostReach(ctx, token, post.platformPostId, post.views);
      if (post.views !== undefined && post.format === "video") {
        Object.assign(post, await fbWatchTime(ctx, token, post.platformPostId, mediaId, Boolean(inLink)));
      }
    }
    posts.push(post);
  }
  const page = await tryOr(() => getJson(ctx.http, withToken(`${FB}/${ctx.externalId}?fields=followers_count`, token)));
  const dayOf = async (y: DayRange): Promise<InsightDay | null> => {
    const range = `&period=day&since=${y.since}&until=${y.until}`;
    const views = await fbMetric(ctx, token, ctx.externalId, ["page_media_view", "page_impressions"], range);
    const reach = await fbMetric(ctx, token, ctx.externalId, ["page_total_media_view_unique", "page_impressions_unique"], range);
    const interactions = await fbMetric(ctx, token, ctx.externalId, ["page_post_engagements"], range);
    const profileViews = await fbMetric(ctx, token, ctx.externalId, ["page_views_total"], range);
    return [views, reach, interactions, profileViews].some((v) => v !== undefined) ? { day: y.day, views, reach, interactions, profileViews } : null;
  };
  const insights = await dayOf(yesterday(ctx));
  const insightDays: InsightDay[] = [];
  for (const missed of missedDays(ctx)) insightDays.push(...[await dayOf(missed)].filter((d): d is InsightDay => d !== null));
  // Meta no longer gives Pages an audience breakdown, so Facebook has none.
  return { posts, followers: num(page?.followers_count) ?? null, insights, insightDays, audience: null };
}

// ---------- Threads (graph.threads.net) ----------
const TH = "https://graph.threads.net/v1.0";
const thFormat = (type: unknown): Format => (type === "VIDEO" ? "video" : type === "CAROUSEL_ALBUM" ? "carousel" : type === "IMAGE" ? "photo" : "text");

async function threads(ctx: ReadContext): Promise<AccountRead> {
  const token = await ctx.token();
  const items = await graphList(ctx, withToken(`${TH}/me/threads?fields=id,text,media_type,permalink,timestamp&since=${sinceUnix(ctx)}&limit=50`, token), "timestamp");
  const posts: AccountPost[] = [];
  const calls = noCalls();
  for (const t of items) {
    if (t.media_type === "REPOST_FACADE") continue; // someone else's post, reposted
    const post: AccountPost = {
      platformPostId: String(t.id),
      publishedAt: new Date(String(t.timestamp)).toISOString(),
      caption: clip(t.text),
      permalink: typeof t.permalink === "string" ? t.permalink : null,
      format: thFormat(t.media_type),
    };
    // Every Threads number needs threads_manage_insights.
    if (wantsInsights(ctx, post, calls)) {
      const insights = await tryOr(() => getJson(ctx.http, withToken(`${TH}/${post.platformPostId}/insights?metric=views,likes,replies,reposts,quotes,shares`, token)));
      answered(calls, Boolean(insights));
      if (insights) {
        const v = insightValues(insights);
        Object.assign(post, { views: v.views, likes: v.likes, comments: v.replies, reposts: v.reposts, quotes: v.quotes, shares: v.shares });
      }
    }
    posts.push(post);
  }
  const followersBody = await tryOr(() => getJson(ctx.http, withToken(`${TH}/me/threads_insights?metric=followers_count`, token)));
  const dayOf = async (y: DayRange): Promise<InsightDay | null> => {
    const daily = await tryOr(() => getJson(ctx.http, withToken(`${TH}/me/threads_insights?metric=views,likes,replies,reposts,quotes&since=${y.since}&until=${y.until}`, token)));
    const v = daily ? insightValues(daily) : null;
    const interactions = v ? ["likes", "replies", "reposts", "quotes"].reduce((t, k) => t + (v[k] ?? 0), 0) : undefined;
    return v && Object.keys(v).length ? { day: y.day, views: v.views, interactions } : null;
  };
  const insights = await dayOf(yesterday(ctx));
  const insightDays: InsightDay[] = [];
  for (const missed of missedDays(ctx)) insightDays.push(...[await dayOf(missed)].filter((d): d is InsightDay => d !== null));
  let audience: Audience | null = null;
  if (ctx.withAudience) {
    audience = {};
    for (const breakdown of ["age", "gender", "country", "city"] as const) {
      const body = await tryOr(() => getJson(ctx.http, withToken(`${TH}/me/threads_insights?metric=follower_demographics&breakdown=${breakdown}`, token)));
      const list = body ? breakdownOf(body) : null;
      if (list) audience[breakdown] = list;
    }
    if (!Object.keys(audience).length) audience = null;
  }
  return {
    posts,
    followers: followersBody ? (insightValues(followersBody).followers_count ?? null) : null,
    insights,
    insightDays,
    audience,
  };
}

// ---------- TikTok (video.list) ----------
async function tiktok(ctx: ReadContext): Promise<AccountRead> {
  const token = await ctx.token();
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" };
  const fields = "id,title,video_description,create_time,share_url,view_count,like_count,comment_count,share_count";
  const posts: AccountPost[] = [];
  const oldest = ctx.now - LOOKBACK_DAYS * DAY;
  let cursor: number | undefined;
  for (let page = 0; page < 5 && posts.length < MAX_POSTS; page++) {
    // Needs video.list; accounts connected before it was approved can't read it yet.
    // A refusal means the account can't be read; anything else (TikTok not answering, a page
    // that failed half-way) fails the whole read, so a partial list is never taken for all of it.
    let body: Json;
    try {
      body = await getJson(ctx.http, `https://open.tiktokapis.com/v2/video/list/?fields=${fields}`, { method: "POST", headers, body: JSON.stringify({ max_count: 20, ...(cursor ? { cursor } : {}) }) });
    } catch (error) {
      if (page === 0 && wasRefused(error)) return { posts: [], cannotRead: "TikTok hasn't been allowed to read this account's videos. Reconnect the account to allow it." };
      throw error;
    }
    const videos = (body.data?.videos ?? []) as Json[];
    let reachedOldest = false;
    for (const v of videos) {
      const at = Number(v.create_time) * 1000;
      if (at < oldest) {
        reachedOldest = true;
        break;
      }
      posts.push({
        platformPostId: String(v.id),
        publishedAt: new Date(at).toISOString(),
        caption: clip(v.video_description ?? v.title),
        permalink: typeof v.share_url === "string" ? v.share_url : null,
        format: "video",
        views: num(v.view_count),
        likes: num(v.like_count),
        comments: num(v.comment_count),
        shares: num(v.share_count),
      });
    }
    if (reachedOldest || !body.data?.has_more) break;
    cursor = num(body.data?.cursor);
  }
  // TikTok's follower count needs user.info.stats (not approved yet), so it keeps coming from
  // the follower sweep.
  return { posts, insights: null, audience: null, followers: null };
}

// ---------- Bluesky (public API, free, no permission) ----------
async function bluesky(ctx: ReadContext): Promise<AccountRead> {
  const posts: AccountPost[] = [];
  const oldest = ctx.now - LOOKBACK_DAYS * DAY;
  let cursor: string | undefined;
  for (let page = 0; page < 2 && posts.length < MAX_POSTS; page++) {
    const body = await getJson(ctx.http, `${BLUESKY_APPVIEW}/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(ctx.externalId)}&filter=posts_no_replies&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    const feed = (body.feed ?? []) as Json[];
    let reachedOldest = false;
    for (const item of feed) {
      if (item.reason) continue; // a repost of someone else's post
      const post = item.post ?? {};
      const at = Date.parse(String(post.record?.createdAt ?? post.indexedAt));
      if (at < oldest) {
        reachedOldest = true;
        break;
      }
      const uri = String(post.uri ?? "");
      const embed = String(post.embed?.$type ?? "");
      const images = Array.isArray(post.embed?.images) ? post.embed.images.length : 0;
      posts.push({
        platformPostId: uri,
        publishedAt: new Date(at).toISOString(),
        caption: clip(post.record?.text),
        permalink: uri ? `https://bsky.app/profile/${encodeURIComponent(ctx.externalId)}/post/${uri.split("/").pop()}` : null,
        format: embed.includes("video") ? "video" : images > 1 ? "carousel" : embed.includes("images") ? "photo" : "text",
        likes: num(post.likeCount),
        comments: num(post.replyCount),
        reposts: num(post.repostCount),
        quotes: num(post.quoteCount),
        saves: num(post.bookmarkCount),
      });
      if (posts.length >= MAX_POSTS) break;
    }
    cursor = typeof body.cursor === "string" ? body.cursor : undefined;
    if (reachedOldest || !cursor) break;
  }
  // Bluesky's follower count is already read officially by the follower sweep.
  return { posts, insights: null, audience: null, followers: null };
}

// ---------- YouTube (youtube.readonly: the Data API and YouTube Analytics) ----------
const YT = "https://www.googleapis.com/youtube/v3";
const AGE_GROUPS: Record<string, string> = { "age13-17": "13-17", "age18-24": "18-24", "age25-34": "25-34", "age35-44": "35-44", "age45-54": "45-54", "age55-64": "55-64", "age65-": "65+" };
const YT_GENDERS: Record<string, string> = { female: "F", male: "M", user_specified: "U" };

// The channel's videos from the last 90 days with their numbers, its subscribers, each day's
// views, watch time and subscribers gained and lost, and who watches and how they found it.
// Costs about 5 of Google's daily units a read (the reports are counted apart from those).
async function youtube(ctx: ReadContext): Promise<AccountRead> {
  const token = await ctx.token();
  const headers = { Authorization: `Bearer ${token}` };
  const get = (url: string) => tryOr(() => getJson(ctx.http, url, { headers }));
  // Needs youtube.readonly; a channel connected with the upload permission alone reads nothing.
  const cannotRead = "YouTube hasn't been allowed to read this channel's videos and numbers. Reconnect the channel to allow it.";
  let found: Json;
  try {
    found = await getJson(ctx.http, `${YT}/channels?part=snippet,statistics,contentDetails&mine=true`, { headers });
  } catch (error) {
    if (wasRefused(error)) return { posts: [], cannotRead };
    throw error;
  }
  const channel = found.items?.[0] as Json | undefined;
  const uploads = channel?.contentDetails?.relatedPlaylists?.uploads;
  if (!channel || typeof uploads !== "string") return { posts: [], cannotRead };

  // Its uploads, newest first, as far back as the lookback window.
  const oldest = ctx.now - LOOKBACK_DAYS * DAY;
  const ids: string[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 2 && ids.length < MAX_POSTS; page++) {
    const body = await get(`${YT}/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(uploads)}&maxResults=50${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`);
    const items = (body?.items ?? []) as Json[];
    let reachedOldest = false;
    for (const item of items) {
      const at = Date.parse(String(item.contentDetails?.videoPublishedAt ?? ""));
      if (Number.isFinite(at) && at < oldest) {
        reachedOldest = true;
        break;
      }
      if (typeof item.contentDetails?.videoId === "string" && Number.isFinite(at)) ids.push(item.contentDetails.videoId);
    }
    pageToken = typeof body?.nextPageToken === "string" ? body.nextPageToken : undefined;
    if (reachedOldest || !pageToken) break;
  }

  // Shares and watch time are counted by YouTube Analytics only (one report for every video
  // at once). The window starts before any of these videos was published, so it is each
  // video's whole life.
  const start = pacificDay(oldest);
  const end = pacificDay(ctx.now);
  // A report Google refuses (the YouTube Analytics API switched off, or a permission short)
  // leaves its numbers empty; the reason is logged once a read, or nobody would ever know.
  let refused: string | null = null;
  const report = (params: Parameters<typeof reportUrl>[0]) =>
    getJson(ctx.http, reportUrl(params), { headers })
      .then(reportRows)
      .catch((error) => {
        if (error?.expired) throw error;
        refused ??= String(error?.message ?? error).slice(0, 300);
        return [];
      });
  const perVideo = new Map(
    (ids.length ? await report({ startDate: start, endDate: end, metrics: "views,shares,estimatedMinutesWatched,averageViewDuration,averageViewPercentage", dimensions: "video", sort: "-views", maxResults: 200 }) : []).map((r) => [String(r.video), r]),
  );

  const posts: AccountPost[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const body = await get(`${YT}/videos?part=snippet,statistics&id=${ids.slice(i, i + 50).map(encodeURIComponent).join(",")}`);
    for (const v of (body?.items ?? []) as Json[]) {
      const at = Date.parse(String(v.snippet?.publishedAt ?? ""));
      if (typeof v.id !== "string" || !Number.isFinite(at)) continue;
      posts.push({
        platformPostId: v.id,
        publishedAt: new Date(at).toISOString(),
        caption: clip(v.snippet?.title),
        permalink: `https://www.youtube.com/watch?v=${v.id}`,
        format: "video",
        views: num(v.statistics?.viewCount),
        likes: num(v.statistics?.likeCount),
        comments: num(v.statistics?.commentCount),
        shares: num(perVideo.get(v.id)?.shares),
        watchMinutes: num(perVideo.get(v.id)?.estimatedMinutesWatched),
        avgViewSeconds: num(perVideo.get(v.id)?.averageViewDuration),
        avgViewPercent: num(perVideo.get(v.id)?.averageViewPercentage),
      });
    }
  }

  // Each day of the window: the report leaves out the newest days until they are counted, and
  // corrects older ones, so every read saves the whole window again.
  const insightDays = (await report({ startDate: start, endDate: end, metrics: "views,estimatedMinutesWatched,likes,comments,shares,subscribersGained,subscribersLost", dimensions: "day", sort: "day" }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(String(r.day)))
    .map((r) => {
      const interactions = [r.likes, r.comments, r.shares].map(num).filter((n): n is number => n !== undefined);
      return {
        day: String(r.day),
        views: num(r.views),
        interactions: interactions.length ? interactions.reduce((a, b) => a + b, 0) : undefined,
        watchMinutes: num(r.estimatedMinutesWatched),
        subscribersGained: num(r.subscribersGained),
        subscribersLost: num(r.subscribersLost),
      };
    });

  let audience: Audience | null = null;
  if (ctx.withAudience) {
    const top = (rows: Array<Record<string, string | number>>, key: string, value: string, label: (raw: string) => string | undefined) =>
      rows
        .map((r) => ({ label: label(String(r[key] ?? "")) ?? "", value: num(r[value]) ?? 0 }))
        .filter((r) => r.label && r.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 10);
    const [age, gender, country, traffic] = await Promise.all([
      report({ startDate: start, endDate: end, metrics: "viewerPercentage", dimensions: "ageGroup" }),
      report({ startDate: start, endDate: end, metrics: "viewerPercentage", dimensions: "gender" }),
      report({ startDate: start, endDate: end, metrics: "views", dimensions: "country", sort: "-views", maxResults: 10 }),
      report({ startDate: start, endDate: end, metrics: "views", dimensions: "insightTrafficSourceType", sort: "-views" }),
    ]);
    const parts: Audience = {
      age: top(age, "ageGroup", "viewerPercentage", (raw) => AGE_GROUPS[raw]),
      gender: top(gender, "gender", "viewerPercentage", (raw) => YT_GENDERS[raw]),
      // "ZZ" is YouTube's code for a country it couldn't tell.
      country: top(country, "country", "views", (raw) => (/^[A-Z]{2}$/.test(raw) && raw !== "ZZ" ? raw : undefined)),
      traffic: top(traffic, "insightTrafficSourceType", "views", (raw) => TRAFFIC_SOURCES[raw] ?? (raw ? raw.toLowerCase().replace(/_/g, " ") : undefined)),
    };
    audience = Object.fromEntries(Object.entries(parts).filter(([, list]) => list?.length)) as Audience;
    if (!Object.keys(audience).length) audience = null;
  }

  if (refused) ctx.note?.("youtube stats report refused", { reason: refused });
  const handle = typeof channel.snippet?.customUrl === "string" ? channel.snippet.customUrl.trim().replace(/^@/, "") : "";
  const title = typeof channel.snippet?.title === "string" ? channel.snippet.title.trim().slice(0, 200) : "";
  return {
    posts,
    insightDays,
    audience,
    // A channel may hide its subscriber count; then there is none to save.
    followers: channel.statistics?.hiddenSubscriberCount === true ? null : (num(channel.statistics?.subscriberCount) ?? null),
    profile: { handle: handle || null, displayName: title || null, id: typeof channel.id === "string" ? channel.id : null },
  };
}

// ---------- X (tweet.read, users.read) ----------
// X charges for every post a read returns, once per UTC day. So a read asks only for what
// it doesn't have: posts newer than the newest one known (the last 90 days the first time),
// then the stored posts that have passed a refresh day since they were last read. Replies and
// reposts are left out. A post Post Social published comes back too (it has to be seen to be
// told apart) and is dropped by the sweep; its numbers keep their own schedule (runner.ts).
function xPosts(body: Json): AccountPost[] {
  const media = new Map<string, string>(((body.includes?.media ?? []) as Json[]).map((m) => [String(m.media_key), String(m.type)]));
  return ((body.data ?? []) as Json[]).map((t) => {
    const types = ((t.attachments?.media_keys ?? []) as string[]).map((key) => media.get(key));
    const m = t.public_metrics ?? {};
    return {
      platformPostId: String(t.id),
      publishedAt: new Date(String(t.created_at)).toISOString(),
      caption: clip(t.text),
      permalink: `https://x.com/i/web/status/${t.id}`,
      format: types.some((type) => type === "video" || type === "animated_gif") ? "video" : types.length > 1 ? "carousel" : types.length === 1 ? "photo" : "text",
      views: num(m.impression_count),
      likes: num(m.like_count),
      comments: num(m.reply_count),
      reposts: num(m.retweet_count ?? m.repost_count),
      quotes: num(m.quote_count),
      saves: num(m.bookmark_count),
    };
  });
}
const X_FIELDS = "tweet.fields=created_at,public_metrics,attachments&expansions=attachments.media_keys&media.fields=type";

async function x(ctx: ReadContext): Promise<AccountRead> {
  const budget = ctx.budget ?? MAX_POSTS;
  const headers = { Authorization: `Bearer ${await ctx.token()}` };
  const posts: AccountPost[] = [];
  const gone: string[] = [];
  let reads = 0;
  if (budget > 0) {
    // X's smallest page is 5 posts, so the last few reads of a month can run slightly over.
    const size = Math.min(MAX_POSTS, Math.max(5, budget));
    const from = !ctx.firstRead && ctx.newestId ? `since_id=${encodeURIComponent(ctx.newestId)}` : `start_time=${encodeURIComponent(new Date(ctx.now - LOOKBACK_DAYS * DAY).toISOString())}`;
    const body = await getJson(ctx.http, `${X_API}/users/${encodeURIComponent(ctx.externalId)}/tweets?max_results=${size}&exclude=retweets,replies&${from}&${X_FIELDS}`, { headers });
    posts.push(...xPosts(body));
    reads += posts.length;
  }
  // Stored posts that have passed a refresh day since their last read, newest first.
  const fresh = new Set(posts.map((p) => p.platformPostId));
  const due = (ctx.known ?? [])
    .filter((k) => !fresh.has(k.id) && X_IMPORT.refreshDays.some((days) => {
      const at = Date.parse(k.publishedAt) + days * DAY;
      return at <= ctx.now && Date.parse(k.fetchedAt) < at;
    }))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, Math.max(0, Math.min(100, budget - reads)));
  if (due.length) {
    const body = await getJson(ctx.http, `${X_API}/tweets?ids=${due.map((k) => k.id).join(",")}&${X_FIELDS}`, { headers });
    const again = xPosts(body);
    posts.push(...again);
    reads += again.length;
    // A post X no longer has is named in errors[], not returned (and not charged for).
    for (const e of (body.errors ?? []) as Json[]) if (e.resource_type === "tweet" && /not found/i.test(String(e.title)) && e.resource_id) gone.push(String(e.resource_id));
  }
  // The follower count is read by the follower sweep.
  return { posts, insights: null, audience: null, followers: null, reads, gone };
}

export const ACCOUNT_READERS: Partial<Record<Platform, (ctx: ReadContext) => Promise<AccountRead>>> = { instagram, facebook, threads, tiktok, bluesky, youtube, x };

// ---------- The sweep ----------
export type AccountDeps = {
  sql: Sql;
  setting: Settings;
  platforms: Platform[]; // read through their own API here (ANALYTICS_PLATFORMS)
  http?: typeof fetch;
  token?: (accountId: string) => Promise<string>; // tests; otherwise the account's saved access
  readers?: Partial<Record<Platform, (ctx: ReadContext) => Promise<AccountRead>>>;
  onlyWorkspace?: string;
  now?: () => number;
  log?: (message: string, details?: Record<string, unknown>) => void;
};

type Claimed = {
  connected_account_id: string; workspace_id: string; platform: Platform; external_account_id: string; display_name: string; audience_synced_at: string | null;
  last_synced_at?: string | Date | null; reads_month?: string | null; reads_used?: number | string | null;
};

const SYNC_EVERY = SYNC_EVERY_MS;
// X once a day: every read of a post costs money, and its numbers are refreshed on set days.
const X_SYNC_EVERY = DAY;
// The workspace of account `alias` pays (or is comped): X accounts are only read for those.
// The platforms whose posts need a call each for their insights (wantsInsights).
const INSIGHT_PLATFORMS: Platform[] = ["instagram", "facebook", "threads"];
// A stored post the platform has stopped listing for this long was deleted there.
const UNLISTED_DAYS = 3;
const paying = (alias: string) => PAYING_WORKSPACE.replaceAll("a.workspace_id", `${alias}.workspace_id`);
const AUDIENCE_EVERY = 7 * DAY;

// Whether a post just read (p, one element of the read's posts) is one Post Social published
// on this account ($1): its own id, or its video's, is the id kept at publishing.
const OURS = `EXISTS (SELECT 1 FROM public.destinations d WHERE d.connected_account_id = $1 AND d.platform_request_id IN (p->>'platformPostId', p->>'mediaId'))`;

export async function runAccountSweep(deps: AccountDeps): Promise<number> {
  const platforms = WHOLE_ACCOUNT_PLATFORMS.filter((p) => deps.platforms.includes(p));
  if (!platforms.length) return 0;
  const now = deps.now ?? Date.now;
  // New accounts get a schedule row, then up to 10 due accounts are leased for 10 minutes.
  await deps.sql(
    `INSERT INTO public.account_stats_syncs (connected_account_id)
     SELECT a.id FROM public.connected_accounts a
     WHERE a.platform = ANY($1::text[]) AND a.health <> 'disconnected' AND (a.platform <> 'x' OR ${paying("a")})
     ON CONFLICT (connected_account_id) DO NOTHING`,
    [platforms],
  );
  const claimed = await deps.sql<Claimed>(
    `UPDATE public.account_stats_syncs s SET lease_until = now() + interval '10 minutes'
     FROM public.connected_accounts a
     WHERE s.connected_account_id = a.id AND s.connected_account_id IN (
       SELECT s2.connected_account_id FROM public.account_stats_syncs s2
       JOIN public.connected_accounts a2 ON a2.id = s2.connected_account_id
       JOIN public.workspaces w ON w.id = a2.workspace_id
       WHERE a2.platform = ANY($1::text[]) AND a2.health <> 'disconnected' AND (a2.platform <> 'x' OR ${paying("a2")})
         AND (CASE WHEN $2::uuid IS NULL THEN NOT w.publishing_paused ELSE a2.workspace_id = $2 END)
         AND s2.next_sync_at <= now() AND (s2.lease_until IS NULL OR s2.lease_until < now())
       ORDER BY s2.next_sync_at LIMIT 10
       FOR UPDATE OF s2 SKIP LOCKED)
     RETURNING s.connected_account_id, a.workspace_id, a.platform, a.external_account_id, a.display_name, s.audience_synced_at,
       s.last_synced_at, to_char(s.reads_month, 'YYYY-MM-DD') AS reads_month, s.reads_used`,
    [platforms, deps.onlyWorkspace ?? null],
  );
  let done = 0;
  for (const account of claimed) {
    try {
      await syncAccount(deps, account, now);
      done++;
    } catch (error) {
      const message = String((error as Error)?.message ?? error).slice(0, 500);
      const expired = Boolean((error as { expired?: boolean })?.expired);
      // A login that stopped working waits for the account to be reconnected (a day); any
      // other failure is tried again in a few hours.
      await deps.sql(`UPDATE public.account_stats_syncs SET lease_until = NULL, last_error = $2, next_sync_at = $3 WHERE connected_account_id = $1`, [
        account.connected_account_id,
        message,
        new Date(now() + (expired ? 24 : 6) * HOUR).toISOString(),
      ]);
      deps.log?.("account stats error", { account: account.connected_account_id, message });
    }
  }
  return done;
}

async function syncAccount(deps: AccountDeps, account: Claimed, now: () => number) {
  const reader = (deps.readers ?? ACCOUNT_READERS)[account.platform];
  if (!reader) return;
  const withAudience = !account.audience_synced_at || now() - Date.parse(account.audience_synced_at) > AUDIENCE_EVERY;
  // X: what is already known, and how many post reads are left this month (UTC).
  const month = `${new Date(now()).toISOString().slice(0, 7)}-01`;
  let paid: Pick<ReadContext, "firstRead" | "newestId" | "known" | "budget" | "unmeasured" | "missingDays"> = { firstRead: !account.last_synced_at };
  if (INSIGHT_PLATFORMS.includes(account.platform)) {
    const blank = await deps.sql<{ id: string }>(
      `SELECT platform_post_id AS id FROM public.account_posts WHERE connected_account_id = $1 AND views IS NULL AND published_at >= now() - make_interval(days => $2)`,
      [account.connected_account_id, LOOKBACK_DAYS],
    );
    paid.unmeasured = new Set(blank.map((b) => b.id));
    // The whole days of the last week (not today, and not yesterday, which every read asks for)
    // that have no account numbers saved, newest first. Not before the account was first read:
    // there is nothing to say a day is missing rather than from before it was connected.
    const missing = await deps.sql<{ day: string }>(
      `SELECT to_char(d::date, 'YYYY-MM-DD') AS day
       FROM generate_series((now() AT TIME ZONE 'UTC')::date - 7, (now() AT TIME ZONE 'UTC')::date - 2, interval '1 day') d
       WHERE NOT EXISTS (SELECT 1 FROM public.account_insight_days i WHERE i.connected_account_id = $1 AND i.day = d::date)
       ORDER BY d DESC`,
      [account.connected_account_id],
    );
    paid.missingDays = missing.map((m) => m.day);
  }
  if (account.platform === "x") {
    const budget = X_IMPORT.monthlyReads - (account.reads_month === month ? Number(account.reads_used ?? 0) : 0);
    if (budget <= 0) {
      // The month's reads are used up: wait for the next one. last_synced_at stays as it is,
      // so the page stops treating the account's posts as up to date.
      const next = new Date(Date.UTC(new Date(now()).getUTCFullYear(), new Date(now()).getUTCMonth() + 1, 1));
      await deps.sql(`UPDATE public.account_stats_syncs SET lease_until = NULL, last_error = $2, next_sync_at = $3 WHERE connected_account_id = $1`, [
        account.connected_account_id,
        `This month's limit of X post reads is used up. Reads start again on ${next.toISOString().slice(0, 10)}.`,
        next.toISOString(),
      ]);
      return;
    }
    const known = await deps.sql<{ id: string; published_at: string | Date; fetched_at: string | Date }>(
      `SELECT platform_post_id AS id, published_at, fetched_at FROM public.account_posts
       WHERE connected_account_id = $1 AND published_at >= now() - make_interval(days => $2)`,
      [account.connected_account_id, Math.max(...X_IMPORT.refreshDays) + 1],
    );
    // The newest post known on the account, made here or outside (X's ids grow with time).
    const [newest] = await deps.sql<{ id: string | null }>(
      `SELECT max(t.id::numeric)::text AS id FROM (
         SELECT platform_post_id AS id FROM public.account_posts WHERE connected_account_id = $1
         UNION ALL SELECT platform_request_id FROM public.destinations WHERE connected_account_id = $1) t
       WHERE t.id ~ '^[0-9]{1,19}$'`,
      [account.connected_account_id],
    );
    paid = {
      firstRead: !account.last_synced_at,
      newestId: newest?.id ?? null,
      known: known.map((k) => ({ id: k.id, publishedAt: new Date(k.published_at).toISOString(), fetchedAt: new Date(k.fetched_at).toISOString() })),
      budget,
    };
  }
  const read = await reader({
    ...paid,
    externalId: account.external_account_id,
    http: deps.http ?? fetch,
    now: now(),
    withAudience,
    note: (message, details) => deps.log?.(message, { account: account.connected_account_id, ...details }),
    token: () => (deps.token ? deps.token(account.connected_account_id) : accountToken(deps, { id: account.connected_account_id, platform: account.platform, displayName: account.display_name }, now)),
  });

  // Posts Post Social published are already in post_metrics, so they're left out here. They
  // are known by the platform's id kept at publishing, which is the post's own id or, for a
  // Facebook video or Reel, the video's (mediaId). A copy saved before that id was known
  // (or before the video's was compared) is removed, so no post is listed or counted twice.
  if (read.cannotRead) {
    await deps.sql(`UPDATE public.account_stats_syncs SET lease_until = NULL, last_error = $2, next_sync_at = $3 WHERE connected_account_id = $1`, [
      account.connected_account_id,
      read.cannotRead,
      new Date(now() + SYNC_EVERY).toISOString(),
    ]);
    return;
  }
  // What the platform charged for is counted first, whatever happens to the rest of the save.
  if (read.reads) {
    await deps.sql(
      `UPDATE public.account_stats_syncs SET reads_used = (CASE WHEN reads_month = $2::date THEN reads_used ELSE 0 END) + $3, reads_month = $2::date
       WHERE connected_account_id = $1`,
      [account.connected_account_id, month, read.reads],
    );
  }
  if (read.gone?.length) {
    await deps.sql(`DELETE FROM public.account_posts WHERE connected_account_id = $1 AND platform_post_id = ANY($2::text[])`, [account.connected_account_id, read.gone]);
  }
  if (read.posts.length) {
    await deps.sql(
      `DELETE FROM public.account_posts o USING jsonb_array_elements($2::jsonb) p
       WHERE o.connected_account_id = $1 AND o.platform_post_id = p->>'platformPostId' AND ${OURS}`,
      [account.connected_account_id, JSON.stringify(read.posts)],
    );
    await deps.sql(
      `INSERT INTO public.account_posts (connected_account_id, workspace_id, platform, platform_post_id, published_at, caption, permalink, format,
         views, likes, comments, shares, saves, reposts, quotes, reach, watch_minutes, avg_view_seconds, avg_view_percent, source, fetched_at)
       SELECT $1, $2, $3, p->>'platformPostId', (p->>'publishedAt')::timestamptz, p->>'caption', p->>'permalink', p->>'format',
         (p->>'views')::bigint, (p->>'likes')::bigint, (p->>'comments')::bigint, (p->>'shares')::bigint, (p->>'saves')::bigint,
         (p->>'reposts')::bigint, (p->>'quotes')::bigint, (p->>'reach')::bigint,
         (p->>'watchMinutes')::numeric, (p->>'avgViewSeconds')::numeric, (p->>'avgViewPercent')::numeric, 'official', now()
       FROM jsonb_array_elements($4::jsonb) p
       WHERE NOT ${OURS}
       ON CONFLICT (connected_account_id, platform_post_id) DO UPDATE SET
         caption = EXCLUDED.caption, permalink = EXCLUDED.permalink, format = EXCLUDED.format,
         views = coalesce(EXCLUDED.views, account_posts.views), likes = coalesce(EXCLUDED.likes, account_posts.likes),
         comments = coalesce(EXCLUDED.comments, account_posts.comments), shares = coalesce(EXCLUDED.shares, account_posts.shares),
         saves = coalesce(EXCLUDED.saves, account_posts.saves), reposts = coalesce(EXCLUDED.reposts, account_posts.reposts),
         quotes = coalesce(EXCLUDED.quotes, account_posts.quotes), reach = coalesce(EXCLUDED.reach, account_posts.reach),
         watch_minutes = coalesce(EXCLUDED.watch_minutes, account_posts.watch_minutes),
         avg_view_seconds = coalesce(EXCLUDED.avg_view_seconds, account_posts.avg_view_seconds),
         avg_view_percent = coalesce(EXCLUDED.avg_view_percent, account_posts.avg_view_percent),
         fetched_at = now()`,
      [account.connected_account_id, account.workspace_id, account.platform, JSON.stringify(read.posts)],
    );
  }
  // A post made outside Post Social that was deleted on its platform: it sits inside the
  // stretch of time this read covered, yet no read has listed it for UNLISTED_DAYS. It is
  // removed, so it stops counting. (X names such posts itself: read.gone above.)
  if (read.posts.length && account.platform !== "x") {
    const oldest = read.posts.reduce((min, p) => (p.publishedAt < min ? p.publishedAt : min), read.posts[0].publishedAt);
    await deps.sql(
      `DELETE FROM public.account_posts WHERE connected_account_id = $1 AND published_at > $2::timestamptz AND fetched_at < now() - make_interval(days => $3)`,
      [account.connected_account_id, oldest, UNLISTED_DAYS],
    );
  }
  const i = read.insights;
  if (i) {
    await deps.sql(
      `INSERT INTO public.account_insight_days (connected_account_id, workspace_id, day, views, reach, profile_views, interactions, engaged)
       VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8)
       -- A number a later read of the same day couldn't get never blanks the one already saved.
       ON CONFLICT (connected_account_id, day) DO UPDATE SET views = coalesce(EXCLUDED.views, account_insight_days.views),
         reach = coalesce(EXCLUDED.reach, account_insight_days.reach), profile_views = coalesce(EXCLUDED.profile_views, account_insight_days.profile_views),
         interactions = coalesce(EXCLUDED.interactions, account_insight_days.interactions), engaged = coalesce(EXCLUDED.engaged, account_insight_days.engaged), fetched_at = now()`,
      [account.connected_account_id, account.workspace_id, i.day, i.views ?? null, i.reach ?? null, i.profileViews ?? null, i.interactions ?? null, i.engaged ?? null],
    );
  }
  // Several days at once (YouTube): each is saved over what was there, as the platform corrects them.
  if (read.insightDays?.length) {
    await deps.sql(
      `INSERT INTO public.account_insight_days (connected_account_id, workspace_id, day, views, reach, profile_views, interactions, engaged, watch_minutes, subscribers_gained, subscribers_lost)
       SELECT $1, $2, (d->>'day')::date, (d->>'views')::bigint, (d->>'reach')::bigint, (d->>'profileViews')::bigint, (d->>'interactions')::bigint, (d->>'engaged')::bigint,
         (d->>'watchMinutes')::bigint, (d->>'subscribersGained')::integer, (d->>'subscribersLost')::integer
       FROM jsonb_array_elements($3::jsonb) d
       ON CONFLICT (connected_account_id, day) DO UPDATE SET views = coalesce(EXCLUDED.views, account_insight_days.views),
         reach = coalesce(EXCLUDED.reach, account_insight_days.reach), profile_views = coalesce(EXCLUDED.profile_views, account_insight_days.profile_views),
         interactions = coalesce(EXCLUDED.interactions, account_insight_days.interactions), engaged = coalesce(EXCLUDED.engaged, account_insight_days.engaged),
         watch_minutes = coalesce(EXCLUDED.watch_minutes, account_insight_days.watch_minutes),
         subscribers_gained = coalesce(EXCLUDED.subscribers_gained, account_insight_days.subscribers_gained),
         subscribers_lost = coalesce(EXCLUDED.subscribers_lost, account_insight_days.subscribers_lost), fetched_at = now()`,
      [account.connected_account_id, account.workspace_id, JSON.stringify(read.insightDays)],
    );
  }
  // A YouTube channel connected before 2026-12-28 was saved as "YouTube channel" with the
  // placeholder handle "youtube": its real name and handle are saved once known.
  if (account.platform === "youtube" && (read.profile?.handle || read.profile?.displayName)) {
    await deps.sql(
      `UPDATE public.connected_accounts SET
         handle = CASE WHEN $2::text IS NOT NULL AND coalesce(handle, '') IN ('', 'youtube') THEN $2 ELSE handle END,
         display_name = CASE WHEN $3::text IS NOT NULL AND display_name IN ('', 'YouTube channel') THEN $3 ELSE display_name END
       WHERE id = $1 AND platform = 'youtube'
         AND (($2::text IS NOT NULL AND coalesce(handle, '') IN ('', 'youtube')) OR ($3::text IS NOT NULL AND display_name IN ('', 'YouTube channel')))`,
      [account.connected_account_id, read.profile.handle ?? null, read.profile.displayName ?? null],
    );
  }
  // It was also saved under its workspace's id, which left room for one channel per workspace.
  // With its own id a second one is a second account (and its picture is fetched next).
  if (account.platform === "youtube" && read.profile?.id && account.external_account_id.startsWith("workspace:")) {
    await deps.sql(
      `UPDATE public.connected_accounts a SET external_account_id = $2, avatar_synced_at = NULL, avatar_attempted_at = NULL
       WHERE a.id = $1 AND a.platform = 'youtube' AND a.external_account_id LIKE 'workspace:%'
         AND NOT EXISTS (SELECT 1 FROM public.connected_accounts b WHERE b.workspace_id = a.workspace_id AND b.platform = 'youtube' AND b.external_account_id = $2)`,
      [account.connected_account_id, read.profile.id],
    );
  }
  if (read.audience) {
    await deps.sql(
      `INSERT INTO public.account_audiences (connected_account_id, workspace_id, breakdowns) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (connected_account_id) DO UPDATE SET breakdowns = EXCLUDED.breakdowns, fetched_at = now()`,
      [account.connected_account_id, account.workspace_id, JSON.stringify(read.audience)],
    );
  }
  const reached = read.posts.length > 0 || Boolean(read.insights) || Boolean(read.insightDays?.length) || Boolean(read.audience) || (read.followers !== null && read.followers !== undefined) || Boolean(read.profile);
  // The platform's own follower count replaces a public one for today.
  if (read.followers !== null && read.followers !== undefined && read.followers >= 0) {
    await deps.sql(
      `INSERT INTO public.account_follower_days (connected_account_id, workspace_id, day, followers, source)
       VALUES ($1, $2, (now() AT TIME ZONE 'UTC')::date, $3, 'official')
       ON CONFLICT (connected_account_id, day) DO UPDATE SET followers = EXCLUDED.followers, source = 'official', fetched_at = now()`,
      [account.connected_account_id, account.workspace_id, read.followers],
    );
  }
  await deps.sql(
    `UPDATE public.account_stats_syncs SET lease_until = NULL, last_error = NULL, last_synced_at = now(), next_sync_at = $2,
       audience_synced_at = CASE WHEN $3::boolean THEN now() ELSE audience_synced_at END
     WHERE connected_account_id = $1`,
    // A read that got nothing at all (a channel connected before it allowed its stats to be
    // read) leaves the audience due, so the first read after a reconnect brings it.
    [account.connected_account_id, new Date(now() + (account.platform === "x" ? X_SYNC_EVERY : SYNC_EVERY)).toISOString(), withAudience && reached],
  );
}
