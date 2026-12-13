// Integrations: the tools a workspace sends its collected emails to. beehiiv is connected with
// a key pasted on the Integrations page (web only, so a key never passes through a chat);
// Mailchimp by signing in at Mailchimp (./mailchimp.ts); a webhook sends each lead to any
// https address, signed. Secrets are sealed like platform
// tokens and never returned. Each automation names the integrations its leads go to
// (automation_destinations); the worker delivers them (worker/src/leads/deliver.ts).
// Open to anyone who can change automations (not reviewers); every change is audited.
import { ApiError, membership, requireUuid, type Caller, type Sql } from "../access";
import { importKey, open, randomToken, seal } from "../connections/crypto";
import type { Settings } from "../connections/platforms";
import { webhookAddress } from "./addresses";

export type IntegrationKind = "beehiiv" | "webhook" | "mailchimp";
// webAppUrl: where Mailchimp sends the person back after they sign in.
export type IntegrationDeps = { sql: Sql; setting?: Settings; http?: typeof fetch; webAppUrl?: string };
export const INTEGRATION_LIMITS = { name: 80, perWorkspace: 20, beehiivAutomations: 5, destinations: 5, mailchimpTags: 5, mailchimpTag: 100 };
export const BEEHIIV_API = "https://api.beehiiv.com/v2";

export type Integration = {
  id: string;
  workspace_id: string;
  kind: IntegrationKind;
  name: string;
  // beehiiv: publication_*; webhook: url; Mailchimp: account_name, api_endpoint, audience_*.
  config: { publication_id?: string; publication_name?: string; url?: string; account_name?: string; api_endpoint?: string; audience_id?: string; audience_name?: string };
  is_active: boolean;
  last_delivery_at: string | null;
  last_error: string | null;
  created_at: string;
};
// What may be read back: never the sealed secret.
export const COLUMNS = "id, workspace_id, kind, name, config, is_active, last_delivery_at, last_error, created_at";
const STATS = (alias: string) => `
  (SELECT count(*)::int FROM public.lead_deliveries d WHERE d.integration_id = ${alias}.id AND d.status = 'sent' AND d.contact_id IS NOT NULL) AS leads_sent,
  (SELECT count(*)::int FROM public.lead_deliveries d WHERE d.integration_id = ${alias}.id AND d.status = 'failed' AND d.contact_id IS NOT NULL) AS leads_failed,
  (SELECT count(*)::int FROM public.automation_destinations ad WHERE ad.integration_id = ${alias}.id) AS automations`;

export function name(value: unknown, fallback?: string) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text && fallback) return fallback.slice(0, INTEGRATION_LIMITS.name);
  if (!text) throw new ApiError(400, "Add a name.");
  if (text.length > INTEGRATION_LIMITS.name) throw new ApiError(400, `Keep the name to ${INTEGRATION_LIMITS.name} characters.`);
  return text;
}

export async function sealingKey(deps: IntegrationDeps) {
  if (!deps.setting) throw new ApiError(503, "Integrations can't be saved here. Contact support.");
  return importKey(deps.setting("CREDENTIAL_ENCRYPTION_KEY"));
}

export async function integrationFor(deps: IntegrationDeps, caller: Caller, integrationId: unknown, write: boolean) {
  const id = requireUuid(integrationId, "Integration");
  const [integration] = await deps.sql<Integration & { encrypted_payload: string; initialization_vector: string }>(
    `SELECT ${COLUMNS}, encrypted_payload, initialization_vector FROM public.integrations WHERE id = $1`,
    [id],
  );
  if (!integration) throw new ApiError(404, "That integration was not found.");
  const member = await membership(deps.sql, caller, integration.workspace_id, write, "Reviewers cannot change integrations.").catch((error) => {
    if (error instanceof ApiError && error.status === 404) throw new ApiError(404, "That integration was not found.");
    throw error;
  });
  return { integration, member };
}

const shown = (row: Record<string, unknown>) => {
  const rest = { ...row };
  delete rest.encrypted_payload;
  delete rest.initialization_vector;
  return rest;
};

export async function belowLimit(sql: Sql, workspaceId: string) {
  const [{ count }] = await sql<{ count: number }>(`SELECT count(*)::int AS count FROM public.integrations WHERE workspace_id = $1`, [workspaceId]);
  if (Number(count) >= INTEGRATION_LIMITS.perWorkspace) throw new ApiError(409, `A workspace can have up to ${INTEGRATION_LIMITS.perWorkspace} integrations.`);
}

export async function listIntegrations(deps: IntegrationDeps, caller: Caller, input: { workspace_id?: unknown }) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  await membership(deps.sql, caller, workspaceId, false);
  const integrations = await deps.sql(`SELECT ${COLUMNS.split(", ").map((c) => `i.${c}`).join(", ")}, ${STATS("i")} FROM public.integrations i WHERE i.workspace_id = $1 ORDER BY i.created_at`, [workspaceId]);
  // available: the tools that can be connected here (Mailchimp needs its app's settings).
  return { integrations, available: { beehiiv: true, webhook: true, mailchimp: mailchimpReady(deps) } };
}

// Mailchimp can be connected where its app's client id and secret are set.
export function mailchimpReady(deps: IntegrationDeps) {
  const read = (key: string) => {
    try {
      return deps.setting?.(key) ?? "";
    } catch {
      return ""; // not set
    }
  };
  return Boolean(read("MAILCHIMP_CLIENT_ID") && read("MAILCHIMP_CLIENT_SECRET") && deps.webAppUrl);
}

// ---- beehiiv ----

type Beehiiv = { data?: Array<Record<string, unknown>>; errors?: Array<{ message?: string }>; message?: string };

// One call to beehiiv with the workspace's key. A refused key reads as the person's to fix;
// anything else as beehiiv's trouble.
async function beehiiv(deps: IntegrationDeps, apiKey: string, path: string) {
  const response = await (deps.http ?? fetch)(`${BEEHIIV_API}/${path}`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!response) throw new ApiError(502, "beehiiv didn't answer. Try again in a minute.");
  const body = (await response.json().catch(() => ({}))) as Beehiiv;
  if (response.status === 401 || response.status === 403) throw new ApiError(400, "beehiiv didn't accept that key. Copy it again from beehiiv's Settings, API.");
  if (response.status === 404) throw new ApiError(400, "beehiiv has no publication with that id for this key.");
  if (!response.ok) throw new ApiError(502, `beehiiv answered ${response.status}. Try again in a minute.`);
  return body;
}

function apiKey(value: unknown) {
  const key = typeof value === "string" ? value.trim() : "";
  if (!key) throw new ApiError(400, "Paste your beehiiv API key.");
  if (key.length > 500 || /\s/.test(key)) throw new ApiError(400, "That doesn't look like a beehiiv API key.");
  return key;
}

const publication = (row: Record<string, unknown>) => ({ id: String(row.id ?? ""), name: String(row.name ?? row.id ?? "") });

// The publications a pasted key can reach, to pick one before connecting. The key is used for
// this one call and not saved.
export async function beehiivPublications(deps: IntegrationDeps, caller: Caller, input: { workspace_id?: unknown; api_key?: unknown }) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  await membership(deps.sql, caller, workspaceId, true, "Reviewers cannot change integrations.");
  const found = await beehiiv(deps, apiKey(input.api_key), "publications?limit=100");
  return { publications: (found.data ?? []).map(publication).filter((p) => p.id) };
}

// Connects beehiiv: checks the key can read the publication, then seals the key.
export async function connectBeehiiv(deps: IntegrationDeps, caller: Caller, input: { workspace_id?: unknown; api_key?: unknown; publication_id?: unknown; name?: unknown }) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  const member = await membership(deps.sql, caller, workspaceId, true, "Reviewers cannot change integrations.");
  const key = apiKey(input.api_key);
  const publicationId = typeof input.publication_id === "string" ? input.publication_id.trim() : "";
  if (!/^pub_[0-9A-Za-z-]{1,80}$/.test(publicationId)) throw new ApiError(400, "Choose the beehiiv publication to add subscribers to.");
  await belowLimit(deps.sql, workspaceId);
  const found = await beehiiv(deps, key, `publications/${publicationId}`);
  const pub = publication((found.data ?? {}) as unknown as Record<string, unknown>);
  const sealed = await seal({ apiKey: key }, await sealingKey(deps));
  const label = name(input.name, pub.name && pub.name !== publicationId ? `beehiiv: ${pub.name}` : "beehiiv");
  const [integration] = await deps.sql<Integration>(
    `WITH created AS (
       INSERT INTO public.integrations (workspace_id, kind, name, config, encrypted_payload, initialization_vector, created_by_actor_id)
       VALUES ($1, 'beehiiv', $2, $3::jsonb, $4, $5, $6) RETURNING ${COLUMNS}
     ), audit AS (
       INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary)
       SELECT $1, $6, $7, 'integration.connected', 'integration', id, 'Connected ' || name FROM created
     )
     SELECT * FROM created`,
    [workspaceId, label, JSON.stringify({ publication_id: publicationId, publication_name: pub.name || publicationId }), sealed.encryptedPayload, sealed.initializationVector, member.actor_id, caller.entryPoint],
  );
  return { integration };
}

// The publication's beehiiv automations, to pick the ones an automation's leads are put into.
export async function beehiivAutomations(deps: IntegrationDeps, caller: Caller, input: { integration_id?: unknown }) {
  const { integration } = await integrationFor(deps, caller, input.integration_id, false);
  if (integration.kind !== "beehiiv") throw new ApiError(400, "Only a beehiiv integration has beehiiv automations.");
  const { apiKey: key } = await open<{ apiKey: string }>({ encryptedPayload: integration.encrypted_payload, initializationVector: integration.initialization_vector }, await sealingKey(deps));
  const found = await beehiiv(deps, key, `publications/${integration.config.publication_id}/automations?limit=100`);
  // beehiiv only puts a subscriber into an automation that has an "Add by API" trigger.
  return {
    automations: (found.data ?? [])
      .map((a) => ({ id: String(a.id ?? ""), name: String(a.name ?? a.id ?? ""), status: typeof a.status === "string" ? a.status : null, api_trigger: Array.isArray(a.trigger_events) && a.trigger_events.includes("api") }))
      .filter((a) => a.id),
  };
}

// ---- webhooks ----

function address(value: unknown) {
  const checked = webhookAddress(value);
  if ("problem" in checked) throw new ApiError(400, checked.problem);
  return checked.url;
}

// Adds a webhook. Its signing secret is made here and returned this once: the receiver uses it
// to check a delivery came from Post Social (X-PostSocial-Signature).
export async function createWebhook(deps: IntegrationDeps, caller: Caller, input: { workspace_id?: unknown; name?: unknown; url?: unknown }) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  const member = await membership(deps.sql, caller, workspaceId, true, "Reviewers cannot change integrations.");
  const url = address(input.url);
  const label = name(input.name, `Webhook: ${new URL(url).hostname}`);
  await belowLimit(deps.sql, workspaceId);
  const secret = `whsec_${randomToken(24)}`;
  const sealed = await seal({ secret }, await sealingKey(deps));
  const [integration] = await deps.sql<Integration>(
    `WITH created AS (
       INSERT INTO public.integrations (workspace_id, kind, name, config, encrypted_payload, initialization_vector, created_by_actor_id)
       VALUES ($1, 'webhook', $2, $3::jsonb, $4, $5, $6) RETURNING ${COLUMNS}
     ), audit AS (
       INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary)
       SELECT $1, $6, $7, 'integration.connected', 'integration', id, 'Added the webhook ' || name FROM created
     )
     SELECT * FROM created`,
    [workspaceId, label, JSON.stringify({ url }), sealed.encryptedPayload, sealed.initializationVector, member.actor_id, caller.entryPoint],
  );
  return { integration, signing_secret: secret };
}

// ---- all kinds ----

// Renames, pauses or turns back on; a webhook's address can change too.
export async function updateIntegration(deps: IntegrationDeps, caller: Caller, input: { integration_id?: unknown; name?: unknown; is_active?: unknown; url?: unknown }) {
  const { integration: before, member } = await integrationFor(deps, caller, input.integration_id, true);
  if (input.url !== undefined && before.kind !== "webhook") throw new ApiError(400, "Only a webhook has a web address to change.");
  if (input.is_active !== undefined && typeof input.is_active !== "boolean") throw new ApiError(400, "is_active must be true or false.");
  const config = input.url === undefined ? before.config : { ...before.config, url: address(input.url) };
  const active = input.is_active === undefined ? before.is_active : input.is_active;
  const [integration] = await deps.sql<Integration>(
    `WITH updated AS (
       UPDATE public.integrations SET name = $2, config = $3::jsonb, is_active = $4, last_error = CASE WHEN $4 AND NOT is_active THEN NULL ELSE last_error END
       WHERE id = $1 RETURNING ${COLUMNS}
     ), audit AS (
       INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary)
       SELECT workspace_id, $5, $6, 'integration.updated', 'integration', id,
              CASE WHEN is_active <> $7 THEN (CASE WHEN is_active THEN 'Turned on ' ELSE 'Paused ' END) || name ELSE 'Edited ' || name END FROM updated
     )
     SELECT * FROM updated`,
    [before.id, input.name === undefined ? before.name : name(input.name), JSON.stringify(config), active, member.actor_id, caller.entryPoint, before.is_active],
  );
  return { integration };
}

export async function deleteIntegration(deps: IntegrationDeps, caller: Caller, input: { integration_id?: unknown }) {
  const { integration, member } = await integrationFor(deps, caller, input.integration_id, true);
  await deps.sql(
    `WITH removed AS (DELETE FROM public.integrations WHERE id = $1 RETURNING id, workspace_id, name)
     INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary)
     SELECT workspace_id, $2, $3, 'integration.disconnected', 'integration', id, 'Disconnected ' || name FROM removed`,
    [integration.id, member.actor_id, caller.entryPoint],
  );
  return { deleted: true, integration_id: integration.id };
}

// Queues a made-up lead (test@example.com) for the worker to deliver, so the person can see
// their tool receive it. The result shows on the integration within a few seconds.
export async function testIntegration(deps: IntegrationDeps, caller: Caller, input: { integration_id?: unknown }) {
  const { integration } = await integrationFor(deps, caller, input.integration_id, true);
  if (integration.kind !== "webhook") throw new ApiError(400, "A test lead would add a made-up subscriber to your list, so tests are for webhooks only. The connection was checked when you made it.");
  const [recent] = await deps.sql<{ n: number }>(`SELECT count(*)::int AS n FROM public.lead_deliveries WHERE integration_id = $1 AND contact_id IS NULL AND created_at > now() - interval '1 minute'`, [integration.id]);
  if (Number(recent?.n) >= 5) throw new ApiError(429, "That's a lot of tests. Wait a minute and try again.");
  const [delivery] = await deps.sql<{ id: string }>(`INSERT INTO public.lead_deliveries (workspace_id, integration_id) VALUES ($1, $2) RETURNING id`, [integration.workspace_id, integration.id]);
  return { queued: true, delivery_id: delivery.id };
}

// The last deliveries to one integration, newest first: when, to which automation, and how it
// went. No addresses: those are on the contact.
export async function integrationDeliveries(deps: IntegrationDeps, caller: Caller, input: { integration_id?: unknown; limit?: unknown }) {
  const { integration } = await integrationFor(deps, caller, input.integration_id, false);
  const limit = Math.min(100, Math.max(1, Number(input.limit ?? 25) || 25));
  const deliveries = await deps.sql(
    `SELECT d.id, d.status, d.attempts, d.error, d.created_at, d.sent_at, d.contact_id IS NULL AS test, d.automation_id,
            (SELECT c.name FROM public.comment_automations c WHERE c.id = d.automation_id) AS automation_name
     FROM public.lead_deliveries d WHERE d.integration_id = $1 ORDER BY d.created_at DESC LIMIT $2`,
    [integration.id, limit],
  );
  return { integration: shown(integration as unknown as Record<string, unknown>), deliveries };
}

// ---- an automation's destinations ----

export type Destination = { integration_id: string; options: { automation_ids?: string[]; tags?: string[] } };

function mailchimpTags(value: unknown) {
  if (value === undefined || value === null) return [];
  const limit = INTEGRATION_LIMITS;
  if (!Array.isArray(value) || value.length > limit.mailchimpTags || value.some((t) => typeof t !== "string" || !t.trim() || t.trim().length > limit.mailchimpTag)) {
    throw new ApiError(400, `mailchimp_tags must be up to ${limit.mailchimpTags} tag names, each up to ${limit.mailchimpTag} characters.`);
  }
  return [...new Set((value as string[]).map((t) => t.trim()))];
}

// Checks the list an automation was given: each integration is this workspace's, named once;
// beehiiv_automation_ids only on a beehiiv one, mailchimp_tags only on a Mailchimp one.
export async function cleanDestinations(sql: Sql, workspaceId: string, value: unknown): Promise<Destination[]> {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ApiError(400, "lead_destinations must be a list of { integration_id }.");
  if (value.length > INTEGRATION_LIMITS.destinations) throw new ApiError(400, `An automation can send its leads to up to ${INTEGRATION_LIMITS.destinations} integrations.`);
  const wanted = value.map((item) => {
    const row = (item ?? {}) as Record<string, unknown>;
    const ids = row.beehiiv_automation_ids;
    if (ids !== undefined && ids !== null && (!Array.isArray(ids) || ids.length > INTEGRATION_LIMITS.beehiivAutomations || ids.some((id) => typeof id !== "string" || !/^aut_[0-9A-Za-z-]{1,80}$/.test(id)))) {
      throw new ApiError(400, `beehiiv_automation_ids must be up to ${INTEGRATION_LIMITS.beehiivAutomations} beehiiv automation ids (aut_…).`);
    }
    return { integration_id: requireUuid(row.integration_id, "Integration"), automation_ids: (ids as string[] | null | undefined) ?? [], tags: mailchimpTags(row.mailchimp_tags) };
  });
  if (new Set(wanted.map((w) => w.integration_id)).size !== wanted.length) throw new ApiError(400, "Each integration can be listed once.");
  if (!wanted.length) return [];
  const known = await sql<{ id: string; kind: IntegrationKind }>(`SELECT id, kind FROM public.integrations WHERE workspace_id = $1 AND id = ANY($2::uuid[])`, [workspaceId, wanted.map((w) => w.integration_id)]);
  const kinds = new Map(known.map((k) => [k.id, k.kind]));
  return wanted.map((w) => {
    const kind = kinds.get(w.integration_id);
    if (!kind) throw new ApiError(404, "That integration was not found in this workspace.");
    if (w.automation_ids.length && kind !== "beehiiv") throw new ApiError(400, "beehiiv_automation_ids only applies to a beehiiv integration.");
    if (w.tags.length && kind !== "mailchimp") throw new ApiError(400, "mailchimp_tags only applies to a Mailchimp integration.");
    return { integration_id: w.integration_id, options: { ...(w.automation_ids.length ? { automation_ids: w.automation_ids } : {}), ...(w.tags.length ? { tags: w.tags } : {}) } };
  });
}

// Replaces an automation's destinations with the given list.
export async function saveDestinations(sql: Sql, automationId: string, workspaceId: string, destinations: Destination[]) {
  await sql(
    `WITH gone AS (DELETE FROM public.automation_destinations WHERE automation_id = $1 AND NOT (integration_id = ANY($3::uuid[])))
     INSERT INTO public.automation_destinations (automation_id, integration_id, workspace_id, options)
     SELECT $1, (d->>'integration_id')::uuid, $2, d->'options' FROM jsonb_array_elements($4::jsonb) d
     ON CONFLICT (automation_id, integration_id) DO UPDATE SET options = EXCLUDED.options`,
    [automationId, workspaceId, destinations.map((d) => d.integration_id), JSON.stringify(destinations)],
  );
}

// An automation's destinations as the API shows them.
export const DESTINATIONS_SQL = (alias: string) => `
  (SELECT coalesce(jsonb_agg(jsonb_build_object('integration_id', i.id, 'kind', i.kind, 'name', i.name, 'is_active', i.is_active,
            'beehiiv_automation_ids', coalesce(ad.options->'automation_ids', '[]'::jsonb),
            'mailchimp_tags', coalesce(ad.options->'tags', '[]'::jsonb)) ORDER BY i.created_at), '[]'::jsonb)
   FROM public.automation_destinations ad JOIN public.integrations i ON i.id = ad.integration_id WHERE ad.automation_id = ${alias}.id) AS lead_destinations`;
