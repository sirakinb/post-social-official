// @vitest-environment node
//
// Post stats on a plain Postgres, with stand-in platforms: `npm run test:pg`. The sweep is
// limited to the test workspace.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { importKey, seal } from "../lib/connections/crypto";
import { listAnalytics, postAnalytics, refreshAnalytics } from "../lib/analytics";
import { analyticsDashboard } from "../lib/analytics-dashboard";
import type { Caller } from "../lib/access";
import { runMetricsSweep } from "../../worker/src/analytics/runner";
import { runFollowerSweep } from "../../worker/src/analytics/followers";
import { runAccountSweep, type AccountRead } from "../../worker/src/analytics/account";
import type { MetricsResult } from "../../worker/src/analytics/platforms";
import { localDatabase, pgTestsEnabled, uniqueSuffix, type Owner } from "./local-database";


describe.skipIf(!pgTestsEnabled)("post stats on plain Postgres (US-068)", () => {
  const db = localDatabase();
  const { sql } = db;
  const suffix = uniqueSuffix();
  const key = randomBytes(32).toString("base64");
  let owner: Owner;
  let facebook = "";
  let threads = "";
  let fbPost = "";
  let thPost = "";
  const person = (): Caller => ({ userId: owner.userId, displayName: "Owner", entryPoint: "ui" });
  let platformCalls = 0;
  const stats: Record<string, MetricsResult> = {
    facebook: { views: 400, likes: 20, comments: 5, shares: 2, extra: {}, unavailable: [] },
    threads: { likes: 9, comments: 1, extra: {}, unavailable: ["views"] },
  };
  const sweep = () =>
    runMetricsSweep({
      sql,
      setting: (name) => (name === "CREDENTIAL_ENCRYPTION_KEY" ? key : ""),
      platforms: ["facebook", "threads"],
      onlyWorkspace: owner.workspaceId,
      fetchers: {
        facebook: async (ctx) => (platformCalls++, expect(ctx.platformId).toBe("fb-123"), stats.facebook),
        threads: async () => (platformCalls++, stats.threads),
      },
    });

  beforeAll(async () => {
    owner = await db.createOwner(`stats-${suffix}@postsocial.test`, "Owner", `Stats Test ${suffix}`);
    await sql(`UPDATE public.workspaces SET publishing_paused = true WHERE id = $1`, [owner.workspaceId]);
    const sealed = await seal({ accessToken: "fake" }, await importKey(key));
    const account = async (platform: string) =>
      (await sql<{ id: string }>(
        `WITH a AS (
           INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities)
           VALUES ($1, $2, $3, $3, $4, '{}') RETURNING id
         ), c AS (
           INSERT INTO public.credentials (workspace_id, connected_account_id, encrypted_payload, initialization_vector, key_version)
           SELECT $1, id, $5, $6, 1 FROM a
         ) SELECT id FROM a`,
        [owner.workspaceId, platform, `${platform}-stats-${suffix}`, `Test ${platform}`, sealed.encryptedPayload, sealed.initializationVector],
      ))[0].id;
    facebook = await account("facebook");
    threads = await account("threads");
    // A post published to both accounts.
    const published = async (accountId: string, platform: string, platformId: string, caption: string) => {
      const [row] = await sql<{ post_id: string }>(
        `WITH p AS (
           INSERT INTO public.posts (workspace_id, entry_point, caption, effective_approval_policy, status) VALUES ($1, 'mcp', $5, 'autonomous', 'published') RETURNING id
         )
         INSERT INTO public.destinations (workspace_id, post_id, connected_account_id, platform, effective_approval_policy, status, options, platform_request_id, live_url)
         SELECT $1, p.id, $2, $3, 'autonomous', 'published', '{"media_type":"text"}', $4, 'https://example.social/x' FROM p RETURNING post_id`,
        [owner.workspaceId, accountId, platform, platformId, caption],
      );
      return row.post_id;
    };
    fbPost = await published(facebook, "facebook", "fb-123", "Facebook post");
    thPost = await published(threads, "threads", "th-456", "Threads post");
  }, 120_000);

  afterAll(async () => {
    if (owner) await db.removeUsers([owner.userId]);
    await db.close();
  }, 60_000);

  it("collects stats for newly published posts and keeps a day-by-day history", async () => {
    expect(await sweep()).toBe(2);
    expect(platformCalls).toBe(2);
    const [fb] = await sql<{ views: string; likes: string; next_fetch_at: string }>(`SELECT views, likes, next_fetch_at FROM public.post_metrics WHERE post_id = $1`, [fbPost]);
    expect(fb).toMatchObject({ views: "400", likes: "20" });
    // New posts are checked again in about an hour.
    expect(Date.parse(fb.next_fetch_at) - Date.now()).toBeGreaterThan(50 * 60_000);
    // Nothing is due, so nothing is fetched again.
    expect(await sweep()).toBe(0);

    const day = await postAnalytics(sql, person(), ["facebook", "threads"], { post_id: fbPost });
    expect(day.destinations[0]).toMatchObject({ platform: "facebook", stats: { views: 400, likes: 20, comments: 5, shares: 2 } });
    expect(day.destinations[0].by_day).toHaveLength(1);
  });

  it("lists posts with stats, never shows zeros for numbers it cannot read, and explains how to get them", async () => {
    const list = await listAnalytics(sql, person(), ["facebook", "threads"], { workspace_id: owner.workspaceId, sort: "likes" });
    expect(list.posts.map((p) => p.platform)).toEqual(["facebook", "threads"]);
    const th = list.posts[1] as { stats: Record<string, number>; note?: string };
    expect(th.stats).toEqual({ likes: 9, comments: 1 });
    expect(th.note).toMatch(/^Reconnect Test threads on Threads to see views/);
    expect(list.totals_by_platform).toEqual(expect.arrayContaining([expect.objectContaining({ platform: "facebook", posts: 1, stats: expect.objectContaining({ views: 400 }) })]));
  });

  it("shows only platforms switched on in this environment", async () => {
    const onlyFacebook = await listAnalytics(sql, person(), ["facebook"], { workspace_id: owner.workspaceId });
    expect(onlyFacebook.posts.map((p) => p.platform)).toEqual(["facebook"]);
    const none = await listAnalytics(sql, person(), [], { workspace_id: owner.workspaceId });
    expect(none.posts).toEqual([]);
  });

  it("lists the account's posts made outside Post Social too, unless asked not to (PEN-39)", async () => {
    await sql(
      `INSERT INTO public.account_posts (connected_account_id, workspace_id, platform, platform_post_id, published_at, caption, permalink, format, likes, reach)
       VALUES ($1, $2, 'facebook', $3, now() - interval '1 day', 'Made in Facebook', 'https://facebook.com/x', 'photo', 7, 50)`,
      [facebook, owner.workspaceId, `outside_${suffix}`],
    );
    const list = await listAnalytics(sql, person(), ["facebook", "threads"], { workspace_id: owner.workspaceId });
    const outside = list.posts.find((p) => (p as { outside?: boolean }).outside) as { post_id: unknown; stats: Record<string, number>; more?: Record<string, number>; live_url: string };
    expect(outside).toMatchObject({ post_id: null, stats: { likes: 7 }, more: { reach: 50 }, live_url: "https://facebook.com/x" });
    expect(list.totals_by_platform).toEqual(expect.arrayContaining([expect.objectContaining({ platform: "facebook", posts: 2, outside_posts: 1 })]));
    const sorted = await listAnalytics(sql, person(), ["facebook", "threads"], { workspace_id: owner.workspaceId, sort: "likes" });
    expect(sorted.posts.map((p) => (p.stats as Record<string, number>).likes)).toEqual([20, 9, 7]);
    const ours = await listAnalytics(sql, person(), ["facebook", "threads"], { workspace_id: owner.workspaceId, include_outside: false });
    expect(ours.posts.some((p) => (p as { outside?: boolean }).outside)).toBe(false);
    await sql(`DELETE FROM public.account_posts WHERE connected_account_id = $1`, [facebook]);
  });

  it("refresh now fetches again, but not more than every 30 minutes", async () => {
    const fresh = await refreshAnalytics(sql, person(), ["facebook", "threads"], { workspace_id: owner.workspaceId, post_id: thPost });
    expect(fresh).toMatchObject({ queued: 0, message: expect.stringMatching(/already fresh/) });
    await sql(`UPDATE public.post_metrics SET fetched_at = now() - interval '2 hours' WHERE post_id = $1`, [thPost]);
    stats.threads = { ...stats.threads, likes: 15 };
    const queued = await refreshAnalytics(sql, person(), ["facebook", "threads"], { workspace_id: owner.workspaceId, post_id: thPost });
    expect(queued.queued).toBe(1);
    expect(await sweep()).toBe(1);
    const [th] = await sql<{ likes: string }>(`SELECT likes FROM public.post_metrics WHERE post_id = $1`, [thPost]);
    expect(th.likes).toBe("15");
  });
  it("reads a platform from its public page when only the public source is on, and saves followers", async () => {
    await sql(`UPDATE public.post_metrics SET next_fetch_at = now() WHERE post_id = $1`, [thPost]);
    const n = await runMetricsSweep({
      sql,
      setting: () => "",
      platforms: [],
      publicPlatforms: ["threads"],
      publicApiKey: "test",
      onlyWorkspace: owner.workspaceId,
      publicReaders: { threads: async (_c, url) => (expect(url).toBe("https://example.social/x"), { likes: 30, comments: 2, reposts: 1, extra: {}, unavailable: [], followers: 600 }) },
    });
    expect(n).toBe(1);
    const [th] = await sql<{ likes: string; source: string }>(`SELECT likes, source FROM public.post_metrics WHERE post_id = $1`, [thPost]);
    expect(th).toMatchObject({ likes: "30", source: "public" });
    const [f] = await sql<{ followers: string; source: string }>(`SELECT followers, source FROM public.account_follower_days WHERE connected_account_id = $1`, [threads]);
    expect(f).toMatchObject({ followers: "600", source: "public" });
    // The daily follower sweep skips accounts already counted today.
    const counted = await runFollowerSweep({ sql, platforms: [], publicPlatforms: ["threads"], publicApiKey: "test", onlyWorkspace: owner.workspaceId, readPublic: async () => 999 });
    expect(counted).toBe(0);
  });

  it("builds the Analytics page's data for workspace members only", async () => {
    const dash = await analyticsDashboard(sql, person(), ["facebook", "threads"], { workspace_id: owner.workspaceId, period: "last_30_days" });
    expect(dash.summary.posts).toBe(2);
    expect(dash.accounts.find((a) => a.id === threads)).toMatchObject({ followers: 600, posts: 1, source: "public" });
    expect(dash.posts.find((p) => p.platform === "threads")!.engagement_rate).toBeCloseTo(33 / 600, 4);
    const stranger: Caller = { userId: "00000000-0000-0000-0000-000000000000", displayName: "Nobody", entryPoint: "ui" };
    await expect(analyticsDashboard(sql, stranger, ["facebook"], { workspace_id: owner.workspaceId })).rejects.toThrow();
    await expect(analyticsDashboard(sql, person(), ["facebook"], { workspace_id: owner.workspaceId, period: "forever" })).rejects.toThrow(/period/);
  });

  it("refresh now never re-reads X posts (X charges for every read)", async () => {
    const [x] = await sql<{ id: string }>(
      `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities)
       VALUES ($1, 'x', $2, $2, 'Test x', '{}') RETURNING id`,
      [owner.workspaceId, `x-stats-${suffix}`],
    );
    const xPost = async (daysOld: number) => {
      const [row] = await sql<{ post_id: string }>(
        `WITH p AS (
           INSERT INTO public.posts (workspace_id, entry_point, caption, effective_approval_policy, status) VALUES ($1, 'mcp', 'X post', 'autonomous', 'published') RETURNING id
         ), d AS (
           INSERT INTO public.destinations (workspace_id, post_id, connected_account_id, platform, effective_approval_policy, status, options, platform_request_id)
           SELECT $1, p.id, $2, 'x', 'autonomous', 'published', '{"media_type":"text"}', $3 FROM p RETURNING id, post_id
         )
         INSERT INTO public.post_metrics (destination_id, workspace_id, post_id, connected_account_id, platform, published_at, fetched_at, next_fetch_at)
         SELECT d.id, $1, d.post_id, $2, 'x', now() - make_interval(days => $4), now() - interval '2 hours', NULL FROM d RETURNING post_id`,
        [owner.workspaceId, x.id, `x-${daysOld}-${suffix}`, daysOld],
      );
      return row.post_id;
    };
    const recent = await xPost(3);
    const old = await xPost(45);
    expect((await refreshAnalytics(sql, person(), ["x"], { workspace_id: owner.workspaceId, post_id: old })).queued).toBe(0);
    const refreshed = await refreshAnalytics(sql, person(), ["x"], { workspace_id: owner.workspaceId, post_id: recent });
    expect(refreshed.queued).toBe(0);
    expect(refreshed.message).toMatch(/X post stats update on their own/);
    const [stale] = await sql<{ next_fetch_at: string | null }>(`SELECT next_fetch_at FROM public.post_metrics WHERE post_id = $1`, [old]);
    expect(stale.next_fetch_at).toBeNull();
  });

  it("allows 3 hand refreshes a day per workspace", async () => {
    await sql(`DELETE FROM public.analytics_refreshes WHERE workspace_id = $1`, [owner.workspaceId]);
    for (let i = 0; i < 3; i++) {
      await sql(`UPDATE public.post_metrics SET fetched_at = now() - interval '2 hours' WHERE workspace_id = $1`, [owner.workspaceId]);
      const r = await refreshAnalytics(sql, person(), ["facebook", "threads"], { workspace_id: owner.workspaceId });
      expect(r.refreshes_left).toBe(2 - i);
    }
    await expect(refreshAnalytics(sql, person(), ["facebook", "threads"], { workspace_id: owner.workspaceId })).rejects.toThrow(/3 times a day/);
  });

  // PEN-105 and PEN-107: a read that brings nothing keeps what was read before, and a post is
  // only left out of Analytics once its platform has said twice, a day apart, that it is gone.
  it("keeps a post's numbers through a read that brings none, and leaves it out only once it is confirmed gone", async () => {
    const ws = owner.workspaceId;
    const setting = (name: string) => (name === "CREDENTIAL_ENCRYPTION_KEY" ? key : "");
    const state = async () =>
      (await sql<{ views: number; likes: number; reach: string | null; missing: boolean; gone: boolean; scheduled: boolean }>(
        `SELECT views::int AS views, likes::int AS likes, extra->>'reach' AS reach, missing_since IS NOT NULL AS missing, gone_at IS NOT NULL AS gone, next_fetch_at IS NOT NULL AS scheduled
         FROM public.post_metrics WHERE post_id = $1 AND platform = 'facebook'`, [fbPost]))[0];
    const read = async (facebookRead: () => Promise<MetricsResult>) => {
      await sql(`UPDATE public.post_metrics SET next_fetch_at = now(), fetch_lease_until = NULL WHERE workspace_id = $1 AND platform = 'facebook'`, [ws]);
      await runMetricsSweep({ sql, setting, platforms: ["facebook"], onlyWorkspace: ws, fetchers: { facebook: facebookRead } });
    };
    const counted = async () => (await analyticsDashboard(sql, person(), ["facebook", "threads"], { workspace_id: ws, period: "last_30_days" })).posts.some((p) => p.post_id === fbPost);
    const listed = async () => (await listAnalytics(sql, person(), ["facebook", "threads"], { workspace_id: ws, period: "last_30_days" })).posts.some((p) => p.post_id === fbPost);

    await read(async () => ({ views: 400, likes: 20, extra: { reach: 300 }, unavailable: [] }));
    expect(await state()).toMatchObject({ views: 400, likes: 20, reach: "300" });
    // Facebook refused the calls: nothing came back, and nothing is lost.
    await read(async () => ({ extra: {}, unavailable: ["views", "likes", "comments", "shares"] }));
    expect(await state()).toEqual({ views: 400, likes: 20, reach: "300", missing: false, gone: false, scheduled: true });
    // A later read with fewer numbers keeps the ones it didn't bring.
    await read(async () => ({ likes: 25, extra: {}, unavailable: ["views"] }));
    expect(await state()).toMatchObject({ views: 400, likes: 25, reach: "300" });

    // Facebook can't find it: asked again tomorrow, and still counted meanwhile.
    const notFound = async (): Promise<MetricsResult> => { throw new Error("Unsupported get request. Object with ID '1' does not exist"); };
    await read(notFound);
    expect(await state()).toMatchObject({ views: 400, missing: true, gone: false, scheduled: true });
    expect(await counted()).toBe(true);
    // The same answer a day later: it is gone, and left out of the page and the list.
    await sql(`UPDATE public.post_metrics SET missing_since = now() - interval '25 hours' WHERE post_id = $1 AND platform = 'facebook'`, [fbPost]);
    await read(notFound);
    expect(await state()).toMatchObject({ views: 400, missing: true, gone: true, scheduled: false });
    expect(await counted()).toBe(false);
    expect(await listed()).toBe(false);
    // Found again (the answer was wrong, or the post came back): it counts again.
    await read(async () => ({ views: 410, likes: 25, extra: {}, unavailable: [] }));
    expect(await state()).toMatchObject({ views: 410, missing: false, gone: false, scheduled: true });
    expect(await counted()).toBe(true);
  });

  it("removes a post made outside Post Social once its platform has stopped listing it for three days", async () => {
    const ws = owner.workspaceId;
    const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
    const keep = (id: string, daysAgo: number, unlistedFor: number) =>
      sql(`INSERT INTO public.account_posts (connected_account_id, workspace_id, platform, platform_post_id, published_at, format, fetched_at) VALUES ($1, $2, 'facebook', $3, $4, 'text', now() - make_interval(days => $5))
           ON CONFLICT (connected_account_id, platform_post_id) DO UPDATE SET published_at = EXCLUDED.published_at, fetched_at = EXCLUDED.fetched_at`, [facebook, ws, id, at(daysAgo), unlistedFor]);
    await keep(`gone-${suffix}`, 4, 5); // inside what the read covers, unlisted for five days: deleted on Facebook
    await keep(`brief-${suffix}`, 4, 1); // unlisted for a day only: kept for now
    await keep(`older-${suffix}`, 40, 5); // older than anything this read listed: it says nothing about this one
    const read: AccountRead = { posts: [{ platformPostId: `seen-${suffix}`, publishedAt: at(2), caption: "Seen", permalink: null, format: "text" }, { platformPostId: `seen2-${suffix}`, publishedAt: at(10), caption: "Seen", permalink: null, format: "text" }] };
    await sql(`UPDATE public.account_stats_syncs SET next_sync_at = now(), lease_until = NULL WHERE connected_account_id = $1`, [facebook]);
    expect(await runAccountSweep({ sql, setting: () => "", platforms: ["facebook"], readers: { facebook: async () => read }, token: async () => "tok", onlyWorkspace: ws })).toBe(1);
    const left = (await sql<{ id: string }>(`SELECT platform_post_id AS id FROM public.account_posts WHERE connected_account_id = $1 AND platform_post_id LIKE $2`, [facebook, `%-${suffix}`])).map((r) => r.id).sort();
    expect(left).toEqual([`brief-${suffix}`, `older-${suffix}`, `seen-${suffix}`, `seen2-${suffix}`]);
  });
});
