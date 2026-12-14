// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { importKey, open, seal, type TokenSet } from "../../backend/lib/connections/crypto";
import { accountToken } from "./credentials";
import { PublishError } from "./publish/types";

const key = randomBytes(32).toString("base64");
const settings: Record<string, string> = { CREDENTIAL_ENCRYPTION_KEY: key, TIKTOK_CLIENT_KEY: "client", TIKTOK_CLIENT_SECRET: "secret" };
const setting = (name: string) => settings[name] ?? "";
const account = { id: "acc-1", platform: "linkedin" as const, displayName: "Studio" };
const tiktokAccount = { id: "acc-1", platform: "tiktok" as const, displayName: "Studio" };

// A fake database: no saved login for the account; records every statement it is given.
function database() {
  const statements: { text: string; params: unknown[] }[] = [];
  const sql = (async (text: string, params: unknown[] = []) => {
    statements.push({ text, params });
    return [];
  }) as never;
  return { sql, statements };
}

// A fake database holding one saved login whose access runs out in `minutesLeft`, with the
// one-at-a-time lease on it. `events` is the order things happened in.
async function savedLogin(tokens: TokenSet, minutesLeft: number) {
  const cryptoKey = await importKey(key);
  const sealed = await seal(tokens, cryptoKey);
  const row = {
    id: "cred-1", encrypted_payload: sealed.encryptedPayload, initialization_vector: sealed.initializationVector,
    access_token_expires_at: new Date(Date.now() + minutesLeft * 60_000).toISOString(),
  };
  const events: string[] = [];
  let leased = false;
  let flagged = false;
  let markSaved = () => {};
  const saved = new Promise<void>((resolve) => { markSaved = resolve; });
  const sql = (async (text: string, params: unknown[] = []) => {
    if (/^SELECT id, encrypted_payload/.test(text)) return [{ ...row }];
    if (/SET refresh_lease_until = now\(\)/.test(text)) {
      if (leased) return [];
      leased = true;
      events.push("lease taken");
      return [{ id: row.id }];
    }
    if (/SET encrypted_payload = \$2/.test(text)) {
      row.encrypted_payload = params[1] as string;
      row.initialization_vector = params[2] as string;
      row.access_token_expires_at = params[3] as string;
      leased = false;
      events.push("saved");
      markSaved();
      return [];
    }
    if (/SET refresh_lease_until = NULL/.test(text)) {
      leased = false;
      return [];
    }
    if (/health = 'needs_attention'/.test(text)) flagged = true;
    return [];
  }) as never;
  const stored = () => open({ encryptedPayload: row.encrypted_payload, initializationVector: row.initialization_vector }, cryptoKey);
  return { sql, events, saved, stored, isLeased: () => leased, isFlagged: () => flagged };
}

describe("an account that has lost its saved login", () => {
  it("is flagged as needing a reconnect so the person sees the Reconnect prompt", async () => {
    const { sql, statements } = database();

    const error = await accountToken({ sql, setting }, account).catch((e) => e);

    expect(error).toBeInstanceOf(PublishError);
    expect(error.code).toBe("credential_missing");
    expect(error.reconnect).toBe(true);
    const flag = statements.find((s) => /UPDATE public\.connected_accounts SET health = 'needs_attention'/.test(s.text));
    expect(flag?.params[0]).toBe("acc-1");
    expect(flag?.text).toMatch(/health = 'connected'/);
  });
});

describe("TikTok access, whose refresh token works once", () => {
  const twoHourTokens = { access_token: "a2", expires_in: 7200, refresh_token: "r2", refresh_expires_in: 15552000 };

  it("renews under the lease and saves the new refresh token", async () => {
    const db = await savedLogin({ accessToken: "a1", refreshToken: "r1" }, 2);
    const sent: (string | null)[] = [];
    const http = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      db.events.push("asked TikTok");
      sent.push((init?.body as URLSearchParams).get("refresh_token"));
      return new Response(JSON.stringify(twoHourTokens));
    }) as typeof fetch;

    expect(await accountToken({ sql: db.sql, setting, http }, tiktokAccount)).toBe("a2");

    expect(sent).toEqual(["r1"]);
    expect(db.events).toEqual(["lease taken", "asked TikTok", "saved"]);
    expect(await db.stored()).toEqual({ accessToken: "a2", refreshToken: "r2" });
    expect(db.isLeased()).toBe(false);
  });

  it("two callers at once: TikTok is asked once and both get the new access", async () => {
    const db = await savedLogin({ accessToken: "a1", refreshToken: "r1" }, 2);
    let calls = 0;
    let secondIsWaiting = () => {};
    const waiting = new Promise<void>((resolve) => { secondIsWaiting = resolve; });
    // TikTok answers only once the second caller has found the lease taken.
    const http = (async () => {
      calls++;
      await waiting;
      return new Response(JSON.stringify(twoHourTokens));
    }) as typeof fetch;
    // The second caller waits until the first has saved.
    const sleep = async () => {
      secondIsWaiting();
      await db.saved;
    };

    const [first, second] = await Promise.all([
      accountToken({ sql: db.sql, setting, http, sleep }, tiktokAccount),
      accountToken({ sql: db.sql, setting, http, sleep }, tiktokAccount),
    ]);

    expect(calls).toBe(1);
    expect([first, second]).toEqual(["a2", "a2"]);
    expect(await db.stored()).toEqual({ accessToken: "a2", refreshToken: "r2" });
    expect(db.isFlagged()).toBe(false);
    expect(db.isLeased()).toBe(false);
  });

  it("does not renew while the access has more than five minutes left", async () => {
    const db = await savedLogin({ accessToken: "a1", refreshToken: "r1" }, 20);
    const http = (async () => { throw new Error("TikTok should not be asked"); }) as typeof fetch;

    expect(await accountToken({ sql: db.sql, setting, http }, tiktokAccount)).toBe("a1");
    expect(db.events).toEqual([]);
  });
});
