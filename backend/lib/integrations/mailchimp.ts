// Mailchimp: connected by signing in at Mailchimp (OAuth 2), never with a pasted key. The
// person starts on the Integrations page, approves Post Social at Mailchimp, and comes back
// to /oauth/mailchimp/callback, which finishes the connection as the same signed-in person.
// Mailchimp's access doesn't expire; it is sealed like every other integration's secret.
// Collected emails then join the chosen audience (worker/src/leads/deliver.ts). Web only: an
// AI agent can't sign in at Mailchimp, so it uses the connection the person made.
import { ApiError, isAgentCaller, membership, requireUuid, type Caller } from "../access";
import { importKey, open, seal } from "../connections/crypto";
import { COLUMNS, belowLimit, integrationFor, mailchimpReady, name, sealingKey, type Integration, type IntegrationDeps } from "./integrations";

const AUTHORIZE_URL = "https://login.mailchimp.com/oauth2/authorize";
const TOKEN_URL = "https://login.mailchimp.com/oauth2/token";
const METADATA_URL = "https://login.mailchimp.com/oauth2/metadata";
// Each Mailchimp account lives in one data center, named in its API address (us6, us21...).
// Only an address of this shape is ever saved or called.
export const MAILCHIMP_API = /^https:\/\/[a-z]{2,4}[0-9]{1,3}\.api\.mailchimp\.com$/;
const STATE_MINUTES = 15;
const REFUSED = "Mailchimp no longer accepts this connection. Disconnect it and connect Mailchimp again.";
const EXPIRED = "That Mailchimp sign-in has expired. Start again from the Integrations page.";

export type MailchimpAudience = { id: string; name: string; members: number; double_optin: boolean };

export const mailchimpRedirect = (webAppUrl: string) => `${webAppUrl.replace(/\/+$/, "")}/oauth/mailchimp/callback`;

function settings(deps: IntegrationDeps) {
  if (!mailchimpReady(deps)) throw new ApiError(503, "Mailchimp can't be connected here yet. Contact support.");
  return { clientId: deps.setting!("MAILCHIMP_CLIENT_ID"), clientSecret: deps.setting!("MAILCHIMP_CLIENT_SECRET"), redirect: mailchimpRedirect(deps.webAppUrl!) };
}

function person(caller: Caller) {
  if (isAgentCaller(caller)) throw new ApiError(403, "Mailchimp is connected on the Integrations page in Post Social, because the person signs in at Mailchimp there.");
  return caller.userId;
}

// Where to send the person to approve Post Social at Mailchimp. `state` names the workspace
// and the person, sealed so it can't be read or changed, and is good for 15 minutes.
export async function mailchimpStart(deps: IntegrationDeps, caller: Caller, input: { workspace_id?: unknown }, now: () => number = Date.now) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  const userId = person(caller);
  await membership(deps.sql, caller, workspaceId, true, "Reviewers cannot change integrations.");
  const { clientId, redirect } = settings(deps);
  await belowLimit(deps.sql, workspaceId);
  const sealed = await seal({ w: workspaceId, u: userId, exp: now() + STATE_MINUTES * 60_000 }, await sealingKey(deps));
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirect);
  url.searchParams.set("state", `${sealed.initializationVector}.${sealed.encryptedPayload}`);
  return { url: url.toString() };
}

async function readState(deps: IntegrationDeps, value: unknown, now: () => number) {
  const [iv, payload, extra] = typeof value === "string" ? value.split(".") : [];
  if (!iv || !payload || extra !== undefined) throw new ApiError(400, EXPIRED);
  const state = await open<{ w: string; u: string; exp: number }>({ initializationVector: iv, encryptedPayload: payload }, await sealingKey(deps)).catch(() => null);
  if (!state || typeof state.exp !== "number" || state.exp < now()) throw new ApiError(400, EXPIRED);
  return state;
}

// One read from Mailchimp's API with the account's access.
async function mailchimp(deps: IntegrationDeps, api: string, token: string, path: string) {
  if (!MAILCHIMP_API.test(api)) throw new ApiError(409, REFUSED);
  const response = await (deps.http ?? fetch)(`${api}/3.0/${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!response) throw new ApiError(502, "Mailchimp didn't answer. Try again in a minute.");
  if (response.status === 401 || response.status === 403) throw new ApiError(409, REFUSED);
  if (!response.ok) throw new ApiError(502, `Mailchimp answered ${response.status}. Try again in a minute.`);
  return (await response.json().catch(() => ({}))) as Record<string, unknown>;
}

async function audiences(deps: IntegrationDeps, api: string, token: string): Promise<MailchimpAudience[]> {
  const found = await mailchimp(deps, api, token, "lists?count=100&fields=lists.id,lists.name,lists.double_optin,lists.stats.member_count");
  return ((found.lists ?? []) as Array<Record<string, unknown>>)
    .map((list) => ({
      id: String(list.id ?? ""),
      name: String(list.name ?? list.id ?? ""),
      members: Number((list.stats as { member_count?: number } | undefined)?.member_count ?? 0),
      double_optin: list.double_optin === true,
    }))
    .filter((list) => /^[0-9a-z]{1,40}$/i.test(list.id));
}

// The person is back from Mailchimp with a code: it is swapped for the account's access, the
// account's API address is read, and the connection is saved on the account's first audience
// (most accounts have one; another can be chosen afterwards).
export async function mailchimpFinish(deps: IntegrationDeps, caller: Caller, input: { code?: unknown; state?: unknown }, now: () => number = Date.now) {
  const userId = person(caller);
  const state = await readState(deps, input.state, now);
  // The person finishing must be the one who started: a link passed to someone else connects nothing.
  if (state.u !== userId) throw new ApiError(400, EXPIRED);
  const member = await membership(deps.sql, caller, state.w, true, "Reviewers cannot change integrations.");
  if (typeof input.code !== "string" || !input.code || input.code.length > 500) throw new ApiError(400, "Mailchimp didn't finish the sign-in. Start again from the Integrations page.");
  const { clientId, clientSecret, redirect } = settings(deps);
  await belowLimit(deps.sql, state.w);
  const http = deps.http ?? fetch;

  const exchanged = await http(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, code: input.code }).toString(),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const token = exchanged?.ok ? String(((await exchanged.json().catch(() => ({}))) as { access_token?: unknown }).access_token ?? "") : "";
  if (!token) throw new ApiError(400, "Mailchimp didn't finish the sign-in. Start again from the Integrations page.");

  const described = await http(METADATA_URL, { headers: { Authorization: `OAuth ${token}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const account = (described?.ok ? await described.json().catch(() => ({})) : {}) as { dc?: unknown; api_endpoint?: unknown; accountname?: unknown };
  const api = typeof account.api_endpoint === "string" && MAILCHIMP_API.test(account.api_endpoint) ? account.api_endpoint : `https://${String(account.dc ?? "")}.api.mailchimp.com`;
  if (!MAILCHIMP_API.test(api)) throw new ApiError(502, "Mailchimp didn't say where this account lives. Try again in a minute.");

  const lists = await audiences(deps, api, token);
  if (!lists.length) throw new ApiError(400, "This Mailchimp account has no audience yet. Create one in Mailchimp, then connect again.");
  const sealed = await seal({ accessToken: token }, await sealingKey(deps));
  const config = { account_name: typeof account.accountname === "string" ? account.accountname.slice(0, 120) : null, api_endpoint: api, audience_id: lists[0].id, audience_name: lists[0].name };
  const [integration] = await deps.sql<Integration>(
    `WITH created AS (
       INSERT INTO public.integrations (workspace_id, kind, name, config, encrypted_payload, initialization_vector, created_by_actor_id)
       VALUES ($1, 'mailchimp', $2, $3::jsonb, $4, $5, $6) RETURNING ${COLUMNS}
     ), audit AS (
       INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary)
       SELECT $1, $6, $7, 'integration.connected', 'integration', id, 'Connected ' || name FROM created
     )
     SELECT * FROM created`,
    [state.w, name(undefined, `Mailchimp: ${lists[0].name}`), JSON.stringify(config), sealed.encryptedPayload, sealed.initializationVector, member.actor_id, caller.entryPoint],
  );
  return { integration, audiences: lists };
}

async function connection(deps: IntegrationDeps, caller: Caller, integrationId: unknown, write: boolean) {
  const found = await integrationFor(deps, caller, integrationId, write);
  if (found.integration.kind !== "mailchimp") throw new ApiError(400, "That integration isn't a Mailchimp connection.");
  const { accessToken } = await open<{ accessToken: string }>(
    { encryptedPayload: found.integration.encrypted_payload, initializationVector: found.integration.initialization_vector },
    await importKey(deps.setting?.("CREDENTIAL_ENCRYPTION_KEY")),
  );
  return { ...found, token: accessToken, api: found.integration.config.api_endpoint ?? "" };
}

// The account's audiences, to choose which one collected emails join.
export async function mailchimpAudiences(deps: IntegrationDeps, caller: Caller, input: { integration_id?: unknown }) {
  const { integration, token, api } = await connection(deps, caller, input.integration_id, false);
  return { audiences: await audiences(deps, api, token), audience_id: integration.config.audience_id ?? null };
}

// Changes the audience collected emails join. Its name follows, unless the person renamed the integration.
export async function setMailchimpAudience(deps: IntegrationDeps, caller: Caller, input: { integration_id?: unknown; audience_id?: unknown }) {
  const { integration: before, member, token, api } = await connection(deps, caller, input.integration_id, true);
  const chosen = (await audiences(deps, api, token)).find((list) => list.id === input.audience_id);
  if (!chosen) throw new ApiError(400, "Choose one of this Mailchimp account's audiences.");
  const label = before.name === `Mailchimp: ${before.config.audience_name}` ? name(undefined, `Mailchimp: ${chosen.name}`) : before.name;
  const [integration] = await deps.sql<Integration>(
    `WITH updated AS (
       UPDATE public.integrations SET name = $2, config = $3::jsonb WHERE id = $1 RETURNING ${COLUMNS}
     ), audit AS (
       INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary)
       SELECT workspace_id, $4, $5, 'integration.updated', 'integration', id, 'Changed the Mailchimp audience of ' || name FROM updated
     )
     SELECT * FROM updated`,
    [before.id, label, JSON.stringify({ ...before.config, audience_id: chosen.id, audience_name: chosen.name }), member.actor_id, caller.entryPoint],
  );
  return { integration };
}
