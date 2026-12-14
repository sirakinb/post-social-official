// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ApiError, type Caller } from "../access";
import { importKey, seal } from "./crypto";
import { tiktokCreatorInfo } from "./tiktok-creator";

const key = randomBytes(32).toString("base64");
const setting = (name: string) => (name === "CREDENTIAL_ENCRYPTION_KEY" ? key : "");
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const caller = { kind: "key", workspaceId: "ws-1", role: "owner", actorId: "actor-1" } as unknown as Caller;

describe("TikTok settings while the account's access is being renewed elsewhere", () => {
  it("asks the person to try again instead of failing or asking for a reconnect", async () => {
    const sealed = await seal({ accessToken: "a1", refreshToken: "r1" }, await importKey(key));
    let flagged = false;
    let asked = 0;
    const sql = (async (text: string) => {
      if (/FROM public\.connected_accounts WHERE id = \$1/.test(text)) return [{ id: ACCOUNT, workspace_id: "ws-1", platform: "tiktok", display_name: "Studio", health: "connected" }];
      // About to run out, and another renewal holds the lease the whole time.
      if (/^SELECT id, encrypted_payload/.test(text)) {
        return [{ id: "cred-1", encrypted_payload: sealed.encryptedPayload, initialization_vector: sealed.initializationVector, access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }];
      }
      if (/health = 'needs_attention'/.test(text)) flagged = true;
      return [];
    }) as never;
    const http = (async () => {
      asked++;
      return new Response("{}");
    }) as typeof fetch;
    const deps = { sql, setting, http, sleep: async () => undefined };

    const error = await tiktokCreatorInfo(deps, caller, { account_id: ACCOUNT }).catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(503);
    expect(error.message).toBe("TikTok didn't return this account's settings. Try again in a moment.");
    expect(asked).toBe(0);
    expect(flagged).toBe(false);
  });
});
