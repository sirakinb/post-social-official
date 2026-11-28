// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const api = vi.hoisted(() => ({ answer: { token: "signed.google" } as { token: string } | { failure: string }, calls: [] as Array<[string, string]> }));
vi.mock("@/lib/sign-in/ours", () => ({
  finishGoogle: async (code: string, state: string) => {
    api.calls.push([code, state]);
    return api.answer;
  },
}));

import { GET } from "./route";

const trip = (state: string, next = "/beta/calendar") => `ps_google_state=${encodeURIComponent(JSON.stringify({ state, next }))}`;
const visit = (query: string, cookie?: string) => GET(new NextRequest(`https://www.postsocial.xyz/beta/auth/google${query}`, { headers: cookie ? { cookie } : {} }));
const where = (response: Response) => {
  const location = new URL(response.headers.get("location")!);
  return `${location.pathname}${location.search}`;
};
const cookiesOf = (response: Response) => response.headers.getSetCookie();

describe("the page Google sends people back to", () => {
  beforeEach(() => {
    vi.stubEnv("SIGN_IN_URL", "https://api.postsocial.test/auth");
    vi.stubEnv("NODE_ENV", "production");
    api.answer = { token: "signed.google" };
    api.calls.length = 0;
  });
  afterEach(() => vi.unstubAllEnvs());

  it("signs the person in, forgets the trip, and goes where they were headed", async () => {
    const response = await visit("?code=one-time&state=trip-1&scope=email+profile+openid", trip("trip-1"));
    expect(api.calls).toEqual([["one-time", "trip-1"]]);
    expect(where(response)).toBe("/beta/calendar");
    const cookies = cookiesOf(response);
    expect(cookies.find((c) => c.startsWith("ps_session="))).toMatch(/^ps_session=signed\.google;.*HttpOnly/i);
    expect(cookies.find((c) => c.startsWith("ps_session="))).toMatch(/Secure/i);
    expect(cookies.find((c) => c.startsWith("ps_google_state="))).toMatch(/Path=\/beta\/auth\/google.*(Max-Age=0|Expires=Thu, 01 Jan 1970)|(Max-Age=0|Expires=Thu, 01 Jan 1970).*Path=\/beta\/auth\/google/i);
  });

  it("only finishes a trip this browser started", async () => {
    for (const [query, cookie] of [
      ["?code=c&state=trip-1", undefined],
      ["?code=c&state=someone-elses", trip("trip-1")],
      ["?code=c", trip("trip-1")],
      ["?state=trip-1", trip("trip-1")],
      ["?code=c&state=trip-1", "ps_google_state=garbage"],
    ] as const) {
      const response = await visit(query, cookie);
      expect(where(response)).toBe("/beta/login?error=google");
      expect(cookiesOf(response).some((c) => c.startsWith("ps_session="))).toBe(false);
    }
    expect(api.calls).toEqual([]);
  });

  it("goes back to sign-in when the person cancels on Google's page", async () => {
    const response = await visit("?error=access_denied&state=trip-1", trip("trip-1"));
    expect(where(response)).toBe("/beta/login?error=google");
    expect(api.calls).toEqual([]);
  });

  it("says why the API turned it away", async () => {
    for (const [failure, shown] of [["account_not_linked", "google-unlinked"], ["signup_disabled", "google-no-account"], ["state_mismatch", "google"], ["unknown", "google"]]) {
      api.answer = { failure };
      const response = await visit("?code=c&state=trip-1", trip("trip-1"));
      expect(where(response)).toBe(`/beta/login?error=${shown}`);
      expect(cookiesOf(response).some((c) => c.startsWith("ps_session="))).toBe(false);
    }
  });

  it("never lands on another site or a sign-in page after", async () => {
    for (const next of ["https://evil.example/", "//evil.example", "/beta/login", "/beta/auth/google"]) {
      const response = await visit("?code=c&state=trip-1", trip("trip-1", next));
      expect(where(response)).toBe("/beta");
    }
  });

  it("does nothing on InsForge's sign-in, or with Google switched off", async () => {
    vi.stubEnv("SIGN_IN_URL", "");
    expect(where(await visit("?code=c&state=trip-1", trip("trip-1")))).toBe("/beta/login?error=google");
    vi.stubEnv("SIGN_IN_URL", "https://api.postsocial.test/auth");
    vi.stubEnv("GOOGLE_SIGN_IN", "off");
    expect(where(await visit("?code=c&state=trip-1", trip("trip-1")))).toBe("/beta/login?error=google");
    expect(api.calls).toEqual([]);
  });
});
