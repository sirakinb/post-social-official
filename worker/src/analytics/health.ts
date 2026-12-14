// Daily stats health check. Stats can stop for every user at once (a platform changes its
// pages, the ScrapeCreators credits run out) without any one post saying so, so once a day
// the worker checks each platform that is switched on, independent of who has connected
// what, and alerts the admin when something is wrong:
//   1. reads one well-known public profile per platform (a canary: proves reads work today);
//   2. looks across every user's posts for a platform where many reads are failing;
//   3. warns before the ScrapeCreators credits run out, and says what follower counts cost;
//   4. flags stats that stopped updating, and accounts with no follower count for two days.
import type { Sql } from "../../../backend/lib/access";
import { DISPLAY_NAMES, type Platform } from "../../../backend/lib/connections/platforms";
import { blueskyFollowers, PAYING_WORKSPACE } from "./followers";
import { publicFollowers, realHandle, type FollowerTarget, type PublicContext } from "./public";

// Large public profiles that won't disappear (not the platforms' own accounts: a handle equal
// to the platform's name counts as a placeholder and is never read). LinkedIn has none:
// members share no public address, so its counts come from posts only and the post check
// below covers it.
export const CANARY_PROFILES: Partial<Record<Platform, FollowerTarget>> = {
  instagram: { platform: "instagram", handle: "nasa", externalId: "" },
  tiktok: { platform: "tiktok", handle: "nasa", externalId: "" },
  threads: { platform: "threads", handle: "zuck", externalId: "" },
  x: { platform: "x", handle: "NASA", externalId: "" },
  youtube: { platform: "youtube", handle: "NASA", externalId: "" },
  facebook: { platform: "facebook", handle: null, externalId: "NASA" },
  bluesky: { platform: "bluesky", handle: "bsky.app", externalId: "bsky.app" },
};

// Reasons a post stops being read on purpose; not failures.
const EXPECTED_STOPS = /no longer on|privately|Waiting for TikTok|didn't publish|never made this post public/i;

export type HealthDeps = {
  sql: Sql;
  platforms: Platform[]; // read through the platform's own API (ANALYTICS_PLATFORMS)
  publicPlatforms: Platform[]; // read from public pages (ANALYTICS_PUBLIC_PLATFORMS)
  publicApiKey: string | null;
  creditsWarnBelow?: number;
  http?: typeof fetch;
  readProfile?: (ctx: PublicContext, target: FollowerTarget) => Promise<number | null>;
  alert: (subject: string, lines: string[]) => Promise<void>;
  record?: (properties: Record<string, unknown>) => Promise<void>;
};

// ScrapeCreators credits that follower counts took in the last 30 full days.
export type FollowerCredits = { month: number; accounts: number; perAccount: number; byPlatform: Array<{ platform: Platform; credits: number; accounts: number }> };

export type HealthResult = { checked: Platform[]; problems: string[]; creditsLeft: number | null; followerCredits: FollowerCredits };

export async function runStatsHealthCheck(deps: HealthDeps): Promise<HealthResult> {
  const http = deps.http ?? fetch;
  const publicOn = deps.publicApiKey ? deps.publicPlatforms : [];
  const officialFollowers = (["bluesky", "x"] as const).filter((p) => deps.platforms.includes(p));
  const checked = [...new Set([...publicOn, ...officialFollowers])];
  const problems: string[] = [];
  let creditsLeft: number | null = null;
  const ctx: PublicContext = {
    apiKey: deps.publicApiKey ?? "",
    http,
    onCredits: (n) => (creditsLeft = creditsLeft === null ? n : Math.min(creditsLeft, n)),
  };

  // 1. One known public profile per platform.
  for (const platform of checked) {
    const target = CANARY_PROFILES[platform];
    if (!target) continue;
    // X's official reads need an account's own access and cost money: no free canary. Its
    // posts and follower counts are still checked below.
    if (platform === "x" && deps.platforms.includes("x")) continue;
    try {
      const official = platform === "bluesky" && deps.platforms.includes("bluesky");
      const n = official ? await blueskyFollowers(http, target.externalId) : await (deps.readProfile ?? publicFollowers)(ctx, target);
      if (!n) problems.push(`${DISPLAY_NAMES[platform]}: reading a public profile (@${target.handle ?? target.externalId}) returned no follower count.`);
    } catch (error) {
      problems.push(`${DISPLAY_NAMES[platform]}: reading a public profile failed: ${message(error)}`);
    }
  }
  // Without the ScrapeCreators key, every public platform is silently off.
  if (!deps.publicApiKey && deps.publicPlatforms.length) {
    problems.push(`Public stats are switched on for ${deps.publicPlatforms.map((p) => DISPLAY_NAMES[p]).join(", ")}, but the ScrapeCreators key is missing, so none are read.`);
  }

  // 2. Every user's posts from the last 30 days, by platform.
  // The stats sweep skips paused workspaces and disconnected accounts, so their posts aren't
  // overdue: nothing will read them until the workspace resumes or the account comes back.
  const rows = await deps.sql<{ platform: Platform; tracked: number | string; failing: number | string; example: string | null; overdue: number | string }>(
    `SELECT m.platform, count(*) AS tracked,
       count(*) FILTER (WHERE m.last_error IS NOT NULL AND m.last_error !~* $1) AS failing,
       min(m.last_error) FILTER (WHERE m.last_error IS NOT NULL AND m.last_error !~* $1) AS example,
       count(*) FILTER (WHERE m.next_fetch_at < now() - interval '6 hours' AND NOT w.publishing_paused AND a.health <> 'disconnected') AS overdue
     FROM public.post_metrics m JOIN public.workspaces w ON w.id = m.workspace_id
     JOIN public.connected_accounts a ON a.id = m.connected_account_id
     WHERE m.published_at > now() - interval '30 days' GROUP BY m.platform`,
    [EXPECTED_STOPS.source],
  );
  for (const row of rows) {
    const tracked = Number(row.tracked);
    const failing = Number(row.failing);
    const overdue = Number(row.overdue ?? 0);
    if (failing >= 3 && failing / tracked >= 0.25) {
      problems.push(`${DISPLAY_NAMES[row.platform]}: ${failing} of ${tracked} recent posts can't be read. Example: ${(row.example ?? "").slice(0, 200)}`);
    }
    if (overdue > 0) {
      problems.push(`${DISPLAY_NAMES[row.platform]}: stats for ${overdue} recent post${overdue === 1 ? "" : "s"} haven't updated in over 6 hours.`);
    }
  }

  // 4. Follower counts are saved once a day per account; none for today or yesterday means
  // the lookup keeps failing. LinkedIn has no public count, and accounts that can't be looked
  // up yet (no handle learned) are skipped, as the follower sweep does. X's count is read with
  // the account's own access, so an X account waiting to be reconnected has nothing to read,
  // and its owner is already told to reconnect it.
  const followerPlatforms = checked.filter((p) => p !== "linkedin");
  if (followerPlatforms.length) {
    const missing = await deps.sql<{ platform: Platform; handle: string | null; external_account_id: string }>(
      `SELECT a.platform, nullif(a.handle, '') AS handle, a.external_account_id
       FROM public.connected_accounts a JOIN public.workspaces w ON w.id = a.workspace_id
       WHERE a.platform = ANY($1::text[]) AND a.health <> 'disconnected' AND NOT w.publishing_paused
         AND a.created_at < now() - interval '36 hours'
         AND (a.platform <> 'x' OR NOT $2::boolean OR (${PAYING_WORKSPACE} AND a.health <> 'needs_attention'))
         AND NOT EXISTS (SELECT 1 FROM public.account_follower_days f
           WHERE f.connected_account_id = a.id AND f.day >= (now() AT TIME ZONE 'UTC')::date - 1)`,
      [followerPlatforms, deps.platforms.includes("x")],
    );
    const byPlatform = new Map<Platform, string[]>();
    for (const a of missing) {
      if (!canLookUp(a.platform, a.handle, a.external_account_id)) continue;
      byPlatform.set(a.platform, [...(byPlatform.get(a.platform) ?? []), realHandle(a.platform, a.handle) ? `@${realHandle(a.platform, a.handle)}` : `id ${a.external_account_id}`]);
    }
    for (const [platform, names] of byPlatform) {
      problems.push(`${DISPLAY_NAMES[platform]}: ${names.length} connected account${names.length === 1 ? " has" : "s have"} no follower count for 2 days (${names.slice(0, 3).join(", ")}).`);
    }
  }

  // 3. Credits: how many are left, and what follower counts take of them each month.
  // Working out the cost must never stop the alerts above from going out.
  let followerCredits: FollowerCredits = { month: 0, accounts: 0, perAccount: 0, byPlatform: [] };
  try {
    followerCredits = await readFollowerCredits(deps.sql);
  } catch (error) {
    problems.push(`Couldn't work out what follower counts cost in ScrapeCreators credits: ${message(error)}`);
  }
  const cost = followerCredits.month ? followerCreditsLine(followerCredits) : null;
  const warnBelow = deps.creditsWarnBelow ?? 1000;
  if (creditsLeft !== null && creditsLeft < warnBelow) {
    problems.push(`ScrapeCreators credits are low: ${creditsLeft} left. Stats stop for every user when they reach 0.${cost ? ` ${cost}` : ""}`);
  }

  await deps.record?.({
    ok: problems.length === 0,
    problems: problems.length,
    platforms: checked,
    credits_left: creditsLeft,
    follower_credits_30d: followerCredits.month,
    follower_credit_accounts: followerCredits.accounts,
    follower_credits_per_account: followerCredits.perAccount,
  });
  if (problems.length) {
    await deps.alert(`Post Social stats: ${problems.length} problem${problems.length === 1 ? "" : "s"} found`, [
      "The daily stats check found:",
      "",
      ...problems.map((p) => `- ${p}`),
      "",
      `Checked: ${checked.map((p) => DISPLAY_NAMES[p]).join(", ") || "nothing (no stats switched on)"}.`,
      ...(creditsLeft !== null || cost ? [[creditsLeft !== null ? `ScrapeCreators: ${creditsLeft} credits left.` : null, cost].filter(Boolean).join(" ")] : []),
    ]);
  }
  return { checked, problems, creditsLeft, followerCredits };
}

// What follower counts cost in ScrapeCreators credits. A count read from a public profile is
// one credit, at most one per account per day (followers.ts), and each leaves a day marked
// 'public'. A day can also get that mark for free, from a post's page that was being read
// anyway (runner.ts), so this is the most the counts can have cost. LinkedIn is left out: it
// has no public profile to read, so its days never cost a read of their own.
export async function readFollowerCredits(sql: Sql): Promise<FollowerCredits> {
  const rows = await sql<{ platform: Platform; credits: number | string; accounts: number | string }>(
    `SELECT a.platform, count(*) AS credits, count(DISTINCT f.connected_account_id) AS accounts
     FROM public.account_follower_days f JOIN public.connected_accounts a ON a.id = f.connected_account_id
     WHERE f.source = 'public' AND a.platform <> 'linkedin'
       AND f.day >= (now() AT TIME ZONE 'UTC')::date - 30 AND f.day < (now() AT TIME ZONE 'UTC')::date
     GROUP BY a.platform ORDER BY a.platform`,
    [],
  );
  const byPlatform = rows.map((row) => ({ platform: row.platform, credits: Number(row.credits), accounts: Number(row.accounts) }));
  const month = byPlatform.reduce((sum, row) => sum + row.credits, 0);
  const accounts = byPlatform.reduce((sum, row) => sum + row.accounts, 0);
  return { month, accounts, perAccount: accounts ? Math.round(month / accounts) : 0, byPlatform };
}

export function followerCreditsLine(cost: FollowerCredits): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const platforms = cost.byPlatform.map((row) => `${DISPLAY_NAMES[row.platform]} ${row.accounts}`).join(", ");
  return `Follower counts took up to ${plural(cost.month, "credit")} in the last 30 days: about ${cost.perAccount} per account across ${plural(cost.accounts, "account")} (${platforms}).`;
}

// Mirrors publicFollowers: these platforms need a real handle (YouTube a channel id or handle).
function canLookUp(platform: Platform, handle: string | null, externalId: string): boolean {
  if (platform === "facebook" || platform === "bluesky") return true;
  if (platform === "youtube") return /^UC[\w-]+$/.test(externalId) || Boolean(realHandle(platform, handle));
  return Boolean(realHandle(platform, handle));
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);
