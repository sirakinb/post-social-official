// Post stats for people and AIs. Only platforms whose stats are switched on in this
// environment are ever shown (ANALYTICS_PLATFORMS), so nothing half-available appears.
// Counters a platform does not report are left out rather than shown as zero.
import { ApiError, membership, requireUuid, type Caller, type Sql } from "./access";
import { DISPLAY_NAMES, type Platform } from "./connections/platforms";
import { page } from "./api/reads";
import { REFRESHES_PER_DAY } from "./analytics-dashboard";

const COUNTERS = ["views", "likes", "comments", "shares", "saves", "reposts", "quotes"] as const;
export const ANALYTICS_PERIODS = ["last_7_days", "last_15_days", "last_30_days", "last_90_days", "all"] as const;
const SORTS = ["published_at", ...COUNTERS] as const;
const REFRESH_COOLDOWN_MINUTES = 30;

type Row = Record<string, unknown> & { platform: Platform; unavailable: string[] };

function counters(row: Record<string, unknown>) {
  const out: Record<string, number> = {};
  for (const key of COUNTERS) if (row[key] !== null && row[key] !== undefined) out[key] = Number(row[key]);
  return out;
}

function note(row: Row, missing: string[]) {
  if (row.last_error) return String(row.last_error);
  if (!row.fetched_at) return "Stats are being collected; check back in a few minutes.";
  // An account connected before stats were switched on has not granted the permission.
  // (Public-page numbers have gaps no reconnect can fill, so those get no note.)
  if (missing.length && row.source !== "public" && row.source !== "mixed") return `Reconnect ${row.account} on ${DISPLAY_NAMES[row.platform]} to see ${missing.join(", ")}.`;
  return null;
}

function shape(row: Row) {
  const missing = row.unavailable ?? [];
  return {
    post_id: row.post_id,
    // Posted on the account outside Post Social (no post_id; read through the platform's own API).
    ...(row.outside ? { outside: true } : {}),
    destination_id: row.destination_id,
    platform: row.platform,
    platform_name: DISPLAY_NAMES[row.platform],
    account: row.account,
    caption: row.caption,
    live_url: row.live_url,
    published_at: row.published_at,
    stats: counters(row),
    ...(row.extra && Object.keys(row.extra as object).length ? { more: row.extra } : {}),
    updated_at: row.fetched_at,
    ...(note(row, missing) ? { note: note(row, missing) } : {}),
  };
}

const enabledOrEmpty = (platforms: Platform[]) => (platforms.length ? platforms : ["none"]);

export async function listAnalytics(
  sql: Sql,
  caller: Caller,
  platforms: Platform[],
  input: { workspace_id: string; platform?: unknown; period?: unknown; sort?: unknown; limit?: unknown; offset?: unknown; include_outside?: unknown },
) {
  await membership(sql, caller, input.workspace_id, false);
  const { limit, offset } = page(input);
  const period = (input.period || "last_30_days") as (typeof ANALYTICS_PERIODS)[number];
  if (!ANALYTICS_PERIODS.includes(period)) throw new ApiError(400, `period must be one of: ${ANALYTICS_PERIODS.join(", ")}.`);
  const sort = (input.sort || "published_at") as (typeof SORTS)[number];
  if (!SORTS.includes(sort)) throw new ApiError(400, `sort must be one of: ${SORTS.join(", ")}.`);
  const platform = input.platform ? String(input.platform) : null;
  if (platform && !platforms.includes(platform as Platform)) throw new ApiError(400, `Stats are available for: ${platforms.map((p) => DISPLAY_NAMES[p]).join(", ")}.`);
  const days = { last_7_days: 7, last_15_days: 15, last_30_days: 30, last_90_days: 90, all: 36500 }[period];

  const outside = input.include_outside !== false && input.include_outside !== "false";

  // Posts made through Post Social, and (unless left out) the same accounts' posts made
  // outside it, which the whole-account sweep reads through each platform's own API.
  const rowsSql = `
    SELECT m.post_id::text AS post_id, m.destination_id::text AS destination_id, m.platform, m.published_at,
      ${COUNTERS.map((c) => `m.${c}`).join(", ")}, m.extra, m.unavailable, m.source, m.fetched_at, m.last_error,
      left(p.caption, 200) AS caption, d.live_url, a.display_name AS account, false AS outside
    FROM public.post_metrics m
    JOIN public.posts p ON p.id = m.post_id
    JOIN public.destinations d ON d.id = m.destination_id
    JOIN public.connected_accounts a ON a.id = m.connected_account_id
    WHERE m.workspace_id = $1 AND m.platform = ANY($2::text[]) AND ($3::text IS NULL OR m.platform = $3)
      AND m.published_at >= now() - make_interval(days => $4)
      -- A post that is no longer on its platform (deleted there) is left out, and so are
      -- the posts of a disconnected account, as on the Analytics page.
      AND m.gone_at IS NULL AND a.health <> 'disconnected'
    UNION ALL
    SELECT NULL, NULL, o.platform, o.published_at,
      ${COUNTERS.map((c) => `o.${c}`).join(", ")},
      jsonb_strip_nulls(jsonb_build_object('reach', o.reach, 'watch_minutes', o.watch_minutes, 'avg_view_seconds', o.avg_view_seconds, 'avg_view_percent', o.avg_view_percent)),
      '{}'::text[], o.source, o.fetched_at, NULL,
      left(o.caption, 200), o.permalink, a.display_name, true
    FROM public.account_posts o
    JOIN public.connected_accounts a ON a.id = o.connected_account_id
    WHERE $5::boolean AND o.workspace_id = $1 AND o.platform = ANY($2::text[]) AND ($3::text IS NULL OR o.platform = $3)
      AND a.health <> 'disconnected' AND o.published_at >= now() - make_interval(days => $4)`;
  const params = [input.workspace_id, enabledOrEmpty(platforms), platform, days, outside];
  const rows = await sql<Row>(
    `SELECT * FROM (${rowsSql}) u
     ORDER BY ${sort === "published_at" ? "u.published_at" : `u.${sort}`} DESC NULLS LAST, u.published_at DESC, u.destination_id
     LIMIT $6 OFFSET $7`,
    [...params, limit + 1, offset],
  );
  const totals = await sql<Record<string, unknown> & { platform: Platform; posts: string; outside_posts: string }>(
    `SELECT u.platform, count(*) AS posts, count(*) FILTER (WHERE u.outside) AS outside_posts, ${COUNTERS.map((c) => `sum(u.${c}) AS ${c}`).join(", ")}
     FROM (${rowsSql}) u GROUP BY u.platform ORDER BY u.platform`,
    params,
  );
  return {
    period,
    platforms: platforms.map((p) => DISPLAY_NAMES[p]),
    totals_by_platform: totals.map((t) => ({
      platform: t.platform,
      platform_name: DISPLAY_NAMES[t.platform],
      posts: Number(t.posts),
      ...(outside ? { outside_posts: Number(t.outside_posts) } : {}),
      stats: counters(t),
    })),
    posts: rows.slice(0, limit).map(shape),
    has_more: rows.length > limit,
    limit,
    offset,
  };
}

export async function postAnalytics(sql: Sql, caller: Caller, platforms: Platform[], input: { post_id?: unknown }) {
  const postId = requireUuid(input.post_id, "Post");
  const [post] = await sql<{ workspace_id: string }>(`SELECT workspace_id FROM public.posts WHERE id = $1`, [postId]);
  if (!post) throw new ApiError(404, "That post was not found.");
  await membership(sql, caller, post.workspace_id, false).catch((error) => {
    if (error instanceof ApiError && error.status === 404) throw new ApiError(404, "That post was not found.");
    throw error;
  });
  const rows = await sql<Row>(
    `SELECT m.*, left(p.caption, 200) AS caption, d.live_url, a.display_name AS account
     FROM public.post_metrics m JOIN public.posts p ON p.id = m.post_id
     JOIN public.destinations d ON d.id = m.destination_id JOIN public.connected_accounts a ON a.id = m.connected_account_id
     WHERE m.post_id = $1 AND m.platform = ANY($2::text[]) ORDER BY m.platform`,
    [postId, enabledOrEmpty(platforms)],
  );
  const days = await sql<Record<string, unknown> & { destination_id: string; day: string }>(
    `SELECT destination_id, to_char(day, 'YYYY-MM-DD') AS day, ${COUNTERS.join(", ")}
     FROM public.post_metric_days WHERE destination_id = ANY($1::uuid[]) ORDER BY day`,
    [rows.map((r) => r.destination_id)],
  );
  return {
    post_id: postId,
    destinations: rows.map((row) => ({
      ...shape(row),
      by_day: days.filter((d) => d.destination_id === row.destination_id).map((d) => ({ day: d.day, stats: counters(d) })),
    })),
    ...(rows.length ? {} : { note: "No stats for this post yet. Stats appear a few minutes after a post is published." }),
  };
}

// How X post stats update (X charges per read, so they're never refreshed by hand).
export const X_STATS_SCHEDULE = "X post stats update on their own: when a post goes out, a day later, then weekly for 30 days. Refresh doesn't re-read them.";

// Asks the worker to fetch fresh numbers now (at most every 30 minutes per post).
export async function refreshAnalytics(sql: Sql, caller: Caller, platforms: Platform[], input: { workspace_id: string; post_id?: unknown }) {
  // It makes the worker call the platforms, so read-only members (reviewers) can't.
  await membership(sql, caller, input.workspace_id, true, "Reviewers can view stats but not refresh them.");
  const postId = input.post_id === undefined || input.post_id === "" ? null : requireUuid(input.post_id, "Post");
  // Each refresh reads every recent post again (some of it paid), so a workspace gets a few a day.
  const [{ used }] = await sql<{ used: string }>(
    `SELECT count(*) AS used FROM public.analytics_refreshes WHERE workspace_id = $1 AND requested_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [input.workspace_id],
  );
  if (Number(used) >= REFRESHES_PER_DAY) {
    throw new ApiError(429, `Stats can be refreshed by hand ${REFRESHES_PER_DAY} times a day, and today's are used. They keep updating on their own.`);
  }
  const [result] = await sql<{ queued: string; cooling: string; x_posts: string }>(
    `WITH candidates AS (
       SELECT destination_id, fetched_at FROM public.post_metrics
       WHERE workspace_id = $1 AND platform = ANY($2::text[]) AND ($3::uuid IS NULL OR post_id = $3)
         AND published_at > now() - interval '90 days'
         -- X charges for every read, so X posts are only read on their schedule (runner.ts),
         -- never again by hand: each X post's reads stay within what it's billed.
         AND platform <> 'x'
     ), queued AS (
       UPDATE public.post_metrics SET next_fetch_at = now(), refresh_requested_at = now()
       WHERE destination_id IN (
         SELECT destination_id FROM candidates
         WHERE fetched_at IS NULL OR fetched_at < now() - make_interval(mins => $4)
       )
       RETURNING 1
     )
     SELECT (SELECT count(*) FROM queued) AS queued,
            (SELECT count(*) FROM candidates WHERE fetched_at >= now() - make_interval(mins => $4)) AS cooling,
            (SELECT count(*) FROM public.post_metrics WHERE workspace_id = $1 AND platform = 'x' AND 'x' = ANY($2::text[])
               AND ($3::uuid IS NULL OR post_id = $3) AND published_at > now() - interval '90 days') AS x_posts`,
    [input.workspace_id, enabledOrEmpty(platforms), postId, REFRESH_COOLDOWN_MINUTES],
  );
  const queued = Number(result.queued);
  const cooling = Number(result.cooling);
  // X posts aren't re-read by hand: say so rather than "nothing to refresh".
  const xNote = Number(result.x_posts ?? 0) ? ` ${X_STATS_SCHEDULE}` : "";
  if (queued) await sql(`INSERT INTO public.analytics_refreshes (workspace_id) VALUES ($1)`, [input.workspace_id]);
  return {
    queued,
    refreshes_left: Math.max(0, REFRESHES_PER_DAY - Number(used) - (queued ? 1 : 0)),
    message: queued
      ? `Fetching fresh stats for ${queued} post${queued === 1 ? "" : "s"}; they update within a few minutes.${xNote}`
      : cooling
        ? `These stats were updated in the last ${REFRESH_COOLDOWN_MINUTES} minutes, so they are already fresh.${xNote}`
        : xNote
          ? xNote.trim()
          : "There are no published posts with stats to refresh.",
  };
}
