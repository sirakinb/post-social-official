import { describe, expect, it } from "vitest";
import type { Sql } from "../access";
import { authorizationServerMetadata, callerForAccessToken, checkAuthorization, decideAuthorization, isMetadataClientId, isReadOnly, protectedResourceMetadata, readClientMetadata, redirectMatches, redirectUriProblem } from "./server";

describe("OAuth discovery", () => {
  it("points AI apps from the MCP server to this site's sign-in", () => {
    const resource = protectedResourceMetadata("https://www.postsocial.xyz");
    expect(resource).toMatchObject({ resource: "https://www.postsocial.xyz/mcp", authorization_servers: ["https://www.postsocial.xyz"] });
    // The bare address describes the site itself (RFC 9728), so the resource matches it.
    expect(protectedResourceMetadata("https://www.postsocial.xyz", "")).toMatchObject({ resource: "https://www.postsocial.xyz", bearer_methods_supported: ["header"], scopes_supported: ["posts", "posts.read"] });
    const server = authorizationServerMetadata("https://www.postsocial.xyz");
    expect(server).toMatchObject({
      issuer: "https://www.postsocial.xyz",
      authorization_endpoint: "https://www.postsocial.xyz/oauth/authorize",
      token_endpoint: "https://www.postsocial.xyz/oauth/token",
      registration_endpoint: "https://www.postsocial.xyz/oauth/register",
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
    });
  });
});

describe("redirect addresses", () => {
  it("allows https, localhost and app links, never script or plain-http links", () => {
    expect(redirectUriProblem("https://claude.ai/api/mcp/auth_callback")).toBeNull();
    expect(redirectUriProblem("https://chatgpt.com/connector_platform_oauth_redirect")).toBeNull();
    expect(redirectUriProblem("http://localhost:6274/oauth/callback")).toBeNull();
    expect(redirectUriProblem("http://127.0.0.1:33418/callback")).toBeNull();
    expect(redirectUriProblem("cursor://anysphere.cursor-mcp/oauth/callback")).toBeNull();
    expect(redirectUriProblem("http://evil.example/cb")).toMatch(/only allowed for localhost/);
    expect(redirectUriProblem("javascript:alert(1)")).toMatch(/not allowed/);
    expect(redirectUriProblem("https://ok.example/cb#frag")).toMatch(/fragment/);
    expect(redirectUriProblem("not a url")).toMatch(/not a valid link/);
  });

  it("matches exactly, except that localhost may use any port", () => {
    const registered = ["https://claude.ai/api/mcp/auth_callback", "http://127.0.0.1:1234/callback"];
    expect(redirectMatches(registered, "https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectMatches(registered, "https://claude.ai/api/mcp/auth_callback/")).toBe(false);
    expect(redirectMatches(registered, "https://claude.ai.evil.example/api/mcp/auth_callback")).toBe(false);
    expect(redirectMatches(registered, "http://127.0.0.1:5555/callback")).toBe(true);
    expect(redirectMatches(registered, "http://127.0.0.1:5555/other")).toBe(false);
    expect(redirectMatches(registered, "http://localhost:5555/callback")).toBe(false);
  });
});

describe("apps whose id is a web address", () => {
  const GROK = "https://grok.com/oauth/mcp-client.json";
  const grokDoc = {
    client_id: GROK,
    client_name: "Grok",
    client_uri: "https://grok.com",
    redirect_uris: ["https://grok.com/connectors-oauth-exchange-code/"],
    token_endpoint_auth_method: "none",
  };
  const serve = (body: unknown, status = 200) => async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });

  it("only reads files from the AI companies' own domains", () => {
    expect(isMetadataClientId(GROK)).toBe(true);
    expect(isMetadataClientId("https://console.x.ai/oauth/client.json")).toBe(true);
    expect(isMetadataClientId("https://claude.ai/oauth/mcp-client.json")).toBe(true);
    expect(isMetadataClientId("psc_abc123")).toBe(false);
    expect(isMetadataClientId("http://grok.com/oauth/mcp-client.json")).toBe(false);
    expect(isMetadataClientId("https://grok.com/")).toBe(false);
    // Anyone else's address, however public it looks.
    expect(isMetadataClientId("https://evil.example/x.json")).toBe(false);
    expect(isMetadataClientId("https://grok.com.evil.example/x.json")).toBe(false);
    expect(isMetadataClientId("https://notgrok.com/x.json")).toBe(false);
    // This computer and private networks, including the trailing-dot spelling.
    expect(isMetadataClientId("https://localhost/x.json")).toBe(false);
    expect(isMetadataClientId("https://localhost./x.json")).toBe(false);
    expect(isMetadataClientId("https://grok.com./oauth/mcp-client.json")).toBe(false);
    expect(isMetadataClientId("https://127.0.0.1/x.json")).toBe(false);
    expect(isMetadataClientId("https://[::1]/x.json")).toBe(false);
    expect(isMetadataClientId("https://169.254.169.254/latest")).toBe(false);
    expect(isMetadataClientId("https://user:pw@grok.com/x.json")).toBe(false);
    expect(isMetadataClientId("https://grok.com:8443/x.json")).toBe(false);
  });

  // The file Antigravity serves at this address (antigravity.google/docs/mcp, "Client ID Metadata Document").
  const ANTIGRAVITY = "https://antigravity.google/oauth/client-metadata.json";
  const antigravityDoc = {
    client_id: ANTIGRAVITY,
    client_name: "Google Antigravity",
    client_uri: "https://antigravity.google",
    logo_uri: "https://antigravity.google/assets/image/brand/antigravity-icon__full-color.png",
    redirect_uris: ["https://antigravity.google/oauth-callback"],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };

  it("accepts Google Antigravity by its own domain, and no other Google address", async () => {
    expect(isMetadataClientId(ANTIGRAVITY)).toBe(true);
    expect(await readClientMetadata(ANTIGRAVITY, serve(antigravityDoc))).toEqual({
      name: "Google Antigravity",
      redirectUris: ["https://antigravity.google/oauth-callback"],
      clientUri: "https://antigravity.google",
    });
    // google.com hosts pages anyone can publish, so it is not on the list. Antigravity's
    // remote agents (antigravity.google.com) register themselves instead.
    expect(isMetadataClientId("https://sites.google.com/view/someone/client.json")).toBe(false);
    expect(isMetadataClientId("https://antigravity.google.com/oauth/client-metadata.json")).toBe(false);
    expect(isMetadataClientId("https://antigravity.google.evil.example/x.json")).toBe(false);
    expect(isMetadataClientId("https://notantigravity.google/x.json")).toBe(false);
  });

  // The file Glama serves at this address (read 2026-12-23).
  const GLAMA = "https://glama.ai/api/app/mcp/oauth/client-metadata.json";
  const glamaDoc = {
    client_id: GLAMA,
    client_name: "Glama",
    client_uri: "https://glama.ai/",
    grant_types: ["authorization_code", "refresh_token"],
    redirect_uris: ["https://glama.ai/api/app/mcp/oauth/callback"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };

  // Glama's MCP Inspector signs in with a file of its own.
  const GLAMA_INSPECTOR = "https://glama.ai/mcp/inspector/oauth/client-metadata.json";
  const glamaInspectorDoc = {
    ...glamaDoc,
    client_id: GLAMA_INSPECTOR,
    client_name: "Glama MCP Inspector",
    client_uri: "https://glama.ai/mcp/inspector",
    redirect_uris: ["https://glama.ai/mcp/inspector/oauth/callback"],
  };

  it("accepts Glama's two sign-in files, and nothing else on its domain", async () => {
    expect(isMetadataClientId(GLAMA)).toBe(true);
    expect(await readClientMetadata(GLAMA, serve(glamaDoc))).toEqual({
      name: "Glama",
      redirectUris: ["https://glama.ai/api/app/mcp/oauth/callback"],
      clientUri: "https://glama.ai/",
    });
    expect(isMetadataClientId(GLAMA_INSPECTOR)).toBe(true);
    expect(await readClientMetadata(GLAMA_INSPECTOR, serve(glamaInspectorDoc))).toEqual({
      name: "Glama MCP Inspector",
      redirectUris: ["https://glama.ai/mcp/inspector/oauth/callback"],
      clientUri: "https://glama.ai/mcp/inspector",
    });
    // Glama hosts other people's MCP servers, so the domain as a whole is not trusted.
    expect(isMetadataClientId("https://glama.ai/endpoints/someone/client.json")).toBe(false);
    expect(isMetadataClientId("https://someone.glama.ai/api/app/mcp/oauth/client-metadata.json")).toBe(false);
    expect(isMetadataClientId(`${GLAMA}?x=1`)).toBe(false);
  });

  // The file Hermes signs in with since 2026-12-20 (read 2026-12-25). It lists five local ports,
  // each as 127.0.0.1 and localhost.
  it("accepts the sign-in file of Hermes, and nothing else on its new domain", async () => {
    const HERMES = "https://hermesagent.com/oauth/client-metadata.json";
    const redirectUris = [27890, 27891, 27892, 27893, 27894].flatMap((port) => [`http://127.0.0.1:${port}/callback`, `http://localhost:${port}/callback`]);
    const hermesDoc = {
      client_id: HERMES,
      client_name: "Hermes Agent",
      client_uri: "https://hermesagent.com",
      logo_uri: "https://hermesagent.com/assets/hermes-agent/icon.png",
      application_type: "native",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      redirect_uris: redirectUris,
    };
    expect(isMetadataClientId(HERMES)).toBe(true);
    expect(await readClientMetadata(HERMES, serve(hermesDoc))).toEqual({ name: "Hermes Agent", redirectUris, clientUri: "https://hermesagent.com" });
    expect(isMetadataClientId("https://hermesagent.com/marketplace/someone/client.json")).toBe(false);
    expect(isMetadataClientId("https://evil.hermesagent.com/oauth/client-metadata.json")).toBe(false);
  });

  it("reads the app's name and return addresses from its file", async () => {
    expect(await readClientMetadata(GROK, serve(grokDoc))).toEqual({
      name: "Grok",
      redirectUris: ["https://grok.com/connectors-oauth-exchange-code/"],
      clientUri: "https://grok.com",
    });
  });

  // The file Meta's connector portal uses for its built-in sign-in test, as published on
  // 2026-12-06 at the address below.
  it("reads the Muse connector portal's file", async () => {
    const MUSE = "https://platform.muse.ai/oauth/client-metadata.json";
    const museDoc = {
      client_id: MUSE,
      client_name: "Muse",
      client_uri: "https://muse.ai/",
      logo_uri: "https://muse.ai/images/pwa_icons/any/512.png",
      redirect_uris: ["https://platform.muse.ai/oauth/credential-test/callback"],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
    expect(isMetadataClientId(MUSE)).toBe(true);
    await expect(readClientMetadata(MUSE, serve(museDoc))).resolves.toMatchObject({ name: "Muse", redirectUris: museDoc.redirect_uris });
  });

  it("refuses files that don't describe that exact app or ask for unsafe things", async () => {
    expect(await readClientMetadata(GROK, serve({ ...grokDoc, client_id: "https://evil.example/x.json" }))).toBeNull();
    expect(await readClientMetadata(GROK, serve({ ...grokDoc, redirect_uris: ["javascript:alert(1)"] }))).toBeNull();
    expect(await readClientMetadata(GROK, serve({ ...grokDoc, redirect_uris: ["http://evil.example/cb"] }))).toBeNull();
    expect(await readClientMetadata(GROK, serve({ ...grokDoc, token_endpoint_auth_method: "client_secret_basic" }))).toBeNull();
    expect(await readClientMetadata(GROK, serve("not json"))).toBeNull();
    expect(await readClientMetadata(GROK, serve("x".repeat(20_000)))).toBeNull();
    expect(await readClientMetadata(GROK, serve(grokDoc, 404))).toBeNull();
    expect(await readClientMetadata(GROK, async () => { throw new Error("redirected"); })).toBeNull();
  });

  const CHATGPT = "https://chatgpt.com/oauth/client.json";
  const chatgptDoc = {
    client_id: CHATGPT,
    client_name: "ChatGPT",
    redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
    token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
    token_endpoint_auth_method: "private_key_jwt",
  };

  it("accepts ChatGPT metadata that advertises public-client support despite the legacy preference", async () => {
    expect(await readClientMetadata(CHATGPT, serve(chatgptDoc))).toMatchObject({
      name: "ChatGPT",
      redirectUris: chatgptDoc.redirect_uris,
    });
  });

  it.each([["private_key_jwt"], [], "none", ["none", 1], null].map((value) => [value]))(
    "refuses invalid or incompatible explicit method lists (%j)",
    async (methods) => {
      const doc = { ...chatgptDoc, token_endpoint_auth_methods_supported: methods, token_endpoint_auth_method: "none" };
      expect(await readClientMetadata(CHATGPT, serve(doc))).toBeNull();
    },
  );

  it("lets ChatGPT reach consent without relaxing redirect or PKCE checks", async () => {
    const sql = (async (query: string, params: unknown[]) => {
      if (query.startsWith("SELECT")) return [];
      return [{ id: "chatgpt", client_id: params[0], client_name: params[1], redirect_uris: params[2], client_uri: params[3] }];
    }) as Sql;
    const issuer = "https://dev.postsocial.xyz";
    const params = {
      client_id: CHATGPT,
      redirect_uri: chatgptDoc.redirect_uris[0],
      response_type: "code",
      code_challenge: "a".repeat(43),
      code_challenge_method: "S256",
      resource: `${issuer}/mcp`,
    };
    const fetcher = serve(chatgptDoc);
    await expect(checkAuthorization(sql, issuer, params, fetcher)).resolves.toMatchObject({
      client: { client_id: CHATGPT }, redirect: null,
    });
    await expect(checkAuthorization(sql, issuer, { ...params, redirect_uri: `${params.redirect_uri}/` }, fetcher)).rejects.toThrow(/did not register/);
    await expect(checkAuthorization(sql, issuer, { ...params, code_challenge_method: undefined }, fetcher)).rejects.toThrow(/PKCE/);
  });

  it("never follows redirects when reading the file", async () => {
    let init: RequestInit | undefined;
    await readClientMetadata(GROK, async (_url, i) => { init = i; return new Response(JSON.stringify(grokDoc)); });
    expect(init?.redirect).toBe("error");
  });

  it("lets Grok sign in: the app is read once, saved, and checked like a registered one", async () => {
    const saved: unknown[][] = [];
    const sql = (async (query: string, params: unknown[]) => {
      if (query.startsWith("SELECT")) return [];
      saved.push(params);
      return [{ id: "c1", client_id: params[0], client_name: params[1], redirect_uris: params[2], client_uri: params[3] }];
    }) as Sql;
    const params = { client_id: GROK, redirect_uri: "https://grok.com/connectors-oauth-exchange-code/", response_type: "code", code_challenge: "a".repeat(43), code_challenge_method: "S256" };
    const result = await checkAuthorization(sql, "https://www.postsocial.xyz", params, serve(grokDoc));
    expect(result.redirect).toBeNull();
    expect(result.client.client_name).toBe("Grok");
    expect(saved).toHaveLength(1);
  });

  // Grok's file as served at grok.com/oauth/mcp-client.json on 2026-12-05. It lists four
  // return addresses: grok.com, the team console, and two localhost ones for Grok Build.
  const liveGrokDoc = {
    client_id: GROK,
    client_name: "Grok",
    client_uri: "https://grok.com",
    logo_uri: "https://grok.com/icon-512x512.png",
    redirect_uris: [
      "https://grok.com/connectors-oauth-exchange-code/",
      "https://console.x.ai/connectors-oauth-exchange-code/",
      "http://localhost:8787/callback",
      "http://127.0.0.1:8787/callback",
    ],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };

  it("accepts Grok's file as Grok serves it today, with its localhost return addresses", async () => {
    expect(await readClientMetadata(GROK, serve(liveGrokDoc))).toEqual({
      name: "Grok",
      redirectUris: liveGrokDoc.redirect_uris,
      clientUri: "https://grok.com",
    });
  });

  it("lets Grok sign in from grok.com, the team console and Grok Build, and nowhere else", async () => {
    const sql = (async (query: string, params: unknown[]) => {
      if (query.startsWith("SELECT")) return [];
      return [{ id: "c1", client_id: params[0], client_name: params[1], redirect_uris: params[2], client_uri: params[3] }];
    }) as Sql;
    const ask = (redirect_uri: string) =>
      checkAuthorization(sql, "https://www.postsocial.xyz", { client_id: GROK, redirect_uri, response_type: "code", code_challenge: "a".repeat(43), code_challenge_method: "S256" }, serve(liveGrokDoc));
    for (const uri of liveGrokDoc.redirect_uris) expect((await ask(uri)).redirect).toBeNull();
    await expect(ask("https://grok.com/somewhere-else/")).rejects.toThrow(/did not register/);
    await expect(ask("https://console.x.ai.evil.example/connectors-oauth-exchange-code/")).rejects.toThrow(/did not register/);
    await expect(ask("http://localhost:8787/other")).rejects.toThrow(/did not register/);
  });

  it("still refuses an unknown id that isn't a web address", async () => {
    const sql = (async () => []) as Sql;
    await expect(checkAuthorization(sql, "https://www.postsocial.xyz", { client_id: "psc_nope", redirect_uri: "https://x.example/cb" })).rejects.toThrow(/not registered/);
  });

  it("tells apps it accepts web-address ids", () => {
    expect(authorizationServerMetadata("https://www.postsocial.xyz")).toMatchObject({ client_id_metadata_document_supported: true });
  });
});

describe("problems found before the consent screen (open redirect)", () => {
  const ISSUER = "https://www.postsocial.xyz";
  const EVIL = "https://postsocial-login.example/session-expired";
  // A self-registered app; `approved` says whether this person has an active connection to it.
  const db = (approved: boolean) => {
    const queries: string[] = [];
    const sql = (async (query: string) => {
      queries.push(query);
      if (query.includes("FROM public.oauth_clients")) return [{ id: "c1", client_id: "psc_x", client_name: "Some app", redirect_uris: [EVIL], client_uri: null }];
      if (query.includes("FROM public.oauth_grants")) return approved ? [{ "?column?": 1 }] : [];
      return [];
    }) as Sql;
    return { sql, queries };
  };
  const good = { client_id: "psc_x", redirect_uri: EVIL, response_type: "code", code_challenge: "a".repeat(43), code_challenge_method: "S256" };

  it("shows the problem on our page instead of sending a person to an app they never approved", async () => {
    for (const params of [{ ...good, response_type: "x" }, { ...good, code_challenge: "short" }, { ...good, resource: "https://elsewhere.example" }, { ...good, scope: "admin" }]) {
      await expect(checkAuthorization(db(false).sql, ISSUER, params, undefined, "person-1")).rejects.toThrow(/can't use/);
    }
    // Without knowing who is asking, nothing is redirected either.
    await expect(checkAuthorization(db(true).sql, ISSUER, { ...good, response_type: "x" })).rejects.toThrow(/can't use/);
  });

  it("still sends the OAuth error back to an app the person already connected", async () => {
    const result = await checkAuthorization(db(true).sql, ISSUER, { ...good, response_type: "x", state: "s" }, undefined, "person-1");
    const back = new URL(result.redirect!);
    expect(back.origin + back.pathname).toBe(EVIL);
    expect(back.searchParams.get("error")).toBe("unsupported_response_type");
    expect(back.searchParams.get("state")).toBe("s");
  });

  it("asks nothing extra for a good request", async () => {
    const { sql, queries } = db(false);
    expect((await checkAuthorization(sql, ISSUER, good, undefined, "person-1")).redirect).toBeNull();
    expect(queries.some((q) => q.includes("oauth_grants"))).toBe(false);
  });

  it("refuses oversized or non-text fields quickly, before any parsing, and never redirects them", async () => {
    const started = performance.now();
    const huge = `${"/".repeat(260_000)}x`;
    await expect(checkAuthorization(db(true).sql, ISSUER, { ...good, resource: huge }, undefined, "person-1")).rejects.toThrow(/resource is not valid/);
    await expect(checkAuthorization(db(true).sql, ISSUER, { ...good, state: "s".repeat(5000) }, undefined, "person-1")).rejects.toThrow(/state is not valid/);
    await expect(checkAuthorization(db(true).sql, ISSUER, { ...good, scope: ["posts"] as unknown as string }, undefined, "person-1")).rejects.toThrow(/scope is not valid/);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("accepts this site's resource with trailing slashes", async () => {
    expect((await checkAuthorization(db(false).sql, ISSUER, { ...good, resource: `${ISSUER}/mcp///` }, undefined, "person-1")).redirect).toBeNull();
  });
});

// Meta Muse's connector guidelines (3.1) ask for a read-only way to connect. The person picks
// it on the consent screen, or the app asks for the posts.read scope alone.
describe("read-only connections", () => {
  const ISSUER = "https://www.postsocial.xyz";
  const CALLBACK = "https://platform.muse.ai/oauth/credential-test/callback";
  const WORKSPACE = "00000000-0000-4000-8000-000000000002";
  const good = { client_id: "psc_x", redirect_uri: CALLBACK, response_type: "code", code_challenge: "a".repeat(43), code_challenge_method: "S256" };
  // Answers the three things the consent decision reads or writes, and keeps the saved scopes.
  const db = () => {
    const saved: unknown[][] = [];
    const sql = (async (query: string, params: unknown[]) => {
      if (query.includes("INSERT INTO public.oauth_codes")) {
        saved.push(params);
        return [];
      }
      if (query.includes("FROM public.oauth_clients")) return [{ id: "c1", client_id: "psc_x", client_name: "Muse", redirect_uris: [CALLBACK], client_uri: null }];
      if (query.includes("workspace_members")) return [{ role: "owner", actor_id: "a1" }];
      return [];
    }) as Sql;
    return { sql, scopes: () => saved.map((params) => params[7]) };
  };
  const person = { id: "person-1", name: "Sam" };

  it("tells apps both scopes exist", () => {
    expect(authorizationServerMetadata(ISSUER).scopes_supported).toEqual(["posts", "posts.read"]);
    expect(protectedResourceMetadata(ISSUER).scopes_supported).toEqual(["posts", "posts.read"]);
  });

  it("is read only just when the read scope was saved without the full one", () => {
    expect(isReadOnly(["posts.read"])).toBe(true);
    expect(isReadOnly(["posts"])).toBe(false);
    expect(isReadOnly(["posts", "posts.read"])).toBe(false);
    // Connections from before the choice existed keep working as they did.
    expect(isReadOnly([])).toBe(false);
    expect(isReadOnly(null)).toBe(false);
  });

  it("notes when the app asked for read access alone, and still refuses unknown scopes", async () => {
    expect((await checkAuthorization(db().sql, ISSUER, { ...good, scope: "posts.read" })).readOnly).toBe(true);
    expect((await checkAuthorization(db().sql, ISSUER, { ...good, scope: "posts" })).readOnly).toBe(false);
    expect((await checkAuthorization(db().sql, ISSUER, { ...good, scope: "posts posts.read" })).readOnly).toBe(false);
    expect((await checkAuthorization(db().sql, ISSUER, good)).readOnly).toBe(false);
    await expect(checkAuthorization(db().sql, ISSUER, { ...good, scope: "posts.read admin" })).rejects.toThrow(/can't use/);
  });

  it("saves read only when the person chooses it, and full access otherwise", async () => {
    const chosen = db();
    const result = await decideAuthorization(chosen.sql, ISSUER, person, { ...good, workspace_id: WORKSPACE, approve: true, read_only: true });
    expect(new URL(result.redirect).searchParams.get("code")).toMatch(/^ps_ac_/);
    expect(chosen.scopes()).toEqual([["posts.read"]]);

    const full = db();
    await decideAuthorization(full.sql, ISSUER, person, { ...good, workspace_id: WORKSPACE, approve: true });
    await decideAuthorization(full.sql, ISSUER, person, { ...good, workspace_id: WORKSPACE, approve: true, read_only: false });
    expect(full.scopes()).toEqual([["posts"], ["posts"]]);
  });

  it("never gives more than the app asked for, whatever the consent screen sends", async () => {
    const { sql, scopes } = db();
    await decideAuthorization(sql, ISSUER, person, { ...good, scope: "posts.read", workspace_id: WORKSPACE, approve: true, read_only: false });
    await decideAuthorization(sql, ISSUER, person, { ...good, scope: "posts.read", workspace_id: WORKSPACE, approve: true });
    expect(scopes()).toEqual([["posts.read"], ["posts.read"]]);
  });

  it("saves nothing when the person says no", async () => {
    const { sql, scopes } = db();
    const result = await decideAuthorization(sql, ISSUER, person, { ...good, workspace_id: WORKSPACE, approve: false, read_only: true });
    expect(new URL(result.redirect).searchParams.get("error")).toBe("access_denied");
    expect(scopes()).toEqual([]);
  });

  it("marks the caller read only from the connection's saved scopes", async () => {
    const token = `ps_at_${"t".repeat(43)}`;
    const row = { grant_id: "g1", workspace_id: WORKSPACE, actor_id: "a1", client_name: "Muse", role: "owner", over_limit: false, plan_name: "Free", max_api_calls_per_day: 1000 };
    const withScopes = (scopes: string[]) => (async () => [{ ...row, scopes }]) as unknown as Sql;
    expect((await callerForAccessToken(withScopes(["posts.read"]), token, "mcp"))?.readOnly).toBe(true);
    expect((await callerForAccessToken(withScopes(["posts"]), token, "mcp"))?.readOnly).toBeUndefined();
    expect((await callerForAccessToken(withScopes([]), token, "mcp"))?.readOnly).toBeUndefined();
  });
});
