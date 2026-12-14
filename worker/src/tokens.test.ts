// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { importKey, open, seal } from "../../backend/lib/connections/crypto";
import { REFRESH_WINDOW_SECONDS, refreshDueTokens } from "./tokens";

const key = randomBytes(32).toString("base64");
const settings: Record<string, string> = { CREDENTIAL_ENCRYPTION_KEY: key, TIKTOK_CLIENT_KEY: "client", TIKTOK_CLIENT_SECRET: "secret" };
const setting = (name: string) => settings[name] ?? "";
const NOW = Date.parse("2026-12-02T12:00:00Z");
const MINUTE = 60_000;

// A fake database with one TikTok login the sweep has claimed; records what the sweep writes.
async function claimedTikTok(minutesLeft: number) {
  const sealed = await seal({ accessToken: "a1", refreshToken: "r1" }, await importKey(key));
  const saved: unknown[][] = [];
  const released: unknown[] = [];
  const flagged: unknown[][] = [];
  const sql = (async (text: string, params: unknown[] = []) => {
    if (/claim_due_credentials/.test(text)) {
      return [{
        id: "cred-1", workspace_id: "ws-1", connected_account_id: "acc-1",
        encrypted_payload: sealed.encryptedPayload, initialization_vector: sealed.initializationVector,
        access_token_expires_at: new Date(NOW + minutesLeft * MINUTE).toISOString(), refresh_token_expires_at: null,
      }];
    }
    if (/SELECT platform, display_name, health FROM public\.connected_accounts/.test(text)) return [{ platform: "tiktok", display_name: "Studio", health: "connected" }];
    if (/SET encrypted_payload = \$2/.test(text)) saved.push(params);
    else if (/SET refresh_lease_until = NULL/.test(text)) released.push(params[0]);
    else if (/health = 'needs_attention'/.test(text)) flagged.push(params);
    return [];
  }) as never;
  return { sql, sealed, saved, released, flagged };
}

// A stand-in for TikTok's token endpoint; records the refresh token each call sent.
function tiktok(reply: unknown, status = 200) {
  const sent: (string | null)[] = [];
  const http = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    sent.push((init?.body as URLSearchParams).get("refresh_token"));
    return new Response(JSON.stringify(reply), { status });
  }) as typeof fetch;
  return { http, sent };
}

const twoHourTokens = { access_token: "a2", expires_in: 7200, refresh_token: "r2", refresh_expires_in: 15552000 };

describe("which logins the sweep asks for", () => {
  // The database hands over only logins inside their platform's window, so short-lived
  // logins that are not due can't crowd out a long-lived one that is (PEN-96).
  it("gives the database each platform's renewal window, in seconds", async () => {
    const calls: unknown[][] = [];
    const sql = (async (text: string, params: unknown[] = []) => {
      if (/claim_due_credentials\(\$1::jsonb, 300, 20\)/.test(text)) calls.push(params);
      return [];
    }) as never;

    expect(await refreshDueTokens({ sql, setting, now: () => NOW })).toBe(0);

    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0][0] as string)).toEqual({
      youtube: 15 * 60,
      tiktok: 30 * 60,
      instagram: 7 * 24 * 3600,
      threads: 7 * 24 * 3600,
      linkedin: 7 * 24 * 3600,
      facebook: 0,
      bluesky: 0,
      x: 0,
    });
    expect(REFRESH_WINDOW_SECONDS.tiktok).toBe(1800);
  });
});

describe("the sweep and TikTok's 2-hour access", () => {
  it("leaves a fresh 2-hour token alone, so accounts are not renewed on every sweep", async () => {
    const db = await claimedTikTok(119);
    const { http, sent } = tiktok(twoHourTokens);

    expect(await refreshDueTokens({ sql: db.sql, setting, http, now: () => NOW })).toBe(0);

    expect(sent).toEqual([]);
    expect(db.saved).toEqual([]);
    expect(db.released).toEqual(["cred-1"]);
  });

  it("still leaves it alone with 31 minutes left", async () => {
    const db = await claimedTikTok(31);
    const { http, sent } = tiktok(twoHourTokens);

    expect(await refreshDueTokens({ sql: db.sql, setting, http, now: () => NOW })).toBe(0);
    expect(sent).toEqual([]);
  });

  it("renews in the last half hour and saves the new refresh token TikTok hands back", async () => {
    const db = await claimedTikTok(29);
    const { http, sent } = tiktok(twoHourTokens);

    expect(await refreshDueTokens({ sql: db.sql, setting, http, now: () => NOW })).toBe(1);

    expect(sent).toEqual(["r1"]);
    expect(db.saved).toHaveLength(1);
    const [id, payload, vector, accessExpires, refreshExpires, previousPayload] = db.saved[0] as string[];
    expect(id).toBe("cred-1");
    expect(await open({ encryptedPayload: payload, initializationVector: vector }, await importKey(key))).toEqual({ accessToken: "a2", refreshToken: "r2" });
    // Only written over the login it renewed (a reconnect in the meantime wins).
    expect(previousPayload).toBe(db.sealed.encryptedPayload);
    expect(Date.parse(accessExpires) - Date.now()).toBeGreaterThan(115 * MINUTE);
    expect(Date.parse(refreshExpires) - Date.now()).toBeGreaterThan(179 * 24 * 60 * MINUTE);
  });

  // TikTok retires the refresh token it was sent, so the second renewal only works if the
  // first one's new refresh token was the one saved.
  it("renews twice in a row, each time with the refresh token the last renewal saved", async () => {
    const cryptoKey = await importKey(key);
    let row = { ...(await seal({ accessToken: "a1", refreshToken: "r1" }, cryptoKey)), expires: NOW + 29 * MINUTE };
    const flagged: unknown[][] = [];
    const sql = (async (text: string, params: unknown[] = []) => {
      if (/claim_due_credentials/.test(text)) {
        return [{
          id: "cred-1", workspace_id: "ws-1", connected_account_id: "acc-1",
          encrypted_payload: row.encryptedPayload, initialization_vector: row.initializationVector,
          access_token_expires_at: new Date(row.expires).toISOString(), refresh_token_expires_at: null,
        }];
      }
      if (/SELECT platform, display_name, health FROM public\.connected_accounts/.test(text)) return [{ platform: "tiktok", display_name: "Studio", health: "connected" }];
      // Like the real statement: only written over the login that was renewed.
      if (/SET encrypted_payload = \$2/.test(text) && params[5] === row.encryptedPayload) {
        row = { encryptedPayload: params[1] as string, initializationVector: params[2] as string, expires: Date.parse(params[3] as string) };
      } else if (/health = 'needs_attention'/.test(text)) flagged.push(params);
      return [];
    }) as never;
    // TikTok as it now behaves: only the newest refresh token works, and each use replaces it.
    let live = 1;
    const sent: (string | null)[] = [];
    const http = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const refreshToken = (init?.body as URLSearchParams).get("refresh_token");
      sent.push(refreshToken);
      if (refreshToken !== `r${live}`) return new Response(JSON.stringify({ error: "invalid_grant", error_description: "Refresh token is invalid or expired." }), { status: 400 });
      live++;
      return new Response(JSON.stringify({ access_token: `a${live}`, expires_in: 7200, refresh_token: `r${live}`, refresh_expires_in: 15552000 }), { status: 200 });
    }) as typeof fetch;

    expect(await refreshDueTokens({ sql, setting, http, now: () => NOW })).toBe(1);
    expect(await open(row, cryptoKey)).toEqual({ accessToken: "a2", refreshToken: "r2" });

    // About two hours on, the new access is in its last half hour.
    row.expires = NOW + 29 * MINUTE;
    expect(await refreshDueTokens({ sql, setting, http, now: () => NOW })).toBe(1);

    expect(sent).toEqual(["r1", "r2"]);
    expect(await open(row, cryptoKey)).toEqual({ accessToken: "a3", refreshToken: "r3" });
    expect(flagged).toEqual([]);
  });

  it("asks the person to reconnect when TikTok refuses the refresh token", async () => {
    const db = await claimedTikTok(29);
    const { http } = tiktok({ error: "invalid_grant", error_description: "Refresh token is invalid or expired." }, 400);

    expect(await refreshDueTokens({ sql: db.sql, setting, http, now: () => NOW })).toBe(0);

    expect(db.saved).toEqual([]);
    expect(db.flagged).toHaveLength(1);
    expect(db.flagged[0][1]).toBe("TikTok access expired. Reconnect this account to keep posting.");
    expect(db.released).toEqual(["cred-1"]);
  });
});
