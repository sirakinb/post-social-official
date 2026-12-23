// @vitest-environment node
//
// OAuth sign-in for AI apps on a plain Postgres: `npm run test:pg`. Runs the whole flow an
// app like ChatGPT or the Claude app goes through, against the API's real handler.
import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { callerForKey } from "../lib/api/keys";
import { apiPage } from "../lib/api/pages";
import { callerForAccessToken } from "../lib/oauth/server";
import { provisionWorkspace } from "../lib/signup";
import { createApiHandler } from "../functions/api/handler";
import { localDatabase, pgTestsEnabled, testAddress, uniqueSuffix } from "./local-database";

type Person = { userId: string; workspaceId: string };

const ISSUER = "http://localhost:3333";
const REDIRECT = "https://app.example/oauth/callback";

describe.skipIf(!pgTestsEnabled)("OAuth sign-in for AI apps on plain Postgres (US-042)", () => {
  const db = localDatabase();
  const { sql } = db;
  const suffix = uniqueSuffix();
  const address = testAddress();
  let owner: Person;
  let reviewerUser: Person;
  // A person who signed up the way everyone does: their own workspace, as its owner.
  const signUp = async (email: string, displayName: string): Promise<Person> => {
    const userId = await db.createUser(email, displayName);
    const { workspace_id } = await provisionWorkspace(sql, { userId, displayName, entryPoint: "ui" });
    return { userId, workspaceId: workspace_id };
  };
  let signedIn: { id: string; email: string; name: string } | null = null;
  let clientId = "";

  const handler = () =>
    createApiHandler({
      sql,
      r2: {} as never,
      newId: () => crypto.randomUUID(),
      webAppUrl: ISSUER,
      analyticsPlatforms: [],
      publicApiUrl: `${ISSUER}/api`,
      callerForKey,
      callerForAccessToken,
      userForToken: async () => signedIn,
      allowedOrigins: [],
    });
  const send = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}, form = false) => {
    const response = await handler()(
      new Request(`https://fn${url}`, {
        method,
        headers: { "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json", "X-Forwarded-For": address, ...headers },
        body: body === undefined ? undefined : form ? new URLSearchParams(body as Record<string, string>).toString() : JSON.stringify(body),
      }),
    );
    return { status: response.status, headers: response.headers, body: (await response.json().catch(() => null)) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const pkce = () => {
    const verifier = randomBytes(32).toString("base64url");
    return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
  };
  const authParams = (challenge: string, state = "s1") => ({
    response_type: "code", client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256", state, resource: `${ISSUER}/mcp`,
  });
  // Signs in as `who`, approves the app for their workspace, and returns the code.
  const approve = async (who: Person, challenge: string, readOnly = false) => {
    signedIn = { id: who.userId, email: "x@postsocial.test", name: "Person" };
    const decided = await send("POST", "/oauth/consent", { action: "decide", params: authParams(challenge), workspace_id: who.workspaceId, approve: true, read_only: readOnly }, { Authorization: "Bearer session" });
    const back = new URL(decided.body.redirect);
    expect(back.origin + back.pathname).toBe(REDIRECT);
    expect(back.searchParams.get("state")).toBe("s1");
    expect(back.searchParams.get("iss")).toBe(ISSUER);
    return back.searchParams.get("code")!;
  };
  const exchange = (code: string, verifier: string) =>
    send("POST", "/oauth/token", { grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT, resource: `${ISSUER}/mcp` }, {}, true);
  // Whether the Connect your AI page shows this person's connection as read only.
  const shownReadOnly = async (who: Person) => {
    const { grants } = await apiPage(sql, { userId: owner.userId, displayName: "Owner", entryPoint: "ui" }, { workspace_id: owner.workspaceId });
    return grants.filter((g) => g.user_id === who.userId).map((g) => g.read_only);
  };
  const mcp = (token: string, method: string, params?: unknown) => send("POST", "/mcp", { jsonrpc: "2.0", id: 1, method, params }, { Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    owner = await signUp(`oauth-${suffix}@postsocial.test`, "Owner");
    reviewerUser = await signUp(`oauth-rev-${suffix}@postsocial.test`, "Rev");
    // The second person is only a reviewer in the first workspace.
    await sql(`INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'reviewer')`, [owner.workspaceId, reviewerUser.userId]);
  }, 120_000);

  afterAll(async () => {
    await db.removeUsers([owner, reviewerUser].filter(Boolean).map((who) => who.userId));
    if (clientId) await sql(`DELETE FROM public.oauth_clients WHERE client_id = $1`, [clientId]);
    await db.close();
  }, 60_000);

  it("tells an app where to sign in", async () => {
    const denied = await send("POST", "/mcp", { jsonrpc: "2.0", id: 1, method: "initialize" });
    expect(denied.status).toBe(401);
    expect(denied.headers.get("www-authenticate")).toContain(`resource_metadata="${ISSUER}/.well-known/oauth-protected-resource/mcp"`);
    const resource = await send("GET", "/.well-known/oauth-protected-resource/mcp");
    expect(resource.body.authorization_servers).toEqual([ISSUER]);
    const server = await send("GET", "/.well-known/oauth-authorization-server");
    expect(server.body.registration_endpoint).toBe(`${ISSUER}/oauth/register`);
  });

  it("registers an app and refuses unsafe redirect addresses", async () => {
    const bad = await send("POST", "/oauth/register", { client_name: "Bad", redirect_uris: ["http://evil.example/cb"] });
    expect(bad).toMatchObject({ status: 400, body: { error: "invalid_redirect_uri" } });
    const registered = await send("POST", "/oauth/register", { client_name: `Test AI ${suffix}`, redirect_uris: [REDIRECT], token_endpoint_auth_method: "client_secret_basic" });
    expect(registered.status).toBe(201);
    expect(registered.body).toMatchObject({ token_endpoint_auth_method: "none", redirect_uris: [REDIRECT] });
    clientId = registered.body.client_id;
  });

  it("the consent page checks the request and never redirects to an unregistered address", async () => {
    signedIn = { id: owner.userId, email: "x@postsocial.test", name: "Owner" };
    const { challenge } = pkce();
    const ok = await send("POST", "/oauth/consent", { action: "check", params: authParams(challenge) }, { Authorization: "Bearer session" });
    // read_only is false: the app asked for full access, so the person may choose either.
    expect(ok.body).toEqual({ client_name: `Test AI ${suffix}`, client_uri: null, redirect_host: "app.example", read_only: false });
    const wrongRedirect = await send("POST", "/oauth/consent", { action: "check", params: { ...authParams(challenge), redirect_uri: "https://evil.example/cb" } }, { Authorization: "Bearer session" });
    expect(wrongRedirect).toMatchObject({ status: 400, body: { error: { message: expect.stringMatching(/did not register/) } } });
    const noPkce = await send("POST", "/oauth/consent", { action: "check", params: { ...authParams(challenge), code_challenge_method: "plain" } }, { Authorization: "Bearer session" });
    // Nobody has approved this app yet, so a request it got wrong is explained on the page: an
    // address no one has approved is never followed (RFC 9700 4.11.2).
    expect(noPkce).toMatchObject({ status: 400, body: { error: { code: "invalid_request", message: expect.stringMatching(/S256 is required/) } } });
    expect(noPkce.body.redirect).toBeUndefined();
    const denied = await send("POST", "/oauth/consent", { action: "decide", params: authParams(challenge), workspace_id: owner.workspaceId, approve: false }, { Authorization: "Bearer session" });
    expect(new URL(denied.body.redirect).searchParams.get("error")).toBe("access_denied");
  });

  it("issues tokens only with the right code verifier, and each code works once", async () => {
    const { verifier, challenge } = pkce();
    const code = await approve(owner, challenge);
    expect((await exchange(code, pkce().verifier)).body.error).toBe("invalid_grant");
    // A failed attempt still uses up the code.
    expect((await exchange(code, verifier)).body.error).toBe("invalid_grant");

    const fresh = pkce();
    const code2 = await approve(owner, fresh.challenge);
    const tokens = await exchange(code2, fresh.verifier);
    expect(tokens.status).toBe(200);
    expect(tokens.body).toMatchObject({ token_type: "Bearer", expires_in: 3600, access_token: expect.stringMatching(/^ps_at_/), refresh_token: expect.stringMatching(/^ps_rt_/) });
    expect((await exchange(code2, fresh.verifier)).body.error).toBe("invalid_grant");

    const listed = await mcp(tokens.body.access_token, "tools/call", { name: "get_workspace", arguments: {} });
    expect(listed.body.result.structuredContent).toMatchObject({ workspace: { id: owner.workspaceId } });
    const created = await mcp(tokens.body.access_token, "tools/call", { name: "create_post", arguments: { caption: "x", draft: true, destinations: [] } });
    expect(created.body.result.isError).toBe(true); // no accounts, but it reached the post rules as the app

    const [actor] = await sql<{ kind: string; display_name: string }>(
      `SELECT a.kind, a.display_name FROM public.actors a JOIN public.oauth_grants g ON g.id = a.oauth_grant_id WHERE g.workspace_id = $1`,
      [owner.workspaceId],
    );
    expect(actor).toEqual({ kind: "oauth_grant", display_name: `Test AI ${suffix}` });
  });

  it("once a person has approved the app, a request it gets wrong goes back to the app as an error", async () => {
    signedIn = { id: owner.userId, email: "x@postsocial.test", name: "Owner" };
    const noPkce = await send("POST", "/oauth/consent", { action: "check", params: { ...authParams(pkce().challenge), code_challenge_method: "plain" } }, { Authorization: "Bearer session" });
    const back = new URL(noPkce.body.redirect);
    expect(back.origin + back.pathname).toBe(REDIRECT);
    expect(back.searchParams.get("error")).toBe("invalid_request");
    // The other person has never approved it, so for them it still stops on the page.
    signedIn = { id: reviewerUser.userId, email: "y@postsocial.test", name: "Rev" };
    const stranger = await send("POST", "/oauth/consent", { action: "check", params: { ...authParams(pkce().challenge), code_challenge_method: "plain" } }, { Authorization: "Bearer session" });
    expect(stranger).toMatchObject({ status: 400, body: { error: { code: "invalid_request" } } });
  });

  it("refresh tokens rotate, and a stolen old one ends the connection", async () => {
    const { verifier, challenge } = pkce();
    const first = await exchange(await approve(owner, challenge), verifier);
    const refresh = (token: string) => send("POST", "/oauth/token", { grant_type: "refresh_token", refresh_token: token, client_id: clientId }, {}, true);
    const second = await refresh(first.body.refresh_token);
    expect(second.status).toBe(200);
    expect(second.body.refresh_token).not.toBe(first.body.refresh_token);
    // Within the grace period an old token is just refused.
    expect((await refresh(first.body.refresh_token)).body.error).toBe("invalid_grant");
    expect((await mcp(second.body.access_token, "ping")).status).toBe(200);
    // After it, reuse means the token leaked: the whole connection ends.
    await sql(`UPDATE public.oauth_grants SET refresh_rotated_at = now() - interval '5 minutes' WHERE workspace_id = $1`, [owner.workspaceId]);
    expect((await refresh(first.body.refresh_token)).body.error).toBe("invalid_grant");
    expect((await mcp(second.body.access_token, "ping")).status).toBe(401);
    expect((await refresh(second.body.refresh_token)).body.error).toBe("invalid_grant");
  });

  it("two refreshes racing with the same token: only one gets new tokens", async () => {
    const { verifier, challenge } = pkce();
    const first = await exchange(await approve(owner, challenge), verifier);
    const refresh = () => send("POST", "/oauth/token", { grant_type: "refresh_token", refresh_token: first.body.refresh_token, client_id: clientId }, {}, true);
    const results = await Promise.all([refresh(), refresh(), refresh()]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.body.error === "invalid_grant")).toHaveLength(2);
  });

  it("signing in again retires the old refresh token without ending the connection", async () => {
    const one = pkce();
    const first = await exchange(await approve(owner, one.challenge), one.verifier);
    const two = pkce();
    const second = await exchange(await approve(owner, two.challenge), two.verifier);
    await sql(`UPDATE public.oauth_grants SET refresh_rotated_at = now() - interval '5 minutes' WHERE workspace_id = $1 AND revoked_at IS NULL`, [owner.workspaceId]);
    const old = await send("POST", "/oauth/token", { grant_type: "refresh_token", refresh_token: first.body.refresh_token, client_id: clientId }, {}, true);
    expect(old.body.error).toBe("invalid_grant");
    expect((await mcp(second.body.access_token, "ping")).status).toBe(200);
  });

  it("the web app shows a connection as read only when the person chose that, and not after they widen it", async () => {
    const narrow = pkce();
    await exchange(await approve(owner, narrow.challenge, true), narrow.verifier);
    expect(await shownReadOnly(owner)).toEqual([true]);
    const wide = pkce();
    await exchange(await approve(owner, wide.challenge), wide.verifier);
    expect(await shownReadOnly(owner)).toEqual([false]);
  });

  it("an app approved by a reviewer can only read, and stops working when they leave", async () => {
    const { verifier, challenge } = pkce();
    const tokens = await exchange(await approve({ ...reviewerUser, workspaceId: owner.workspaceId }, challenge), verifier);
    const read = await mcp(tokens.body.access_token, "tools/call", { name: "list_posts", arguments: {} });
    expect(read.body.result.isError).toBe(false);
    const write = await mcp(tokens.body.access_token, "tools/call", { name: "import_media", arguments: { url: "https://example.com/a.jpg" } });
    expect(write.body.result).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/can only read/) }] });
    expect(await shownReadOnly(reviewerUser)).toEqual([true]);
    await sql(`DELETE FROM public.workspace_members WHERE workspace_id = $1 AND user_id = $2`, [owner.workspaceId, reviewerUser.userId]);
    expect((await mcp(tokens.body.access_token, "ping")).status).toBe(401);
  });

  it("disconnecting an app in the web app stops it at once", async () => {
    const { verifier, challenge } = pkce();
    const tokens = await exchange(await approve(owner, challenge), verifier);
    signedIn = { id: owner.userId, email: "x@postsocial.test", name: "Owner" };
    const listed = await send("POST", "/keys", { action: "list_grants", workspace_id: owner.workspaceId }, { Authorization: "Bearer session" });
    const grant = listed.body.grants.find((g: { revoked_at: string | null; user_id: string }) => !g.revoked_at && g.user_id === owner.userId);
    await send("POST", "/keys", { action: "revoke_grant", grant_id: grant.id }, { Authorization: "Bearer session" });
    expect((await mcp(tokens.body.access_token, "ping")).status).toBe(401);
    const revoke = await send("POST", "/oauth/revoke", { token: tokens.body.refresh_token }, {}, true);
    expect(revoke.status).toBe(200);
  });
});
