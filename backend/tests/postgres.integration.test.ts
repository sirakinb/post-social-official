// @vitest-environment node
//
// The backend on a plain Postgres 15, set up the way the AWS database is. Runs against the
// local database from scripts/local-database.sh: `npm run test:pg`. Skipped by `npm test`.
// It proves the three things the move to AWS rests on: our migrations build the schema
// without InsForge, queries return exactly what InsForge returned, and the access policies
// hold when the API runs a query for a signed-in person.
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Caller } from "../lib/access";
import { callerForKey, createKey } from "../lib/api/keys";
import { accountsPage, activityPage, apiPage, appFrame, calendarPage, composerPage, draftsPage, inboxAccountsList, mediaByIds, mediaPage, myWorkspaces } from "../lib/api/pages";
import { automationPause, automationThisMonth, releaseAutomationPerson, reserveAutomationPerson } from "../lib/automation-billing";
import { addUsageToInvoice, handleStripeEvent, recordSubscription, startCheckout, type Stripe } from "../lib/billing";
import { billingOverview } from "../lib/billing-overview";
import { assertUtc, DatabaseError, poolConfig, poolSql, userSql } from "../lib/database";
import { optOut } from "../lib/nudges";
import { callerForAccessToken, decideAuthorization, exchangeToken, registerClient } from "../lib/oauth/server";
import { findRecipients, runUpdateSweep } from "../lib/update-emails";
import { X_PRICES } from "../lib/pricing";
import { scramVerifier, setPasswordStatement } from "../lib/scram";
import { provisionWorkspace, saveReferral } from "../lib/signup";
import { answerSignupSource } from "../lib/signup-source";
import { recordWorkerBeat, secondsSinceWorkerBeat } from "../lib/worker-heartbeat";
import { completeConnection } from "../lib/connections/service";
import { sha256Hex } from "../lib/connections/crypto";
import { createService } from "../service";
import { answerComment, runInboxSweep, subscribeAccounts } from "../../worker/src/inbox/runner";
import { catchUpYouTubeComments, purgeYouTubeComments, resetYouTubeInbox, sendYouTube } from "../../worker/src/inbox/youtube";
import { purgeYouTubeStats, runAccountSweep, type AccountRead, type ReadContext } from "../../worker/src/analytics/account";
import { analyticsDashboard } from "../lib/analytics-dashboard";
import { readFollowerCredits } from "../../worker/src/analytics/health";
import { NO_YOUTUBE_AUTOMATIONS, createAutomation, getAutomation, updateAutomation } from "../lib/inbox/automations";
import { storeEvents } from "../lib/inbox/webhooks";
import { postActions } from "../lib/publishing/service";
import { YOUTUBE_COMMENTS_PERSON_ONLY, deleteComment, hideComment, exportContactEmails, listComments, replyToComment } from "../lib/inbox/inbox";
import { beehiivAutomations, beehiivPublications, connectBeehiiv, createWebhook, deleteIntegration, listIntegrations, testIntegration, updateIntegration } from "../lib/integrations/integrations";
import { mailchimpAudiences, mailchimpFinish, mailchimpStart, setMailchimpAudience } from "../lib/integrations/mailchimp";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runLeadDeliveries, webhookSignature } from "../../worker/src/leads/deliver";
import type { SafePost } from "../../worker/src/leads/safe-post";

const enabled = process.env.POSTSOCIAL_PG_TESTS === "1";
const port = process.env.LOCAL_DB_PORT ?? "55432";
const adminUrl = process.env.DATABASE_URL ?? `postgres://app_admin:local@127.0.0.1:${port}/postsocial`;
const userUrl = process.env.DATABASE_USER_URL ?? `postgres://app_user:local@127.0.0.1:${port}/postsocial`;
const ownerUrl = process.env.DATABASE_OWNER_URL ?? `postgres://postsocial_admin:local@127.0.0.1:${port}/postsocial`;

describe.skipIf(!enabled)("the backend on plain Postgres", () => {
  const adminPool = new pg.Pool(poolConfig({ url: adminUrl, max: 4 }));
  // One connection, so every signed-in query below reuses it: a leak between people would show.
  const userPool = new pg.Pool(poolConfig({ url: userUrl, max: 1 }));
  const sql = poolSql(adminPool);
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const people: Record<"ada" | "ben", { id: string; workspaceId: string }> = { ada: { id: "", workspaceId: "" }, ben: { id: "", workspaceId: "" } };

  beforeAll(async () => {
    assertUtc();
    for (const name of ["ada", "ben"] as const) {
      const [user] = await sql<{ id: string }>(`INSERT INTO auth.users (email, email_verified, profile) VALUES ($1, true, $2) RETURNING id`, [`pg-${name}-${suffix}@postsocial.test`, { name }]);
      const caller: Caller = { userId: user.id, displayName: `${name} ${suffix}`, entryPoint: "ui" };
      const { workspace_id } = await provisionWorkspace(sql, caller);
      people[name] = { id: user.id, workspaceId: workspace_id };
    }
  }, 60_000);

  afterAll(async () => {
    const workspaces = Object.values(people).map((p) => p.workspaceId).filter(Boolean);
    const users = Object.values(people).map((p) => p.id).filter(Boolean);
    if (workspaces.length) await sql(`DELETE FROM public.workspaces WHERE id = ANY($1::uuid[])`, [workspaces]);
    if (users.length) await sql(`DELETE FROM auth.users WHERE id = ANY($1::uuid[])`, [users]);
    await adminPool.end();
    await userPool.end();
  }, 60_000);

  it("keeps each YouTube channel as its own account, and carries over one saved without its id (PEN-171)", async () => {
    const [user] = await sql<{ id: string }>(`INSERT INTO auth.users (email, email_verified, profile) VALUES ($1, true, '{}') RETURNING id`, [`pg-yt-${suffix}@postsocial.test`]);
    const { workspace_id: ws } = await provisionWorkspace(sql, { userId: user.id, displayName: `yt ${suffix}`, entryPoint: "ui" });
    try {
      const id = (name: string) => `UC${name}-${suffix}`;
      const setting = (name: string) => (name === "CREDENTIAL_ENCRYPTION_KEY" ? Buffer.alloc(32, 7).toString("base64") : "x");
      let attempt = 0;
      const signIn = async (name: string, title: string) => {
        const state = `yt-${suffix}-${attempt++}`;
        await sql(`INSERT INTO public.oauth_states (workspace_id, user_id, provider, state_hash, expires_at) VALUES ($1, $2, 'youtube', $3, now() + interval '5 minutes')`, [ws, user.id, await sha256Hex(state)]);
        const http = (async (input: RequestInfo | URL) =>
          new Response(JSON.stringify(String(input).includes("/channels?") ? { items: [{ id: id(name), snippet: { title, customUrl: `@${name}` } }] } : { access_token: `token-${name}`, refresh_token: "r", expires_in: 3599 }))) as typeof fetch;
        return completeConnection({ sql, setting, http, allowedReturnOrigins: [] }, "youtube", new URLSearchParams({ state, code: "c" }), user.id);
      };
      const accounts = () => sql<{ id: string; external_account_id: string; handle: string; display_name: string }>(`SELECT id, external_account_id, handle, display_name FROM public.connected_accounts WHERE workspace_id = $1 ORDER BY created_at`, [ws]);
      // The account as it was saved before: one slot for the workspace, named later by the stats reader.
      const [old] = await sql<{ id: string }>(
        `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, scopes, capabilities, health)
         VALUES ($1, 'youtube', $2, 'first', 'First', '{}', '{}'::jsonb, 'connected') RETURNING id`, [ws, `workspace:${ws}`]);

      // A second channel is a second account; the first is untouched.
      expect(await signIn("second", "Second")).toMatchObject({ ok: true, message: "Connected Second." });
      expect(await accounts()).toEqual([
        { id: old.id, external_account_id: `workspace:${ws}`, handle: "first", display_name: "First" },
        { id: expect.any(String), external_account_id: id("second"), handle: "second", display_name: "Second" },
      ]);
      // Reconnecting the first keeps its account and gives it the channel's own id; again changes nothing.
      for (let i = 0; i < 2; i++) {
        expect((await signIn("first", "First")).ok).toBe(true);
        const now = await accounts();
        expect(now).toHaveLength(2);
        expect(now[0]).toMatchObject({ id: old.id, external_account_id: id("first") });
      }

      // The stats reader does the same on its own, for people who never reconnect.
      await sql(`UPDATE public.connected_accounts SET external_account_id = $2 WHERE id = $1`, [old.id, `workspace:${ws}`]);
      await sql(`INSERT INTO public.account_stats_syncs (connected_account_id) VALUES ($1) ON CONFLICT (connected_account_id) DO UPDATE SET next_sync_at = now()`, [old.id]);
      await runAccountSweep({
        sql, setting: () => "", platforms: ["youtube"], token: async () => "tok",
        readers: { youtube: async (c) => ({ posts: [], profile: c.externalId === `workspace:${ws}` ? { id: id("first"), handle: "first", displayName: "First" } : {} }) },
      });
      expect((await accounts())[0]).toMatchObject({ id: old.id, external_account_id: id("first") });
    } finally {
      await sql(`DELETE FROM public.workspaces WHERE id = $1`, [ws]);
      await sql(`DELETE FROM auth.users WHERE id = $1`, [user.id]);
    }
  }, 60_000);

  it("returns every column type exactly as InsForge's SQL endpoint did", async () => {
    const [row] = await sql(
      `select '2026-01-02 03:04:05.123456+00'::timestamptz as ts, date '2026-03-04' as d, 9007199254740993::int8 as big, 1.50::numeric as num,
              2::int4 as i, 1.5::float8 as f, '{"a":1}'::jsonb as j, array[1,2] as arr, array['a','b']::text[] as tarr,
              array['2026-01-02 03:04:05+00'::timestamptz] as tsarr, interval '1 day 2 hours' as iv, '\\x01ff'::bytea as b, null as n, true as t,
              '00000000-0000-0000-0000-000000000001'::uuid as u, '12:30'::time as tm, timestamp '2026-01-02 03:04:05' as tsnotz, count(*) as c,
              'x'::char(3) as ch, int4range(1,5) as rng, 3::int2 as small, 1.5::real as r4, '{}'::json as js from (select 1) x`,
      [],
    );
    // Captured from the InsForge dev backend on 2026-11-25 with this same query.
    expect(row).toEqual({
      ts: "2026-01-02T03:04:05.123Z", d: "2026-03-04T00:00:00.000Z", big: "9007199254740993", num: "1.50", i: 2, f: 1.5, j: { a: 1 }, arr: [1, 2], tarr: ["a", "b"],
      tsarr: ["2026-01-02T03:04:05.000Z"], iv: { days: 1, hours: 2 }, b: { type: "Buffer", data: [1, 255] }, n: null, t: true,
      u: "00000000-0000-0000-0000-000000000001", tm: "12:30:00", tsnotz: "2026-01-02T03:04:05.000Z", c: "1", ch: "x  ", rng: "[1,5)", small: 3, r4: 1.5, js: {},
    });
  });

  it("takes parameters the way callers already pass them", async () => {
    const [row] = await sql<{ at: string; ids: string[]; meta: { a: number }; missing: null }>(
      `select $1::timestamptz as at, $2::uuid[] as ids, $3::jsonb as meta, $4::text as missing`,
      [new Date("2026-05-06T07:08:09.000Z"), [people.ada.id], { a: 1 }, undefined],
    );
    expect(row).toEqual({ at: "2026-05-06T07:08:09.000Z", ids: [people.ada.id], meta: { a: 1 }, missing: null });
  });

  it("has the schema our migrations describe, owned by project_admin, with every table protected", async () => {
    const [shape] = await sql<{ tables: string; unprotected: string; other_owners: string; policies: string; functions: string; me: string }>(
      `select (select count(*) from pg_tables where schemaname = 'public') as tables,
              (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity) as unprotected,
              (select count(*) from pg_tables where schemaname = 'public' and tableowner <> 'project_admin') as other_owners,
              (select count(*) from pg_policies where schemaname = 'public') as policies,
              (select count(*) from pg_proc where pronamespace = 'public'::regnamespace) as functions,
              current_user as me`,
      [],
    );
    expect(shape.me).toBe("project_admin");
    expect(Number(shape.tables)).toBeGreaterThanOrEqual(56);
    expect(Number(shape.policies)).toBeGreaterThanOrEqual(27);
    expect(Number(shape.functions)).toBeGreaterThanOrEqual(30);
    expect([shape.unprotected, shape.other_owners]).toEqual(["0", "0"]);
  });

  it("keeps Postgres's error code, e.g. for a duplicate", async () => {
    const error = await sql(`INSERT INTO auth.users (email) VALUES ($1)`, [`pg-ada-${suffix}@postsocial.test`]).catch((e) => e);
    expect(error).toBeInstanceOf(DatabaseError);
    expect(error.code).toBe("23505");
    expect(error.message).toMatch(/duplicate key/);
  });

  describe("queries for a signed-in person", () => {
    it("show each person their own workspace and posts, and nobody else's", async () => {
      // Ada, then Ben, then Ada again, all on the same connection.
      for (const name of ["ada", "ben", "ada"] as const) {
        const mine = userSql(userPool, people[name].id);
        const other = people[name === "ada" ? "ben" : "ada"];
        expect(await mine<{ id: string }>(`select id from public.workspaces`, [])).toEqual([{ id: people[name].workspaceId }]);
        const posts = await mine<{ workspace_id: string }>(`select workspace_id from public.posts`, []);
        expect(posts.length).toBeGreaterThan(0); // the sample draft
        expect(posts.every((post) => post.workspace_id === people[name].workspaceId)).toBe(true);
        expect(await mine(`select id from public.workspaces where id = $1`, [other.workspaceId])).toEqual([]);
        expect(await mine(`select id from public.posts where workspace_id = $1`, [other.workspaceId])).toEqual([]);
        const [who] = await mine<{ uid: string; me: string }>(`select auth.uid() as uid, current_user as me`, []);
        expect(who).toEqual({ uid: people[name].id, me: "authenticated" });
      }
    });

    it("can't reach tables that are for the service only, or change what they can read", async () => {
      const mine = userSql(userPool, people.ada.id);
      for (const table of ["public.waitlist", "public.rate_limits", "public.workspace_billing", "public.worker_heartbeat", "public.oauth_access_tokens", "auth.users"]) {
        await expect(mine(`select * from ${table} limit 1`, []), table).rejects.toThrow(/permission denied/);
      }
      await expect(mine(`delete from public.posts where workspace_id = $1 returning id`, [people.ada.workspaceId])).rejects.toThrow(/permission denied/);
    });

    it("leave no identity behind on the connection, and can't step up to the service's role", async () => {
      const client = await userPool.connect();
      try {
        const { rows } = await client.query(`select auth.uid() as uid, current_user as me, (select count(*) from public.workspaces) as visible`);
        expect(rows[0]).toEqual({ uid: null, me: "authenticated", visible: "0" });
        await expect(client.query(`SET ROLE project_admin`)).rejects.toThrow(/permission denied/);
        await expect(client.query(`SET ROLE app_admin`)).rejects.toThrow(/permission denied/);
      } finally {
        client.release();
      }
    });
  });

  describe("what the web app's pages read through the API", () => {
    const ada = (): Caller => ({ userId: people.ada.id, displayName: `ada ${suffix}`, entryPoint: "ui" });
    const ben = (): Caller => ({ userId: people.ben.id, displayName: `ben ${suffix}`, entryPoint: "ui" });

    it("lists a person's own workspaces and nobody else's", async () => {
      const mine = await myWorkspaces(sql, ada());
      expect(mine.workspaces).toHaveLength(1);
      expect(mine.workspaces[0]).toMatchObject({ id: people.ada.workspaceId, role: "owner" });
      expect(typeof mine.workspaces[0].slug).toBe("string");
      expect((await myWorkspaces(sql, ben())).workspaces.map((w) => w.id)).toEqual([people.ben.workspaceId]);
    });

    it("gives the app frame from real rows, the same numbers the database's own usage function gives", async () => {
      const before = await appFrame(sql, ada(), { workspace_id: people.ada.workspaceId });
      expect(before.plan).toMatchObject({ name: expect.any(String), max_posts_per_month: expect.any(Number) });
      expect(before).toMatchObject({ posts_published: 0, steps: { account: false, ai: false, post: false } });

      await sql(`INSERT INTO public.usage_events (workspace_id, event_type, quantity) VALUES ($1, 'post_published', 2), ($1, 'post_published', 3), ($1, 'api_call', 9)`, [people.ada.workspaceId]);
      // Last month's don't count.
      await sql(`INSERT INTO public.usage_events (workspace_id, event_type, quantity, occurred_at) VALUES ($1, 'post_published', 50, date_trunc('month', now()) - interval '1 day')`, [people.ada.workspaceId]);
      const after = await appFrame(sql, ada(), { workspace_id: people.ada.workspaceId });
      expect(after.posts_published).toBe(5);
      const [fromFunction] = await sql<{ quantity: string }>(`SELECT quantity FROM public.workspace_usage($1) WHERE event_type = 'post_published'`, [people.ada.workspaceId]);
      expect(Number(fromFunction.quantity)).toBe(after.posts_published);
      // What the person's own session read before, through the access policies: the same plan.
      const [viaPolicies] = await userSql(userPool, people.ada.id)<{ name: string; max_posts_per_month: number }>(`SELECT p.name, p.max_posts_per_month FROM public.workspace_plans wp JOIN public.plans p ON p.id = wp.plan_id WHERE wp.workspace_id = $1`, [people.ada.workspaceId]);
      expect(after.plan).toEqual(viaPolicies);
    });

    it("won't show one person another's workspace", async () => {
      await expect(appFrame(sql, ben(), { workspace_id: people.ada.workspaceId })).rejects.toMatchObject({ status: 404 });
    });

    it("gives the accounts page, the composer and the inbox what they show, from real rows", async () => {
      const ws = people.ada.workspaceId;
      const one = async <T = { id: string }>(query: string, params: unknown[]) => (await sql<T>(query, params))[0];
      const account = (platform: string, name: string, extra = "") =>
        one(`INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities${extra ? ", health" : ""}) VALUES ($1, $2, $3, $3, $4, '{"post_types":["image"],"caption_max_chars":2200}'${extra ? `, '${extra}'` : ""}) RETURNING id`, [ws, platform, `${platform}-${name}-${suffix}`, name]);
      const instagram = await account("instagram", "Zed Insta");
      const tiktok = await account("tiktok", "Able Tok");
      const gone = await account("threads", "Gone Threads", "disconnected");
      const profile = await one(`INSERT INTO public.profiles (workspace_id, name) VALUES ($1, 'Brand') RETURNING id`, [ws]);
      await sql(`UPDATE public.connected_accounts SET profile_id = $2 WHERE id = $1`, [instagram.id, profile.id]);
      const media = (name: string, status = "ready") =>
        one(`INSERT INTO public.media_assets (workspace_id, storage_key, file_name, mime_type, media_type, size_bytes, width, height, status) VALUES ($1, $2, $3, 'image/png', 'image', 1000, 1080, 1080, $4) RETURNING id`, [ws, `${ws}/${suffix}/${name}`, name, status]);
      const ready = await media("ready.png");
      const pending = await media("pending.png", "processing");
      const post = await one(`INSERT INTO public.posts (workspace_id, entry_point, caption, effective_approval_policy, status) VALUES ($1, 'ui', 'Hello', 'autonomous', 'draft') RETURNING id`, [ws]);
      await sql(`INSERT INTO public.destinations (workspace_id, post_id, connected_account_id, platform, effective_approval_policy) VALUES ($1, $2, $3, 'instagram', 'autonomous')`, [ws, post.id, instagram.id]);
      await sql(`INSERT INTO public.post_media (post_id, media_asset_id, workspace_id, position) VALUES ($1, $2, $3, 0)`, [post.id, ready.id, ws]);
      // Something of Ben's that must never appear.
      const bens = await one(`INSERT INTO public.media_assets (workspace_id, storage_key, file_name, mime_type, media_type, size_bytes, width, height, status) VALUES ($1, $2, 'bens.png', 'image/png', 'image', 1000, 10, 10, 'ready') RETURNING id`, [people.ben.workspaceId, `${people.ben.workspaceId}/${suffix}/bens.png`]);
      const bensPost = await one(`INSERT INTO public.posts (workspace_id, entry_point, caption, effective_approval_policy, status) VALUES ($1, 'ui', 'Bens', 'autonomous', 'draft') RETURNING id`, [people.ben.workspaceId]);

      const accounts = await accountsPage(sql, ada(), { workspace_id: ws });
      // By platform, then name; every account, connected or not.
      expect((accounts.accounts as Array<{ display_name: string }>).map((a) => a.display_name)).toEqual(["Zed Insta", "Gone Threads", "Able Tok"]);
      expect(accounts.accounts[0]).toMatchObject({ id: instagram.id, platform: "instagram", profile_id: profile.id, health: "connected", capabilities: { post_types: ["image"] }, tiktok_delivery: "direct" });
      expect(accounts.profiles).toEqual([{ id: profile.id, name: "Brand", description: null, color: expect.anything(), timezone: null }]);
      expect(accounts.last_posted).toEqual([]);
      // The same accounts, in the same order, that the person's own session read through the access policies.
      const viaPolicies = await userSql(userPool, people.ada.id)<{ id: string }>(`SELECT id FROM public.connected_accounts WHERE workspace_id = $1 ORDER BY platform, display_name`, [ws]);
      expect((accounts.accounts as Array<{ id: string }>).map((a) => a.id)).toEqual(viaPolicies.map((a) => a.id));

      const composer = await composerPage(sql, ada(), { workspace_id: ws, post_id: post.id, media_id: pending.id });
      // Only accounts that can be posted to.
      expect((composer.accounts as Array<{ id: string }>).map((a) => a.id).sort()).toEqual([instagram.id, tiktok.id].sort());
      expect((composer.media as Array<{ id: string }>).map((m) => m.id)).toEqual([ready.id]);
      expect(composer.post).toMatchObject({ id: post.id, status: "draft", caption: "Hello", scheduled_at: null, destinations: [{ connected_account_id: instagram.id, platform: "instagram" }], post_media: [{ position: 0, media_asset_id: ready.id }] });
      expect(composer.pending_media).toEqual({ id: pending.id, display_name: null, file_name: "pending.png" });
      // Nothing asked for, nothing extra.
      expect(await composerPage(sql, ada(), { workspace_id: ws })).toMatchObject({ post: null, pending_media: null });
      // Another workspace's post or file, asked for by id, is simply not there.
      expect(await composerPage(sql, ada(), { workspace_id: ws, post_id: bensPost.id, media_id: bens.id })).toMatchObject({ post: null, pending_media: null });

      expect(((await mediaByIds(sql, ada(), { workspace_id: ws, ids: [ready.id, pending.id, bens.id] })).media as Array<{ id: string }>).map((m) => m.id).sort()).toEqual([ready.id, pending.id].sort());

      // The inbox: the platforms it works with, still connected.
      expect(((await inboxAccountsList(sql, ada(), { workspace_id: ws })).accounts as Array<{ id: string }>).map((a) => a.id)).toEqual([instagram.id]);
      expect(gone.id).toBeTruthy();

      for (const read of [accountsPage, composerPage, inboxAccountsList]) await expect(read(sql, ben(), { workspace_id: ws })).rejects.toMatchObject({ status: 404 });
      await expect(mediaByIds(sql, ben(), { workspace_id: ws, ids: [ready.id] })).rejects.toMatchObject({ status: 404 });
    });

    it("asks a new person once how they heard about Post Social, and keeps their first answer", async () => {
      const asked = async (who: Caller, workspaceId: string) => (await appFrame(sql, who, { workspace_id: workspaceId })).ask_source;
      const answers = (userId: string) => sql<{ workspace_id: string | null; source: string; detail: string | null }>(`SELECT workspace_id, source, detail FROM public.signup_sources WHERE user_id = $1`, [userId]);

      // Ada made her workspace minutes ago and hasn't answered.
      expect(await asked(ada(), people.ada.workspaceId)).toBe(true);
      await answerSignupSource(sql, ada(), { source: "other", detail: "  a   podcast " });
      expect(await answers(people.ada.id)).toEqual([{ workspace_id: people.ada.workspaceId, source: "other", detail: "a podcast" }]);
      expect(await asked(ada(), people.ada.workspaceId)).toBe(false);
      // A second answer changes nothing.
      await answerSignupSource(sql, ada(), { source: "tiktok" });
      expect(await answers(people.ada.id)).toEqual([{ workspace_id: people.ada.workspaceId, source: "other", detail: "a podcast" }]);

      // Ben skips: recorded, so he isn't asked again, and one person's answer says nothing about another's.
      expect(await asked(ben(), people.ben.workspaceId)).toBe(true);
      await answerSignupSource(sql, ben(), { source: "skipped" });
      expect(await answers(people.ben.id)).toEqual([{ workspace_id: people.ben.workspaceId, source: "skipped", detail: null }]);
      expect(await asked(ben(), people.ben.workspaceId)).toBe(false);

      // Someone who signed up more than 30 days ago is never asked.
      await sql(`DELETE FROM public.signup_sources WHERE user_id = $1`, [people.ben.id]);
      await sql(`UPDATE public.workspaces SET created_at = created_at - interval '31 days' WHERE id = $1`, [people.ben.workspaceId]);
      try {
        expect(await asked(ben(), people.ben.workspaceId)).toBe(false);
      } finally {
        await sql(`UPDATE public.workspaces SET created_at = created_at + interval '31 days' WHERE id = $1`, [people.ben.workspaceId]);
      }
      // Other has to say where, and nothing is saved when it doesn't.
      await expect(answerSignupSource(sql, ben(), { source: "other", detail: "  " })).rejects.toMatchObject({ status: 400 });
      expect(await answers(people.ben.id)).toEqual([]);
      // Another AI app keeps the app that was named.
      await answerSignupSource(sql, ben(), { source: "other_ai", detail: " Perplexity " });
      expect(await answers(people.ben.id)).toEqual([{ workspace_id: people.ben.workspaceId, source: "other_ai", detail: "Perplexity" }]);
      await sql(`DELETE FROM public.signup_sources WHERE user_id = $1`, [people.ben.id]);
      // A page opened before it asked which one sends no app, and that answer is still kept.
      await answerSignupSource(sql, ben(), { source: "other_ai" });
      expect(await answers(people.ben.id)).toEqual([{ workspace_id: people.ben.workspaceId, source: "other_ai", detail: null }]);
      await sql(`DELETE FROM public.signup_sources WHERE user_id = $1`, [people.ben.id]);
      // The table takes only a short lowercase id as the choice, typed text only with Other or Another AI app, and always with Other.
      await expect(sql(`INSERT INTO public.signup_sources (user_id, source) VALUES ($1, 'Not An Id')`, [people.ben.id])).rejects.toThrow();
      await expect(sql(`INSERT INTO public.signup_sources (user_id, source, detail) VALUES ($1, 'tiktok', 'typed')`, [people.ben.id])).rejects.toThrow();
      await expect(sql(`INSERT INTO public.signup_sources (user_id, source) VALUES ($1, 'other')`, [people.ben.id])).rejects.toThrow();
      await expect(sql(`INSERT INTO public.signup_sources (user_id, source, detail) VALUES ($1, 'other', $2)`, [people.ben.id, "x".repeat(201)])).rejects.toThrow();
    });

    it("gives the calendar, drafts, media library, activity log and API page what they show, from real rows", async () => {
      const ws = people.ben.workspaceId;
      const one = async <T = { id: string }>(query: string, params: unknown[]) => (await sql<T>(query, params))[0];
      const [{ actor_id: actor }] = await sql<{ actor_id: string }>(`SELECT id AS actor_id FROM public.actors WHERE workspace_id = $1 AND user_id = $2`, [ws, people.ben.id]);
      const account = await one(`INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities) VALUES ($1, 'x', $2, $2, 'Ben X', '{}') RETURNING id`, [ws, `x-pages-${suffix}`]);
      const media = await one(`INSERT INTO public.media_assets (workspace_id, storage_key, file_name, mime_type, media_type, size_bytes, width, height, status, uploaded_by_actor_id) VALUES ($1, $2, 'used.png', 'image/png', 'image', 1000, 10, 10, 'ready', $3) RETURNING id`, [ws, `${ws}/${suffix}/used.png`, actor]);
      const hidden = await one(`INSERT INTO public.media_assets (workspace_id, storage_key, file_name, mime_type, media_type, size_bytes, width, height, status, hidden_from_library_at) VALUES ($1, $2, 'hidden.png', 'image/png', 'image', 1000, 10, 10, 'ready', now()) RETURNING id`, [ws, `${ws}/${suffix}/hidden.png`]);
      const post = (status: string, scheduled: string | null, caption: string) =>
        one(`INSERT INTO public.posts (workspace_id, entry_point, caption, effective_approval_policy, status, scheduled_at, actor_id) VALUES ($1, 'ui', $2, 'autonomous', $3, $4, $5) RETURNING id`, [ws, caption, status, scheduled, actor]);
      const scheduled = await post("scheduled", "2031-03-10T15:00:00Z", "In the window");
      const later = await post("scheduled", "2031-09-10T15:00:00Z", "Outside the window");
      const draft = await post("draft", null, "A draft");
      const destination = await one(`INSERT INTO public.destinations (workspace_id, post_id, connected_account_id, platform, effective_approval_policy, actor_id) VALUES ($1, $2, $3, 'x', 'autonomous', $4) RETURNING id`, [ws, scheduled.id, account.id, actor]);
      await sql(`INSERT INTO public.post_media (post_id, media_asset_id, workspace_id, position) VALUES ($1, $2, $3, 0)`, [scheduled.id, media.id, ws]);
      await sql(
        `INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary, occurred_at) VALUES
           ($1, $2, 'ui', 'post.created', 'post', $3, 'Created a post', '2031-03-01T10:00:00Z'),
           ($1, NULL, 'system', 'destination.failed', 'destination', $4, 'X refused the post', '2031-03-02T10:00:00Z'),
           ($1, $2, 'ui', 'media.uploaded', 'media', $5, 'Uploaded used.png', '2031-03-03T10:00:00Z')`,
        [ws, actor, scheduled.id, destination.id, media.id],
      );
      const ben = (): Caller => ({ userId: people.ben.id, displayName: `ben ${suffix}`, entryPoint: "ui" });
      const adaCaller = (): Caller => ({ userId: people.ada.id, displayName: `ada ${suffix}`, entryPoint: "ui" });
      type Post = { id: string; caption: string; actors: { kind: string } | null; destinations: Array<Record<string, unknown>>; post_media: Array<{ media_assets: { id: string } | null }> };

      // Calendar: posts in the window that aren't drafts, with who made them, where they go and their media.
      const calendar = (await calendarPage(sql, ben(), { workspace_id: ws, from: "2031-03-01T00:00:00Z", to: "2031-04-01T00:00:00Z" })).posts as Post[];
      expect(calendar.map((p) => p.id)).toEqual([scheduled.id]);
      expect(calendar[0]).toMatchObject({ caption: "In the window", status: "scheduled", actors: { kind: "user" }, destinations: [{ platform: "x", connected_account_id: account.id, connected_accounts: { display_name: "Ben X" }, may_be_live: false }], post_media: [{ position: 0, media_assets: { id: media.id, media_type: "image", status: "ready" } }] });
      expect(later.id).not.toBe(scheduled.id);
      // The same posts the person's own session read through the access policies.
      const viaPolicies = await userSql(userPool, people.ben.id)<{ id: string }>(`SELECT id FROM public.posts WHERE workspace_id = $1 AND status <> 'draft' AND scheduled_at >= $2 AND scheduled_at < $3`, [ws, "2031-03-01T00:00:00Z", "2031-04-01T00:00:00Z"]);
      expect(calendar.map((p) => p.id)).toEqual(viaPolicies.map((p) => p.id));

      // Drafts: only drafts (the example every new workspace gets, and ours), newest first.
      const drafts = (await draftsPage(sql, ben(), { workspace_id: ws })).posts as Post[];
      expect(drafts[0]).toMatchObject({ id: draft.id, caption: "A draft" });
      expect(drafts.every((d) => (d as unknown as { status: string }).status === "draft")).toBe(true);
      expect((await draftsPage(sql, ben(), { workspace_id: ws, limit: 1 })).posts).toHaveLength(1);

      // Media library: hidden files only when asked for; how many posts use each.
      const library = (await mediaPage(sql, ben(), { workspace_id: ws })).media as Array<{ id: string; used: number; actors: { kind: string } | null; size_bytes: unknown }>;
      // Newest first; the hidden one isn't there. (An earlier test left one more file here.)
      expect(library[0].id).toBe(media.id);
      expect(library.map((m) => m.id)).not.toContain(hidden.id);
      expect(library[0]).toMatchObject({ used: 1, actors: { kind: "user" } });
      expect(library.filter((m) => m.id !== media.id).every((m) => m.used === 0)).toBe(true);
      expect(Number(library[0].size_bytes)).toBe(1000);
      expect(((await mediaPage(sql, ben(), { workspace_id: ws, hidden: true })).media as Array<{ id: string }>).map((m) => m.id)).toEqual([hidden.id]);

      // Activity: newest first, with the post and account a publishing event was about.
      const log = await activityPage(sql, ben(), { workspace_id: ws, before: "2031-04-01T00:00:00Z", limit: 3 });
      const events = log.events as unknown as Array<{ event_type: string; actors: { kind: string } | null }>;
      expect(events.map((e) => e.event_type)).toEqual(["media.uploaded", "destination.failed", "post.created"]);
      expect(events[1].actors).toBeNull();
      expect(log.destinations).toEqual([expect.objectContaining({ id: destination.id, platform: "x", post_id: scheduled.id, connected_accounts: { display_name: "Ben X" }, actors: expect.objectContaining({ kind: "user" }) })]);
      expect((log.people as Array<{ id: string }>).map((p) => p.id)).toContain(actor);
      const only = async (filter: Record<string, unknown>) => ((await activityPage(sql, ben(), { workspace_id: ws, before: "2031-04-01T00:00:00Z", ...filter })).events as unknown as Array<{ event_type: string }>).map((e) => e.event_type);
      // (Setting the workspace up left a few older entries of its own; ours are the newest.)
      expect(await only({ event_types: ["destination.failed", "media.failed"] })).toEqual(["destination.failed"]);
      expect((await only({ prefixes: ["post.", "destination."] })).slice(0, 2)).toEqual(["destination.failed", "post.created"]);
      expect((await only({ prefixes: ["post.", "destination."] })).every((type) => type.startsWith("post.") || type.startsWith("destination."))).toBe(true);
      // An underscore in a prefix is a letter, not "any character".
      expect(await only({ prefixes: ["p_st."] })).toEqual([]);
      expect((await only({ source: "system" }))[0]).toBe("destination.failed");
      expect(await only({ source: "mcp" })).toEqual([]);
      expect((await only({ actor_id: actor })).slice(0, 2)).toEqual(["media.uploaded", "post.created"]);
      expect(await only({ actor_id: actor })).not.toContain("destination.failed");
      expect((await only({ before: "2031-03-02T10:00:00Z" }))[0]).toBe("post.created");
      expect(await only({ before: "2031-03-02T10:00:00Z" })).not.toContain("destination.failed");

      // API page: keys that still work.
      const made = await createKey(sql, ben(), { workspace_id: ws, name: `Pages ${suffix}`, mode: "test" });
      const api = await apiPage(sql, ben(), { workspace_id: ws });
      expect(api.keys).toEqual([expect.objectContaining({ id: made.id, name: `Pages ${suffix}`, mode: "test", last_used_at: null })]);
      expect(JSON.stringify(api)).not.toContain(made.key);
      expect(api.grants).toEqual([]);

      // Nobody outside the workspace gets any of it.
      for (const read of [calendarPage, draftsPage, mediaPage, activityPage, apiPage]) {
        await expect(read(sql, adaCaller(), { workspace_id: ws, from: "2031-03-01T00:00:00Z", to: "2031-04-01T00:00:00Z" })).rejects.toMatchObject({ status: 404 });
      }
    });
  });

  // Billing's queries ran only against a stand-in database in the unit tests, and the one
  // that adds X posts to an invoice turned out not to be valid Postgres (found on the first
  // real renewal event, 2026-11-26). These run them for real.
  describe("billing on this database", () => {
    const customer = `cus_pg_${suffix}`;
    const calls: Array<{ method: string; path: string; params?: Record<string, unknown> }> = [];
    const stripe: Stripe = {
      async request(method, path, params) {
        calls.push({ method, path, params: params as Record<string, unknown> | undefined });
        return {} as never;
      },
    };
    const deps = { sql, stripe, webAppUrl: "" };

    it("skips a subscription whose workspace no longer exists, and saves one whose workspace does", async () => {
      const gone = "00000000-0000-4000-8000-00000000dead";
      await expect(recordSubscription(sql, gone, { id: "sub_gone", status: "canceled", customer: "cus_gone" })).resolves.toBeNull();
      expect(await sql(`SELECT 1 FROM public.workspace_billing WHERE workspace_id = $1`, [gone])).toEqual([]);
      // The webhook answers such an event as received (no error for Stripe to retry) and bills nothing.
      const event = { type: "customer.subscription.deleted", data: { object: { id: "sub_gone", status: "active", customer: "cus_gone", metadata: { workspace_id: gone } } } };
      await expect(handleStripeEvent(deps, event)).resolves.toEqual({ handled: false, reason: "workspace_gone" });
      expect(calls).toEqual([]);

      await expect(recordSubscription(sql, people.ada.workspaceId, { id: `sub_pg_${suffix}`, status: "active", customer, items: { data: [{ quantity: 3 }] } })).resolves.toBe(true);
      const [row] = await sql<{ subscription_status: string; billed_quantity: number; stripe_customer_id: string }>(
        `SELECT subscription_status, billed_quantity, stripe_customer_id FROM public.workspace_billing WHERE workspace_id = $1`,
        [people.ada.workspaceId],
      );
      expect(row).toEqual({ subscription_status: "active", billed_quantity: 3, stripe_customer_id: customer });
    });

    it("keeps the affiliate referral from sign-up and sends it with a checkout started without one", async () => {
      const referral = "98288128-0d5f-45a9-88b3-ef95b229f798";
      const later = "5d2a7c1e-3b4f-4a6d-9e8c-0f1a2b3c4d5e";
      const ben: Caller = { userId: people.ben.id, displayName: `ben ${suffix}`, entryPoint: "ui" };
      const saved = async (workspaceId: string) => (await sql<{ affiliate_referral: string | null }>(`SELECT affiliate_referral FROM public.workspace_billing WHERE workspace_id = $1`, [workspaceId]))[0]?.affiliate_referral ?? null;

      // Ben's workspace is minutes old: the app asking for it with a referral saves the referral.
      await expect(provisionWorkspace(sql, ben, { referral })).resolves.toEqual({ workspace_id: people.ben.workspaceId });
      expect(await saved(people.ben.workspaceId)).toBe(referral);
      // A later one never replaces it, and nobody saves one on a workspace they didn't create.
      await saveReferral(sql, people.ben.workspaceId, people.ben.id, later);
      expect(await saved(people.ben.workspaceId)).toBe(referral);
      await saveReferral(sql, people.ada.workspaceId, people.ben.id, later);
      expect(await saved(people.ada.workspaceId)).toBeNull();
      // Nor on a workspace that isn't new: sign-up is the only moment it is saved.
      await sql(`UPDATE public.workspaces SET created_at = created_at - interval '1 hour' WHERE id = $1`, [people.ada.workspaceId]);
      try {
        await saveReferral(sql, people.ada.workspaceId, people.ada.id, later);
        expect(await saved(people.ada.workspaceId)).toBeNull();
      } finally {
        await sql(`UPDATE public.workspaces SET created_at = created_at + interval '1 hour' WHERE id = $1`, [people.ada.workspaceId]);
      }
      // The cap on X spending is what it would be with no billing row at all.
      expect(await sql(`SELECT x_monthly_cap_cents, stripe_customer_id FROM public.workspace_billing WHERE workspace_id = $1`, [people.ben.workspaceId])).toEqual([{ x_monthly_cap_cents: 1000, stripe_customer_id: null }]);

      const sent: Array<Record<string, unknown>> = [];
      const checkout: Stripe = {
        async request(method, path, params) {
          if (path === "/v1/prices") return { data: [{ id: "price_pg" }] } as never;
          if (method === "POST" && path === "/v1/checkout/sessions") sent.push(params as Record<string, unknown>);
          return { url: "https://checkout.stripe.com/c/pay/cs_pg" } as never;
        },
      };
      await startCheckout({ sql, stripe: checkout, webAppUrl: "" }, ben, { workspace_id: people.ben.workspaceId });
      expect(sent[0]).toMatchObject({ client_reference_id: referral, metadata: { workspace_id: people.ben.workspaceId } });
      // The referral the browser holds at checkout comes first.
      await startCheckout({ sql, stripe: checkout, webAppUrl: "" }, ben, { workspace_id: people.ben.workspaceId, referral: later });
      expect(sent[1].client_reference_id).toBe(later);
    });

    it("adds each month's unbilled X posts to a renewal invoice, and never twice", async () => {
      // October: a plain post and one with a link, the second in the month's last half hour
      // (UTC). November: one plain post, half an hour into the month.
      await sql(
        `INSERT INTO public.x_charges (destination_id, workspace_id, cents, with_link, created_at) VALUES
           (gen_random_uuid(), $1, 5, false, '2026-10-05T12:00:00Z'),
           (gen_random_uuid(), $1, 25, true, '2026-10-31T23:30:00Z'),
           (gen_random_uuid(), $1, 5, false, '2026-11-01T00:30:00Z')`,
        [people.ada.workspaceId],
      );
      const free = Math.round(X_PRICES.freeMonthly * 100);
      const october = Math.max(0, 30 - free);
      const november = Math.max(0, 5 - free);
      const invoice = { id: `in_pg_${suffix}`, customer, status: "draft", billing_reason: "subscription_cycle" };

      await expect(addUsageToInvoice(deps, invoice)).resolves.toEqual({ added: october + november });
      const lines = calls.filter((call) => call.path === "/v1/invoiceitems").map((call) => [call.params?.amount, (call.params?.metadata as { month: string }).month]);
      expect(lines).toEqual([[october, "2026-10-01"], [november, "2026-11-01"]].filter(([cents]) => Number(cents) > 0));
      expect(await sql(`SELECT to_char(month, 'YYYY-MM-DD') AS month, cents FROM public.x_invoice_lines WHERE workspace_id = $1 ORDER BY month`, [people.ada.workspaceId])).toEqual(
        [{ month: "2026-10-01", cents: october }, { month: "2026-11-01", cents: november }].filter((line) => line.cents > 0),
      );

      // The next invoice finds those months billed already.
      calls.length = 0;
      await expect(addUsageToInvoice(deps, { ...invoice, id: `in_pg_next_${suffix}` })).resolves.toEqual({ added: 0 });
      expect(calls).toEqual([]);
      // A customer we have no workspace for: nothing to add, and no error.
      await expect(addUsageToInvoice(deps, { ...invoice, customer: "cus_nobody_here" })).resolves.toEqual({ added: 0 });
    });

    // Automated DMs (migration 20261205120000_automation-charges.sql). Ben starts on Free
    // with no card. Small numbers stand in for the real prices: 2 free people, 2 cents each
    // up to 4 people, half a cent after.
    it("counts each person an automation DMs once a month, and holds the month to the free people or the limit", async () => {
      const ws = people.ben.workspaceId;
      const account = "00000000-0000-4000-8000-0000000000a1";
      const count = async (person: string, charging = true, onAccount = account) =>
        (await sql<{ r: string }>(`SELECT public.reserve_automation_person($1, $2, $3, $4, 2, 4, 20, 5) AS r`, [ws, onAccount, person, charging]))[0].r;
      const rows = () => sql<{ person_id: string; billable: boolean }>(`SELECT person_id, billable FROM public.automation_people WHERE workspace_id = $1 ORDER BY created_at, person_id`, [ws]);

      // Before charging starts everyone is counted as not charged for, and nobody is refused.
      expect(await count("early", false)).toBe("new");
      expect(await count("early", true)).toBe("counted");
      expect(await rows()).toEqual([{ person_id: "early", billable: false }]);

      // Charging: the free people, once each; then a card is needed.
      expect([await count("p1"), await count("p1"), await count("p2")]).toEqual(["new", "counted", "new"]);
      expect(await count("p3")).toBe("needs_card");
      // The same person on another account is another person, and is refused too.
      expect(await count("p1", true, "00000000-0000-4000-8000-0000000000a2")).toBe("needs_card");

      // With a card and a 5 cent limit: 2 people at 2 cents, 2 more at half a cent, then the limit.
      await recordSubscription(sql, ws, { id: `sub_pg_dm_${suffix}`, status: "active", customer: `cus_pg_dm_${suffix}` });
      await sql(`UPDATE public.workspace_billing SET automation_monthly_cap_cents = 5 WHERE workspace_id = $1`, [ws]);
      expect([await count("p3"), await count("p4"), await count("p5"), await count("p6")]).toEqual(["new", "new", "new", "new"]);
      expect(await count("p7")).toBe("over_cap");
      // People already counted still pass at the limit; a $0 limit keeps to the free people.
      expect(await count("p4")).toBe("counted");
      await sql(`UPDATE public.workspace_billing SET automation_monthly_cap_cents = 0 WHERE workspace_id = $1`, [ws]);
      expect(await count("p8")).toBe("over_cap");
      // A card that stopped working is no card.
      await recordSubscription(sql, ws, { id: `sub_pg_dm_${suffix}`, status: "unpaid", customer: `cus_pg_dm_${suffix}` });
      expect(await count("p8")).toBe("needs_card");
      expect((await rows()).filter((row) => row.billable).map((row) => row.person_id)).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);

      // Only our own servers can count people or read them.
      const [access] = await sql<{ anon: boolean; signed_in: boolean }>(
        `SELECT has_function_privilege('anon', 'public.reserve_automation_person(uuid, uuid, text, boolean, integer, integer, integer, integer)', 'EXECUTE') AS anon,
                has_table_privilege('authenticated', 'public.automation_people', 'SELECT') AS signed_in`,
        [],
      );
      expect(access).toEqual({ anon: false, signed_in: false });
    });

    it("counts with the real prices from the worker's side, uncounts a failed DM, and reports the month", async () => {
      const ws = people.ben.workspaceId;
      const person = { workspaceId: ws, accountId: "00000000-0000-4000-8000-0000000000b1", personId: `fan-${suffix}` };
      await sql(`DELETE FROM public.automation_people WHERE workspace_id = $1`, [ws]);
      await recordSubscription(sql, ws, { id: `sub_pg_dm_${suffix}`, status: "active", customer: `cus_pg_dm_${suffix}` });
      await sql(`UPDATE public.workspace_billing SET automation_monthly_cap_cents = 1000 WHERE workspace_id = $1`, [ws]);

      expect(await reserveAutomationPerson(sql, person, "2026-01-01")).toBe("new");
      expect(await reserveAutomationPerson(sql, person, "2026-01-01")).toBe("counted");
      expect(await automationThisMonth(sql, ws)).toEqual({ people: 1, billable_people: 1, spent: 0 });
      await releaseAutomationPerson(sql, person);
      expect(await automationThisMonth(sql, ws)).toEqual({ people: 0, billable_people: 0, spent: 0 });

      // 600 people is where a $10 limit ends (100 free, then 500 at 2 cents): the database and
      // the Billing page agree on it.
      await sql(
        `INSERT INTO public.automation_people (workspace_id, month, connected_account_id, person_id, billable)
         SELECT $1::uuid, date_trunc('month', now() AT TIME ZONE 'UTC')::date, $2::uuid, 'bulk-' || n, true FROM generate_series(1, 599) n`,
        [ws, person.accountId],
      );
      expect(await automationPause(sql, ws, "2026-01-01")).toBeNull();
      expect(await reserveAutomationPerson(sql, person, "2026-01-01")).toBe("new");
      expect(await automationThisMonth(sql, ws)).toEqual({ people: 600, billable_people: 600, spent: 10 });
      expect(await reserveAutomationPerson(sql, { ...person, personId: "one-more" }, "2026-01-01")).toBe("over_cap");
      expect(await automationPause(sql, ws, "2026-01-01")).toMatchObject({ reason: "over_cap" });
      expect(await automationPause(sql, ws, "2999-01-01")).toBeNull();
    });

    it("adds each month's automated DMs to a renewal invoice, less what was billed already, and never twice", async () => {
      const ws = people.ben.workspaceId;
      const dmCustomer = `cus_pg_dm_${suffix}`;
      await sql(`DELETE FROM public.automation_people WHERE workspace_id = $1`, [ws]);
      // October: 650 charged-for people and 40 from before charging started. November: 80,
      // inside the free people.
      await sql(
        `INSERT INTO public.automation_people (workspace_id, month, connected_account_id, person_id, billable)
         SELECT $1::uuid, date '2026-10-01', '00000000-0000-4000-8000-0000000000b1'::uuid, 'oct-' || n, n <= 650 FROM generate_series(1, 690) n
         UNION ALL
         SELECT $1::uuid, date '2026-11-01', '00000000-0000-4000-8000-0000000000b1'::uuid, 'nov-' || n, true FROM generate_series(1, 80) n`,
        [ws],
      );
      const invoice = { id: `in_pg_dm_${suffix}`, customer: dmCustomer, status: "draft", billing_reason: "subscription_cycle" };
      calls.length = 0;
      await expect(addUsageToInvoice(deps, invoice)).resolves.toEqual({ added: 1100 });
      const lines = calls.filter((call) => call.path === "/v1/invoiceitems").map((call) => [call.params?.amount, call.params?.description]);
      expect(lines).toEqual([[1100, "Automated DMs, October 2026: 650 people, first 100 free"]]);
      expect(await sql(`SELECT to_char(month, 'YYYY-MM-DD') AS month, cents FROM public.automation_invoice_lines WHERE workspace_id = $1`, [ws])).toEqual([{ month: "2026-10-01", cents: 1100 }]);

      // More people in the same month: the next invoice bills only the difference.
      await sql(
        `INSERT INTO public.automation_people (workspace_id, month, connected_account_id, person_id, billable)
         SELECT $1::uuid, date '2026-10-01', '00000000-0000-4000-8000-0000000000b1'::uuid, 'late-' || n, true FROM generate_series(1, 50) n`,
        [ws],
      );
      calls.length = 0;
      await expect(addUsageToInvoice(deps, { ...invoice, id: `in_pg_dm_next_${suffix}` })).resolves.toEqual({ added: 100 });
      expect(calls.map((call) => call.params?.description)).toEqual(["Automated DMs, October 2026: 700 people, first 100 free, $11.00 billed already"]);
      calls.length = 0;
      await expect(addUsageToInvoice(deps, { ...invoice, id: `in_pg_dm_third_${suffix}` })).resolves.toEqual({ added: 0 });
      expect(calls).toEqual([]);
    });

    // Billing across every workspace (backend/lib/billing-overview.ts), for our admins only.
    it("shows an admin every workspace's month and what Stripe collected, and nobody else", async () => {
      const ws = people.ada.workspaceId;
      const benEmail = `pg-ben-${suffix}@postsocial.test`;
      const ben: Caller = { userId: people.ben.id, displayName: `ben ${suffix}`, entryPoint: "ui" };
      const ada: Caller = { userId: people.ada.id, displayName: `ada ${suffix}`, entryPoint: "ui" };
      const post = "00000000-0000-4000-8000-0000000000b1";
      await sql(`INSERT INTO public.x_charges (destination_id, workspace_id, cents, with_link) VALUES ($1, $2, 25, true)`, [post, ws]);
      // How Ada said she heard about Post Social (whatever an earlier test left).
      await sql(
        `INSERT INTO public.signup_sources (user_id, workspace_id, source, detail) VALUES ($1, $2, 'other', 'a podcast')
         ON CONFLICT (user_id) DO UPDATE SET workspace_id = EXCLUDED.workspace_id, source = EXCLUDED.source, detail = EXCLUDED.detail`,
        [people.ada.id, ws],
      );
      // Ada's first invoice (the test above added her October and November X posts to it), paid.
      const [{ cents: xLines }] = await sql<{ cents: number }>(`SELECT coalesce(sum(cents), 0)::int AS cents FROM public.x_invoice_lines WHERE stripe_invoice_id = $1`, [`in_pg_${suffix}`]);
      const paidAt = Math.floor(Date.now() / 1000);
      const invoices: Stripe = {
        async request(_method, _path, params) {
          // Ada's invoice, and one for other work billed through the same Stripe account.
          const mine = params?.status === "paid"
            ? [{ id: `in_pg_${suffix}`, customer, amount_paid: 1500 + xLines, created: paidAt, status_transitions: { paid_at: paidAt } }, { id: `in_pg_other_${suffix}`, customer: `cus_other_${suffix}`, amount_paid: 99900, created: paidAt, parent: null }]
            : [];
          return { data: mine, has_more: false } as never;
        },
      };
      let published: string | null = null;
      try {
        const before = (await billingOverview({ sql, stripe: invoices, admins: [benEmail], automationChargesFrom: "2026-12-04" }, ben)).workspaces.find((w) => w.id === ws)!;
        [{ id: published }] = await sql<{ id: string }>(`INSERT INTO public.usage_events (workspace_id, event_type, quantity) VALUES ($1, 'post_published', 3) RETURNING id`, [ws]);
        const [{ sent }] = await sql<{ sent: number }>(`SELECT count(*)::int AS sent FROM public.automation_runs WHERE workspace_id = $1 AND status = 'sent' AND dm_text IS NOT NULL AND created_at >= date_trunc('month', now())`, [ws]);
        const overview = await billingOverview({ sql, stripe: invoices, admins: [benEmail], automationChargesFrom: "2026-12-04" }, ben);
        const mine = overview.workspaces.find((w) => w.id === ws)!;
        // Posts published this month on every platform, and automated DMs sent.
        expect(mine.posts).toBe(before.posts + 3);
        expect(mine.dms.sent).toBe(sent);
        // The other invoice is named, and in nobody's totals.
        expect(overview.other_payments).toEqual({ invoices: 1, paid: 999 });
        expect(mine).toMatchObject({
          owner_email: `pg-ada-${suffix}@postsocial.test`,
          heard_from: "a podcast",
          // The same company domain as the admin: one of ours.
          internal: true,
          plan: "paid",
          card: "working",
          accounts: { billed: 3 },
          x: { posts: 1, link_posts: 1, charged: 0.25, limit: 10, cost: 0.23 },
          paid: { all_time: { accounts: 15, x: xLines / 100, dms: 0, total: 15 + xLines / 100 }, invoices: 1, unpaid: 0 },
        });
        // Ben never said how he heard about us.
        expect(overview.workspaces.find((w) => w.id === people.ben.workspaceId)).toMatchObject({ internal: true, heard_from: null, paid: { invoices: 0 } });
        expect(overview.totals.all.paid_all_time.total).toBeGreaterThanOrEqual(15);
        expect(overview.by_month[0]).toMatchObject({ month: new Date().toISOString().slice(0, 7) });

        // Anyone else, and an admin whose address was never confirmed: not found.
        await expect(billingOverview({ sql, stripe: invoices, admins: [benEmail] }, ada)).rejects.toMatchObject({ status: 404 });
        await sql(`UPDATE auth.users SET email_verified = false WHERE id = $1`, [people.ben.id]);
        await expect(billingOverview({ sql, stripe: invoices, admins: [benEmail] }, ben)).rejects.toMatchObject({ status: 404 });
      } finally {
        await sql(`UPDATE auth.users SET email_verified = true WHERE id = $1`, [people.ben.id]);
        await sql(`DELETE FROM public.x_charges WHERE destination_id = $1`, [post]);
        if (published) await sql(`DELETE FROM public.usage_events WHERE id = $1`, [published]);
      }
    });
  });

  describe("the Node service on this database", () => {
    const settings: Record<string, string> = {
      WEB_APP_HOME: "https://www.postsocial.xyz/beta/accounts",
      R2_ACCOUNT_ID: "acct", R2_BUCKET: "bucket", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "secret",
      CONNECTIONS_BASE_URL: "https://api.postsocial.xyz/connections",
    };
    const service = createService({ env: (name) => settings[name], base: { sql, userForToken: async () => null }, ready: async () => (await sql("select 1", [])).length === 1, workerSilence: () => secondsSinceWorkerBeat(sql) });
    const call = (path: string, key?: string) => service(new Request(`https://api.postsocial.xyz${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} }));

    it("reports the worker as down until it beats, up while the beat is recent, and down again when it goes quiet", async () => {
      await sql(`DELETE FROM public.worker_heartbeat`, []);
      const worker = async () => { const response = await call("/readyz/worker"); return [response.status, await response.json()]; };
      expect(await worker()).toEqual([503, { ok: false, seconds: null }]);

      await recordWorkerBeat(sql);
      expect(await worker()).toEqual([200, { ok: true, seconds: 0 }]);
      // A second beat moves the same row forward; there is never more than one.
      await recordWorkerBeat(sql);
      expect(await sql(`SELECT count(*)::int AS rows FROM public.worker_heartbeat`, [])).toEqual([{ rows: 1 }]);

      await sql(`UPDATE public.worker_heartbeat SET beat_at = now() - interval '10 minutes'`, []);
      const [status, body] = await worker();
      expect([status, body.ok]).toEqual([503, false]);
      expect(body.seconds).toBeGreaterThanOrEqual(600);
      expect(await secondsSinceWorkerBeat(sql)).toBeGreaterThanOrEqual(600);
      // The database itself is fine all along.
      expect((await call("/readyz")).status).toBe(200);
    });

    it("is ready, and answers an API key the way the InsForge function does", async () => {
      expect((await call("/readyz")).status).toBe(200);
      const { key } = await createKey(sql, { userId: people.ada.id, displayName: "Ada", entryPoint: "ui" }, { workspace_id: people.ada.workspaceId, name: "pg test", mode: "live" });

      const accounts = await call("/api/v1/accounts", key);
      expect(accounts.status, await accounts.clone().text()).toBe(200);
      const posts = await call("/api/v1/posts", key);
      expect(posts.status, await posts.clone().text()).toBe(200);
      expect(JSON.stringify(await posts.json())).not.toContain(people.ben.workspaceId);

      expect((await call("/api/v1/accounts", "ps_live_not_a_real_key_000000000000000000000000")).status).toBe(401);
      expect((await call("/api/v1/accounts")).status).toBe(401);
    });

    // The whole sign-in an AI app does (register, consent, code, tokens, refresh), on real
    // rows, with the access the person picks on the consent screen.
    it("connects an AI app as read only or with full access, as the person chose", async () => {
      const ISSUER = "https://www.postsocial.xyz";
      const CALLBACK = "https://platform.muse.ai/oauth/credential-test/callback";
      const verifier = "v".repeat(43);
      const challenge = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))).toString("base64url");
      const client = await registerClient(sql, { client_name: `Muse ${suffix}`, redirect_uris: [CALLBACK] });
      const params = { client_id: client.client_id, redirect_uri: CALLBACK, response_type: "code", code_challenge: challenge, code_challenge_method: "S256" };
      const connect = async (readOnly: boolean) => {
        const { redirect } = await decideAuthorization(sql, ISSUER, { id: people.ada.id, name: "Ada" }, { ...params, workspace_id: people.ada.workspaceId, approve: true, read_only: readOnly });
        const code = new URL(redirect).searchParams.get("code")!;
        return exchangeToken(sql, ISSUER, { grant_type: "authorization_code", code, code_verifier: verifier, client_id: client.client_id, redirect_uri: CALLBACK });
      };
      const mcp = async (token: string, message: Record<string, unknown>) => {
        const response = await service(new Request("https://api.postsocial.xyz/api/mcp", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...message }) }));
        expect(response.status, await response.clone().text()).toBe(200);
        return (await response.json()) as { result: { tools?: Array<{ name: string; annotations: { readOnlyHint: boolean } }>; isError?: boolean; content?: Array<{ text: string }> } };
      };
      try {
        // Read only: the token says so, the tool list is reads alone, and a write is refused.
        const reader = await connect(true);
        expect(reader.scope).toBe("posts.read");
        expect(await callerForAccessToken(sql, reader.access_token, "mcp")).toMatchObject({ kind: "grant", workspaceId: people.ada.workspaceId, readOnly: true });
        const offered = (await mcp(reader.access_token, { method: "tools/list" })).result.tools!;
        expect(offered.length).toBeGreaterThan(10);
        expect(offered.every((tool) => tool.annotations.readOnlyHint)).toBe(true);
        const looked = await mcp(reader.access_token, { method: "tools/call", params: { name: "list_profiles", arguments: {} } });
        expect(looked.result.isError, JSON.stringify(looked.result)).toBe(false);
        const refused = await mcp(reader.access_token, { method: "tools/call", params: { name: "create_profile", arguments: { name: "Should not exist" } } });
        expect(refused.result.isError).toBe(true);
        expect(refused.result.content![0].text).toMatch(/read only/);
        expect(await sql(`SELECT 1 FROM public.profiles WHERE workspace_id = $1 AND name = 'Should not exist'`, [people.ada.workspaceId])).toEqual([]);
        const overRest = await service(new Request("https://api.postsocial.xyz/api/v1/profiles", { method: "POST", headers: { Authorization: `Bearer ${reader.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: "Should not exist" }) }));
        expect(overRest.status).toBe(403);

        // A refresh keeps it read only.
        const renewed = await exchangeToken(sql, ISSUER, { grant_type: "refresh_token", refresh_token: reader.refresh_token, client_id: client.client_id });
        expect(renewed.scope).toBe("posts.read");
        expect((await callerForAccessToken(sql, renewed.access_token, "mcp"))?.readOnly).toBe(true);

        // Connecting again with Read and post changes the same connection, not a second one.
        const writer = await connect(false);
        expect(writer.scope).toBe("posts");
        expect((await callerForAccessToken(sql, writer.access_token, "mcp"))?.readOnly).toBeUndefined();
        const grants = await sql<{ scopes: string[] }>(`SELECT g.scopes FROM public.oauth_grants g JOIN public.oauth_clients c ON c.id = g.oauth_client_id WHERE c.client_id = $1`, [client.client_id]);
        expect(grants).toEqual([{ scopes: ["posts"] }]);
        const all = (await mcp(writer.access_token, { method: "tools/list" })).result.tools!;
        expect(all.some((tool) => tool.name === "create_post")).toBe(true);

        // And narrowing it again takes effect at once, for tokens already handed out too.
        await connect(true);
        expect((await callerForAccessToken(sql, writer.access_token, "mcp"))?.readOnly).toBe(true);
      } finally {
        await sql(`DELETE FROM public.oauth_grants WHERE oauth_client_id = (SELECT id FROM public.oauth_clients WHERE client_id = $1)`, [client.client_id]);
        await sql(`DELETE FROM public.oauth_clients WHERE client_id = $1`, [client.client_id]);
      }
    });
  });

  describe("what's-new emails (backend/lib/update-emails.ts)", () => {
    // It goes out a minute from now, to everyone signed up before then (the two people above).
    const update = { id: `test-${suffix}`.slice(0, 40), sendAt: new Date(Date.now() + 60_000).toISOString(), subject: "New", preheader: "New", headline: "New", intro: "New:", items: [{ title: "A thing", line: "It works." }] };
    const mine = (rows: Array<{ user_id: string }>) => rows.filter((row) => [people.ada.id, people.ben.id].includes(row.user_id)).map((row) => row.user_id).sort();
    afterAll(async () => {
      await sql(`DELETE FROM public.email_updates WHERE update_id = $1`, [update.id]);
      await sql(`DELETE FROM public.email_preferences WHERE user_id = ANY($1::uuid[])`, [[people.ada.id, people.ben.id]]);
    });

    it("go to each owner once, never to someone who unsubscribed or signed up after it went out", async () => {
      expect(mine(await findRecipients(sql, update, 1000))).toEqual([people.ada.id, people.ben.id].sort());
      // Signed up after the send time: not theirs to get.
      expect(mine(await findRecipients(sql, { ...update, sendAt: "2020-01-01T00:00:00Z" }, 1000))).toEqual([]);

      await optOut(sql, people.ben.id);
      expect(mine(await findRecipients(sql, update, 1000))).toEqual([people.ada.id]);

      const sent: string[] = [];
      const deps = { sql, send: async (email: { to: string }) => (sent.push(email.to), "re_test"), appUrl: "https://www.postsocial.test", secret: "secret", updates: [update], now: () => Date.now() + 120_000 };
      // Other people in this database may be due too; ours is among them, once.
      await runUpdateSweep(deps);
      expect(sent.filter((to) => to === `pg-ada-${suffix}@postsocial.test`)).toHaveLength(1);
      expect(sent).not.toContain(`pg-ben-${suffix}@postsocial.test`);
      const kept = await sql<{ user_id: string; resend_id: string; workspace_id: string }>(`SELECT user_id, resend_id, workspace_id FROM public.email_updates WHERE update_id = $1 AND user_id = $2`, [update.id, people.ada.id]);
      expect(kept).toEqual([{ user_id: people.ada.id, resend_id: "re_test", workspace_id: people.ada.workspaceId }]);

      sent.length = 0;
      await runUpdateSweep(deps);
      expect(sent).toEqual([]);
      // The table takes only ids shaped like ours.
      await expect(sql(`INSERT INTO public.email_updates (user_id, update_id) VALUES ($1, 'Not An Id')`, [people.ada.id])).rejects.toThrow();
    });
  });

  describe("the read-only login for looking at the data", () => {
    // database/viewer.sql, which migrate.mjs --bootstrap runs after the migrations.
    const viewer = new pg.Client(poolConfig({ url: process.env.DATABASE_VIEWER_URL ?? `postgres://app_viewer:local@127.0.0.1:${port}/postsocial` }));
    beforeAll(() => viewer.connect());
    afterAll(() => viewer.end());

    it("reads every row of every table in public, and the list of people", async () => {
      // Both people's workspaces: the rules written for signed-in people hide nothing from it.
      const workspaces = await viewer.query(`select id from public.workspaces where id = any($1::uuid[])`, [[people.ada.workspaceId, people.ben.workspaceId]]);
      expect(workspaces.rowCount).toBe(2);
      const users = await viewer.query(`select email from auth.users where id = any($1::uuid[])`, [[people.ada.id, people.ben.id]]);
      expect(users.rowCount).toBe(2);
      const [gaps] = (
        await viewer.query(
          `select count(*) filter (where not has_table_privilege('app_viewer', c.oid, 'SELECT'))::int as unreadable,
                  count(*) filter (where c.relrowsecurity and not exists (select from pg_policy p where p.polrelid = c.oid and p.polname = 'viewer_reads'))::int as without_rule,
                  count(*)::int as tables
           from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`,
        )
      ).rows;
      expect(gaps.tables).toBeGreaterThanOrEqual(56);
      expect([gaps.unreadable, gaps.without_rule]).toEqual([0, 0]);
    });

    it("starts every session read-only, and can't change anything even with that switched off", async () => {
      expect((await viewer.query(`show default_transaction_read_only`)).rows).toEqual([{ default_transaction_read_only: "on" }]);
      await expect(viewer.query(`UPDATE public.workspaces SET id = id`)).rejects.toThrow(/read-only transaction/);
      await viewer.query(`SET default_transaction_read_only = off`);
      try {
        const changes = [
          `UPDATE public.workspaces SET id = id`,
          `DELETE FROM public.workspaces`,
          `INSERT INTO public.worker_heartbeat DEFAULT VALUES`,
          `TRUNCATE public.workspaces CASCADE`,
          `UPDATE auth.users SET email = email`,
          `CREATE TABLE public.made_by_viewer (id int)`,
          `DROP TABLE public.workspaces`,
        ];
        for (const change of changes) await expect(viewer.query(change), change).rejects.toThrow(/permission denied|must be owner/);
      } finally {
        await viewer.query(`SET default_transaction_read_only = on`);
      }
    });

    it("can't read sessions, password hashes or emailed codes, or become another role", async () => {
      for (const table of ["auth.sessions", "auth.accounts", "auth.verifications"]) await expect(viewer.query(`select 1 from ${table} limit 1`), table).rejects.toThrow(/permission denied/);
      for (const role of ["project_admin", "app_admin", "postsocial_admin"]) await expect(viewer.query(`SET ROLE ${role}`), role).rejects.toThrow(/permission denied/);
    });

    it("gives signed-in people nothing new: its rule names app_viewer only, for reading only", async () => {
      const rules = await sql<{ roles: string; cmd: string }>(`select distinct roles::text as roles, cmd from pg_policies where policyname = 'viewer_reads'`, []);
      expect(rules).toEqual([{ roles: "{app_viewer}", cmd: "SELECT" }]);
      // A signed-in person still sees only their own workspace.
      const mine = await userSql(userPool, people.ada.id)<{ id: string }>(`select id from public.workspaces`, []);
      expect(mine.map((row) => row.id)).toEqual([people.ada.workspaceId]);
    });
  });

  it("moves an Instagram account to another workspace with its inbox: the webhook id goes with it", async () => {
    // Two workspaces, as in prod on 2026-12-07: the account was disconnected in one and
    // connected again in the other.
    const users: string[] = [];
    const workspace = async (name: string) => {
      const [user] = await sql<{ id: string }>(`INSERT INTO auth.users (email, email_verified, profile) VALUES ($1, true, $2) RETURNING id`, [`pg-${name}-${suffix}@postsocial.test`, { name }]);
      users.push(user.id);
      return (await provisionWorkspace(sql, { userId: user.id, displayName: `${name} ${suffix}`, entryPoint: "ui" })).workspace_id;
    };
    const first = await workspace("cy");
    const second = await workspace("di");
    try {
      const webhookId = `1784${suffix.replace(/\D/g, "")}`;
      const graphCalls: string[] = [];
      const http = (async (url: string) => {
        graphCalls.push(String(url));
        return new Response(JSON.stringify(String(url).includes("me?fields=user_id") ? { user_id: webhookId } : { success: true }));
      }) as typeof fetch;
      const logs: string[] = [];
      const deps = { sql, http, setting: () => "", token: async () => "tok", linkBase: "https://www.postsocial.xyz", log: (message: string) => logs.push(message) };
      const connect = async (workspaceId: string) => {
        const [account] = await sql<{ id: string }>(
          `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities) VALUES ($1, 'instagram', $2, 'maker', 'Maker', '{}') RETURNING id`,
          [workspaceId, `ig-move-${suffix}`],
        );
        await sql(`INSERT INTO public.inbox_accounts (connected_account_id, workspace_id) VALUES ($1, $2)`, [account.id, workspaceId]);
        return account.id;
      };
      const inbox = async (accountId: string) =>
        (await sql<{ webhook_id: string | null; subscribed: boolean; due: boolean }>(
          `SELECT webhook_id, subscribed_at IS NOT NULL AS subscribed, next_attempt_at <= now() AS due FROM public.inbox_accounts WHERE connected_account_id = $1`,
          [accountId],
        ))[0];
      const disconnect = (accountId: string) => sql(`SELECT public.disconnect_account($1, 'Disconnected by a workspace member.')`, [accountId]);

      const old = await connect(first);
      await subscribeAccounts(deps);
      expect(await inbox(old)).toMatchObject({ webhook_id: webhookId, subscribed: true });

      // Disconnecting lets go of the webhook id.
      await disconnect(old);
      expect(await inbox(old)).toMatchObject({ webhook_id: null, subscribed: false });

      // An account disconnected before that (the stuck prod row) still holds it...
      await sql(`UPDATE public.inbox_accounts SET webhook_id = $2, subscribed_at = now() WHERE connected_account_id = $1`, [old, webhookId]);
      const moved = await connect(second);
      // ...so the account connected in the other workspace takes it over when it subscribes.
      await subscribeAccounts(deps);
      expect(await inbox(moved)).toMatchObject({ webhook_id: webhookId, subscribed: true });
      expect(await inbox(old)).toMatchObject({ webhook_id: null, subscribed: false });
      expect(logs).toContain("inbox webhook taken over");

      // A connected account never loses its webhook id to another.
      const [again] = await sql<{ id: string }>(`UPDATE public.connected_accounts SET health = 'connected', health_reason = NULL, disconnected_at = NULL WHERE id = $1 RETURNING id`, [old]);
      await sql(`UPDATE public.connected_accounts SET external_account_id = $2 WHERE id = $1`, [again.id, `ig-move-${suffix}-again`]);
      logs.length = 0;
      await subscribeAccounts(deps);
      expect(logs).toContain("inbox subscribe failed");
      expect(await inbox(moved)).toMatchObject({ webhook_id: webhookId, subscribed: true });
      await disconnect(again.id);

      // Disconnected and connected again in the same workspace (our access was revoked at
      // Instagram meanwhile): it subscribes again instead of counting as subscribed.
      await disconnect(moved);
      await sql(`UPDATE public.connected_accounts SET health = 'connected', health_reason = NULL, disconnected_at = NULL WHERE id = $1`, [moved]);
      expect(await inbox(moved)).toMatchObject({ webhook_id: null, subscribed: false, due: true });
      graphCalls.length = 0;
      await subscribeAccounts(deps);
      expect(await inbox(moved)).toMatchObject({ webhook_id: webhookId, subscribed: true });
      expect(graphCalls.some((url) => url.includes("me/subscribed_apps"))).toBe(true);
    } finally {
      await sql(`DELETE FROM public.workspaces WHERE id = ANY($1::uuid[])`, [[first, second]]);
      await sql(`DELETE FROM auth.users WHERE id = ANY($1::uuid[])`, [users]);
    }
  });

  // YouTube follows the same rule as every platform (Aki, 2026-12-12, PEN-86): an AI agent's
  // post goes out as directed, and waits for the person only on an account set to ask first.
  it("YouTube: an AI agent's post goes out on its own, and waits for the person only on an account set to ask first", async () => {
    const ws = people.ada.workspaceId;
    const person: Caller = { userId: people.ada.id, displayName: `ada ${suffix}`, entryPoint: "ui" };
    const [account] = await sql<{ id: string }>(
      `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities, scopes, approval_policy_override)
       VALUES ($1, 'youtube', $2, 'youtube', 'Approval channel', '{}', $3, 'autonomous') RETURNING id`,
      [ws, `approval:${ws}`, ["https://www.googleapis.com/auth/youtube.upload"]],
    );
    const [media] = await sql<{ id: string }>(
      `INSERT INTO public.media_assets (workspace_id, storage_key, file_name, mime_type, media_type, size_bytes, width, height, duration_seconds, status)
       VALUES ($1, $2, 'clip.mp4', 'video/mp4', 'video', 5000000, 1080, 1920, 20, 'ready') RETURNING id`,
      [ws, `ws/${ws}/approval-${suffix}.mp4`],
    );
    // A real key, used the way an AI app uses it over MCP.
    const { key } = await createKey(sql, person, { workspace_id: ws, name: `Approval ${suffix}`, mode: "live" });
    const agent = (await callerForKey(sql, key, "mcp"))!;
    expect(agent).toMatchObject({ kind: "key", workspaceId: ws, entryPoint: "mcp" });
    const deps = { sql };
    const queued = async (postId: string) => (await sql<{ n: number }>(`SELECT count(*)::int AS n FROM public.publish_jobs WHERE post_id = $1 AND state = 'queued'`, [postId]))[0].n;
    const hour = (n: number) => new Date(Date.now() + n * 3600_000).toISOString();
    const video = (title: string, at: string) => ({
      workspace_id: ws, caption: "", media_ids: [media.id], scheduled_at: at,
      destinations: [{ account_id: account.id, options: { title, privacy_status: "public" } }],
    });
    try {
      // The account lets an AI post on its own: the video is scheduled without anyone's click,
      // and the agent can move it.
      const direct = await postActions.create(deps, agent, video("Goes out as directed", hour(2)));
      expect(direct.check).toMatchObject({ ok: true });
      expect((await postActions.submit(deps, agent, { post_id: direct.id })).status).toBe("scheduled");
      expect(await queued(direct.id)).toBe(1);
      expect((await postActions.reschedule(deps, agent, { post_id: direct.id, scheduled_at: hour(3) })).status).toBe("scheduled");
      expect(await queued(direct.id)).toBe(1);
      expect((await calendarPage(sql, person, { workspace_id: ws, from: hour(-24), to: hour(24) })).waiting as Array<{ id: string }>).not.toContainEqual(expect.objectContaining({ id: direct.id }));

      // The person sets the account to ask first: now the agent's post waits.
      await sql(`UPDATE public.connected_accounts SET approval_policy_override = 'confirm_each' WHERE id = $1`, [account.id]);
      const draft = await postActions.create(deps, agent, video("How we ship", hour(4)));
      expect(draft.check).toMatchObject({ ok: true });
      const submitted = await postActions.submit(deps, agent, { post_id: draft.id });
      expect(submitted.status).toBe("awaiting_approval");
      expect(submitted.destinations.map((d) => d.status)).toEqual(["awaiting_approval"]);
      expect(await queued(draft.id)).toBe(0);

      // It shows in the web app as waiting, on the Calendar and in the sidebar's count.
      const calendar = await calendarPage(sql, person, { workspace_id: ws, from: hour(-24), to: hour(24) });
      expect((calendar.waiting as Array<{ id: string }>).map((p) => p.id)).toContain(draft.id);
      expect((await appFrame(sql, person, { workspace_id: ws })).waiting).toBeGreaterThanOrEqual(1);

      // Approving is the person's alone: the agent that made the post can't.
      await expect(postActions.approve(deps, agent, { post_id: draft.id })).rejects.toMatchObject({ status: 403 });
      expect(await queued(draft.id)).toBe(0);
      const approved = await postActions.approve(deps, person, { post_id: draft.id });
      expect(approved.status).toBe("scheduled");
      expect(await queued(draft.id)).toBe(1);

      // The agent edits what was approved: it waits again. The person's own move goes straight through.
      const edited = await postActions.update(deps, agent, { post_id: draft.id, destinations: [{ account_id: account.id, options: { title: "A different title", privacy_status: "public" } }] });
      expect(edited.status).toBe("awaiting_approval");
      expect(await queued(draft.id)).toBe(0);
      await postActions.approve(deps, person, { post_id: draft.id });
      const byPerson = await postActions.reschedule(deps, person, { post_id: draft.id, scheduled_at: hour(6) });
      expect(byPerson.status).toBe("scheduled");
      expect(await queued(draft.id)).toBe(1);

      // Every step is on the record, with who took it.
      const trail = await sql<{ entry_point: string; event_type: string }>(`SELECT entry_point, event_type FROM public.audit_events WHERE entity_id = $1 ORDER BY occurred_at`, [draft.id]);
      expect(trail.filter((e) => e.event_type === "post.approved").map((e) => e.entry_point)).toEqual(["ui", "ui"]);
      expect(trail.find((e) => e.event_type === "post.submitted")?.entry_point).toBe("mcp");
    } finally {
      await sql(`DELETE FROM public.posts WHERE workspace_id = $1 AND id IN (SELECT post_id FROM public.destinations WHERE connected_account_id = $2)`, [ws, account.id]);
      await sql(`DELETE FROM public.connected_accounts WHERE id = $1`, [account.id]);
      await sql(`DELETE FROM public.media_assets WHERE id = $1`, [media.id]);
    }
  }, 60_000);

  it("YouTube: a channel's comments, answered only by a person, and its whole-channel numbers", async () => {
    const ws = people.ada.workspaceId;
    const caller: Caller = { userId: people.ada.id, displayName: `ada ${suffix}`, entryPoint: "ui" };
    const manage = "https://www.googleapis.com/auth/youtube.force-ssl";
    const [account] = await sql<{ id: string }>(
      `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities, scopes)
       VALUES ($1, 'youtube', $2, 'youtube', 'YouTube channel', '{}', $3) RETURNING id`,
      [ws, `workspace:${ws}`, ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly", manage]],
    );
    try {
      resetYouTubeInbox();
      const at = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000).toISOString();
      const comment = (id: string, author: string, text: string, when: string, extra: Record<string, unknown> = {}) => ({
        id,
        snippet: { videoId: "vid-1_a", authorDisplayName: `@${author}`, authorChannelId: { value: `UC${author}` }, textDisplay: text, publishedAt: when, ...extra },
      });
      let published: unknown[] = [{ id: "c1", snippet: { videoId: "vid-1_a", topLevelComment: comment("c1", "fan", "Great video", at(3600)), totalReplyCount: 0 } }];
      const held = [{ id: "c2", snippet: { videoId: "vid-1_a", topLevelComment: comment("c2", "spammer", "Buy now", at(1800), { moderationStatus: "heldForReview" }), totalReplyCount: 0 } }];
      const sent: Array<{ method: string; url: URL; body: unknown }> = [];
      const http = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
        const url = new URL(String(input));
        const method = init.method ?? "GET";
        if (method !== "GET") sent.push({ method, url, body: init.body ? JSON.parse(String(init.body)) : undefined });
        if (url.pathname.endsWith("/channels")) return new Response(JSON.stringify({ items: [{ id: "UCown" }] }));
        if (url.pathname.endsWith("/commentThreads")) return new Response(JSON.stringify({ items: url.searchParams.get("moderationStatus") === "heldForReview" ? held : published }));
        if (url.pathname.endsWith("/comments") && method === "POST") return new Response(JSON.stringify({ id: `reply-${sent.length}`, snippet: { authorChannelId: { value: "UCown" } } }));
        if (url.pathname.endsWith("/comments/setModerationStatus")) return new Response(null, { status: 204 });
        return new Response(JSON.stringify({ error: { message: "unexpected" } }), { status: 500 });
      }) as typeof fetch;
      const deps = { sql, http, setting: (name: string) => (name === "INBOX_WORKSPACES" ? ws : ""), token: async () => "tok", linkBase: "https://www.postsocial.xyz" };
      const inbox = { sql, inbox: { all: true, workspaces: [] } };
      const comments = () => sql<{ id: string; platform_comment_id: string; hidden: boolean; from_account: boolean; replied: boolean; parent_comment_id: string | null }>(
        `SELECT id, platform_comment_id, hidden, from_account, replied_at IS NOT NULL AS replied, parent_comment_id FROM public.inbox_comments WHERE connected_account_id = $1 AND deleted_at IS NULL ORDER BY created_at`,
        [account.id],
      );

      // The channel's published and held comments arrive; reading them again changes nothing.
      expect(await catchUpYouTubeComments(deps)).toBe(2);
      await catchUpYouTubeComments(deps);
      expect((await comments()).map((c) => [c.platform_comment_id, c.hidden])).toEqual([["c1", false], ["c2", true]]);
      const listed = await listComments(inbox, caller, { workspace_id: ws, account_id: account.id });
      expect(listed.comments.find((c) => c.text === "Great video")).toMatchObject({ can_dm: false, post_url: "https://www.youtube.com/watch?v=vid-1_a" });
      // The Inbox lists the channel, and the composer knows it can use playlists.
      expect((await inboxAccountsList(sql, caller, { workspace_id: ws })).accounts.map((a) => a.id)).toContain(account.id);
      expect(((await composerPage(sql, caller, { workspace_id: ws })).accounts as Array<{ id: string; youtube_manage: boolean }>).find((a) => a.id === account.id)?.youtube_manage).toBe(true);

      // No keyword automations on YouTube: its policies want the owner's consent to each reply.
      await expect(createAutomation(inbox, caller, { workspace_id: ws, account_id: account.id, name: "Guide", keywords: ["guide"], platform_post_id: "vid-1_a", comment_reply: "Here it is {username}" })).rejects.toThrow(NO_YOUTUBE_AUTOMATIONS);
      expect(await sql(`SELECT 1 FROM public.comment_automations WHERE connected_account_id = $1`, [account.id])).toEqual([]);
      // New comments arrive and nothing is answered by itself, whatever they say.
      published = [
        { id: "c4", snippet: { videoId: "vid-1_a", topLevelComment: comment("c4", "newfan", "GUIDE please", at(-2)), totalReplyCount: 0 } },
        { id: "c3", snippet: { videoId: "vid-1_a", topLevelComment: comment("c3", "early", "send the guide", at(600)), totalReplyCount: 0 } },
        ...published,
      ];
      const later = () => Date.now() + 5000;
      await catchUpYouTubeComments(deps, later);
      await catchUpYouTubeComments(deps, later);
      expect(sent).toEqual([]);
      const arrived = await comments();
      const c4 = arrived.find((c) => c.platform_comment_id === "c4")!;
      expect(c4).toMatchObject({ replied: false });

      // An AI agent or the API can read the comments but not answer, hide or remove one.
      const agent: Caller = { kind: "key", credentialId: "k", workspaceId: ws, actorId: "00000000-0000-4000-8000-00000000a6e7", mode: "live", displayName: "Claude", entryPoint: "mcp" };
      expect((await listComments(inbox, agent, { workspace_id: ws, account_id: account.id })).comments.some((c) => c.text === "GUIDE please")).toBe(true);
      await expect(replyToComment(inbox, agent, { comment_id: c4.id, text: "Here it is" })).rejects.toThrow(YOUTUBE_COMMENTS_PERSON_ONLY);
      await expect(hideComment(inbox, agent, { comment_id: c4.id })).rejects.toThrow(YOUTUBE_COMMENTS_PERSON_ONLY);
      await expect(deleteComment(inbox, agent, { comment_id: c4.id })).rejects.toThrow(YOUTUBE_COMMENTS_PERSON_ONLY);
      expect(await sql(`SELECT 1 FROM public.inbox_outbox WHERE connected_account_id = $1`, [account.id])).toEqual([]);

      // The person replies from the Inbox: that one reply is sent, as the channel.
      const { queued } = await replyToComment(inbox, caller, { comment_id: c4.id, text: "Here it is" });
      expect(queued).toMatchObject({ kind: "comment_reply", status: "queued" });
      await sendYouTube(deps, { id: account.id, display_name: "YouTube channel" }, { kind: "comment_reply", comment_id: c4.id, text: "Here it is", sent_by: "person" });
      expect(sent.filter((s) => s.method === "POST" && s.url.pathname.endsWith("/comments")).map((s) => s.body)).toEqual([{ snippet: { parentId: "c4", textOriginal: "Here it is" } }]);
      const after = await comments();
      expect(after.find((c) => c.platform_comment_id === "c4")).toMatchObject({ replied: true });
      expect(after.find((c) => c.from_account)).toMatchObject({ parent_comment_id: "c4" });

      // Hiding from the Inbox holds the comment for review on YouTube.
      await sendYouTube(deps, { id: account.id, display_name: "YouTube channel" }, { kind: "hide_comment", comment_id: after.find((c) => c.platform_comment_id === "c1")!.id, text: null });
      expect(sent.at(-1)!.url.searchParams.get("moderationStatus")).toBe("heldForReview");
      expect((await comments()).find((c) => c.platform_comment_id === "c1")?.hidden).toBe(true);

      // The whole channel: its videos, each day's numbers, subscribers, and its real name.
      const read: AccountRead = {
        posts: [{ platformPostId: "vid-1_a", publishedAt: at(86_400), caption: "Launch day", permalink: "https://www.youtube.com/watch?v=vid-1_a", format: "video", views: 900, likes: 40, comments: 5, shares: 12 }],
        insightDays: [
          { day: at(2 * 86_400).slice(0, 10), views: 300, interactions: 27, watchMinutes: 410, subscribersGained: 6, subscribersLost: 1 },
          { day: at(3 * 86_400).slice(0, 10), views: 250, watchMinutes: 380 },
        ],
        audience: { age: [{ label: "25-34", value: 55.5 }], traffic: [{ label: "Shorts feed", value: 600 }] },
        followers: 1520,
        profile: { handle: "akibuilds", displayName: "Aki Builds" },
      };
      const sweep = () => runAccountSweep({ sql, setting: () => "", platforms: ["youtube"], readers: { youtube: async () => read }, token: async () => "tok", onlyWorkspace: ws });
      expect(await sweep()).toBe(1);
      expect(await sql(`SELECT handle, display_name FROM public.connected_accounts WHERE id = $1`, [account.id])).toEqual([{ handle: "akibuilds", display_name: "Aki Builds" }]);
      // The days are saved over themselves when YouTube corrects them.
      read.insightDays![0].views = 320;
      await sql(`UPDATE public.account_stats_syncs SET next_sync_at = now() WHERE connected_account_id = $1`, [account.id]);
      expect(await sweep()).toBe(1);
      const dashboard = await analyticsDashboard(sql, caller, ["youtube"], { workspace_id: ws, period: "last_30_days" });
      const channel = dashboard.accounts.find((a) => a.id === account.id)!;
      expect(channel).toMatchObject({ name: "Aki Builds", followers: 1520, posts: 1, outside_posts: 1 });
      expect(channel.insights).toMatchObject({ days: 2, views: 570, interactions: 27, watch_minutes: 790, subscribers_gained: 6, subscribers_lost: 1 });
      expect(channel.audience).toEqual(read.audience);
      // The video can be changed from Analytics: the channel allowed managing it.
      expect(dashboard.posts[0]).toMatchObject({ outside: true, youtube_video_id: "vid-1_a", stats: { views: 900, likes: 40, comments: 5, shares: 12 } });

      // Against the 30 days before: one read saw all the channel's posts, so they are known
      // that far back and the channel is compared.
      await sql(
        `INSERT INTO public.account_posts (connected_account_id, workspace_id, platform, platform_post_id, published_at, format, views, likes)
         VALUES ($1, $2, 'youtube', 'vid-0_old', now() - interval '40 days', 'video', 500, 10)`,
        [account.id, ws],
      );
      const compared = await analyticsDashboard(sql, caller, ["youtube"], { workspace_id: ws, period: "last_30_days" });
      expect(compared.summary.posts).toBe(1);
      expect(compared.comparison).toMatchObject({ accounts: 1, left_out: [], current: { posts: 1, views: 900 }, previous: { posts: 1, views: 500, engagements: 10 } });
      // Over 90 days that would take 180 days of history, which no read reaches yet.
      expect((await analyticsDashboard(sql, caller, ["youtube"], { workspace_id: ws, period: "last_90_days" })).comparison).toBeNull();
      expect((await analyticsDashboard(sql, caller, ["youtube"], { workspace_id: ws, period: "last_15_days" })).days).toBe(15);
      await sql(`DELETE FROM public.account_posts WHERE connected_account_id = $1 AND platform_post_id = 'vid-0_old'`, [account.id]);

      // Nothing is removed while it is fresh; a disconnected channel's comments and numbers go at once.
      expect(await purgeYouTubeStats(sql)).toBe(0);
      expect(await purgeYouTubeComments(sql)).toBe(0);
      await sql(`SELECT public.disconnect_account($1, 'Disconnected by a workspace member.')`, [account.id]);
      expect(await purgeYouTubeStats(sql)).toBe(4); // the video, two days and the audience
      expect(await purgeYouTubeComments(sql)).toBeGreaterThanOrEqual(4);
      expect(await comments()).toEqual([]);
    } finally {
      await sql(`DELETE FROM public.connected_accounts WHERE id = $1`, [account.id]);
    }
  }, 60_000);

  // Posts Post Social published stay out of the account's own posts (worker/src/analytics/account.ts,
  // migration 20261213170000_facebook-posts-saved-twice.sql). A Facebook video or Reel is known
  // by its video's id, which is what publishing keeps, not by the post's id the Page lists.
  it("a Facebook Reel posted through Post Social isn't saved again as one of the Page's own posts", async () => {
    const ws = people.ada.workspaceId;
    const digits = suffix.replace(/\D/g, "");
    const [ourReel, ourVideo, theirReel] = [`9001${digits}`, `9002${digits}`, `9003${digits}`];
    const [page] = await sql<{ id: string }>(
      `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities) VALUES ($1, 'facebook', $2, 'Maker Page', 'Maker Page', '{}') RETURNING id`,
      [ws, `page-twice-${suffix}`],
    );
    try {
      // Two posts went out through Post Social: a Reel and a video, each kept by its video's id.
      for (const kept of [ourReel, ourVideo]) {
        const [post] = await sql<{ id: string }>(`INSERT INTO public.posts (workspace_id, entry_point, caption, effective_approval_policy, status) VALUES ($1, 'ui', 'Ours', 'autonomous', 'draft') RETURNING id`, [ws]);
        await sql(`INSERT INTO public.destinations (workspace_id, post_id, connected_account_id, platform, effective_approval_policy, platform_request_id) VALUES ($1, $2, $3, 'facebook', 'autonomous', $4)`, [ws, post.id, page.id, kept]);
      }
      const saved = () => sql<{ platform_post_id: string }>(`SELECT platform_post_id FROM public.account_posts WHERE connected_account_id = $1 ORDER BY platform_post_id`, [page.id]);
      const copy = (postId: string, link: string) =>
        sql(`INSERT INTO public.account_posts (connected_account_id, workspace_id, platform, platform_post_id, published_at, permalink, format, views) VALUES ($1, $2, 'facebook', $3, now() - interval '2 days', $4, 'video', 10)`, [page.id, ws, postId, link]);

      // Copies saved by earlier reads, as prod had them, are removed by the migration's statement: ours go, the Page's own stays.
      await copy("pg_10", `https://www.facebook.com/reel/${ourReel}/`);
      await copy("pg_11", `https://www.facebook.com/maker/videos/${ourVideo}/`);
      await copy("pg_12", `https://www.facebook.com/reel/${theirReel}/`);
      await sql(readFileSync(new URL("../../migrations/20261213170000_facebook-posts-saved-twice.sql", import.meta.url), "utf8"), []);
      expect(await saved()).toEqual([{ platform_post_id: "pg_12" }]);

      // A read of the Page: the two that are ours are left out (and a copy is cleared), the rest are saved.
      await copy("pg_10", `https://www.facebook.com/reel/${ourReel}/`);
      const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
      const read: AccountRead = {
        posts: [
          { platformPostId: "pg_10", mediaId: ourReel, publishedAt: at(2), caption: "Ours", permalink: `https://www.facebook.com/reel/${ourReel}/`, format: "video", views: 300, watchMinutes: 9.3, avgViewSeconds: 2.2 },
          { platformPostId: "pg_11", mediaId: ourVideo, publishedAt: at(3), caption: "Ours too", permalink: `https://www.facebook.com/maker/videos/${ourVideo}/`, format: "video", views: 80 },
          { platformPostId: "pg_12", mediaId: theirReel, publishedAt: at(4), caption: "Made on Facebook", permalink: `https://www.facebook.com/reel/${theirReel}/`, format: "video", views: 120, watchMinutes: 4.1, avgViewSeconds: 3 },
          { platformPostId: "pg_13", publishedAt: at(5), caption: "A text post", permalink: null, format: "text" },
        ],
        insights: null,
        audience: null,
        followers: null,
      };
      expect(await runAccountSweep({ sql, setting: () => "", platforms: ["facebook"], readers: { facebook: async () => read }, token: async () => "tok", onlyWorkspace: ws })).toBe(1);
      expect(await saved()).toEqual([{ platform_post_id: "pg_12" }, { platform_post_id: "pg_13" }]);
      expect(await sql(`SELECT views::int AS views, watch_minutes::float8 AS watch_minutes FROM public.account_posts WHERE connected_account_id = $1 AND platform_post_id = 'pg_12'`, [page.id])).toEqual([{ views: 120, watch_minutes: 4.1 }]);
    } finally {
      // An account with posts can't be deleted on its own: its posts go first.
      await sql(`DELETE FROM public.posts WHERE workspace_id = $1 AND id IN (SELECT post_id FROM public.destinations WHERE connected_account_id = $2)`, [ws, page.id]);
      await sql(`DELETE FROM public.connected_accounts WHERE id = $1`, [page.id]);
    }
  }, 60_000);

  // A public lookup's false 0 (PEN-130, migration 20261222190000_false-zero-followers.sql).
  it("the false-zero migration removes only a 0 with followers on both sides of it", async () => {
    const ws = people.ada.workspaceId;
    const [account] = await sql<{ id: string }>(
      `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities) VALUES ($1, 'tiktok', $2, 'maker', 'Maker', '{}') RETURNING id`,
      [ws, `zero-${suffix}`],
    );
    try {
      // New at 0, then counted; one false 0; then a real fall to 0 that stays, and an official 0.
      const days: Array<[string, number, string]> = [
        ["2026-11-01", 0, "public"], ["2026-11-02", 0, "public"], ["2026-11-03", 11, "public"],
        ["2026-12-10", 63, "public"], ["2026-12-11", 0, "public"], ["2026-12-12", 63, "public"],
        ["2026-12-13", 0, "official"], ["2026-12-14", 63, "public"], ["2026-12-15", 0, "public"], ["2026-12-16", 0, "public"],
      ];
      for (const [day, followers, source] of days) await sql(`INSERT INTO public.account_follower_days (connected_account_id, workspace_id, day, followers, source) VALUES ($1, $2, $3, $4, $5)`, [account.id, ws, day, followers, source]);
      await sql(readFileSync(new URL("../../migrations/20261222190000_false-zero-followers.sql", import.meta.url), "utf8"), []);
      const left = await sql<{ day: string }>(`SELECT to_char(day, 'YYYY-MM-DD') AS day FROM public.account_follower_days WHERE connected_account_id = $1 ORDER BY day`, [account.id]);
      expect(left.map((r) => r.day)).toEqual(days.map(([day]) => day).filter((day) => day !== "2026-12-11"));
    } finally {
      await sql(`DELETE FROM public.connected_accounts WHERE id = $1`, [account.id]);
    }
  }, 60_000);

  // An X account's own posts (PEN-36): only for workspaces that pay, counting every post X
  // charged for against the account's monthly limit, and never saving one of ours twice.
  it("an X account's posts made elsewhere are imported for a paying workspace, within its monthly reads", async () => {
    const ws = people.ada.workspaceId;
    const caller: Caller = { userId: people.ada.id, displayName: `ada ${suffix}`, entryPoint: "ui" };
    const digits = suffix.replace(/\D/g, "").slice(0, 6);
    const [ours, theirs, older, deleted] = [`1900${digits}5`, `1900${digits}9`, `1900${digits}3`, `1900${digits}1`];
    const [{ plan_id: planBefore }] = await sql<{ plan_id: string }>(`SELECT plan_id FROM public.workspace_plans WHERE workspace_id = $1`, [ws]);
    const [account] = await sql<{ id: string }>(
      `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities) VALUES ($1, 'x', $2, 'makerx', 'Maker', '{}') RETURNING id`,
      [ws, `x-import-${suffix}`],
    );
    try {
      const seen: ReadContext[] = [];
      const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
      const post = (id: string, daysAgo: number, likes: number) => ({ platformPostId: id, publishedAt: at(daysAgo), caption: `Post ${id}`, permalink: `https://x.com/i/web/status/${id}`, format: "text" as const, views: 100, likes });
      let read: AccountRead = { posts: [post(ours, 1, 5), post(theirs, 2, 7), post(older, 3, 2), post(deleted, 4, 1)], reads: 4, gone: [] };
      const sweep = () => runAccountSweep({ sql, setting: () => "", platforms: ["x"], readers: { x: async (c) => (seen.push(c), read) }, token: async () => "tok", onlyWorkspace: ws });
      const row = () => sql<{ reads_used: number; month: string; synced: boolean; error: string | null }>(
        `SELECT reads_used, to_char(reads_month, 'YYYY-MM-DD') AS month, last_synced_at IS NOT NULL AS synced, last_error AS error FROM public.account_stats_syncs WHERE connected_account_id = $1`, [account.id]);
      const saved = () => sql<{ platform_post_id: string; likes: number }>(`SELECT platform_post_id, likes::int AS likes FROM public.account_posts WHERE connected_account_id = $1 ORDER BY platform_post_id`, [account.id]);

      // A free workspace: X is not read, and the page says only posts made here are counted.
      await sql(`UPDATE public.workspace_plans SET plan_id = 'free' WHERE workspace_id = $1`, [ws]);
      expect(await sweep()).toBe(0);
      expect(await row()).toEqual([]);
      const free = await analyticsDashboard(sql, caller, ["x"], { workspace_id: ws, period: "last_30_days" });
      expect(free.accounts.find((a) => a.id === account.id)).toMatchObject({ only_made_here: true });

      // A workspace that isn't billed (or pays): one of the posts went out through Post Social.
      await sql(`UPDATE public.workspace_plans SET plan_id = 'tester' WHERE workspace_id = $1`, [ws]);
      const [made] = await sql<{ id: string }>(`INSERT INTO public.posts (workspace_id, entry_point, caption, effective_approval_policy, status) VALUES ($1, 'ui', 'Ours', 'autonomous', 'draft') RETURNING id`, [ws]);
      await sql(`INSERT INTO public.destinations (workspace_id, post_id, connected_account_id, platform, effective_approval_policy, platform_request_id) VALUES ($1, $2, $3, 'x', 'autonomous', $4)`, [ws, made.id, account.id, ours]);
      expect(await sweep()).toBe(1);
      expect(seen[0]).toMatchObject({ firstRead: true, newestId: ours, known: [], budget: 400 });
      expect((await saved()).map((p) => p.platform_post_id)).toEqual([deleted, older, theirs]);
      const month = `${new Date().toISOString().slice(0, 7)}-01`;
      expect(await row()).toEqual([{ reads_used: 4, month, synced: true, error: null }]);
      const paid = await analyticsDashboard(sql, caller, ["x"], { workspace_id: ws, period: "last_30_days" });
      expect(paid.accounts.find((a) => a.id === account.id)).toMatchObject({ only_made_here: false, posts: 3, outside_posts: 3 });

      // The next day: only newer posts are asked for, a stored post is refreshed, and one X no longer has is removed.
      await sql(`UPDATE public.account_stats_syncs SET next_sync_at = now() WHERE connected_account_id = $1`, [account.id]);
      read = { posts: [post(theirs, 2, 9)], reads: 1, gone: [deleted] };
      expect(await sweep()).toBe(1);
      expect(seen[1]).toMatchObject({ firstRead: false, newestId: theirs, budget: 396 });
      expect(seen[1].known!.map((k) => k.id).sort()).toEqual([deleted, older, theirs]);
      expect(await saved()).toEqual([{ platform_post_id: older, likes: 2 }, { platform_post_id: theirs, likes: 9 }]);
      expect((await row())[0]).toMatchObject({ reads_used: 5, month });

      // The limit is used up: nothing is read until next month, and the account stops counting as freshly read.
      await sql(`UPDATE public.account_stats_syncs SET next_sync_at = now(), reads_used = 400, last_synced_at = now() - interval '5 days' WHERE connected_account_id = $1`, [account.id]);
      expect(await sweep()).toBe(1);
      expect(seen).toHaveLength(2);
      const [waiting] = await sql<{ error: string; next_month: boolean }>(
        `SELECT last_error AS error, next_sync_at = date_trunc('month', now() AT TIME ZONE 'UTC') + interval '1 month' AS next_month FROM public.account_stats_syncs WHERE connected_account_id = $1`, [account.id]);
      expect(waiting.error).toMatch(/limit of X post reads is used up/);
      expect(waiting.next_month).toBe(true);
      // A new month starts from zero.
      await sql(`UPDATE public.account_stats_syncs SET next_sync_at = now(), reads_month = reads_month - interval '1 month' WHERE connected_account_id = $1`, [account.id]);
      read = { posts: [], reads: 0 };
      expect(await sweep()).toBe(1);
      expect(seen[2]).toMatchObject({ budget: 400 });
    } finally {
      await sql(`UPDATE public.workspace_plans SET plan_id = $2 WHERE workspace_id = $1`, [ws, planBefore]);
      await sql(`DELETE FROM public.posts WHERE workspace_id = $1 AND id IN (SELECT post_id FROM public.destinations WHERE connected_account_id = $2)`, [ws, account.id]);
      await sql(`DELETE FROM public.connected_accounts WHERE id = $1`, [account.id]);
    }
  }, 60_000);

  // Steps after an automation's first DM (migration 20261212120000_automation-flow.sql,
  // worker/src/inbox/flow.ts), through the same stored webhook events the worker handles.
  it("an automation with steps: the tap, the follow check, the email question and the reward", async () => {
    const ws = people.ada.workspaceId;
    const caller: Caller = { userId: people.ada.id, displayName: `ada ${suffix}`, entryPoint: "ui" };
    const digits = suffix.replace(/\D/g, "");
    const igId = `1785${digits}`;
    const fan = `fan${digits}`;
    const connect = async (platform: string, externalId: string) =>
      (await sql<{ id: string }>(
        `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities) VALUES ($1, $2, $3, 'maker', 'Maker', '{}') RETURNING id`,
        [ws, platform, externalId],
      ))[0];
    const account = await connect("instagram", `ig-flow-${suffix}`);
    const page = await connect("facebook", `page-flow-${suffix}`);
    await sql(`INSERT INTO public.inbox_accounts (connected_account_id, workspace_id, webhook_id, subscribed_at, subscribed_fields) VALUES ($1, $2, $3, now(), '{comments,messages,messaging_postbacks}')`, [account.id, ws, igId]);
    try {
      const inbox = { sql, inbox: { all: true, workspaces: [] } };
      // Only Instagram says whether someone follows; a Page can still collect emails.
      await expect(createAutomation(inbox, caller, { workspace_id: ws, account_id: page.id, name: "Page", dm_message: "Hi", require_follow: true })).rejects.toThrow(/Instagram accounts only/);
      expect((await createAutomation(inbox, caller, { workspace_id: ws, account_id: page.id, name: "Page", dm_message: "Hi", collect_email: true })).automation).toMatchObject({ collect_email: true, require_follow: false });
      await expect(createAutomation(inbox, caller, { workspace_id: ws, account_id: account.id, name: "Bad", dm_message: "Hi", collect_email: "yes" })).rejects.toThrow(/true or false/);

      const { automation } = await createAutomation(inbox, caller, {
        workspace_id: ws, account_id: account.id, name: "Guide", keywords: ["guide"], dm_message: "Hi {username}", dm_buttons: [{ label: "Get it", url: "https://example.com/g" }],
        require_follow: true, collect_email: true, reward_message: "Here it is {username}",
      });
      expect(automation).toMatchObject({ require_follow: true, collect_email: true, opening_button: null, follow_message: null, reward_message: "Here it is {username}" });
      // Changing one thing keeps the rest; an empty value goes back to the default words.
      const { automation: edited } = await updateAutomation(inbox, caller, { automation_id: automation.id, opening_button: "Yes please", reward_message: "" });
      expect(edited).toMatchObject({ require_follow: true, collect_email: true, opening_button: "Yes please", reward_message: null, dm_message: "Hi {username}" });

      const following = [false, true];
      const sent: Array<{ recipient: Record<string, string>; message: any }> = []; // eslint-disable-line @typescript-eslint/no-explicit-any
      const http = (async (url: string, init: RequestInit = {}) => {
        if (String(url).includes("is_user_follow_business")) return new Response(JSON.stringify({ is_user_follow_business: following.shift() ?? true }));
        if (String(url).endsWith("/me/messages")) sent.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ message_id: `mid-${suffix}-${sent.length}`, id: "r1" }));
      }) as typeof fetch;
      const deps = { sql, http, setting: () => "", token: async () => "tok", linkBase: "https://www.postsocial.xyz" };
      const run = async () =>
        (await sql<{ id: string; stage: string; dm_user_id: string | null; followed: boolean; emailed: boolean; completed: boolean }>(
          `SELECT id, stage, dm_user_id, followed_at IS NOT NULL AS followed, email_at IS NOT NULL AS emailed, completed_at IS NOT NULL AS completed FROM public.automation_runs WHERE automation_id = $1`,
          [automation.id],
        ))[0];
      const deliver = async (event: Record<string, unknown>) => {
        await storeEvents(sql, [{ platform: "instagram", entryId: igId, field: "messages", payload: { recipient: { id: igId }, timestamp: Date.now(), ...event } }]);
        await runInboxSweep(deps);
      };

      // The comment: the first DM goes with one button to tap, and no links yet.
      expect(await answerComment(deps, igId, { id: `c-${suffix}`, text: "GUIDE please", from: { id: fan, username: "jay" }, media: { id: "p1" } })).toBe("sent");
      const opened = await run();
      expect(opened).toMatchObject({ stage: "opened", dm_user_id: null });
      expect(sent[0].recipient).toEqual({ comment_id: `c-${suffix}` });
      expect(sent[0].message.attachment.payload).toEqual({ template_type: "button", text: "Hi @jay", buttons: [{ type: "postback", title: "Yes please", payload: `flow:${opened.id}` }] });

      // First tap: not following yet. Second tap: following, so the email question goes.
      const tap = (n: number) => ({ sender: { id: fan }, postback: { mid: `pb${n}-${suffix}`, title: "Yes please", payload: `flow:${opened.id}` } });
      await deliver(tap(1));
      expect(await run()).toMatchObject({ stage: "follow", dm_user_id: fan, followed: false });
      expect(sent[1].recipient).toEqual({ id: fan });
      expect(sent[1].message.attachment.payload.buttons[0]).toMatchObject({ type: "postback", title: "I'm following" });
      await deliver(tap(2));
      expect(await run()).toMatchObject({ stage: "email", followed: true, emailed: false });
      expect(sent[2].message.text).toContain("What's the best email for you?");
      // Meta delivering that tap again changes nothing.
      await deliver(tap(2));
      expect(sent).toHaveLength(3);

      // Their reply holds the address: saved on the contact, and the reward goes with the tracked link.
      await deliver({ sender: { id: fan }, message: { mid: `in1-${suffix}`, text: "sure: Jay@Example.com" } });
      expect(await run()).toMatchObject({ stage: "done", emailed: true, completed: true });
      expect(sent[3].message.attachment.payload.text).toBe("Here you go.");
      expect(sent[3].message.attachment.payload.buttons[0]).toMatchObject({ type: "web_url", title: "Get it" });
      expect(await sql(`SELECT email FROM public.contacts WHERE connected_account_id = $1 AND platform_user_id = $2`, [account.id, fan])).toEqual([{ email: "jay@example.com" }]);
      expect(await sql(`SELECT url FROM public.tracked_links WHERE run_id = $1`, [opened.id])).toEqual([{ url: "https://example.com/g" }]);
      // A later message starts nothing.
      await deliver({ sender: { id: fan }, message: { mid: `in2-${suffix}`, text: "thank you!" } });
      expect(sent).toHaveLength(4);

      // The collected emails as a file. A name a spreadsheet would run as a formula is made plain text.
      await sql(`UPDATE public.contacts SET name = '=HYPERLINK("https://evil.example","x")', tags = '{vip}' WHERE connected_account_id = $1 AND platform_user_id = $2`, [account.id, fan]);
      await sql(`INSERT INTO public.contacts (workspace_id, connected_account_id, platform, platform_user_id, username) VALUES ($1, $2, 'instagram', $3, 'no_email')`, [ws, account.id, `${fan}-other`]);
      const file = await exportContactEmails(inbox, caller, { workspace_id: ws, account_id: account.id });
      expect(file).toMatchObject({ count: 1, truncated: false });
      const [header, row, end] = file.csv.split("\r\n");
      expect(header).toBe("email,handle,name,platform,account,tags,first_seen");
      expect(row).toMatch(/^jay@example\.com,jay,"'=HYPERLINK\(""https:\/\/evil\.example"",""x""\)",instagram,maker,vip,\d{4}-\d{2}-\d{2}$/);
      expect(end).toBe("");
      // Only this automation's emails, only a tag's, and nothing of another workspace's.
      expect((await exportContactEmails(inbox, caller, { workspace_id: ws, automation_id: automation.id })).count).toBe(1);
      expect((await exportContactEmails(inbox, caller, { workspace_id: ws, automation_id: people.ada.id })).count).toBe(0);
      expect((await exportContactEmails(inbox, caller, { workspace_id: ws, account_id: account.id, tag: "nobody" })).csv).toBe("email,handle,name,platform,account,tags,first_seen\r\n");
      await expect(exportContactEmails(inbox, { userId: people.ben.id, displayName: "ben", entryPoint: "ui" }, { workspace_id: ws })).rejects.toThrow(/not found/);

      // The numbers and the activity row the page and the agent read.
      const shown = await getAutomation(inbox, caller, { automation_id: automation.id });
      expect(shown.automation).toMatchObject({ triggered: 1, sent: 1, tapped: 1, followed: 1, emails: 1, completed: 1 });
      expect(shown.activity[0]).toMatchObject({ stage: "done", email: "jay@example.com", status: "sent" });
      // The whole exchange is in their conversation: the first DM, three taps or replies in, three steps out, and the thanks.
      const thread = await sql<{ direction: string; sent_by: string }>(
        `SELECT m.direction, m.sent_by FROM public.messages m JOIN public.conversations cv ON cv.id = m.conversation_id WHERE cv.connected_account_id = $1 ORDER BY m.created_at`,
        [account.id],
      );
      expect(thread.filter((m) => m.sent_by === "automation")).toHaveLength(4);
      expect(thread.filter((m) => m.direction === "in")).toHaveLength(4);

      // An account subscribed before button taps were asked for is subscribed again.
      await sql(`UPDATE public.inbox_accounts SET subscribed_fields = '{comments,messages}' WHERE connected_account_id = $1`, [account.id]);
      const calls: string[] = [];
      const graph = (async (url: string) => (calls.push(String(url)), new Response(JSON.stringify(String(url).includes("me?fields=user_id") ? { user_id: igId } : { success: true })))) as typeof fetch;
      await subscribeAccounts({ ...deps, http: graph });
      expect(calls.some((url) => url.endsWith("subscribed_fields=comments,messages,messaging_postbacks"))).toBe(true);
      expect(await sql(`SELECT subscribed_fields FROM public.inbox_accounts WHERE connected_account_id = $1`, [account.id])).toEqual([{ subscribed_fields: ["comments", "messages", "messaging_postbacks"] }]);
      calls.length = 0;
      await subscribeAccounts({ ...deps, http: graph });
      expect(calls.filter((url) => url.includes("subscribed_apps"))).toEqual([]);
    } finally {
      await sql(`DELETE FROM public.connected_accounts WHERE id = ANY($1::uuid[])`, [[account.id, page.id]]);
      await sql(`DELETE FROM public.automation_people WHERE workspace_id = $1 AND person_id = $2`, [ws, fan]);
    }
  }, 60_000);

  // Automations that start from a message (migration 20261213160000_automation-triggers.sql,
  // worker/src/inbox/runner.ts answerMessage): a DM with a keyword, a story reply and a story
  // mention, through the same stored webhook events the worker handles.
  it("an automation can start from a DM with a keyword, a story reply or a story mention", async () => {
    const ws = people.ada.workspaceId;
    const caller: Caller = { userId: people.ada.id, displayName: `ada ${suffix}`, entryPoint: "ui" };
    const digits = suffix.replace(/\D/g, "");
    const igId = `1786${digits}`;
    const fan = `dmfan${digits}`;
    const other = `dmother${digits}`;
    const connect = async (platform: string, externalId: string) =>
      (await sql<{ id: string }>(
        `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities) VALUES ($1, $2, $3, 'maker', 'Maker', '{}') RETURNING id`,
        [ws, platform, externalId],
      ))[0];
    const account = await connect("instagram", `ig-trigger-${suffix}`);
    const page = await connect("facebook", `page-trigger-${suffix}`);
    await sql(`INSERT INTO public.inbox_accounts (connected_account_id, workspace_id, webhook_id, subscribed_at, subscribed_fields) VALUES ($1, $2, $3, now(), '{comments,messages,messaging_postbacks}')`, [account.id, ws, igId]);
    try {
      const inbox = { sql, inbox: { all: true, workspaces: [] } };
      const make = (input: Record<string, unknown>) => createAutomation(inbox, caller, { workspace_id: ws, account_id: account.id, dm_message: "Hi", ...input });
      // What may be saved: a DM needs a keyword, stories are Instagram's, and neither has a post or a public reply.
      await expect(make({ name: "No word", trigger: "dm" })).rejects.toThrow(/at least one keyword/);
      await expect(make({ name: "Post", trigger: "dm", keywords: ["link"], platform_post_id: "179_1" })).rejects.toThrow(/isn't tied to a post/);
      await expect(make({ name: "Page story", trigger: "story_reply", account_id: page.id })).rejects.toThrow(/Instagram only/);
      await expect(make({ name: "Unknown", trigger: "reel_view" })).rejects.toThrow(/trigger must be one of/);
      expect((await make({ name: "Page DM", trigger: "dm", keywords: ["link"], account_id: page.id })).automation).toMatchObject({ trigger: "dm" });

      const { automation: dm } = await make({ name: "Link", trigger: "dm", keywords: ["link"], dm_message: "Here you go {username}", dm_buttons: [{ label: "Get it", url: "https://example.com/g" }] });
      expect(dm).toMatchObject({ trigger: "dm", platform_post_id: null, comment_reply: null, keywords: ["link"] });
      const { automation: mention } = await make({ name: "Mention", trigger: "story_mention", dm_message: "Thanks for the mention!" });
      expect(mention).toMatchObject({ trigger: "story_mention", keywords: [] });
      // A comment automation with the same keyword (what every automation was before) never answers a DM.
      const { automation: comments } = await make({ name: "Comments", keywords: ["link"], dm_message: "From a comment" });
      expect(comments).toMatchObject({ trigger: "comment" });
      await expect(sql(`UPDATE public.comment_automations SET trigger = 'reel_view' WHERE id = $1`, [dm.id])).rejects.toThrow();

      const sent: Array<{ recipient: Record<string, string>; message: any }> = []; // eslint-disable-line @typescript-eslint/no-explicit-any
      const http = (async (url: string, init: RequestInit = {}) => {
        // A person's handle is read from Instagram the first time they message.
        if (String(url).includes("?fields=name,username")) return new Response(JSON.stringify({ username: String(url).includes(other) ? "sam" : "jay" }));
        if (String(url).endsWith("/me/messages")) sent.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ message_id: `out-${suffix}-${sent.length}`, id: "r1" }));
      }) as typeof fetch;
      const deps = { sql, http, setting: () => "", token: async () => "tok", linkBase: "https://www.postsocial.xyz" };
      const deliver = async (event: Record<string, unknown>) => {
        await storeEvents(sql, [{ platform: "instagram", entryId: igId, field: "messages", payload: { recipient: { id: igId }, timestamp: Date.now(), ...event } }]);
        await runInboxSweep(deps);
      };
      const runs = (automationId: string) =>
        sql<{ platform_comment_id: string; platform_post_id: string | null; commenter_id: string; commenter_username: string | null; comment_text: string; status: string; reason: string | null; reply_status: string | null }>(
          `SELECT platform_comment_id, platform_post_id, commenter_id, commenter_username, comment_text, status, reason, reply_status FROM public.automation_runs WHERE automation_id = $1 ORDER BY created_at`,
          [automationId],
        );

      // A DM without the keyword starts nothing; one with it gets the DM, in the same chat.
      await deliver({ sender: { id: fan }, message: { mid: `dm0-${suffix}`, text: "hey, love your work" } });
      expect(sent).toHaveLength(0);
      await deliver({ sender: { id: fan }, message: { mid: `dm1-${suffix}`, text: "can I get the LINK?" } });
      expect(sent).toHaveLength(1);
      expect(sent[0].recipient).toEqual({ id: fan });
      expect(sent[0].message.attachment.payload.text).toBe("Here you go @jay");
      expect(sent[0].message.attachment.payload.buttons[0]).toMatchObject({ type: "web_url", title: "Get it" });
      expect(await runs(dm.id)).toEqual([
        { platform_comment_id: `dm1-${suffix}`, platform_post_id: null, commenter_id: fan, commenter_username: "jay", comment_text: "can I get the LINK?", status: "sent", reason: null, reply_status: "none" },
      ]);
      // Both sides are in their conversation: what they wrote, and the automation's DM.
      expect(
        await sql(
          `SELECT m.direction, m.sent_by FROM public.messages m JOIN public.conversations cv ON cv.id = m.conversation_id JOIN public.contacts ct ON ct.id = cv.contact_id
           WHERE ct.connected_account_id = $1 AND ct.platform_user_id = $2 ORDER BY m.created_at, m.direction`,
          [account.id, fan],
        ),
      ).toEqual([{ direction: "in", sent_by: "contact" }, { direction: "in", sent_by: "contact" }, { direction: "out", sent_by: "automation" }]);

      // Meta delivering that message again changes nothing, and asking again is answered once only.
      await deliver({ sender: { id: fan }, message: { mid: `dm1-${suffix}`, text: "can I get the LINK?" } });
      await deliver({ sender: { id: fan }, message: { mid: `dm2-${suffix}`, text: "link" } });
      expect(sent).toHaveLength(1);
      expect((await runs(dm.id)).map((r) => [r.platform_comment_id, r.status, r.reason])).toEqual([
        [`dm1-${suffix}`, "sent", null],
        [`dm2-${suffix}`, "skipped", "Already sent this person the DM"],
      ]);
      // Our own send echoed back, and a photo with no words, start nothing.
      await deliver({ sender: { id: igId }, recipient: { id: fan }, message: { mid: `echo-${suffix}`, text: "link", is_echo: true } });
      await deliver({ sender: { id: other }, message: { mid: `pic-${suffix}`, attachments: [{ type: "image", payload: { url: "https://cdn.example/p.jpg" } }] } });
      expect(sent).toHaveLength(1);

      // A mention in their story: no words, so every mention is answered.
      await deliver({ sender: { id: fan }, message: { mid: `sm1-${suffix}`, attachments: [{ type: "story_mention", payload: { url: "https://cdn.example/story" } }] } });
      expect(sent).toHaveLength(2);
      expect(sent[1]).toMatchObject({ recipient: { id: fan }, message: { text: "Thanks for the mention!" } });
      expect((await runs(mention.id)).map((r) => [r.platform_comment_id, r.comment_text, r.status])).toEqual([[`sm1-${suffix}`, "", "sent"]]);

      // Changed to start from a story reply: its keyword stays, and a reply to a story sets it off.
      const { automation: changed } = await updateAutomation(inbox, caller, { automation_id: dm.id, trigger: "story_reply" });
      expect(changed).toMatchObject({ trigger: "story_reply", keywords: ["link"] });
      await deliver({ sender: { id: other }, message: { mid: `dm3-${suffix}`, text: "link" } }); // a plain DM no longer does
      expect(sent).toHaveLength(2);
      await deliver({ sender: { id: other }, message: { mid: `sr1-${suffix}`, text: "link please!", reply_to: { story: { id: "story1", url: "https://cdn.example/story1" } } } });
      expect(sent).toHaveLength(3);
      expect(sent[2].recipient).toEqual({ id: other });
      expect(sent[2].message.attachment.payload.text).toBe("Here you go @sam");

      // The activity an agent or the web app reads, and the comment automation stayed out of all of it.
      const shown = await getAutomation(inbox, caller, { automation_id: dm.id });
      expect(shown.automation).toMatchObject({ trigger: "story_reply", triggered: 3, sent: 2, skipped: 1 });
      expect((shown.activity as Array<{ comment_text: string }>).map((r) => r.comment_text).sort()).toEqual(["can I get the LINK?", "link", "link please!"]);
      expect(await runs(comments.id)).toEqual([]);
    } finally {
      await sql(`DELETE FROM public.connected_accounts WHERE id = ANY($1::uuid[])`, [[account.id, page.id]]);
      await sql(`DELETE FROM public.automation_people WHERE workspace_id = $1 AND person_id = ANY($2::text[])`, [ws, [fan, other]]);
    }
  }, 60_000);

  // Integrations (migration 20261212130000_lead-integrations.sql, backend/lib/integrations,
  // worker/src/leads): an email an automation collects reaches beehiiv and a webhook.
  it("integrations: beehiiv and a webhook receive the emails an automation collects", async () => {
    const ws = people.ada.workspaceId;
    const caller: Caller = { userId: people.ada.id, displayName: `ada ${suffix}`, entryPoint: "ui" };
    const ben: Caller = { userId: people.ben.id, displayName: `ben ${suffix}`, entryPoint: "ui" };
    const digits = suffix.replace(/\D/g, "");
    const igId = `1786${digits}`;
    const fan = `lead${digits}`;
    const key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
    const setting = (name: string) => (name === "CREDENTIAL_ENCRYPTION_KEY" ? key : "");
    // beehiiv, as its API answers (developers.beehiiv.com): only "good-key" is accepted.
    const subscribed: Array<{ auth: string | null; body: Record<string, unknown> }> = [];
    const answers: number[] = [];
    // Mailchimp, as its API answers: one account in data center us6 with two audiences.
    const mailchimp: Array<{ call: string; auth: string | null; body: unknown }> = [];
    const mailchimpAnswers: number[] = [];
    const exchanges: URLSearchParams[] = [];
    const http = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input));
      const auth = new Headers(init.headers).get("authorization");
      if (url.hostname === "api.beehiiv.com") {
        if (auth !== "Bearer good-key") return new Response(JSON.stringify({ status: 401, errors: [{ message: "Invalid key" }] }), { status: 401 });
        if (url.pathname === "/v2/publications") return new Response(JSON.stringify({ data: [{ id: "pub_1", name: "Weekly Letter" }] }));
        if (url.pathname === "/v2/publications/pub_1") return new Response(JSON.stringify({ data: { id: "pub_1", name: "Weekly Letter" } }));
        if (url.pathname === "/v2/publications/pub_1/automations") {
          return new Response(JSON.stringify({ data: [{ id: "aut_gift", name: "Send the gift", status: "live", trigger_events: ["api"] }, { id: "aut_welcome", name: "Welcome", status: "live", trigger_events: ["signup"] }] }));
        }
        if (url.pathname === "/v2/publications/pub_1/subscriptions" && init.method === "POST") {
          const status = answers.shift() ?? 200;
          if (status === 200) subscribed.push({ auth, body: JSON.parse(String(init.body)) });
          return new Response(JSON.stringify(status === 200 ? { data: { id: "sub_1", status: "validating" } } : { status, errors: [{ message: `jay@example.com is not allowed` }] }), { status });
        }
        return new Response(JSON.stringify({ status: 404, errors: [{ message: "Not found" }] }), { status: 404 });
      }
      if (url.hostname === "login.mailchimp.com") {
        if (url.pathname === "/oauth2/token") {
          const sent = new URLSearchParams(String(init.body));
          exchanges.push(sent);
          return sent.get("code") === "good-code" ? new Response(JSON.stringify({ access_token: "mc-token", expires_in: 0, scope: null })) : new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
        }
        return auth === "OAuth mc-token" ? new Response(JSON.stringify({ dc: "us6", api_endpoint: "https://us6.api.mailchimp.com", accountname: "Maker Co" })) : new Response("{}", { status: 401 });
      }
      if (url.hostname === "us6.api.mailchimp.com") {
        mailchimp.push({ call: `${init.method ?? "GET"} ${url.pathname}${url.search}`, auth, body: init.body ? JSON.parse(String(init.body)) : null });
        if (auth !== "Bearer mc-token") return new Response(JSON.stringify({ title: "API Key Invalid", status: 401 }), { status: 401 });
        if (url.pathname === "/3.0/lists") {
          return new Response(JSON.stringify({ lists: [{ id: "aud1", name: "Newsletter", double_optin: false, stats: { member_count: 12 } }, { id: "aud2", name: "VIP", double_optin: true, stats: { member_count: 3 } }] }));
        }
        if (/^\/3\.0\/lists\/aud[12]$/.test(url.pathname)) return new Response(JSON.stringify({ double_optin: url.pathname.endsWith("aud2") }));
        if (url.pathname.endsWith("/tags")) return new Response(null, { status: 204 });
        if (init.method === "PUT") {
          const status = mailchimpAnswers.shift() ?? 200;
          return new Response(JSON.stringify(status === 200 ? { id: "m1", status: "pending" } : { title: "Member In Compliance State", status, detail: "jay@example.com is already a list member in compliance state" }), { status });
        }
        return new Response(JSON.stringify({ title: "Resource Not Found", status: 404 }), { status: 404 });
      }
      // Instagram.
      if (String(input).includes("is_user_follow_business")) return new Response(JSON.stringify({ is_user_follow_business: true }));
      return new Response(JSON.stringify({ message_id: `lead-${suffix}-${Math.random()}`, id: "r1" }));
    }) as typeof fetch;
    const posts: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    const post: SafePost = async (url, headers, body) => (posts.push({ url, headers, body }), { status: 200 });
    const deps = { sql, setting, http };
    const leads = { sql, setting, http, post };
    const [account] = await sql<{ id: string }>(
      `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities) VALUES ($1, 'instagram', $2, 'maker', 'Maker', '{}') RETURNING id`,
      [ws, `ig-lead-${suffix}`],
    );
    await sql(`INSERT INTO public.inbox_accounts (connected_account_id, workspace_id, webhook_id, subscribed_at, subscribed_fields) VALUES ($1, $2, $3, now(), '{comments,messages,messaging_postbacks}')`, [account.id, ws, igId]);
    try {
      // Connecting beehiiv: a wrong key is the person's to fix; the right one lists its publications.
      await expect(beehiivPublications(deps, caller, { workspace_id: ws, api_key: "bad-key" })).rejects.toThrow(/didn't accept that key/);
      expect((await beehiivPublications(deps, caller, { workspace_id: ws, api_key: "good-key" })).publications).toEqual([{ id: "pub_1", name: "Weekly Letter" }]);
      await expect(connectBeehiiv(deps, caller, { workspace_id: ws, api_key: "good-key", publication_id: "pub_1; DROP" })).rejects.toThrow(/Choose the beehiiv publication/);
      const { integration: bee } = await connectBeehiiv(deps, caller, { workspace_id: ws, api_key: "good-key", publication_id: "pub_1" });
      expect(bee).toMatchObject({ kind: "beehiiv", name: "beehiiv: Weekly Letter", is_active: true, config: { publication_id: "pub_1", publication_name: "Weekly Letter" } });
      // The key is sealed in the database and never comes back.
      const [stored] = await sql<{ encrypted_payload: string }>(`SELECT encrypted_payload FROM public.integrations WHERE id = $1`, [bee.id]);
      expect(stored.encrypted_payload).not.toContain("good-key");
      expect(JSON.stringify(bee)).not.toMatch(/good-key|encrypted_payload/);

      // A webhook: its secret is shown once; an inside address is refused.
      const hook = await createWebhook(deps, caller, { workspace_id: ws, url: "https://hooks.example.com/lead" });
      expect(hook.integration).toMatchObject({ kind: "webhook", name: "Webhook: hooks.example.com", config: { url: "https://hooks.example.com/lead" } });
      expect(hook.signing_secret).toMatch(/^whsec_/);
      await expect(createWebhook(deps, caller, { workspace_id: ws, url: "https://169.254.169.254/latest" })).rejects.toThrow(/isn't reachable from the internet/);
      const listed = await listIntegrations(deps, caller, { workspace_id: ws });
      expect(listed.integrations.map((i) => (i as { name: string }).name)).toEqual(["beehiiv: Weekly Letter", "Webhook: hooks.example.com"]);
      expect(JSON.stringify(listed)).not.toMatch(/good-key|whsec_|encrypted_payload/);
      expect((await beehiivAutomations(deps, caller, { integration_id: bee.id })).automations).toEqual([
        { id: "aut_gift", name: "Send the gift", status: "live", api_trigger: true },
        { id: "aut_welcome", name: "Welcome", status: "live", api_trigger: false },
      ]);
      // Another workspace's person can't see or touch them.
      await expect(deleteIntegration(deps, ben, { integration_id: bee.id })).rejects.toThrow(/not found/);
      await expect(beehiivAutomations(deps, ben, { integration_id: bee.id })).rejects.toThrow(/not found/);

      // An automation names where its collected emails go.
      const inbox = { sql, inbox: { all: true, workspaces: [] } };
      const fields = { workspace_id: ws, account_id: account.id, name: "Guide", keywords: ["guide"], dm_message: "Hi" };
      await expect(createAutomation(inbox, caller, { ...fields, lead_destinations: [{ integration_id: bee.id }] })).rejects.toThrow(/turn on collect_email/);
      await expect(createAutomation(inbox, caller, { ...fields, collect_email: true, lead_destinations: [{ integration_id: hook.integration.id, beehiiv_automation_ids: ["aut_gift"] }] })).rejects.toThrow(/only applies to a beehiiv/);
      await expect(createAutomation(inbox, caller, { ...fields, collect_email: true, lead_destinations: [{ integration_id: people.ada.id }] })).rejects.toThrow(/not found in this workspace/);
      const { automation } = await createAutomation(inbox, caller, {
        ...fields, collect_email: true, lead_destinations: [{ integration_id: bee.id, beehiiv_automation_ids: ["aut_gift"] }, { integration_id: hook.integration.id }],
      });
      expect((automation as unknown as { lead_destinations: unknown[] }).lead_destinations).toEqual([
        { integration_id: bee.id, kind: "beehiiv", name: "beehiiv: Weekly Letter", is_active: true, beehiiv_automation_ids: ["aut_gift"], mailchimp_tags: [] },
        { integration_id: hook.integration.id, kind: "webhook", name: "Webhook: hooks.example.com", is_active: true, beehiiv_automation_ids: [], mailchimp_tags: [] },
      ]);
      // An edit that doesn't mention them leaves them as they are.
      const { automation: renamed } = await updateAutomation(inbox, caller, { automation_id: automation.id, name: "Free guide" });
      expect((renamed as unknown as { lead_destinations: unknown[] }).lead_destinations).toHaveLength(2);

      // Someone comments, taps and gives their email: a lead is queued for each integration, once.
      const flow = { sql, http, setting: () => "", token: async () => "tok", linkBase: "https://www.postsocial.xyz" };
      const deliver = async (event: Record<string, unknown>) => {
        await storeEvents(sql, [{ platform: "instagram", entryId: igId, field: "messages", payload: { recipient: { id: igId }, timestamp: Date.now(), ...event } }]);
        await runInboxSweep(flow);
      };
      expect(await answerComment(flow, igId, { id: `lc-${suffix}`, text: "guide", from: { id: fan, username: "jay" }, media: { id: "p9" } })).toBe("sent");
      const [run] = await sql<{ id: string }>(`SELECT id FROM public.automation_runs WHERE automation_id = $1`, [automation.id]);
      await deliver({ sender: { id: fan }, postback: { mid: `lpb-${suffix}`, title: "Send it to me", payload: `flow:${run.id}` } });
      await deliver({ sender: { id: fan }, message: { mid: `lin-${suffix}`, text: "jay@example.com" } });
      const queue = () => sql<{ kind: string; status: string; attempts: number; error: string | null; due: boolean; test: boolean }>(
        `SELECT i.kind, d.status, d.attempts, d.error, d.next_attempt_at <= now() AS due, d.contact_id IS NULL AS test
         FROM public.lead_deliveries d JOIN public.integrations i ON i.id = d.integration_id WHERE d.workspace_id = $1 ORDER BY d.created_at, i.kind`,
        [ws],
      );
      expect(await queue()).toEqual([
        { kind: "beehiiv", status: "queued", attempts: 0, error: null, due: true, test: false },
        { kind: "webhook", status: "queued", attempts: 0, error: null, due: true, test: false },
      ]);

      // beehiiv is busy the first time: the webhook's lead goes, beehiiv's waits and is tried again.
      answers.push(429);
      expect(await runLeadDeliveries(leads)).toBe(1);
      expect(await queue()).toEqual([
        { kind: "beehiiv", status: "queued", attempts: 1, error: "beehiiv answered 429.", due: false, test: false },
        { kind: "webhook", status: "sent", attempts: 1, error: null, due: true, test: false },
      ]);
      expect(await runLeadDeliveries(leads)).toBe(0); // not due yet
      await sql(`UPDATE public.lead_deliveries SET next_attempt_at = now() WHERE integration_id = $1`, [bee.id]);
      expect(await runLeadDeliveries(leads)).toBe(1);
      expect(subscribed).toEqual([{
        auth: "Bearer good-key",
        body: { email: "jay@example.com", reactivate_existing: false, send_welcome_email: false, utm_source: "postsocial", utm_medium: "instagram", utm_campaign: "Free guide", automation_ids: ["aut_gift"] },
      }]);

      // What the webhook got: the lead, signed with the secret shown at creation.
      expect(posts).toHaveLength(1);
      expect(posts[0].url).toBe("https://hooks.example.com/lead");
      expect(posts[0].headers["X-PostSocial-Signature"]).toBe(webhookSignature(hook.signing_secret, Number(posts[0].headers["X-PostSocial-Timestamp"]), posts[0].body));
      expect(JSON.parse(posts[0].body)).toMatchObject({
        event: "lead.created", lead: { email: "jay@example.com", username: "jay", platform: "instagram" },
        automation: { id: automation.id, name: "Free guide", keywords: ["guide"] }, account: { platform: "instagram", handle: "maker" }, comment: { text: "guide", platform_post_id: "p9" },
      });
      expect(JSON.parse(posts[0].body).test).toBeUndefined();

      // The automation's activity and the Integrations page show it arrived.
      const shown = await getAutomation(inbox, caller, { automation_id: automation.id });
      expect((shown.activity[0] as { deliveries: unknown[] }).deliveries).toEqual([
        { integration: "beehiiv: Weekly Letter", kind: "beehiiv", status: "sent", error: null },
        { integration: "Webhook: hooks.example.com", kind: "webhook", status: "sent", error: null },
      ]);
      expect((await listIntegrations(deps, caller, { workspace_id: ws })).integrations).toMatchObject([
        { kind: "beehiiv", leads_sent: 1, leads_failed: 0, automations: 1, last_error: null },
        { kind: "webhook", leads_sent: 1, leads_failed: 0, automations: 1, last_error: null },
      ]);

      // A test goes to a webhook with made-up values; beehiiv takes no tests (it would add a subscriber).
      await expect(testIntegration(deps, caller, { integration_id: bee.id })).rejects.toThrow(/tests are for webhooks only/);
      await testIntegration(deps, caller, { integration_id: hook.integration.id });
      expect(await runLeadDeliveries(leads)).toBe(1);
      expect(JSON.parse(posts[1].body)).toMatchObject({ test: true, lead: { email: "test@example.com" } });
      // A test doesn't count as a lead.
      expect((await listIntegrations(deps, caller, { workspace_id: ws })).integrations[1]).toMatchObject({ leads_sent: 1 });

      // beehiiv refusing an address is final, and its reason is kept without the address.
      await sql(`UPDATE public.lead_deliveries SET status = 'queued', next_attempt_at = now() WHERE integration_id = $1`, [bee.id]);
      answers.push(400);
      expect(await runLeadDeliveries(leads)).toBe(0);
      expect((await queue())[0]).toMatchObject({ kind: "beehiiv", status: "failed", error: "beehiiv refused it: the address is not allowed" });
      expect((await listIntegrations(deps, caller, { workspace_id: ws })).integrations[0]).toMatchObject({ last_error: "beehiiv refused it: the address is not allowed" });

      // Paused: nothing new is queued for it. Removed: the automation no longer names it.
      await updateIntegration(deps, caller, { integration_id: hook.integration.id, is_active: false });
      await sql(`UPDATE public.automation_runs SET stage = 'email', email_at = NULL, completed_at = NULL WHERE id = $1`, [run.id]);
      await sql(`DELETE FROM public.lead_deliveries WHERE workspace_id = $1`, [ws]);
      await deliver({ sender: { id: fan }, message: { mid: `lin2-${suffix}`, text: "jay@example.com" } });
      expect((await queue()).map((d) => d.kind)).toEqual(["beehiiv"]);

      // Mailchimp: connected by signing in there, where its app's settings are in place.
      const mc = { ...deps, webAppUrl: "https://dev.postsocial.xyz/", setting: (name: string) => ({ CREDENTIAL_ENCRYPTION_KEY: key, MAILCHIMP_CLIENT_ID: "mc-id", MAILCHIMP_CLIENT_SECRET: "mc-secret" })[name] ?? "" };
      expect((await listIntegrations(deps, caller, { workspace_id: ws })).available).toEqual({ beehiiv: true, webhook: true, mailchimp: false });
      expect((await listIntegrations(mc, caller, { workspace_id: ws })).available.mailchimp).toBe(true);
      await expect(mailchimpStart(deps, caller, { workspace_id: ws })).rejects.toThrow(/can't be connected here yet/);
      // An AI agent can't sign in at Mailchimp: connecting is on the web page.
      const agent: Caller = { kind: "key", credentialId: people.ada.id, workspaceId: ws, actorId: people.ada.id, mode: "live", displayName: "Claude", entryPoint: "mcp" };
      await expect(mailchimpStart(mc, agent, { workspace_id: ws })).rejects.toThrow(/on the Integrations page/);
      const signIn = new URL((await mailchimpStart(mc, caller, { workspace_id: ws })).url);
      expect(`${signIn.origin}${signIn.pathname}`).toBe("https://login.mailchimp.com/oauth2/authorize");
      expect(Object.fromEntries(signIn.searchParams)).toMatchObject({ response_type: "code", client_id: "mc-id", redirect_uri: "https://dev.postsocial.xyz/oauth/mailchimp/callback" });
      const state = signIn.searchParams.get("state")!;
      expect(state).not.toContain(ws);
      // Only the person who started can finish, within 15 minutes, with the state as it was sent.
      await expect(mailchimpFinish(mc, ben, { code: "good-code", state })).rejects.toThrow(/has expired/);
      await expect(mailchimpFinish(mc, caller, { code: "good-code", state: `${state.slice(0, -6)}AAAAAA` })).rejects.toThrow(/has expired/);
      await expect(mailchimpFinish(mc, caller, { code: "good-code", state }, () => Date.now() + 16 * 60_000)).rejects.toThrow(/has expired/);
      await expect(mailchimpFinish(mc, caller, { code: "bad-code", state })).rejects.toThrow(/didn't finish the sign-in/);
      const connected = await mailchimpFinish(mc, caller, { code: "good-code", state });
      expect(connected.integration).toMatchObject({
        kind: "mailchimp", name: "Mailchimp: Newsletter",
        config: { account_name: "Maker Co", api_endpoint: "https://us6.api.mailchimp.com", audience_id: "aud1", audience_name: "Newsletter" },
      });
      expect(Object.fromEntries(exchanges.at(-1)!)).toEqual({ grant_type: "authorization_code", client_id: "mc-id", client_secret: "mc-secret", redirect_uri: "https://dev.postsocial.xyz/oauth/mailchimp/callback", code: "good-code" });
      expect(JSON.stringify(connected)).not.toMatch(/mc-token|mc-secret|encrypted_payload/);

      // The audience can be changed to another of the account's; the name follows.
      const chosen = await mailchimpAudiences(mc, caller, { integration_id: connected.integration.id });
      expect(chosen).toEqual({ audience_id: "aud1", audiences: [{ id: "aud1", name: "Newsletter", members: 12, double_optin: false }, { id: "aud2", name: "VIP", members: 3, double_optin: true }] });
      await expect(setMailchimpAudience(mc, caller, { integration_id: connected.integration.id, audience_id: "someone-elses" })).rejects.toThrow(/Choose one of this Mailchimp account's audiences/);
      await expect(setMailchimpAudience(mc, caller, { integration_id: bee.id, audience_id: "aud2" })).rejects.toThrow(/isn't a Mailchimp connection/);
      await expect(setMailchimpAudience(mc, ben, { integration_id: connected.integration.id, audience_id: "aud2" })).rejects.toThrow(/not found/);
      expect((await setMailchimpAudience(mc, caller, { integration_id: connected.integration.id, audience_id: "aud2" })).integration).toMatchObject({ name: "Mailchimp: VIP", config: { audience_id: "aud2", audience_name: "VIP" } });

      // An automation sends its emails there, with tags. Tags belong to Mailchimp only.
      await expect(updateAutomation(inbox, caller, { automation_id: automation.id, lead_destinations: [{ integration_id: bee.id, mailchimp_tags: ["guide"] }] })).rejects.toThrow(/only applies to a Mailchimp/);
      const { automation: toMailchimp } = await updateAutomation(inbox, caller, { automation_id: automation.id, lead_destinations: [{ integration_id: connected.integration.id, mailchimp_tags: ["guide", " vip "] }] });
      expect((toMailchimp as unknown as { lead_destinations: unknown[] }).lead_destinations).toEqual([
        { integration_id: connected.integration.id, kind: "mailchimp", name: "Mailchimp: VIP", is_active: true, beehiiv_automation_ids: [], mailchimp_tags: ["guide", "vip"] },
      ]);
      await sql(`UPDATE public.automation_runs SET stage = 'email', email_at = NULL, completed_at = NULL WHERE id = $1`, [run.id]);
      await sql(`DELETE FROM public.lead_deliveries WHERE workspace_id = $1`, [ws]);
      await deliver({ sender: { id: fan }, message: { mid: `lin5-${suffix}`, text: "Jay@Example.com" } });
      expect((await queue()).map((d) => d.kind)).toEqual(["mailchimp"]);
      // Mailchimp refusing an address is final; its reason is kept by title, without the address.
      mailchimpAnswers.push(400);
      expect(await runLeadDeliveries(leads)).toBe(0);
      expect((await queue())[0]).toMatchObject({ status: "failed", error: "Mailchimp refused the address: Member In Compliance State" });
      // Accepted: the person is added as pending (this audience confirms by email), then tagged.
      await sql(`UPDATE public.lead_deliveries SET status = 'queued', next_attempt_at = now() WHERE workspace_id = $1`, [ws]);
      mailchimp.length = 0;
      expect(await runLeadDeliveries(leads)).toBe(1);
      const memberPath = `/3.0/lists/aud2/members/${createHash("md5").update("jay@example.com").digest("hex")}`;
      expect(mailchimp).toEqual([
        { call: "GET /3.0/lists/aud2?fields=double_optin", auth: "Bearer mc-token", body: null },
        { call: `PUT ${memberPath}`, auth: "Bearer mc-token", body: { email_address: "jay@example.com", status_if_new: "pending" } },
        { call: `POST ${memberPath}/tags`, auth: "Bearer mc-token", body: { tags: [{ name: "guide", status: "active" }, { name: "vip", status: "active" }] } },
      ]);
      // Tests stay webhook-only: a test would add a made-up person to the audience.
      await expect(testIntegration(deps, caller, { integration_id: connected.integration.id })).rejects.toThrow(/tests are for webhooks only/);
      await updateAutomation(inbox, caller, { automation_id: automation.id, lead_destinations: [{ integration_id: bee.id }, { integration_id: hook.integration.id }] });

      await deleteIntegration(deps, caller, { integration_id: hook.integration.id });
      const after = await getAutomation(inbox, caller, { automation_id: automation.id });
      expect((after.automation as { lead_destinations: Array<{ kind: string }> }).lead_destinations.map((d) => d.kind)).toEqual(["beehiiv"]);
    } finally {
      await sql(`DELETE FROM public.connected_accounts WHERE id = $1`, [account.id]);
      await sql(`DELETE FROM public.integrations WHERE workspace_id = $1`, [ws]);
      await sql(`DELETE FROM public.automation_people WHERE workspace_id = $1 AND person_id = $2`, [ws, fan]);
    }
  }, 60_000);

  // Login renewals (migration 20261214070000_claim-due-credentials.sql). The old function took
  // the 20 logins that run out soonest within a week, so 20 TikTok logins that were not due
  // yet hid an Instagram login that was.
  it("login renewals: only logins that are due are claimed, however many short-lived ones exist", async () => {
    const ws = people.ada.workspaceId;
    const windows = JSON.stringify({ tiktok: 1800, youtube: 900, instagram: 604800 });
    const accounts: string[] = [];
    // The Free plan stops at 2 connected accounts (connected_accounts_within_limit), and this
    // needs 28, so the workspace is on the paid plan while the test runs.
    const [{ plan_id: planBefore }] = await sql<{ plan_id: string }>(`SELECT plan_id FROM public.workspace_plans WHERE workspace_id = $1`, [ws]);
    await sql(`UPDATE public.workspace_plans SET plan_id = 'paid' WHERE workspace_id = $1`, [ws]);
    const login = async (platform: string, n: number, expiresIn: string, health = "connected") => {
      const [account] = await sql<{ id: string }>(
        `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities, health) VALUES ($1, $2, $3, $3, $3, '{}', $4) RETURNING id`,
        [ws, platform, `renew-${platform}-${n}-${suffix}`, health],
      );
      accounts.push(account.id);
      const [credential] = await sql<{ id: string }>(
        `INSERT INTO public.credentials (workspace_id, connected_account_id, encrypted_payload, initialization_vector, key_version, access_token_expires_at) VALUES ($1, $2, 'x', 'x', 1, now() + $3::interval) RETURNING id`,
        [ws, account.id, expiresIn],
      );
      return credential.id;
    };
    try {
      // 25 TikTok logins with 20 hours left: none is due (TikTok's window is 30 minutes).
      const notDue: string[] = [];
      for (let n = 0; n < 25; n++) notDue.push(await login("tiktok", n, "20 hours"));
      // Due: a TikTok login in its last half hour, and an Instagram login in its last week.
      const tiktokDue = await login("tiktok", 99, "20 minutes");
      const instagramDue = await login("instagram", 0, "6 days");
      // A YouTube login that ran out two days ago, on an account already asked to reconnect.
      const dead = await login("youtube", 0, "-2 days", "needs_attention");
      const mine = [...notDue, tiktokDue, instagramDue, dead];
      const claimed = async (query: string, params: unknown[]) => (await sql<{ id: string }>(query, params)).map((row) => row.id).filter((id) => mine.includes(id)).sort();
      const release = () => sql(`UPDATE public.credentials SET refresh_lease_until = NULL WHERE id = ANY($1::uuid[])`, [mine]);

      // The old way: 26 of these logins run out before the Instagram one, so it is never in the 20.
      expect(await claimed(`SELECT id FROM public.claim_credentials_to_refresh(interval '7 days', 300, 20)`, [])).not.toContain(instagramDue);
      await release();

      // Healthy logins that are due come first. With exactly enough places for them (ours and
      // any other test's), the login that can no longer be renewed does not take one.
      const [{ n: others }] = await sql<{ n: number }>(
        `SELECT count(*)::int AS n FROM public.credentials c JOIN public.connected_accounts a ON a.id = c.connected_account_id
         WHERE a.health = 'connected' AND c.access_token_expires_at IS NOT NULL
           AND c.access_token_expires_at < now() + make_interval(secs => coalesce(($2::jsonb ->> a.platform)::double precision, 0))
           AND (c.refresh_lease_until IS NULL OR c.refresh_lease_until < now()) AND c.id <> ALL($1::uuid[])`,
        [mine, windows],
      );
      expect(await claimed(`SELECT id FROM public.claim_due_credentials($1::jsonb, 300, $2)`, [windows, others + 2])).toEqual([tiktokDue, instagramDue].sort());
      // The next round has room for it: it is retried, and the two just claimed are leased.
      expect(await claimed(`SELECT id FROM public.claim_due_credentials($1::jsonb, 300, 500)`, [windows])).toEqual([dead]);
      expect(await claimed(`SELECT id FROM public.claim_due_credentials($1::jsonb, 300, 500)`, [windows])).toEqual([]);
      // The logins that were not due were never touched.
      const [{ n: leased }] = await sql<{ n: number }>(`SELECT count(*)::int AS n FROM public.credentials WHERE id = ANY($1::uuid[]) AND refresh_lease_until IS NOT NULL`, [notDue]);
      expect(leased).toBe(0);

      // A disconnected account's login is never claimed.
      await release();
      await sql(`UPDATE public.connected_accounts SET health = 'disconnected' WHERE id = (SELECT connected_account_id FROM public.credentials WHERE id = $1)`, [instagramDue]);
      expect(await claimed(`SELECT id FROM public.claim_due_credentials($1::jsonb, 300, 500)`, [windows])).toEqual([tiktokDue, dead].sort());
    } finally {
      await sql(`DELETE FROM public.connected_accounts WHERE id = ANY($1::uuid[])`, [accounts]);
      await sql(`UPDATE public.workspace_plans SET plan_id = $2 WHERE workspace_id = $1`, [ws, planBefore]);
    }
  });

  it("the stats check's credit estimate: follower counts read from public pages in the last 30 full days, without LinkedIn", async () => {
    const ws = people.ben.workspaceId;
    const [{ plan_id: planBefore }] = await sql<{ plan_id: string }>(`SELECT plan_id FROM public.workspace_plans WHERE workspace_id = $1`, [ws]);
    await sql(`UPDATE public.workspace_plans SET plan_id = 'paid' WHERE workspace_id = $1`, [ws]);
    const accounts: string[] = [];
    const account = async (platform: string) => {
      const [row] = await sql<{ id: string }>(
        `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities, health) VALUES ($1, $2, $3, $3, $3, '{}', 'connected') RETURNING id`,
        [ws, platform, `credits-${platform}-${suffix}`],
      );
      accounts.push(row.id);
      return row.id;
    };
    const day = (accountId: string, daysAgo: number, source: string) =>
      sql(`INSERT INTO public.account_follower_days (connected_account_id, workspace_id, day, followers, source) VALUES ($1, $2, (now() AT TIME ZONE 'UTC')::date - $3::int, 10, $4)`, [accountId, ws, daysAgo, source]);
    const of = (cost: Awaited<ReturnType<typeof readFollowerCredits>>, platform: string) => cost.byPlatform.find((row) => row.platform === platform) ?? { credits: 0, accounts: 0 };
    try {
      const before = await readFollowerCredits(sql);
      const tiktok = await account("tiktok");
      const linkedin = await account("linkedin");
      // Counted: public days 1, 2 and 30 days ago. Not counted: today (not a full day yet),
      // 31 days ago, a day read officially, and LinkedIn (its days never cost a read).
      for (const daysAgo of [0, 1, 2, 30, 31]) await day(tiktok, daysAgo, "public");
      await day(tiktok, 3, "official");
      await day(linkedin, 1, "public");

      const after = await readFollowerCredits(sql);
      expect(of(after, "tiktok").credits - of(before, "tiktok").credits).toBe(3);
      expect(of(after, "tiktok").accounts - of(before, "tiktok").accounts).toBe(1);
      expect(after.month - before.month).toBe(3);
      expect(after.accounts - before.accounts).toBe(1);
      expect(of(after, "linkedin")).toEqual({ credits: 0, accounts: 0 });
      expect(after.perAccount).toBe(Math.round(after.month / after.accounts));
    } finally {
      await sql(`DELETE FROM public.connected_accounts WHERE id = ANY($1::uuid[])`, [accounts]);
      await sql(`UPDATE public.workspace_plans SET plan_id = $2 WHERE workspace_id = $1`, [ws, planBefore]);
    }
  });

  it("a login can sign in with a password that was only ever sent to the database as a hash", async () => {
    // What migrate.mjs --bootstrap does on AWS for app_admin, on a throwaway login here.
    const role = `test_login_${suffix.replace(/[^a-z0-9]/g, "_")}`;
    const password = `pw${suffix.replace(/[^a-z0-9]/g, "")}0123456789abcdef`;
    const owner = new pg.Client(poolConfig({ url: ownerUrl }));
    await owner.connect();
    try {
      await owner.query(`CREATE ROLE ${role} LOGIN`);
      await owner.query(setPasswordStatement(role, password));
      const [{ rolpassword }] = (await owner.query(`select rolpassword from pg_authid where rolname = $1`, [role]).catch(() => ({ rows: [{ rolpassword: null }] }))).rows;
      // Only a superuser can read pg_authid; when we can, check nothing but the hash is stored.
      if (rolpassword) expect(rolpassword).toMatch(/^SCRAM-SHA-256\$4096:/);

      const login = new pg.Client(poolConfig({ host: "127.0.0.1", port: Number(port), database: "postsocial", user: role, password }));
      await login.connect();
      expect((await login.query("select current_user as who")).rows).toEqual([{ who: role }]);
      await login.end();

      const wrong = new pg.Client(poolConfig({ host: "127.0.0.1", port: Number(port), database: "postsocial", user: role, password: `${password}x` }));
      await expect(wrong.connect()).rejects.toThrow(/password authentication failed/);
      await wrong.end().catch(() => {});
      expect(scramVerifier(password)).not.toContain(password);
    } finally {
      await owner.query(`DROP ROLE IF EXISTS ${role}`);
      await owner.end();
    }
  });
});
