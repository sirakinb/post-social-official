// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bearerToken, loadCredentials, saveCredentials, type Credentials } from "./auth";

const signIn = (overrides: Partial<Extract<Credentials, { kind: "oauth" }>> = {}): Credentials => ({ kind: "oauth", baseUrl: "https://api.example.test", clientId: "c1", accessToken: "old-access", refreshToken: "old-refresh", expiresAt: Date.now() - 1000, ...overrides });

describe("the CLI's sign-in", () => {
  let dir = "";
  const asked: string[] = [];
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "ps-auth-"));
    vi.stubEnv("XDG_CONFIG_HOME", dir);
    asked.length = 0;
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const token = new URLSearchParams(String(init.body)).get("refresh_token")!;
      asked.push(token);
      // The server takes each renewal once; an old one is refused.
      return token === "old-refresh" || token === "newer-refresh" ? Response.json({ access_token: `access-after-${token}`, refresh_token: `next-after-${token}`, expires_in: 3600 }) : new Response("{}", { status: 400 });
    });
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true, force: true });
  });

  it("renews an expired sign-in and saves the new one", async () => {
    const mine = signIn();
    await saveCredentials(mine);
    expect(await bearerToken(mine)).toBe("access-after-old-refresh");
    expect(await loadCredentials()).toMatchObject({ refreshToken: "next-after-old-refresh" });
  });

  // A long upload holds the sign-in it started with while another command renews it.
  it("uses the sign-in another command renewed meanwhile instead of presenting the old one", async () => {
    const mine = signIn();
    await saveCredentials(signIn({ accessToken: "newer-access", refreshToken: "newer-refresh", expiresAt: Date.now() + 3600_000 }));
    expect(await bearerToken(mine)).toBe("newer-access");
    expect(asked).toEqual([]); // the old one was never sent to the server
    expect(mine).toMatchObject({ refreshToken: "newer-refresh" });
    // Refused with the token it held (a 401 forces a renewal): the newer one is still good.
    expect(await bearerToken(signIn(), true)).toBe("newer-access");
  });

  it("renews with the other command's sign-in when that has expired too", async () => {
    const mine = signIn();
    await saveCredentials(signIn({ refreshToken: "newer-refresh" }));
    expect(await bearerToken(mine)).toBe("access-after-newer-refresh");
    expect(asked).toEqual(["newer-refresh"]);
  });

  it("ignores a saved sign-in for another server or app", async () => {
    const mine = signIn();
    await saveCredentials(signIn({ baseUrl: "https://other.example.test", accessToken: "theirs", refreshToken: "theirs-refresh", expiresAt: Date.now() + 3600_000 }));
    expect(await bearerToken(mine)).toBe("access-after-old-refresh");
  });
});
