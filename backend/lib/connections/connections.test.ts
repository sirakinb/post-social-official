// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { importKey, open, seal, sha256Hex } from "./crypto";
import { ANALYTICS_SCOPES, SCOPES, authorizeUrl, exchangeCode, officialPlatformsFor, refreshTokens, revokeTokens, statsPlatforms, statsPreview, type Platform } from "./platforms";
import type { Sql } from "../access";
import { callbackUrl, completeConnection, originAllowedFor } from "./service";

const settings: Record<string, string> = {
  TIKTOK_CLIENT_KEY: "tk",
  TIKTOK_CLIENT_SECRET: "ts",
  INSTAGRAM_APP_ID: "ig-app",
  INSTAGRAM_APP_SECRET: "ig-secret",
  META_APP_ID: "fb-app",
  META_APP_SECRET: "fb-secret",
  META_LOGIN_CONFIG_ID: "cfg",
  THREADS_APP_ID: "th-app",
  THREADS_APP_SECRET: "th-secret",
  GOOGLE_CLIENT_ID: "g-client",
  GOOGLE_CLIENT_SECRET: "g-secret",
  GOOGLE_REDIRECT_URI: "http://localhost:3333/oauth/youtube/callback",
  LINKEDIN_CLIENT_ID: "li-client",
  LINKEDIN_CLIENT_SECRET: "li-secret",
  CONNECTIONS_BASE_URL: "https://fn.example/connections",
};
const setting = (name: string) => {
  if (!(name in settings)) throw new Error(`missing ${name}`);
  return settings[name];
};

// A fake platform: answers by URL, records requests.
function fakeHttp(routes: Array<[RegExp, unknown, number?]>) {
  const calls: string[] = [];
  const http = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const route = routes.find(([pattern]) => pattern.test(url));
    if (!route) return new Response(JSON.stringify({ error: { message: "unexpected" } }), { status: 500 });
    return new Response(JSON.stringify(route[1]), { status: route[2] ?? 200 });
  }) as typeof fetch;
  return { http, calls };
}

describe("token encryption", () => {
  it("round-trips", async () => {
    const key = await importKey(randomBytes(32).toString("base64"));
    const tokens = { accessToken: "access-1", refreshToken: "refresh-1" };
    expect(await open(await seal(tokens, key), key)).toEqual(tokens);
  });

  it("refuses tampered data and bad keys", async () => {
    const key = await importKey(randomBytes(32).toString("base64"));
    const sealed = await seal({ accessToken: "a" }, key);
    const tampered = { ...sealed, encryptedPayload: Buffer.from("x".repeat(40)).toString("base64") };
    await expect(open(tampered, key)).rejects.toThrow();
    await expect(importKey(randomBytes(16).toString("base64"))).rejects.toThrow(/32-byte/);
    await expect(importKey(undefined)).rejects.toThrow(/not configured/);
  });

  it("hashes sign-in state with SHA-256", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("sign-in links", () => {
  it.each(["instagram", "facebook", "threads", "youtube", "tiktok", "linkedin"] as Platform[])("asks %s for exactly the permissions in the PRD", (platform) => {
    const url = new URL(authorizeUrl(platform, "state-1", callbackUrl(platform, setting), setting));
    const scope = url.searchParams.get("scope") ?? "";
    expect(scope.split(/[ ,]/).sort()).toEqual([...SCOPES[platform]].sort());
    expect(url.searchParams.get("state")).toBe("state-1");
    expect(url.searchParams.get("response_type")).toBe("code");
  });

  it("sends YouTube back to the web app and everyone else to the function", () => {
    expect(callbackUrl("youtube", setting)).toBe("http://localhost:3333/oauth/youtube/callback");
    expect(callbackUrl("instagram", setting)).toBe("https://fn.example/connections/oauth/instagram/callback");
    const google = new URL(authorizeUrl("youtube", "s", callbackUrl("youtube", setting), setting));
    expect(google.searchParams.get("access_type")).toBe("offline");
    expect(google.searchParams.get("prompt")).toBe("select_account consent");
  });

  it("sends TikTok to an already-approved address when one is set", () => {
    expect(callbackUrl("tiktok", setting)).toBe("https://fn.example/connections/oauth/tiktok/callback");
    const withOverride = (name: string) => (name === "TIKTOK_REDIRECT_URI" ? "https://old.example/api/oauth/tiktok/callback" : setting(name));
    expect(callbackUrl("tiktok", withOverride)).toBe("https://old.example/api/oauth/tiktok/callback");
    expect(callbackUrl("instagram", withOverride)).toBe("https://fn.example/connections/oauth/instagram/callback");
  });

  it("sends platforms to our own domain once CONNECTIONS_PUBLIC_URL is set", () => {
    const onSite = (name: string) => (name === "CONNECTIONS_PUBLIC_URL" ? "https://www.example.xyz/" : setting(name));
    for (const platform of ["instagram", "facebook", "threads", "linkedin", "bluesky", "x", "tiktok"] as Platform[]) {
      expect(callbackUrl(platform, onSite)).toBe(`https://www.example.xyz/oauth/${platform}/callback`);
    }
    // YouTube keeps its own setting, and TikTok's approved address still wins when set.
    expect(callbackUrl("youtube", onSite)).toBe("http://localhost:3333/oauth/youtube/callback");
    const both = (name: string) => (name === "TIKTOK_REDIRECT_URI" ? "https://old.example/api/oauth/tiktok/callback" : onSite(name));
    expect(callbackUrl("tiktok", both)).toBe("https://old.example/api/oauth/tiktok/callback");
  });

  it("falls back to the function's address when CONNECTIONS_PUBLIC_URL is missing or empty", () => {
    const empty = (name: string) => (name === "CONNECTIONS_PUBLIC_URL" ? "  " : setting(name));
    const missing = (name: string) => {
      if (name === "CONNECTIONS_PUBLIC_URL") throw new Error("Missing secret");
      return setting(name);
    };
    expect(callbackUrl("linkedin", empty)).toBe("https://fn.example/connections/oauth/linkedin/callback");
    expect(callbackUrl("linkedin", missing)).toBe("https://fn.example/connections/oauth/linkedin/callback");
  });
});

describe("official stats for listed workspaces (preview)", () => {
  const LISTED = "11111111-1111-4111-8111-111111111111";
  const OTHER = "22222222-2222-4222-8222-222222222222";
  const withPreview = (extra: Record<string, string>) => (name: string) => (name in extra ? extra[name] : setting(name));
  const preview = withPreview({
    ANALYTICS_PREVIEW_PLATFORMS: "facebook, threads",
    ANALYTICS_PREVIEW_WORKSPACES: `${LISTED.toUpperCase()}, `,
    META_STATS_LOGIN_CONFIG_ID: "cfg-stats",
  });
  const signIn = (platform: Platform, workspaceId: string, s = preview) => new URL(authorizeUrl(platform, "s", callbackUrl(platform, s), s, workspaceId));

  it("asks a listed workspace for the stats permissions, and nobody else", () => {
    expect(signIn("threads", LISTED).searchParams.get("scope")!.split(",")).toEqual([...SCOPES.threads, ...ANALYTICS_SCOPES.threads]);
    expect(signIn("threads", OTHER).searchParams.get("scope")!.split(",")).toEqual(SCOPES.threads);
    // Instagram isn't in the preview, so even the listed workspace isn't asked.
    expect(signIn("instagram", LISTED).searchParams.get("scope")!.split(",")).toEqual(SCOPES.instagram);
  });

  it("gives a listed workspace Facebook's second login configuration, with read_insights", () => {
    expect(signIn("facebook", LISTED).searchParams.get("config_id")).toBe("cfg-stats");
    expect(signIn("facebook", OTHER).searchParams.get("config_id")).toBe("cfg");
    // Without a second configuration set, everyone keeps the usual one.
    const noSecond = withPreview({ ANALYTICS_PREVIEW_PLATFORMS: "facebook", ANALYTICS_PREVIEW_WORKSPACES: LISTED });
    expect(signIn("facebook", LISTED, noSecond).searchParams.get("config_id")).toBe("cfg");
  });

  it("is off without listed workspaces, and when nothing is set", () => {
    expect(statsPreview(withPreview({ ANALYTICS_PREVIEW_PLATFORMS: "facebook" }))).toEqual({ platforms: [], workspaces: [] });
    expect(statsPreview(setting)).toEqual({ platforms: [], workspaces: [] });
    expect(signIn("facebook", LISTED, setting).searchParams.get("config_id")).toBe("cfg");
  });

  it("adds the preview's platforms to the listed workspace's official ones only", () => {
    const p = statsPreview(preview);
    expect(officialPlatformsFor(["bluesky"], p, LISTED)).toEqual(["bluesky", "facebook", "threads"]);
    expect(officialPlatformsFor(["bluesky"], p, OTHER)).toEqual(["bluesky"]);
    expect(officialPlatformsFor(["bluesky"], p, null)).toEqual(["bluesky"]);
    // The stats tools stay on for preview platforms.
    expect(statsPlatforms(preview)).toEqual(["facebook", "threads"]);
  });
});

describe("return addresses", () => {
  const allowed = ["http://localhost:3333", "https://post-social-*-app-build-26.vercel.app", "https://www.postsocial.xyz"];
  it("only returns people to the web app", () => {
    expect(originAllowedFor("http://localhost:3333/beta/accounts?x=1", allowed)).toBe(true);
    expect(originAllowedFor("https://post-social-git-a-app-build-26.vercel.app/beta/accounts", allowed)).toBe(true);
    expect(originAllowedFor("https://www.postsocial.xyz/beta/accounts", allowed)).toBe(true);
    expect(originAllowedFor("https://evil.example/beta/accounts", allowed)).toBe(false);
    expect(originAllowedFor("https://www.postsocial.xyz.evil.example/", allowed)).toBe(false);
    expect(originAllowedFor("javascript:alert(1)", allowed)).toBe(false);
    expect(originAllowedFor("not a url", allowed)).toBe(false);
  });
});

describe("exchanging sign-in codes", () => {
  it("Instagram: short token, long token, then the professional profile", async () => {
    const { http, calls } = fakeHttp([
      [/api\.instagram\.com\/oauth\/access_token/, { access_token: "short", user_id: 17 }],
      [/graph\.instagram\.com\/access_token/, { access_token: "long", expires_in: 5184000 }],
      [/graph\.instagram\.com\/v25\.0\/me/, { id: "1789", username: "akib", name: "Aki", profile_picture_url: "https://cdn/p.jpg" }],
    ]);
    const [identity] = await exchangeCode("instagram", "code-1", callbackUrl("instagram", setting), setting, http);
    expect(identity).toMatchObject({ externalAccountId: "1789", ownerExternalId: "1789", handle: "akib", displayName: "Aki", tokens: { accessToken: "long" } });
    expect(identity.capabilities.image_types).toEqual(["image/jpeg"]);
    expect(identity.accessTokenExpiresAt!.getTime()).toBeGreaterThan(Date.now() + 59 * 24 * 3600 * 1000);
    expect(calls).toHaveLength(3);
  });

  it("Facebook: one account per Page that came with a token", async () => {
    const { http } = fakeHttp([
      [/oauth\/access_token\?client_id=fb-app&client_secret=fb-secret&redirect_uri/, { access_token: "short" }],
      [/grant_type=fb_exchange_token/, { access_token: "user-long" }],
      [/\/me\?fields=id&/, { id: "meta-user-9" }],
      [/me\/accounts/, { data: [
        { id: "p1", name: "Pentridge", access_token: "page-1", tasks: ["CREATE_CONTENT"], picture: { data: { url: "https://cdn/p1.png" } } },
        { id: "p2", name: "No token" },
      ] }],
    ]);
    const identities = await exchangeCode("facebook", "c", callbackUrl("facebook", setting), setting, http);
    expect(identities).toHaveLength(1);
    expect(identities[0]).toMatchObject({ externalAccountId: "p1", ownerExternalId: "meta-user-9", displayName: "Pentridge", tokens: { accessToken: "page-1" } });
    expect(identities[0].accessTokenExpiresAt).toBeUndefined();
  });

  it("Facebook: explains when no Page was shared", async () => {
    const { http } = fakeHttp([
      [/redirect_uri/, { access_token: "short" }],
      [/fb_exchange_token/, { access_token: "user-long" }],
      [/\/me\?fields=id/, { id: "u" }],
      [/me\/accounts/, { data: [] }],
    ]);
    await expect(exchangeCode("facebook", "c", "r", setting, http)).rejects.toThrow(/did not share|shared no Facebook Pages/);
  });

  it("TikTok: keeps the creator's own maximum video length", async () => {
    const { http } = fakeHttp([
      [/oauth\/token/, { access_token: "a", refresh_token: "r", open_id: "oid", expires_in: 86400, refresh_expires_in: 31536000, scope: "user.info.basic,video.publish,video.upload" }],
      [/creator_info/, { data: { creator_username: "aki", creator_nickname: "Aki", max_video_post_duration_sec: 300 }, error: { code: "ok" } }],
    ]);
    const [identity] = await exchangeCode("tiktok", "c", "r", setting, http);
    expect(identity).toMatchObject({ externalAccountId: "oid", handle: "aki", tokens: { accessToken: "a", refreshToken: "r" } });
    expect(identity.capabilities.video_max_seconds).toBe(300);
  });

  it("YouTube: requires lasting access", async () => {
    const withRefresh = fakeHttp([[/oauth2\.googleapis\.com\/token/, { access_token: "a", refresh_token: "r", expires_in: 3599 }], [/youtube\/v3\/channels/, { items: [{ id: "UCaki", snippet: { title: "Aki" } }] }]]);
    const [identity] = await exchangeCode("youtube", "c", "r", setting, withRefresh.http);
    expect(identity.tokens).toEqual({ accessToken: "a", refreshToken: "r" });
    const without = fakeHttp([[/oauth2\.googleapis\.com\/token/, { access_token: "a", expires_in: 3599 }]]);
    await expect(exchangeCode("youtube", "c", "r", setting, without.http)).rejects.toThrow(/myaccount\.google\.com/);
  });

  it("YouTube: the channel's own id, name, handle and picture", async () => {
    const google = { access_token: "a", refresh_token: "r", expires_in: 3599, scope: SCOPES.youtube.join(" ") };
    const { http, calls } = fakeHttp([
      [/oauth2\.googleapis\.com\/token/, google],
      [/youtube\/v3\/channels\?part=snippet&mine=true/, { items: [{ id: "UCagent", snippet: { title: "Post Social Agent", customUrl: "@postsocialagent", thumbnails: { default: { url: "https://yt/s.jpg" }, medium: { url: "https://yt/m.jpg" } } } }] }],
    ]);
    const [identity] = await exchangeCode("youtube", "c", "r", setting, http);
    expect(identity).toMatchObject({ externalAccountId: "UCagent", handle: "postsocialagent", displayName: "Post Social Agent", avatarUrl: "https://yt/m.jpg" });
    expect(calls).toHaveLength(2);
    // A Google account with no channel, and one that didn't allow reading it, are refused.
    const none = fakeHttp([[/token/, google], [/channels/, { items: [] }]]);
    await expect(exchangeCode("youtube", "c", "r", setting, none.http)).rejects.toThrow(/has no YouTube channel/);
    const unticked = fakeHttp([[/token/, { ...google, scope: SCOPES.youtube[0] }]]);
    await expect(exchangeCode("youtube", "c", "r", setting, unticked.http)).rejects.toThrow(/leave every box ticked/);
  });

  it("LinkedIn: the member's id, name and photo; access for 60 days", async () => {
    const { http, calls } = fakeHttp([
      [/linkedin\.com\/oauth\/v2\/accessToken/, { access_token: "li-a", expires_in: 5183999, scope: "openid,profile,w_member_social" }],
      [/api\.linkedin\.com\/v2\/userinfo/, { sub: "abc123", name: "Aki B", picture: "https://media.licdn.com/p.jpg" }],
    ]);
    const [identity] = await exchangeCode("linkedin", "c", callbackUrl("linkedin", setting), setting, http);
    expect(identity).toMatchObject({ externalAccountId: "abc123", displayName: "Aki B", handle: "Aki B", avatarUrl: "https://media.licdn.com/p.jpg", tokens: { accessToken: "li-a" } });
    expect(identity.scopes).toEqual(["openid", "profile", "w_member_social"]);
    expect(identity.accessTokenExpiresAt!.getTime()).toBeGreaterThan(Date.now() + 59 * 24 * 3600 * 1000);
    expect(calls[0]).toBe("POST https://www.linkedin.com/oauth/v2/accessToken");
    const denied = fakeHttp([[/accessToken/, { error: "invalid_request", error_description: "Unable to retrieve access token" }, 400]]);
    await expect(exchangeCode("linkedin", "c", "r", setting, denied.http)).rejects.toThrow("LinkedIn sign-in failed: Unable to retrieve access token.");
  });

  it("turns platform errors into plain messages", async () => {
    const { http } = fakeHttp([[/oauth\/access_token/, { error: { message: "Invalid verification code format.", code: 100 } }, 400]]);
    await expect(exchangeCode("threads", "c", "r", setting, http)).rejects.toThrow("Threads sign-in failed: Invalid verification code format.");
  });
});

describe("refresh and revoke", () => {
  it("refreshes each platform the way it expects", async () => {
    const ig = fakeHttp([[/refresh_access_token\?grant_type=ig_refresh_token/, { access_token: "new", expires_in: 5184000 }]]);
    expect((await refreshTokens("instagram", { accessToken: "old" }, setting, ig.http))!.tokens.accessToken).toBe("new");
    const tt = fakeHttp([[/oauth\/token/, { access_token: "new", expires_in: 86400 }]]);
    expect((await refreshTokens("tiktok", { accessToken: "old", refreshToken: "r" }, setting, tt.http))!.tokens).toEqual({ accessToken: "new", refreshToken: "r" });
    // TikTok hands out a new refresh token with every renewal: the new one replaces the old.
    const rotated = fakeHttp([[/oauth\/token/, { access_token: "new", expires_in: 7200, refresh_token: "r2", refresh_expires_in: 15552000 }]]);
    const renewed = (await refreshTokens("tiktok", { accessToken: "old", refreshToken: "r" }, setting, rotated.http))!;
    expect(renewed.tokens).toEqual({ accessToken: "new", refreshToken: "r2" });
    expect(renewed.accessTokenExpiresAt!.getTime() - Date.now()).toBeLessThanOrEqual(7200 * 1000);
    expect(renewed.refreshTokenExpiresAt!.getTime() - Date.now()).toBeGreaterThan(179 * 24 * 3600 * 1000);
    expect(await refreshTokens("facebook", { accessToken: "page" }, setting)).toBeNull();
    expect(await refreshTokens("linkedin", { accessToken: "li" }, setting)).toBeNull();
    const li = fakeHttp([[/linkedin\.com\/oauth\/v2\/accessToken/, { access_token: "new", expires_in: 5184000, refresh_token: "r2" }]]);
    expect((await refreshTokens("linkedin", { accessToken: "old", refreshToken: "r" }, setting, li.http))!.tokens).toEqual({ accessToken: "new", refreshToken: "r2" });
    await expect(refreshTokens("youtube", { accessToken: "a" }, setting)).rejects.toThrow(/refresh token is missing/);
  });

  it("revokes and reports the outcome without throwing", async () => {
    const google = fakeHttp([[/oauth2\.googleapis\.com\/revoke\?token=refresh-1/, {}]]);
    expect(await revokeTokens("youtube", { accessToken: "a", refreshToken: "refresh-1" }, setting, google.http)).toBe("confirmed");
    const meta = fakeHttp([[/graph\.facebook\.com\/v25\.0\/me\/permissions/, {}, 400]]);
    expect(await revokeTokens("facebook", { accessToken: "a" }, setting, meta.http)).toBe("platform_http_400");
    const li = fakeHttp([[/linkedin\.com\/oauth\/v2\/revoke/, {}]]);
    expect(await revokeTokens("linkedin", { accessToken: "a" }, setting, li.http)).toBe("confirmed");
    const down = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await revokeTokens("tiktok", { accessToken: "a" }, setting, down)).toBe("platform_unreachable");
  });
});

describe("finishing a Facebook connection", () => {
  // Two Pages come back. `elsewhere`: connected in another workspace; `here`: already in this one.
  async function finish(elsewhere: string[], here: string[] = []) {
    const { http } = fakeHttp([
      [/redirect_uri/, { access_token: "short" }],
      [/fb_exchange_token/, { access_token: "user-long" }],
      [/\/me\?fields=id/, { id: "u" }],
      [/me\/accounts/, { data: [
        { id: "p1", name: "Test Page", access_token: "t1" },
        { id: "p2", name: "Real Page", access_token: "t2" },
      ] }],
    ]);
    const inserted: string[] = [];
    const offered: Array<{ choices: unknown; sealed: string }> = [];
    const sql = (async (query: string, params: unknown[] = []) => {
      if (query.includes("UPDATE public.oauth_states")) return [{ workspace_id: "w1", user_id: "user-1", return_to: "/beta/accounts", code_verifier_encrypted: null, profile_id: null }];
      if (query.includes("FROM public.workspace_members")) return [{ role: "owner", actor_id: "a1" }];
      if (query.includes("workspace_id <> $3")) return elsewhere.includes(String(params[1])) ? [{ id: "other" }] : [];
      if (query.includes("external_account_id = ANY")) return (params[2] as string[]).filter((id) => here.includes(id)).map((id) => ({ external_account_id: id }));
      if (query.includes("INSERT INTO public.pending_connections")) { offered.push({ choices: JSON.parse(String(params[5])), sealed: String(params[6]) }); return [{ id: "pending-1" }]; }
      if (query.includes("INSERT INTO public.connected_accounts")) { inserted.push(String(params[2])); return [{ event_type: "account.reconnected" }]; }
      return [];
    }) as unknown as Sql;
    const withKey = (name: string) => (name === "CREDENTIAL_ENCRYPTION_KEY" ? randomBytes(32).toString("base64") : setting(name));
    const result = await completeConnection({ sql, setting: withKey, allowedReturnOrigins: [], http }, "facebook", new URLSearchParams({ state: "s", code: "c" }), "user-1");
    return { result, inserted, offered };
  }

  it("adds no Page until the person chooses when several new Pages come back", async () => {
    const { result, inserted, offered } = await finish([]);
    expect(inserted).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.choose).toBe("pending-1");
    expect(result.message).toBe("Choose which Facebook Pages to add.");
    expect(offered).toHaveLength(1);
    expect(offered[0].choices).toEqual([
      { external_id: "p1", name: "Test Page", kind: null, avatar_url: null },
      { external_id: "p2", name: "Real Page", kind: null, avatar_url: null },
    ]);
    // Page tokens are sealed, never stored in the choices.
    expect(JSON.stringify(offered[0].choices)).not.toMatch(/"t1"|"t2"/);
    expect(offered[0].sealed).not.toContain('"t1"');
  });

  it("reconnects Pages this workspace already has and offers only the new one", async () => {
    const { result, inserted, offered } = await finish([], ["p1"]);
    expect(inserted).toEqual(["p1"]);
    expect(result.choose).toBe("pending-1");
    expect(result.message).toBe("Reconnected Test Page. Choose which Facebook Pages to add.");
    expect(offered[0].choices).toEqual([{ external_id: "p2", name: "Real Page", kind: null, avatar_url: null }]);
  });

  it("has a reconnect re-read the account's whole-account numbers on the next sweep", async () => {
    const queries: string[] = [];
    const { http } = fakeHttp([
      [/redirect_uri/, { access_token: "short" }],
      [/fb_exchange_token/, { access_token: "user-long" }],
      [/\/me\?fields=id/, { id: "u" }],
      [/me\/accounts/, { data: [{ id: "p1", name: "Test Page", access_token: "t1" }] }],
    ]);
    const sql = (async (query: string) => {
      queries.push(query);
      if (query.includes("UPDATE public.oauth_states")) return [{ workspace_id: "w1", user_id: "user-1", return_to: "/beta/accounts", code_verifier_encrypted: null, profile_id: null }];
      if (query.includes("FROM public.workspace_members")) return [{ role: "owner", actor_id: "a1" }];
      if (query.includes("INSERT INTO public.connected_accounts")) return [{ event_type: "account.reconnected" }];
      return [];
    }) as unknown as Sql;
    const withKey = (name: string) => (name === "CREDENTIAL_ENCRYPTION_KEY" ? randomBytes(32).toString("base64") : setting(name));
    await completeConnection({ sql, setting: withKey, allowedReturnOrigins: [], http }, "facebook", new URLSearchParams({ state: "s", code: "c" }), "user-1");
    const save = queries.find((q) => q.includes("INSERT INTO public.connected_accounts"))!;
    expect(save).toContain("UPDATE public.account_stats_syncs SET next_sync_at = now()");
  });

  it("reconnects without asking when every Page is already in this workspace", async () => {
    const { result, inserted, offered } = await finish([], ["p1", "p2"]);
    expect(inserted).toEqual(["p1", "p2"]);
    expect(offered).toEqual([]);
    expect(result.choose).toBeUndefined();
  });

  it("skips Pages connected in another workspace and connects the rest", async () => {
    const { result, inserted } = await finish(["p2"]);
    expect(inserted).toEqual(["p1"]);
    expect(result.ok).toBe(true);
    expect(result.message).toBe("Connected Test Page. Skipped Real Page: already connected to another workspace.");
  });

  it("names the handle when an account connected elsewhere shares its display name with another", async () => {
    const { http } = fakeHttp([
      [/api\.instagram\.com\/oauth\/access_token/, { access_token: "short", user_id: 17 }],
      [/graph\.instagram\.com\/access_token/, { access_token: "long", expires_in: 5184000 }],
      [/graph\.instagram\.com\/v25\.0\/me/, { id: "1789", username: "akib", name: "Aki" }],
    ]);
    const sql = (async (query: string) => {
      if (query.includes("UPDATE public.oauth_states")) return [{ workspace_id: "w1", user_id: "user-1", return_to: "/beta/accounts", code_verifier_encrypted: null, profile_id: null }];
      if (query.includes("FROM public.workspace_members")) return [{ role: "owner", actor_id: "a1" }];
      if (query.includes("workspace_id <> $3")) return [{ id: "other" }];
      return [];
    }) as unknown as Sql;
    const result = await completeConnection({ sql, setting, allowedReturnOrigins: [], http }, "instagram", new URLSearchParams({ state: "s", code: "c" }), "user-1");
    expect(result.ok).toBe(false);
    expect(result.message).toBe("Aki (@akib) is already connected to another workspace. Disconnect it there first.");
  });

  it("fails when every Page is connected elsewhere", async () => {
    const { result, inserted } = await finish(["p1", "p2"]);
    expect(inserted).toEqual([]);
    expect(result.ok).toBe(false);
    expect(result.message).toBe("Test Page, Real Page are already connected to another workspace. Disconnect them there first.");
  });
});
