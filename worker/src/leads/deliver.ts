// Delivers collected emails to a workspace's integrations (backend/lib/integrations): adds a
// subscriber to a beehiiv publication or a Mailchimp audience, or POSTs a signed
// "lead.created" to a webhook. Leads
// wait in lead_deliveries (queued by worker/src/inbox/flow.ts when an address is collected);
// each is leased, tried, and tried again later when the other side is busy or down. The
// address is read from the contact at send time and never logged.
import { createHash, createHmac } from "node:crypto";
import type { Sql } from "../../../backend/lib/access";
import { importKey, open } from "../../../backend/lib/connections/crypto";
import type { Settings } from "../../../backend/lib/connections/platforms";
import { BEEHIIV_API } from "../../../backend/lib/integrations/integrations";
import { MAILCHIMP_API } from "../../../backend/lib/integrations/mailchimp";
import { safePost, type SafePost } from "./safe-post";

export type LeadDeps = {
  sql: Sql;
  setting: Settings;
  http?: typeof fetch; // beehiiv and Mailchimp (their own addresses)
  post?: SafePost; // webhooks (any address): refuses private networks
  now?: () => number;
  log?: (message: string, details?: Record<string, unknown>) => void;
};

// A delivery that can't go now is tried again after 1 minute, then 5, 30, 2 hours and 6 hours.
export const RETRY_AFTER_SECONDS = [60, 300, 1800, 7200, 21600];
const MAX_ATTEMPTS = RETRY_AFTER_SECONDS.length + 1;

type Claimed = { id: string; workspace_id: string; integration_id: string; automation_id: string | null; run_id: string | null; contact_id: string | null; options: { automation_ids?: string[]; tags?: string[] } | null; attempts: number };
type Details = {
  kind: "beehiiv" | "webhook" | "mailchimp";
  config: { publication_id?: string; url?: string; api_endpoint?: string; audience_id?: string };
  is_active: boolean;
  encrypted_payload: string;
  initialization_vector: string;
  email: string | null;
  username: string | null;
  name: string | null;
  platform: string | null;
  handle: string | null;
  automation_name: string | null;
  keywords: string[] | null;
  platform_post_id: string | null;
  comment_text: string | null;
};
type Outcome = { ok: true } | { ok: false; retry: boolean; error: string };

const fail = (error: string): Outcome => ({ ok: false, retry: false, error });
const later = (error: string): Outcome => ({ ok: false, retry: true, error });

// Adds the person to the publication, into the beehiiv automations this automation names.
async function toBeehiiv(deps: LeadDeps, d: Claimed, x: Details, apiKey: string): Promise<Outcome> {
  if (!x.config.publication_id) return fail("This beehiiv connection has no publication. Reconnect beehiiv.");
  const body = {
    email: x.email,
    reactivate_existing: false,
    send_welcome_email: false,
    utm_source: "postsocial",
    utm_medium: x.platform ?? "social",
    utm_campaign: (x.automation_name ?? "automation").slice(0, 100),
    ...(d.options?.automation_ids?.length ? { automation_ids: d.options.automation_ids } : {}),
  };
  const response = await (deps.http ?? fetch)(`${BEEHIIV_API}/publications/${encodeURIComponent(x.config.publication_id)}/subscriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!response) return later("beehiiv didn't answer.");
  if (response.ok) return { ok: true };
  if (response.status === 401 || response.status === 403) return fail("beehiiv no longer accepts the key. Disconnect beehiiv and connect it again with a new key.");
  if (response.status === 429 || response.status >= 500) return later(`beehiiv answered ${response.status}.`);
  const answer = (await response.json().catch(() => ({}))) as { errors?: Array<{ message?: string }> };
  // beehiiv's reason, without the address it may repeat back.
  const reason = String(answer.errors?.[0]?.message ?? "").split(x.email ?? "\u0000").join("the address").slice(0, 200);
  return fail(reason ? `beehiiv refused it: ${reason}` : `beehiiv answered ${response.status}.`);
}

// Adds the person to the Mailchimp audience, then the tags this automation names (a tag is
// how a Mailchimp automation is started, e.g. the one that emails the gift). An audience
// that asks people to confirm by email keeps doing so: they are added as pending and
// Mailchimp sends its confirmation. Mailchimp's reason for a refusal is kept by its title
// only, which never holds the address.
async function toMailchimp(deps: LeadDeps, d: Claimed, x: Details, token: string): Promise<Outcome> {
  const api = x.config.api_endpoint ?? "";
  const audience = x.config.audience_id ?? "";
  if (!MAILCHIMP_API.test(api) || !/^[0-9a-z]{1,40}$/i.test(audience)) return fail("This Mailchimp connection has no audience. Disconnect it and connect Mailchimp again.");
  const http = deps.http ?? fetch;
  const email = String(x.email).toLowerCase();
  const member = `${api}/3.0/lists/${audience}/members/${createHash("md5").update(email).digest("hex")}`;
  const call = (url: string, method: string, body?: unknown) =>
    http(url, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const refused = async (response: Response | null, doing: string): Promise<Outcome> => {
    if (!response) return later("Mailchimp didn't answer.");
    if (response.status === 401 || response.status === 403) return fail("Mailchimp no longer accepts this connection. Disconnect it and connect Mailchimp again.");
    if (response.status === 429 || response.status >= 500) return later(`Mailchimp answered ${response.status}.`);
    const title = String(((await response.json().catch(() => ({}))) as { title?: unknown }).title ?? "").slice(0, 120);
    return fail(title ? `Mailchimp refused ${doing}: ${title}` : `Mailchimp answered ${response.status}.`);
  };

  const list = await call(`${api}/3.0/lists/${audience}?fields=double_optin`, "GET");
  if (!list?.ok) return list?.status === 404 ? fail("That Mailchimp audience no longer exists. Choose another on the Integrations page.") : refused(list, "it");
  const confirm = ((await list.json().catch(() => ({}))) as { double_optin?: unknown }).double_optin === true;
  const added = await call(member, "PUT", { email_address: email, status_if_new: confirm ? "pending" : "subscribed" });
  if (!added?.ok) return refused(added, "the address");
  const tags = d.options?.tags ?? [];
  if (tags.length) {
    const tagged = await call(`${member}/tags`, "POST", { tags: tags.map((tag) => ({ name: tag, status: "active" })) });
    if (!tagged?.ok) return refused(tagged, "the tags");
  }
  return { ok: true };
}

// What a webhook receives. `test` is set on the Integrations page's test, with made-up values.
export function webhookBody(d: Claimed, x: Details, at: string) {
  const test = !d.contact_id;
  return {
    id: d.id,
    event: "lead.created",
    created_at: at,
    ...(test ? { test: true } : {}),
    lead: test
      ? { email: "test@example.com", username: "test_person", name: "Test Person", platform: "instagram" }
      : { email: x.email, username: x.username, name: x.name, platform: x.platform },
    automation: test ? { id: null, name: "Test", keywords: ["TEST"] } : { id: d.automation_id, name: x.automation_name, keywords: x.keywords ?? [] },
    account: test ? { platform: "instagram", handle: "your_account" } : { platform: x.platform, handle: x.handle },
    comment: test ? { text: "TEST", platform_post_id: null } : { text: x.comment_text, platform_post_id: x.platform_post_id },
  };
}

// The signature a receiver checks: HMAC-SHA256 of "<timestamp>.<body>" with the webhook's secret.
export const webhookSignature = (secret: string, timestamp: number, body: string) => `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;

async function toWebhook(deps: LeadDeps, d: Claimed, x: Details, secret: string): Promise<Outcome> {
  if (!x.config.url) return fail("This webhook has no address.");
  const now = (deps.now ?? Date.now)();
  const timestamp = Math.floor(now / 1000);
  const body = JSON.stringify(webhookBody(d, x, new Date(now).toISOString()));
  const result = await (deps.post ?? safePost)(x.config.url, {
    "Content-Type": "application/json",
    "User-Agent": "PostSocial-Webhooks/1",
    "X-PostSocial-Event": "lead.created",
    "X-PostSocial-Delivery": d.id,
    "X-PostSocial-Timestamp": String(timestamp),
    "X-PostSocial-Signature": webhookSignature(secret, timestamp, body),
  }, body);
  if ("error" in result) return /reachable from the internet|must start with https|isn't a web address/.test(result.error) ? fail(result.error) : later(`The address didn't answer: ${result.error}`);
  if (result.status >= 200 && result.status < 300) return { ok: true };
  if (result.status >= 300 && result.status < 400) return fail(`The address answered ${result.status} (a redirect). Use the final address.`);
  if (result.status === 408 || result.status === 429 || result.status >= 500) return later(`The address answered ${result.status}.`);
  return fail(`The address answered ${result.status}.`);
}

async function deliverOne(deps: LeadDeps, d: Claimed): Promise<Outcome> {
  const [x] = await deps.sql<Details>(
    `SELECT i.kind, i.config, i.is_active, i.encrypted_payload, i.initialization_vector,
            ct.email, ct.username, ct.name, ct.platform, a.handle,
            c.name AS automation_name, c.keywords, r.platform_post_id, r.comment_text
     FROM public.integrations i
     LEFT JOIN public.contacts ct ON ct.id = $2
     LEFT JOIN public.connected_accounts a ON a.id = ct.connected_account_id
     LEFT JOIN public.comment_automations c ON c.id = $3
     LEFT JOIN public.automation_runs r ON r.id = $4
     WHERE i.id = $1`,
    [d.integration_id, d.contact_id, d.automation_id, d.run_id],
  );
  if (!x) return fail("The integration was removed.");
  if (!x.is_active) return fail("The integration is paused.");
  const test = !d.contact_id;
  if (!test && !x.email) return fail("The contact no longer has an email.");
  const secrets = await open<{ apiKey?: string; secret?: string; accessToken?: string }>({ encryptedPayload: x.encrypted_payload, initializationVector: x.initialization_vector }, await importKey(deps.setting("CREDENTIAL_ENCRYPTION_KEY")));
  if (x.kind !== "webhook" && test) return fail("Tests are for webhooks only.");
  if (x.kind === "beehiiv") return toBeehiiv(deps, d, x, secrets.apiKey ?? "");
  if (x.kind === "mailchimp") return toMailchimp(deps, d, x, secrets.accessToken ?? "");
  return toWebhook(deps, d, x, secrets.secret ?? "");
}

// Sends the deliveries that are due. Returns how many reached their tool.
export async function runLeadDeliveries(deps: LeadDeps) {
  const due = await deps.sql<Claimed>(`SELECT * FROM public.claim_lead_deliveries(10, 120)`, []);
  let sent = 0;
  for (const d of due) {
    let outcome: Outcome;
    try {
      outcome = await deliverOne(deps, d);
    } catch (error) {
      // Our side (the database, the sealing key): tried again, and never shown as the tool's fault.
      deps.log?.("lead delivery error", { delivery: d.id, error: (error as Error).message });
      outcome = later("Something went wrong on Post Social's side. If it keeps happening, contact support.");
    }
    if (outcome.ok) {
      await deps.sql(
        `WITH done AS (UPDATE public.lead_deliveries SET status = 'sent', sent_at = now(), error = NULL, lease_until = NULL WHERE id = $1 RETURNING integration_id)
         UPDATE public.integrations i SET last_delivery_at = now(), last_error = NULL FROM done WHERE i.id = done.integration_id`,
        [d.id],
      );
      sent++;
      continue;
    }
    const again = outcome.retry && d.attempts < MAX_ATTEMPTS ? RETRY_AFTER_SECONDS[Math.min(d.attempts, RETRY_AFTER_SECONDS.length) - 1] : null;
    deps.log?.("lead delivery failed", { delivery: d.id, integration: d.integration_id, attempts: d.attempts, again });
    await deps.sql(
      `WITH failed AS (
         UPDATE public.lead_deliveries SET status = CASE WHEN $3::int IS NULL THEN 'failed' ELSE 'queued' END, error = $2, lease_until = NULL,
           next_attempt_at = CASE WHEN $3::int IS NULL THEN next_attempt_at ELSE now() + make_interval(secs => $3::int) END
         WHERE id = $1 RETURNING integration_id
       )
       UPDATE public.integrations i SET last_error = $2 FROM failed WHERE i.id = failed.integration_id`,
      [d.id, outcome.error.slice(0, 300), again],
    );
  }
  return sent;
}
