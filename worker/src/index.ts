// Post Social worker: background media jobs and storage sweeps. Runs as a container (InsForge
// Compute today, AWS next); settings come from environment variables.
import "../../backend/lib/load-settings"; // first: spreads SETTINGS_JSON (AWS) into the environment
import { createServer } from "node:http";
import pg from "pg";
import { assertUtc, databaseAddress, poolConfig, poolSql } from "../../backend/lib/database";
import { recordWorkerBeat, WORKER_BEAT_EVERY_MS } from "../../backend/lib/worker-heartbeat";
import { createSql } from "../../backend/lib/insforge-admin";
import { createR2 } from "../../backend/lib/media/r2";
import { expireUnusedMedia, removeExpiredSignIns, removeOrphanedFiles } from "./cleanup";
import { runNextJob, type WorkerDeps } from "./jobs";
import { probeStoredFile } from "./probe";
import { remuxToMp4 } from "./remux";
import { safeFetch } from "./safe-fetch";
import { refreshDueTokens } from "./tokens";
import { makePosters } from "./posters";
import { syncAvatars } from "./avatars";
import { runNextPublishJob } from "./publish/runner";
import { runFollowerSweep } from "./analytics/followers";
import { purgeYouTubeStats, runAccountSweep } from "./analytics/account";
import { runMetricsSweep } from "./analytics/runner";
import { runStatsHealthCheck } from "./analytics/health";
import { createAdminAlert } from "./alerts";
import { resendSender, runNudgeSweep } from "../../backend/lib/nudges";
import { runUpdateSweep } from "../../backend/lib/update-emails";
import { PLATFORMS, statsPreview, type Platform } from "../../backend/lib/connections/platforms";
import { createTelemetry } from "../../backend/lib/telemetry";
import { importRelay } from "./publish/relay";
import { runInboxSweep, subscribeAccounts } from "./inbox/runner";
import { runLeadDeliveries } from "./leads/deliver";
import { catchUpThreadsReplies, fillContactProfiles, runOutbox } from "./inbox/inbox";
import { catchUpLinkedInComments, purgeLinkedInComments } from "./inbox/linkedin";
import { catchUpYouTubeComments, purgeYouTubeComments } from "./inbox/youtube";

function setting(name: string, fallback?: string) {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function log(message: string, details: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ time: new Date().toISOString(), message, ...details }));
}

// Errors and post outcomes go to PostHog when POSTHOG_KEY is set.
const telemetry = createTelemetry({ key: process.env.POSTHOG_KEY, host: process.env.POSTHOG_HOST, service: "worker", environment: process.env.APP_ENV ?? "dev" });

// On AWS the worker talks to Postgres directly (the app_admin login: DATABASE_URL, or
// DATABASE_HOST, DATABASE_NAME and DATABASE_PASSWORD); on InsForge it sends SQL through
// InsForge's admin endpoint. Both give the same `sql`.
const database = databaseAddress((name) => process.env[name], "app");
// Half-set database settings must stop the worker, not quietly send it back to InsForge.
if (!database && process.env.DATABASE_HOST) throw new Error("Database settings are incomplete: DATABASE_HOST is set, but DATABASE_NAME or DATABASE_PASSWORD is missing.");
function connect() {
  if (!database) return createSql(setting("INSFORGE_BASE_URL"), setting("INSFORGE_API_KEY"));
  assertUtc();
  const pool = new pg.Pool(poolConfig({ ...database, caFile: process.env.DATABASE_CA_FILE ?? null, max: Number(process.env.DATABASE_POOL_MAX ?? 10), applicationName: "postsocial-worker" }));
  // A dropped idle connection must not stop the worker; the pool replaces it.
  pool.on("error", (error) => {
    log("database pool error", { error: error.message });
    void telemetry.captureException(error, { area: "database pool" });
  });
  return poolSql(pool);
}
const sql = connect();
const r2 = createR2({
  accountId: setting("R2_ACCOUNT_ID"),
  bucket: setting("R2_BUCKET"),
  accessKeyId: setting("R2_ACCESS_KEY_ID"),
  secretAccessKey: setting("R2_SECRET_ACCESS_KEY"),
});
const deps: WorkerDeps = {
  sql,
  r2,
  probe: (key, size, expected) => probeStoredFile(r2, key, size, expected),
  download: (url, signal) => safeFetch(url, { signal }),
  relayImport: importRelay((name) => setting(name)),
  remux: (key, fileName, videoFormat) => remuxToMp4({ r2, log }, key, fileName, videoFormat),
  log,
};

const retentionDays = Number(setting("MEDIA_RETENTION_DAYS", "30"));
const concurrency = Number(setting("WORKER_CONCURRENCY", "3"));
let stopping = false;
let lastLoopAt = Date.now();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const allowlist = (process.env.PUBLISH_ALLOWLIST ?? "").split(",").map((id) => id.trim()).filter(Boolean);
const publishDeps = { sql, r2, setting: (name: string) => setting(name), allowlist, log, telemetry };

async function jobLoop(slot: number) {
  while (!stopping) {
    lastLoopAt = Date.now();
    try {
      // Publishing first: scheduled posts must go out on time.
      const published = await runNextPublishJob(publishDeps);
      const processed = published ? false : await runNextJob(deps);
      if (!published && !processed) await sleep(2000);
    } catch (error) {
      log("job loop error", { slot, error: (error as Error).message });
      void telemetry.captureException(error, { area: "job loop", slot });
      await sleep(5000);
    }
  }
}

async function every(ms: number, name: string, task: () => Promise<number>) {
  while (!stopping) {
    try {
      const count = await task();
      if (count) log(`${name} done`, { count });
    } catch (error) {
      log(`${name} error`, { error: (error as Error).message });
      void telemetry.captureException(error, { area: name });
    }
    await sleep(ms);
  }
}

process.on("unhandledRejection", (reason) => {
  log("unhandled rejection", { error: String(reason) });
  void telemetry.captureException(reason, { area: "unhandled rejection" });
});

// Unhealthy if the job loop has stalled. A long upload can hold one slot for minutes, never
// all of them for 15.
const loopAlive = () => Date.now() - lastLoopAt < 15 * 60 * 1000;

// Health check for the platform that runs the container, which replaces an unhealthy one.
createServer((_request, response) => {
  const healthy = loopAlive();
  response.writeHead(healthy ? 200 : 503, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ ok: healthy }));
}).listen(Number(process.env.PORT ?? 8080));

process.on("SIGTERM", () => {
  stopping = true;
  log("stopping");
  setTimeout(() => process.exit(0), 10_000).unref();
});

log("worker started", { concurrency, retentionDays, publishAllowlist: allowlist.length, database: database ? "postgres" : "insforge" });
for (let slot = 0; slot < concurrency; slot++) void jobLoop(slot);
// On AWS nothing outside can call the health check above, so the worker also writes a
// heartbeat to the database while the loop is alive; the API reports it at /readyz/worker
// for the uptime monitor. Not on InsForge, where the worker has its own address.
if (database) void every(WORKER_BEAT_EVERY_MS, "heartbeat", async () => { if (loopAlive()) await recordWorkerBeat(sql); return 0; });
void every(60 * 60 * 1000, "retention sweep", () => expireUnusedMedia(sql, r2, retentionDays));
void every(6 * 60 * 60 * 1000, "orphan sweep", () => removeOrphanedFiles(sql, r2));
void every(60 * 60 * 1000, "sign-in sweep", () => removeExpiredSignIns(sql));
void every(60 * 1000, "poster sweep", () => makePosters(sql, r2));
void every(2 * 60 * 1000, "profile picture sweep", () => syncAvatars({ sql, r2, setting: (name) => setting(name), download: deps.download, log }));
// Post stats, only for platforms switched on here: through the platform's own API
// (ANALYTICS_PLATFORMS, e.g. "instagram,threads") and from public pages through
// ScrapeCreators (ANALYTICS_PUBLIC_PLATFORMS, needs SCRAPECREATORS_API_KEY).
const platformList = (raw: string | undefined) => (raw ?? "").split(",").map((p) => p.trim()).filter((p): p is Platform => PLATFORMS.includes(p as Platform));
const analyticsPlatforms = platformList(process.env.ANALYTICS_PLATFORMS);
const publicPlatforms = platformList(process.env.ANALYTICS_PUBLIC_PLATFORMS);
const publicApiKey = process.env.SCRAPECREATORS_API_KEY || null;
// Official reads for the preview's listed workspaces only (ANALYTICS_PREVIEW_PLATFORMS and
// ANALYTICS_PREVIEW_WORKSPACES; see statsPreview).
const preview = statsPreview((name) => process.env[name] ?? "");
// Said at every start, so a deploy that lost these settings shows up in the logs.
log("analytics", { official: analyticsPlatforms, public: publicApiKey ? publicPlatforms : [], publicKey: Boolean(publicApiKey), preview: { platforms: preview.platforms, workspaces: preview.workspaces.length } });
if (analyticsPlatforms.length || preview.platforms.length || (publicApiKey && publicPlatforms.length)) {
  void every(2 * 60 * 1000, "stats sweep", () => runMetricsSweep({ sql, setting: (name) => setting(name), platforms: analyticsPlatforms, preview, publicPlatforms, publicApiKey, log }));
  void every(10 * 60 * 1000, "follower sweep", () => runFollowerSweep({ sql, setting: (name) => setting(name), platforms: analyticsPlatforms, publicPlatforms, publicApiKey, log }));
  // Whole-account numbers (each account's own posts, account insights, audience), about twice
  // a day per account, for the platforms read through their own API.
  void every(5 * 60 * 1000, "account stats sweep", () => runAccountSweep({ sql, setting: (name) => setting(name), platforms: analyticsPlatforms, log }));
  // What is stored from YouTube is kept only while it is being refreshed, and goes when the
  // channel is disconnected (purgeYouTubeStats, purgeYouTubeComments). This runs whatever is
  // switched on, so turning a feature off never leaves its data behind.
  void every(6 * 60 * 60 * 1000, "youtube clean-up", async () => (await purgeYouTubeStats(sql)) + (await purgeYouTubeComments(sql)));
}
// Daily stats health check for every switched-on platform, alerting only the admin
// (ALERT_EMAIL, plus PostHog). First run 10 minutes after start, so a deploy is checked.
if (analyticsPlatforms.length || publicPlatforms.length) {
  const alert = createAdminAlert({ to: process.env.ALERT_EMAIL || null, resendKey: process.env.RESEND_API_KEY || null, environment: process.env.APP_ENV ?? "dev", telemetry, log });
  const check = async () => {
    const result = await runStatsHealthCheck({
      sql, platforms: analyticsPlatforms, publicPlatforms, publicApiKey, alert,
      creditsWarnBelow: Number(process.env.ALERT_CREDITS_BELOW ?? 1000),
      record: (properties) => telemetry.capture("stats health check", properties),
    });
    log("stats health check", { problems: result.problems.length, creditsLeft: result.creditsLeft, followerCredits30d: result.followerCredits.month, followerCreditsPerAccount: result.followerCredits.perAccount });
    return 0;
  };
  setTimeout(() => void every(24 * 60 * 60 * 1000, "stats health check", check), 10 * 60 * 1000).unref();
}
// Nudge emails to new customers (backend/lib/nudges.ts), hourly. Off unless NUDGE_EMAILS is
// "on" and the Resend key, the unsubscribe link secret and the website address are set.
const nudgeSecret = process.env.EMAIL_LINK_SECRET || "";
// Links in the emails: EMAIL_APP_URL if set (dev points it at staging, since dev's WEB_APP_HOME
// is a local address), otherwise the website from WEB_APP_HOME.
const webAppUrl = (process.env.EMAIL_APP_URL || process.env.WEB_APP_HOME || "").replace(/\/beta\/accounts\/?$/, "").replace(/\/+$/, "");
const nudgesOn = process.env.NUDGE_EMAILS === "on" && Boolean(process.env.RESEND_API_KEY && nudgeSecret && webAppUrl);
log("nudge emails", { on: nudgesOn });
if (nudgesOn) {
  const send = resendSender(process.env.RESEND_API_KEY!, fetch, { log });
  setTimeout(() => void every(60 * 60 * 1000, "nudge emails", () => runNudgeSweep({ sql, send, appUrl: webAppUrl, secret: nudgeSecret, log })), 5 * 60 * 1000).unref();
  // What's-new emails (backend/lib/update-emails.ts): each goes out in the week after its
  // send time, once per person.
  setTimeout(() => void every(60 * 60 * 1000, "update emails", () => runUpdateSweep({ sql, send, appUrl: webAppUrl, secret: nudgeSecret, log })), 8 * 60 * 1000).unref();
}
void every(5 * 60 * 1000, "token refresh", () => refreshDueTokens({ sql, setting: (name) => setting(name) }));
// Comment-to-DM (worker/src/inbox): only where automations are switched on (INBOX_WORKSPACES),
// so other environments don't poll for events. Tracked links point at LINK_BASE_URL, or the
// website.
const inboxOnHere = Boolean((process.env.INBOX_WORKSPACES ?? "").trim());
const linkBase = process.env.LINK_BASE_URL || webAppUrl;
log("inbox", { on: inboxOnHere, links: linkBase || null });
if (inboxOnHere && linkBase) {
  const inboxDeps = { sql, setting: (name: string) => setting(name), linkBase, log };
  // Webhook events first, then replies people queued in the inbox.
  void every(4 * 1000, "inbox sweep", async () => (await runInboxSweep(inboxDeps)) + (await runOutbox(inboxDeps)));
  void every(60 * 1000, "inbox subscribe", async () => (await subscribeAccounts(inboxDeps)) + (await fillContactProfiles(inboxDeps)));
  // Emails an automation collected, on their way to the workspace's integrations (beehiiv, webhooks).
  void every(10 * 1000, "lead deliveries", () => runLeadDeliveries({ sql, setting: (name: string) => setting(name), log }));
  void every(6 * 3600 * 1000, "threads replies catch-up", () => catchUpThreadsReplies(inboxDeps));
  // LinkedIn Pages send no webhooks: their comments are read every 5 minutes, and leave the
  // inbox after 48 hours (LinkedIn's storage rule).
  void every(5 * 60 * 1000, "linkedin comments", async () => (await catchUpLinkedInComments(inboxDeps)) + (await purgeLinkedInComments(inboxDeps.sql)));
  // YouTube sends no comment webhooks either: each channel's comments are read every 15 minutes
  // (two of the Google project's daily units a time), and leave the inbox after 30 days.
  void every(15 * 60 * 1000, "youtube comments", async () => (await catchUpYouTubeComments(inboxDeps)) + (await purgeYouTubeComments(inboxDeps.sql)));
}
