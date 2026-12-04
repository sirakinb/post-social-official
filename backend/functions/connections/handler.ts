// HTTP layer for the `connections` InsForge function, served on the function host so each
// path is stable for platform dashboards:
//   POST /start                         { workspace_id, platform, return_to } -> { url }
//   POST /disconnect                    { account_id }
//   POST /profiles/create               { workspace_id, name, description?, color?, timezone? }
//   POST /profiles/update               { profile_id, name?, description?, color?, timezone? }
//   POST /profiles/delete               { profile_id } (its accounts move to no profile)
//   POST /accounts/move                 { account_id, profile_id | null }
//   POST /accounts/tiktok-delivery      { account_id, delivery: direct | inbox }
//   GET  /oauth/{platform}/callback     platform sign-in callback: sends the browser to the web
//                                       app's /beta/connect/finish, which finishes it as the
//                                       signed-in person (POST /complete)
//   POST /complete                      { platform, params } -> where to go next
//   GET  /oauth/bluesky/client-metadata.json   Bluesky's client id (our app's description)
//   GET  /oauth/bluesky/jwks.json       the public key Bluesky checks our sign-in requests with
//   POST /meta/data-deletion            Meta data-deletion callback
//   GET  /meta/data-deletion/status     ?code=
//   POST /meta/deauthorize              Meta deauthorize callback
//   GET  /meta/webhooks                 Meta's webhook address check (hub.challenge)
//   POST /meta/webhooks                 Instagram comment and message events (signed)
import { ApiError, type Caller } from "../../lib/access";
import { accountLimitMessage } from "../../lib/billing";
import { trimTrailingSlashes } from "../../lib/text";
import type { SignedInUser } from "../../lib/insforge-admin";
import { callbackUrl, chooseAccounts, completeConnection, disconnectAccount, finishingOrigin, isPlatform, pendingChoices, startConnection, type ConnectionDeps } from "../../lib/connections/service";
import { deletionStatus, handleDataDeletion, handleDeauthorize } from "../../lib/connections/meta-deletion";
import { createProfile, deleteProfile, moveAccount, setTiktokDelivery, updateProfile } from "../../lib/connections/profiles";
import { clientKey, clientMetadata, publicJwk } from "../../lib/connections/atproto";
import { receiveWebhook, verifyWebhook, type WebhookForward } from "../../lib/inbox/webhooks";

// One line in the service's logs for each refused attempt to connect an account, so we can
// tell why someone got stuck. Only the platform and a short reason code: never what they
// typed (a handle names a person).
function logRefusedStart(platform: unknown, error: ApiError) {
  console.log(JSON.stringify({
    time: new Date().toISOString(),
    message: "connect refused",
    platform: isPlatform(platform) ? platform : null,
    status: error.status,
    reason: /^[A-Za-z0-9_]{1,40}$/.test(error.reason ?? "") ? error.reason : "other",
  }));
}

export type ConnectionsHandlerDeps = ConnectionDeps & {
  userForToken: (token: string | null) => Promise<SignedInUser | null>;
  webAppHome: string; // where to send people when there is no saved return address
  metaAppSecrets: string[];
  selfBaseUrl: string; // the address platforms reach this function at, for the deletion status link
  metaWebhookVerifyToken?: string | null; // our answer to Meta's webhook address check
  metaWebhookForward?: WebhookForward | null; // prod only: our test accounts' events passed on to dev
};

const JSON_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };

const MAX_PATH_LENGTH = 512;

function json(status: number, body: unknown, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });
}

function cors(request: Request, deps: ConnectionsHandlerDeps): Record<string, string> {
  const origin = request.headers.get("origin");
  const headers: Record<string, string> = { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", Vary: "Origin" };
  if (origin && deps.allowedReturnOrigins.some((o) => o === origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

// Signed-in actions on the web app's behalf, besides /start, /disconnect and /complete.
const PERSON_ACTIONS = {
  "/profiles/create": (deps: ConnectionsHandlerDeps, caller: Caller, body: Record<string, unknown>) => createProfile(deps.sql, caller, body),
  "/profiles/update": (deps: ConnectionsHandlerDeps, caller: Caller, body: Record<string, unknown>) => updateProfile(deps.sql, caller, body),
  "/profiles/delete": (deps: ConnectionsHandlerDeps, caller: Caller, body: Record<string, unknown>) => deleteProfile(deps.sql, caller, body),
  "/accounts/move": (deps: ConnectionsHandlerDeps, caller: Caller, body: Record<string, unknown>) => moveAccount(deps.sql, caller, body),
  "/accounts/tiktok-delivery": (deps: ConnectionsHandlerDeps, caller: Caller, body: Record<string, unknown>) => setTiktokDelivery(deps.sql, caller, body),
  "/accounts/pending": (deps: ConnectionsHandlerDeps, caller: Caller, body: Record<string, unknown>) => pendingChoices(deps, caller, body),
  "/accounts/choose": (deps: ConnectionsHandlerDeps, caller: Caller, body: Record<string, unknown>) => chooseAccounts(deps, caller, body),
};
const isPersonAction = (path: string): path is keyof typeof PERSON_ACTIONS => Object.hasOwn(PERSON_ACTIONS, path);

function redirectTo(base: string, params: Record<string, string>) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return new Response(null, { status: 302, headers: { Location: url.toString(), "Cache-Control": "no-store" } });
}

export function createConnectionsHandler(deps: ConnectionsHandlerDeps) {
  return async function handle(request: Request): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    // No address here is anywhere near this long; refuse before any parsing.
    if (pathname.length > MAX_PATH_LENGTH) return json(404, { error: "Not found." });
    const path = trimTrailingSlashes(pathname);
    const method = request.method;

    try {
      const callback = path.match(/^\/oauth\/([a-z]+)\/callback$/);
      if (callback && method === "GET") {
        if (!isPlatform(callback[1])) return json(404, { error: "Unknown platform." });
        // Nothing is finished here: anyone holding the sign-in link can reach this page.
        // The web app finishes it as the signed-in person who started it.
        const query = new URL(request.url).searchParams;
        const origin = await finishingOrigin(deps, callback[1], query.get("state"));
        if (!origin) return redirectTo(deps.webAppHome, { error: "connect_expired" });
        const finish = new URL("/beta/connect/finish", origin);
        finish.searchParams.set("platform", callback[1]);
        query.forEach((value, key) => finish.searchParams.set(key, value));
        return new Response(null, { status: 302, headers: { Location: finish.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
      }

      if (path === "/oauth/bluesky/client-metadata.json" && method === "GET") {
        return json(200, clientMetadata(deps.setting, callbackUrl("bluesky", deps.setting)), { "Cache-Control": "public, max-age=300" });
      }
      if (path === "/oauth/bluesky/jwks.json" && method === "GET") {
        return json(200, { keys: [publicJwk(clientKey(deps.setting))] }, { "Cache-Control": "public, max-age=300" });
      }

      if (path === "/meta/data-deletion" && method === "POST") {
        return json(200, await handleDataDeletion({ sql: deps.sql, appSecrets: deps.metaAppSecrets }, request, `${deps.selfBaseUrl}/meta/data-deletion/status`));
      }
      if (path === "/meta/data-deletion/status" && method === "GET") {
        const status = await deletionStatus(deps.sql, new URL(request.url).searchParams.get("code"));
        return status ? json(200, status) : json(404, { error: "Deletion request not found." });
      }
      if (path === "/meta/deauthorize" && method === "POST") {
        return json(200, await handleDeauthorize({ sql: deps.sql, appSecrets: deps.metaAppSecrets }, request));
      }
      if (path === "/meta/webhooks" && method === "GET") {
        const challenge = verifyWebhook(new URL(request.url).searchParams, deps.metaWebhookVerifyToken ?? null);
        return challenge === null ? json(403, { error: "Verification failed." }) : new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
      }
      if (path === "/meta/webhooks" && method === "POST") {
        const { status } = await receiveWebhook({ sql: deps.sql, appSecrets: deps.metaAppSecrets, forward: deps.metaWebhookForward ?? null }, request);
        return json(status, status === 200 ? { received: true } : { error: "Not accepted." });
      }

      if (path === "/start" || path === "/disconnect" || path === "/complete" || isPersonAction(path)) {
        const headers = cors(request, deps);
        if (method === "OPTIONS") return new Response(null, { status: 204, headers });
        if (method !== "POST") return json(405, { error: "Use POST." }, headers);
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
        const user = await deps.userForToken(token);
        if (!user) return json(401, { error: "Sign in to manage connected accounts." }, headers);
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!body) return json(400, { error: "Send a JSON body." }, headers);
        const caller = { userId: user.id, displayName: user.name, entryPoint: "ui" as const };
        if (path === "/complete") {
          if (!isPlatform(body.platform)) return json(400, { error: "Unknown platform." }, headers);
          const params = new URLSearchParams(Object.entries((body.params ?? {}) as Record<string, unknown>).filter(([, v]) => typeof v === "string") as Array<[string, string]>);
          return json(200, await completeConnection(deps, body.platform, params, user.id), headers);
        }
        if (isPersonAction(path)) return json(200, await PERSON_ACTIONS[path](deps, caller, body), headers);
        if (path === "/start") {
          const started = await startConnection(deps, caller, body).catch((error) => {
            if (error instanceof ApiError) logRefusedStart(body.platform, error);
            throw error;
          });
          return json(200, started, headers);
        }
        return json(200, await disconnectAccount(deps, caller, body), headers);
      }

      return json(404, { error: "Not found." });
    } catch (error) {
      if (error instanceof ApiError) return json(error.status, { error: error.message });
      const overLimit = accountLimitMessage(error, deps.webAppHome.replace(/\/beta\/accounts\/?$/, ""));
      if (overLimit) return json(402, { error: overLimit });
      if (path.startsWith("/meta/")) return json(400, { error: "The signed request could not be verified." });
      console.error("connections function error", error);
      return json(500, { error: "Something went wrong on our side. Try again in a moment." });
    }
  };
}
