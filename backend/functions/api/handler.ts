// HTTP layer for the `api` InsForge function:
//   /v1/...            REST API (Authorization: Bearer <API key or OAuth access token>)
//   /v1/openapi.json   the API description (public)
//   /mcp               MCP server (streamable HTTP), same credentials (the tool list alone is public)
//   /.well-known/...   OAuth discovery for AI apps (public)
//   /oauth/register, /oauth/token, /oauth/revoke   OAuth endpoints for AI apps
//   /oauth/consent     the consent page's decision, with the person's sign-in token
//   /keys              API keys and connected apps for the web app, with the person's sign-in token
//   /waitlist          the landing page's waitlist (public, POST {email})
//   /internal/limits   sign-in and password-reset limits, for our website only (shared secret)
//   /stripe/webhook    subscription changes from Stripe (signed)
//   /l/{code}          a tracked link from an automation's DM: counts the click, then redirects (public)
import { isPageRead, pageActions } from "../../lib/api/pages";
import { ApiError, type AgentCaller, type Caller, type Sql } from "../../lib/access";
import { callerForKey, keyActions } from "../../lib/api/keys";
import { handleMcp, toolListWithoutSignIn } from "../../lib/api/mcp";
import { openApiDocument } from "../../lib/api/openapi";
import { bodyInput, describeError, errorBody, handleRest } from "../../lib/api/rest";
import { availableOperations, type ApiDeps } from "../../lib/api/operations";
import type { SignedInUser } from "../../lib/insforge-admin";
import { trimTrailingSlashes } from "../../lib/text";
import {
  authorizationServerMetadata,
  callerForAccessToken,
  checkAuthorization,
  decideAuthorization,
  endpoints,
  exchangeToken,
  grantActions,
  OAuthError,
  protectedResourceMetadata,
  registerClient,
  revokeToken,
  type AuthorizeParams,
} from "../../lib/oauth/server";
import { usageReport } from "../../lib/usage";
import { provisionWorkspace } from "../../lib/signup";
import { optOut, validLinkToken } from "../../lib/nudges";
import { chargesFromSetting } from "../../lib/automation-billing";
import { billingActions, handleStripeEvent, verifyStripeSignature } from "../../lib/billing";
import { billingOverview } from "../../lib/billing-overview";
import { mediaLinks } from "../../lib/media/links";
import { tiktokCreatorInfo } from "../../lib/connections/tiktok-creator";
import { listAnalytics, postAnalytics, refreshAnalytics } from "../../lib/analytics";
import { analyticsDashboard } from "../../lib/analytics-dashboard";
import { deleteComment, dmCommenter, getConversation, hideComment, listComments, exportContactEmails, listContacts, listConversations, replyToComment, sendMessage, setConversationStatus, updateContact } from "../../lib/inbox/inbox";
import { beehiivAutomations, beehiivPublications, connectBeehiiv, createWebhook, deleteIntegration, integrationDeliveries, listIntegrations, testIntegration, updateIntegration } from "../../lib/integrations/integrations";
import { mailchimpAudiences, mailchimpFinish, mailchimpStart, setMailchimpAudience } from "../../lib/integrations/mailchimp";
import { automationPosts, createAutomation, deleteAutomation, getAutomation, inboxOn, listAutomations, updateAutomation, type InboxDeps } from "../../lib/inbox/automations";
import { addYouTubeCaptions, deleteYouTubeCaptions, listYouTubeCaptions } from "../../lib/youtube/captions";
import { deleteYouTubePlaylist, listYouTubePlaylistVideos, moveInYouTubePlaylist, removeFromYouTubePlaylist, removeYouTubePlaylistCover, setYouTubePlaylistCover, updateYouTubePlaylist } from "../../lib/youtube/playlists";
import { createYouTubePlaylist, deleteYouTubeVideo, getYouTubeVideo, listYouTubePlaylists, listYouTubeVideos, updateYouTubeVideo } from "../../lib/youtube/videos";
import { originAllowed } from "../media/handler";
import { joinWaitlist } from "../../lib/waitlist";
import { reportError } from "../../lib/telemetry";
import { RateLimitError, clientIp, enforceLimit, fromOurWebsite, hashId, peekLimit, retryHeaders, takeLimit } from "../../lib/rate-limit";

export type ApiHandlerDeps = ApiDeps & {
  callerForKey: typeof callerForKey;
  callerForAccessToken: typeof callerForAccessToken;
  userForToken: (token: string | null) => Promise<SignedInUser | null>;
  allowedOrigins: string[];
  publicApiUrl: string; // where developers reach the API, e.g. https://www.postsocial.xyz/api
  // Shared with our website, which forwards visitors' addresses (rate limits per address).
  proxySecret?: string | null;
  stripeWebhookSecret?: string | null;
  // Sign-in emails of Post Social's own admins (ADMIN_EMAILS): the only people who can read
  // billing across every workspace. Empty or missing: nobody can.
  adminEmails?: string[];
};

const MAX_PATH_LENGTH = 512;

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

// Someone (or an AI's browser tool) opened the MCP address in a browser. Explain what it
// is instead of showing a bare error. MCP clients ask for JSON or an event stream, not HTML.
const wantsHtml = (request: Request) => /text\/html/i.test(request.headers.get("accept") ?? "");

function mcpBrowserPage(webAppUrl: string) {
  const site = trimTrailingSlashes(webAppUrl);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Post Social MCP server</title>
<style>body{margin:0;background:#0e0b1a;color:#ece8f6;font:15px/1.6 system-ui,sans-serif}main{max-width:560px;margin:12vh auto;padding:0 20px}h1{font-size:20px;font-weight:600;margin:0 0 8px}p{color:#b8b0cc;margin:0 0 14px}code{background:#1c1630;border:1px solid #2e2648;border-radius:6px;padding:2px 6px;color:#ece8f6}a{color:#c9b3ff}</style></head>
<body><main><h1>This is Post Social's address for AI apps</h1>
<p>It works: AI apps connect here to post and schedule for you. There's nothing to see in a browser.</p>
<p>To connect, paste <code>${site}/mcp</code> into your AI app's connector settings (Claude, ChatGPT, Codex, Grok, Muse and others).</p>
<p>Step-by-step setup for each app: <a href="${site}/docs/connect">${site}/docs/connect</a></p></main></body></html>`;
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

const bearer = (request: Request) => request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;

// OAuth discovery and token endpoints are called from AI apps, some running in a browser.
const OPEN_CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version" };

const allActions = { ...keyActions, ...grantActions, usage: usageReport, provision_workspace: provisionWorkspace };

async function agentFor(deps: ApiHandlerDeps, request: Request, entryPoint: "api" | "mcp"): Promise<AgentCaller | null> {
  const token = bearer(request);
  if (token?.startsWith("ps_at_")) return deps.callerForAccessToken(deps.sql, token, entryPoint);
  return deps.callerForKey(deps.sql, token, entryPoint);
}

export function createApiHandler(deps: ApiHandlerDeps) {
  const issuer = deps.webAppUrl;
  // The 401 tells an AI app where to find out how to sign in (MCP authorization spec).
  const unauthorized = (message: string) =>
    json(401, errorBody(401, message), { ...OPEN_CORS, "WWW-Authenticate": `Bearer realm="Post Social", resource_metadata="${endpoints(issuer).resourceMetadata}"` });

  return async function handle(request: Request): Promise<Response> {
    // The function may be reached directly (/v1/...) or through the web domain (/api/v1/...).
    const pathname = new URL(request.url).pathname;
    // No address here is anywhere near this long; refuse before any parsing.
    if (pathname.length > MAX_PATH_LENGTH) return json(404, errorBody(404, "No such endpoint. See /v1/openapi.json."));
    const path = trimTrailingSlashes(pathname).replace(/^\/api(?=\/)/, "") || "/";

    if (path.startsWith("/avatars/")) return avatarRoute(deps, request, path);
    if (path.startsWith("/l/")) return linkRoute(deps, request, path);
    if (path === "/keys") return personRoute(deps, request);
    if (path === "/oauth/consent") return consentRoute(deps, request);
    if (path === "/waitlist") return waitlistRoute(deps, request);
    if (path === "/email/unsubscribe") return unsubscribeRoute(deps, request);
    if (path === "/internal/limits") return internalLimitsRoute(deps, request);
    if (path === "/stripe/webhook") return stripeWebhookRoute(deps, request);

    if (request.method === "OPTIONS" && (path.startsWith("/.well-known/") || path.startsWith("/oauth/") || path === "/mcp")) {
      return new Response(null, { status: 204, headers: OPEN_CORS });
    }
    if (path.startsWith("/.well-known/oauth-protected-resource")) {
      return json(200, protectedResourceMetadata(issuer, path.slice("/.well-known/oauth-protected-resource".length)), OPEN_CORS);
    }
    if (path.startsWith("/.well-known/oauth-authorization-server")) return json(200, authorizationServerMetadata(issuer), OPEN_CORS);
    if (path === "/oauth/register" || path === "/oauth/token" || path === "/oauth/revoke") return oauthRoute(deps, request, path, issuer);

    if (path === "/v1/openapi.json" && request.method === "GET") {
      return json(200, openApiDocument(`${deps.publicApiUrl}`, availableOperations(deps)), { "Access-Control-Allow-Origin": "*" });
    }

    if (path === "/mcp") {
      if (request.method === "GET" && wantsHtml(request)) return mcpBrowserPage(deps.webAppUrl);
      if (request.method !== "POST") return json(405, errorBody(405, "This MCP server answers POST requests only (no event stream)."), { Allow: "POST" });
      const flood = await addressLimit(deps, request);
      if (flood) return json(429, errorBody(429, "Too many requests from this network. Try again shortly."), { ...OPEN_CORS, "Retry-After": String(flood) });
      const caller = await agentFor(deps, request, "mcp");
      if (!caller) {
        // With no credentials at all, the tool list alone is answered (see toolListWithoutSignIn).
        // A key or token that is wrong or expired always gets the 401, so the app renews it.
        const tools = request.headers.has("authorization") ? null : toolListWithoutSignIn(deps, await smallJsonBody(request, 4096));
        if (tools) return json(200, tools, OPEN_CORS);
        return unauthorized("Sign in to Post Social, or send an API key: Authorization: Bearer ps_live_...");
      }
      if (caller.overLimit) return json(429, errorBody(429, caller.overLimit), { ...OPEN_CORS, "Retry-After": secondsToMidnightUtc() });
      const wait = await takeLimit(deps.sql, "api_credential", caller.credentialId);
      if (wait) return json(429, errorBody(429, tooFast(wait)), { ...OPEN_CORS, "Retry-After": String(wait) });
      let message: unknown;
      try {
        message = await bodyInputAllowingArrays(request);
      } catch {
        return json(400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "The body is not valid JSON." } });
      }
      const reply = await handleMcp(deps, caller, message);
      return reply === null ? new Response(null, { status: 202, headers: OPEN_CORS }) : json(200, reply, OPEN_CORS);
    }

    if (path === "/v1" || path.startsWith("/v1/")) {
      const flood = await addressLimit(deps, request);
      if (flood) return json(429, errorBody(429, "Too many requests from this network. Try again shortly."), { "Retry-After": String(flood) });
      const caller = await agentFor(deps, request, "api");
      if (!caller) return unauthorized("Send a valid API key: Authorization: Bearer ps_live_... Create one in Post Social under API keys.");
      if (caller.overLimit) return json(429, errorBody(429, caller.overLimit), { "Retry-After": secondsToMidnightUtc() });
      const wait = await takeLimit(deps.sql, "api_credential", caller.credentialId);
      if (wait) return json(429, errorBody(429, tooFast(wait)), { "Retry-After": String(wait) });
      const result = await handleRest(deps, caller, request, path);
      return json(result.status, result.body, result.headers);
    }

    return json(404, errorBody(404, "Not found. The API lives under /v1 and the MCP server at /mcp."));
  };
}

async function waitlistRoute(deps: ApiHandlerDeps, request: Request) {
  if (request.method !== "POST") return json(405, errorBody(405, "Send a POST with {\"email\": ...}."), { Allow: "POST" });
  try {
    await enforceLimit(deps.sql, "waitlist_ip", await hashId(clientIp(request, deps.proxySecret), deps.proxySecret), "Too many sign-ups from this network. Try again later.");
    const text = await request.text();
    if (text.length > 2048) throw new ApiError(413, "The request is too large.");
    let input: unknown;
    try {
      input = JSON.parse(text);
    } catch {
      throw new ApiError(400, "The body is not valid JSON.");
    }
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new ApiError(400, "Send a JSON object with an email.");
    return json(200, await joinWaitlist(deps.sql, input as Record<string, unknown>));
  } catch (error) {
    if (error instanceof ApiError) return json(error.status, errorBody(error.status, error.message), retryHeaders(error));
    reportError(error, { area: "waitlist" });
    return json(500, errorBody(500, "Joining the waitlist failed. Try again."));
  }
}

// The unsubscribe link at the bottom of nudge emails: the web page posts its signed user id
// here. No sign-in needed; the signature is the proof. Saying it twice is fine.
async function unsubscribeRoute(deps: ApiHandlerDeps, request: Request) {
  if (request.method !== "POST") return json(405, errorBody(405, "Send a POST with {\"u\": ..., \"t\": ...}."), { Allow: "POST" });
  let secret = "";
  try {
    secret = deps.setting?.("EMAIL_LINK_SECRET") ?? "";
  } catch {
    // Not set up in this environment.
  }
  if (!secret) return json(404, errorBody(404, "Not found."));
  try {
    const text = await request.text();
    if (text.length > 1024) throw new ApiError(413, "The request is too large.");
    let input: { u?: unknown; t?: unknown } | null = null;
    try { input = JSON.parse(text); } catch { /* answered below */ }
    const userId = typeof input?.u === "string" ? input.u : "";
    const token = typeof input?.t === "string" ? input.t : "";
    if (!(await validLinkToken(secret, userId, token))) throw new ApiError(400, "This unsubscribe link isn't valid. Use the link from the email, or write to support@postsocial.xyz.");
    await optOut(deps.sql, userId);
    return json(200, { unsubscribed: true });
  } catch (error) {
    if (error instanceof ApiError) return json(error.status, errorBody(error.status, error.message));
    reportError(error, { area: "unsubscribe" });
    return json(500, errorBody(500, "Unsubscribing failed. Try again, or write to support@postsocial.xyz."));
  }
}

// Stripe tells us when a subscription starts, changes or ends. Signed with the endpoint's
// secret; anything unsigned or stale is refused.
async function stripeWebhookRoute(deps: ApiHandlerDeps, request: Request) {
  if (request.method !== "POST" || !deps.stripeWebhookSecret) return json(404, errorBody(404, "Not found."));
  const body = await request.text();
  if (body.length > 512 * 1024 || !(await verifyStripeSignature(body, request.headers.get("stripe-signature"), deps.stripeWebhookSecret))) {
    return json(400, errorBody(400, "Bad signature."));
  }
  try {
    const result = await handleStripeEvent({ sql: deps.sql, stripe: deps.stripe ?? null, webAppUrl: deps.webAppUrl }, JSON.parse(body));
    return json(200, { received: true, ...result });
  } catch (error) {
    reportError(error, { area: "stripe webhook" });
    // A 500 makes Stripe retry later.
    return json(500, errorBody(500, "Could not record the event."));
  }
}

const tooFast = (wait: number) => `Too many requests from this key or app. Wait ${wait} seconds, then try again.`;

// Sign-in, sign-up and password-reset limits, checked by our website before it talks to the sign-in
// service. Only callers holding the shared proxy secret may use it.
async function internalLimitsRoute(deps: ApiHandlerDeps, request: Request) {
  if (request.method !== "POST" || !fromOurWebsite(request, deps.proxySecret)) return json(404, errorBody(404, "Not found."));
  try {
    const body = await bodyInput(request);
    const ip = await hashId(clientIp(request, deps.proxySecret), deps.proxySecret);
    const email = typeof body.email === "string" && body.email.trim() ? await hashId(body.email, deps.proxySecret) : null;
    const emailAndIp = email ? await hashId(`${email}|${ip}`, deps.proxySecret) : null;
    // Before the password or code is checked: per network, per email-and-network, and whether
    // the email's failure backstop is already used up (looked at, not counted). After a wrong
    // password or code, the website reports the failure (signin_failed, reset_complete_failed),
    // and only those count toward the email-only backstop.
    if (body.check === "signin") {
      await enforceLimit(deps.sql, "signin_ip", ip);
      if (emailAndIp) await enforceLimit(deps.sql, "signin_email_ip", emailAndIp);
      if (email) await refuseIfUsedUp(deps.sql, "signin_email_failed", email);
    } else if (body.check === "signin_failed") {
      if (email) await takeLimit(deps.sql, "signin_email_failed", email);
    } else if (body.check === "signup") {
      await enforceLimit(deps.sql, "signup_ip", ip);
    } else if (body.check === "reset_request") {
      await enforceLimit(deps.sql, "reset_request_ip", ip);
      // Over the per-email cap: answer as usual but send nothing, so a stranger can neither
      // fill someone's inbox nor turn the form into an error for them.
      if (email && (await takeLimit(deps.sql, "reset_request_email", email)) > 0) return json(200, { ok: true, send: false });
    } else if (body.check === "reset_complete") {
      if (emailAndIp) await enforceLimit(deps.sql, "reset_complete_email_ip", emailAndIp);
      if (email) await refuseIfUsedUp(deps.sql, "reset_complete_email_failed", email);
    } else if (body.check === "reset_complete_failed") {
      if (email) await takeLimit(deps.sql, "reset_complete_email_failed", email);
    } else {
      throw new ApiError(400, "Unknown check.");
    }
    return json(200, { ok: true, send: true });
  } catch (error) {
    const { status, message } = describeError(error);
    return json(status, errorBody(status, message), retryHeaders(error));
  }
}

async function refuseIfUsedUp(sql: Sql, name: "signin_email_failed" | "reset_complete_email_failed", id: string) {
  const wait = await peekLimit(sql, name, id);
  if (wait > 0) throw new RateLimitError(wait);
}

// Every /v1 and /mcp request, per address, before the key or token is looked up.
async function addressLimit(deps: ApiHandlerDeps, request: Request): Promise<number> {
  return takeLimit(deps.sql, "api_ip", await hashId(clientIp(request, deps.proxySecret), deps.proxySecret));
}

function secondsToMidnightUtc(now = Date.now()) {
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return String(Math.ceil((next.getTime() - now) / 1000));
}

async function bodyInputAllowingArrays(request: Request) {
  const text = await request.text();
  if (text.length > 256 * 1024) throw new Error("too large");
  return JSON.parse(text) as unknown;
}

// The body as JSON when it is at most maxBytes, otherwise null. It stops reading at the limit,
// so someone who hasn't signed in can't make the service take in a large body.
async function smallJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(maxBytes);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > maxBytes) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(bytes.subarray(0, size))) as unknown;
  } catch {
    return null;
  }
}

// Token and revocation requests are form-encoded (some apps send JSON; both are accepted).
async function formInput(request: Request): Promise<Record<string, string | undefined>> {
  const text = await request.text();
  if (text.length > 16 * 1024) throw new OAuthError("invalid_request", "The request is too large.");
  if ((request.headers.get("content-type") ?? "").includes("application/json")) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, typeof v === "string" ? v : undefined]));
    } catch {
      throw new OAuthError("invalid_request", "The body is not valid JSON.");
    }
  }
  return Object.fromEntries(new URLSearchParams(text));
}

async function oauthRoute(deps: ApiHandlerDeps, request: Request, path: string, issuer: string) {
  if (request.method !== "POST") return json(405, { error: "invalid_request", error_description: "Use POST." }, { ...OPEN_CORS, Allow: "POST" });
  try {
    const ipId = await hashId(clientIp(request, deps.proxySecret), deps.proxySecret);
    await enforceLimit(deps.sql, path === "/oauth/register" ? "oauth_register_ip" : "oauth_token_ip", ipId);
    if (path === "/oauth/register") {
      const body = (await bodyInput(request).catch(() => {
        throw new OAuthError("invalid_client_metadata", "Send the registration as a JSON object.");
      })) as Record<string, unknown>;
      return json(201, await registerClient(deps.sql, body), OPEN_CORS);
    }
    const form = await formInput(request);
    if (path === "/oauth/token") return json(200, await exchangeToken(deps.sql, issuer, form), { ...OPEN_CORS, Pragma: "no-cache" });
    return json(200, await revokeToken(deps.sql, form), OPEN_CORS);
  } catch (error) {
    if (error instanceof OAuthError) return json(error.status, { error: error.error, error_description: error.description }, OPEN_CORS);
    if (error instanceof ApiError && error.status === 429) return json(429, { error: "temporarily_unavailable", error_description: error.message }, { ...OPEN_CORS, ...retryHeaders(error) });
    const { status } = describeError(error);
    return json(status >= 500 ? 500 : 400, { error: status >= 500 ? "server_error" : "invalid_request", error_description: "The request could not be completed." }, OPEN_CORS);
  }
}

// The consent page (a server action in the web app) checks a sign-in request and records
// the person's decision. Only the web app's server calls this, with the person's token.
async function consentRoute(deps: ApiHandlerDeps, request: Request) {
  if (request.method !== "POST") return json(405, errorBody(405, "Use POST."));
  const user = await deps.userForToken(bearer(request));
  if (!user) return json(401, errorBody(401, "Sign in to approve an app."));
  try {
    await enforceLimit(deps.sql, "consent_user", user.id);
    const body = await bodyInput(request);
    const params = (body.params ?? {}) as AuthorizeParams;
    if (body.action === "check") {
      const { client, redirect, readOnly } = await checkAuthorization(deps.sql, deps.webAppUrl, params, undefined, user.id);
      if (redirect) return json(200, { redirect });
      let redirectHost = "";
      try {
        const target = new URL(params.redirect_uri!);
        redirectHost = target.protocol === "https:" || target.protocol === "http:" ? target.host : `${target.protocol}//`;
      } catch {
        // already validated
      }
      // read_only: the app asked for read access alone, so the consent screen offers nothing wider.
      return json(200, { client_name: client.client_name, client_uri: client.client_uri, redirect_host: redirectHost, read_only: readOnly });
    }
    if (body.action === "decide") {
      return json(200, await decideAuthorization(deps.sql, deps.webAppUrl, { id: user.id, name: user.name }, { ...params, workspace_id: body.workspace_id, approve: body.approve, read_only: body.read_only }));
    }
    throw new ApiError(400, "Unknown action. Use check or decide.");
  } catch (error) {
    if (error instanceof OAuthError) return json(400, { error: { code: error.error, message: error.description } });
    const { status, message } = describeError(error);
    return json(status, errorBody(status, message), retryHeaders(error));
  }
}

// A tracked link from an automation's DM (/l/<code>): counts the click and sends the person on.
// No sign-in: the code is unguessable and only leads to the link the creator chose.
async function linkRoute(deps: ApiHandlerDeps, request: Request, path: string) {
  if (request.method !== "GET" && request.method !== "HEAD") return json(405, errorBody(405, "Use GET."), { Allow: "GET, HEAD" });
  const match = path.match(/^\/l\/([A-Za-z0-9]{10})$/);
  const [row] = match
    ? await deps.sql<{ record_link_click: string | null }>(`SELECT public.record_link_click($1)`, [match[1]]).catch(() => [])
    : [];
  const url = row?.record_link_click;
  if (!url) return new Response("This link has expired.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

// Web app only: API keys and connected apps, with the person's sign-in token.
// A connected account's saved profile picture (/avatars/<account id>/<version>), sent on
// to a short-lived storage link. No sign-in: the platforms show these pictures publicly,
// and the account id is unguessable. The version is part of the address so a new picture
// gets a new address and the redirect can be cached.
async function avatarRoute(deps: ApiHandlerDeps, request: Request, path: string) {
  if (request.method !== "GET" && request.method !== "HEAD") return json(405, errorBody(405, "Use GET."), { Allow: "GET, HEAD" });
  const match = path.match(/^\/avatars\/([0-9a-f-]{36})\/([0-9a-f]{16})$/i);
  if (!match) return json(404, errorBody(404, "No such picture."));
  const [row] = await deps.sql<{ avatar_key: string }>(
    `SELECT avatar_key FROM public.connected_accounts WHERE id = $1 AND health <> 'disconnected' AND avatar_key IS NOT NULL`,
    [match[1]],
  ).catch(() => []);
  if (!row || !row.avatar_key.includes(`/${match[2].toLowerCase()}.`)) return json(404, errorBody(404, "No such picture."));
  const link = await deps.r2.presignGet(row.avatar_key, 2 * 60 * 60);
  return new Response(null, { status: 302, headers: { Location: link, "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" } });
}

async function personRoute(deps: ApiHandlerDeps, request: Request) {
  const origin = request.headers.get("origin");
  const cors: Record<string, string> = { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", Vary: "Origin" };
  if (origin && originAllowed(origin, deps.allowedOrigins)) cors["Access-Control-Allow-Origin"] = origin;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json(405, errorBody(405, "Use POST."), cors);
  const user = await deps.userForToken(bearer(request));
  if (!user) return json(401, errorBody(401, "Sign in to manage API keys and connected apps."), cors);
  try {
    const body = await bodyInput(request);
    const name = String(body.action);
    await enforceLimit(deps.sql, isPageRead(name) ? "person_read" : "person_user", user.id);
    // Stats actions exist only where stats are switched on.
    const statsActions = deps.analyticsPlatforms.length
      ? {
          analytics: (sql: Sql, caller: Caller, input: Record<string, unknown>) => listAnalytics(sql, caller, deps.analyticsPlatforms, input as { workspace_id: string }),
          post_analytics: (sql: Sql, caller: Caller, input: Record<string, unknown>) => postAnalytics(sql, caller, deps.analyticsPlatforms, input),
          refresh_analytics: (sql: Sql, caller: Caller, input: Record<string, unknown>) => refreshAnalytics(sql, caller, deps.analyticsPlatforms, input as { workspace_id: string }),
          analytics_dashboard: (sql: Sql, caller: Caller, input: Record<string, unknown>) => analyticsDashboard(sql, caller, deps.analyticsPlatforms, input as { workspace_id: string }),
        }
      : {};
    const mediaActions = {
      media_links: (sql: Sql, caller: Caller, input: Record<string, unknown>) => mediaLinks(sql, deps.r2, caller, input),
      tiktok_creator_info: (sql: Sql, caller: Caller, input: Record<string, unknown>) => {
        if (!deps.setting) throw new ApiError(503, "TikTok settings can't be read here.");
        return tiktokCreatorInfo({ sql, setting: deps.setting }, caller, input);
      },
    };
    const billing = billingActions({ sql: deps.sql, stripe: deps.stripe ?? null, webAppUrl: deps.webAppUrl, allowedOrigins: deps.allowedOrigins, automationChargesFrom: chargesFromSetting(deps.setting) });
    // Billing across every workspace, for our own admins only (the check is in billingOverview).
    const ownerActions = {
      billing_overview: (_sql: Sql, caller: Caller) => billingOverview({ sql: deps.sql, stripe: deps.stripe ?? null, admins: deps.adminEmails ?? [], automationChargesFrom: chargesFromSetting(deps.setting) }, caller),
    };
    const inbox: InboxDeps = { sql: deps.sql, inbox: deps.inbox ?? { all: false, workspaces: [] }, setting: deps.setting };
    // The service's own database access: integrations are server-only tables, like automations.
    const integrations = { sql: deps.sql, setting: deps.setting, webAppUrl: deps.webAppUrl };
    const inboxActions = {
      inbox_status: async (_sql: Sql, _caller: Caller, input: Record<string, unknown>) => ({ enabled: typeof input.workspace_id === "string" && inboxOn(inbox.inbox, input.workspace_id) }),
      automations: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => listAutomations(inbox, caller, input),
      automation: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => getAutomation(inbox, caller, input),
      create_automation: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => createAutomation(inbox, caller, input),
      update_automation: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => updateAutomation(inbox, caller, input),
      delete_automation: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => deleteAutomation(inbox, caller, input),
      // Integrations (backend/lib/integrations): where automations send the emails they collect.
      integrations: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => listIntegrations(integrations, caller, input),
      beehiiv_publications: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => beehiivPublications(integrations, caller, input),
      connect_beehiiv: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => connectBeehiiv(integrations, caller, input),
      beehiiv_automations: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => beehiivAutomations(integrations, caller, input),
      create_webhook: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => createWebhook(integrations, caller, input),
      update_integration: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => updateIntegration(integrations, caller, input),
      delete_integration: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => deleteIntegration(integrations, caller, input),
      test_integration: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => testIntegration(integrations, caller, input),
      integration_deliveries: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => integrationDeliveries(integrations, caller, input),
      // Mailchimp is connected by signing in at Mailchimp (backend/lib/integrations/mailchimp.ts).
      mailchimp_start: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => mailchimpStart(integrations, caller, input),
      mailchimp_finish: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => mailchimpFinish(integrations, caller, input),
      mailchimp_audiences: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => mailchimpAudiences(integrations, caller, input),
      set_mailchimp_audience: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => setMailchimpAudience(integrations, caller, input),
      automation_posts: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => automationPosts(inbox, caller, input),
      conversations: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => listConversations(inbox, caller, input),
      conversation: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => getConversation(inbox, caller, input),
      send_message: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => sendMessage(inbox, caller, input),
      update_conversation: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => setConversationStatus(inbox, caller, input),
      comments: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => listComments(inbox, caller, input),
      reply_to_comment: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => replyToComment(inbox, caller, input),
      dm_commenter: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => dmCommenter(inbox, caller, input),
      hide_comment: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => hideComment(inbox, caller, input),
      delete_comment: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => deleteComment(inbox, caller, input),
      contacts: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => listContacts(inbox, caller, input),
      export_contact_emails: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => exportContactEmails(inbox, caller, input),
      update_contact: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => updateContact(inbox, caller, input),
    };
    // A YouTube channel's playlists and its videos after posting (channels that allowed managing them).
    const youtube = { sql: deps.sql, setting: deps.setting, r2: deps.r2 };
    const youtubeActions = {
      youtube_playlists: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => listYouTubePlaylists(youtube, caller, input),
      create_youtube_playlist: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => createYouTubePlaylist(youtube, caller, input),
      youtube_video: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => getYouTubeVideo(youtube, caller, input),
      update_youtube_video: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => updateYouTubeVideo(youtube, caller, input),
      delete_youtube_video: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => deleteYouTubeVideo(youtube, caller, input),
      youtube_videos: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => listYouTubeVideos(youtube, caller, input),
      update_youtube_playlist: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => updateYouTubePlaylist(youtube, caller, input),
      delete_youtube_playlist: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => deleteYouTubePlaylist(youtube, caller, input),
      youtube_playlist_videos: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => listYouTubePlaylistVideos(youtube, caller, input),
      move_in_youtube_playlist: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => moveInYouTubePlaylist(youtube, caller, input),
      remove_from_youtube_playlist: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => removeFromYouTubePlaylist(youtube, caller, input),
      set_youtube_playlist_cover: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => setYouTubePlaylistCover(youtube, caller, input),
      remove_youtube_playlist_cover: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => removeYouTubePlaylistCover(youtube, caller, input),
      youtube_captions: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => listYouTubeCaptions(youtube, caller, input),
      add_youtube_captions: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => addYouTubeCaptions(youtube, caller, input),
      delete_youtube_captions: (_sql: Sql, caller: Caller, input: Record<string, unknown>) => deleteYouTubeCaptions(youtube, caller, input),
    };
    const actions = { ...allActions, ...pageActions, ...statsActions, ...mediaActions, ...billing, ...ownerActions, ...inboxActions, ...youtubeActions } as Record<string, (sql: Sql, caller: Caller, input: Record<string, unknown>) => Promise<unknown>>;
    if (!Object.hasOwn(actions, name)) throw new ApiError(400, `Unknown action. Use one of: ${Object.keys(actions).join(", ")}.`);
    const caller: Caller = { userId: user.id, displayName: user.name, entryPoint: "ui" };
    return json(200, await actions[name](deps.sql, caller, body), cors);
  } catch (error) {
    const { status, message } = describeError(error);
    return json(status, errorBody(status, message), { ...cors, ...retryHeaders(error) });
  }
}
