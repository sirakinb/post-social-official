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

const APPROVE = "/beta/authorize?client_id=claude&state=from-claude";
const trips = (...started: Array<[state: string, next?: string]>) =>
  `ps_google_trips=${encodeURIComponent(JSON.stringify(started.map(([state, next = "/beta/calendar"]) => ({ state, next }))))}`;
const visit = (query: string, cookie?: string) => GET(new NextRequest(`https://www.postsocial.xyz/beta/auth/google${query}`, { headers: cookie ? { cookie } : {} }));
const where = (response: Response) => {
  const location = new URL(response.headers.get("location")!);
  return `${location.pathname}${location.search}`;
};
const landing = (response: Response) => {
  const { pathname, searchParams } = new URL(response.headers.get("location")!);
  return [pathname, searchParams.get("error"), searchParams.get("next")];
};
const cookiesOf = (response: Response) => response.headers.getSetCookie();

describe("the page Google sends people back to", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const logged = () => warn.mock.calls.map(([line]) => line);
  beforeEach(() => {
    vi.stubEnv("SIGN_IN_URL", "https://api.postsocial.test/auth");
    vi.stubEnv("NODE_ENV", "production");
    api.answer = { token: "signed.google" };
    api.calls.length = 0;
    warn.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("signs the person in, forgets the trips, and goes where they were headed", async () => {
    const response = await visit("?code=one-time&state=trip-1&scope=email+profile+openid", trips(["trip-1"]));
    expect(api.calls).toEqual([["one-time", "trip-1"]]);
    expect(where(response)).toBe("/beta/calendar");
    const cookies = cookiesOf(response);
    expect(cookies.find((c) => c.startsWith("ps_session="))).toMatch(/^ps_session=signed\.google;.*HttpOnly/i);
    expect(cookies.find((c) => c.startsWith("ps_session="))).toMatch(/Secure/i);
    const forgotten = cookies.find((c) => c.startsWith("ps_google_trips="));
    expect(forgotten).toMatch(/Path=\/beta(;|$)/i);
    expect(forgotten).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
    expect(logged()).toEqual([]);
  });

  it("finishes either trip when the button was pressed twice", async () => {
    for (const state of ["trip-1", "trip-2"]) {
      const response = await visit(`?code=c&state=${state}`, trips(["trip-2", APPROVE], ["trip-1", APPROVE]));
      expect(where(response)).toBe(APPROVE);
    }
    expect(api.calls).toEqual([["c", "trip-1"], ["c", "trip-2"]]);
  });

  it("only finishes a trip this browser started", async () => {
    for (const [query, cookie] of [
      ["?code=c&state=trip-1", undefined],
      ["?code=c&state=someone-elses", trips(["trip-1"])],
      ["?code=c", trips(["trip-1"])],
      ["?state=trip-1", trips(["trip-1"])],
      ["?code=c&state=", trips([""])],
      ["?code=c&state=trip-1", "ps_google_trips=garbage"],
    ] as const) {
      const response = await visit(query, cookie);
      expect(landing(response)[0]).toBe("/beta/login");
      expect(landing(response)[1]).toMatch(/^google/);
      expect(cookiesOf(response).some((c) => c.startsWith("ps_session="))).toBe(false);
    }
    expect(api.calls).toEqual([]);
  });

  it("keeps where the person was headed when they cancel on Google's page, and lets them go back and finish", async () => {
    const response = await visit("?error=access_denied&state=trip-1", trips(["trip-1", APPROVE]));
    expect(landing(response)).toEqual(["/beta/login", "google-cancelled", APPROVE]);
    expect(cookiesOf(response)).toEqual([]);
    expect(api.calls).toEqual([]);
  });

  it("keeps it for a trip it doesn't know, and when the API says no", async () => {
    expect(landing(await visit("?code=c&state=older", trips(["trip-1", APPROVE])))).toEqual(["/beta/login", "google-expired", APPROVE]);
    api.answer = { failure: "state_mismatch" };
    expect(landing(await visit("?code=c&state=trip-1", trips(["trip-1", APPROVE])))).toEqual(["/beta/login", "google", APPROVE]);
  });

  it("says why the API turned it away", async () => {
    for (const [failure, shown] of [["account_not_linked", "google-unlinked"], ["signup_disabled", "google-no-account"], ["state_mismatch", "google"], ["unknown", "google"]]) {
      api.answer = { failure };
      const response = await visit("?code=c&state=trip-1", trips(["trip-1", "/beta"]));
      expect(where(response)).toBe(`/beta/login?error=${shown}`);
      expect(cookiesOf(response).some((c) => c.startsWith("ps_session="))).toBe(false);
    }
  });

  it("logs the reason, and nothing of the person's or Google's", async () => {
    await visit("?error=access_denied&state=trip-1", trips(["trip-1"]));
    await visit("?code=secret-code&state=trip-9", trips(["trip-1"]));
    await visit("?code=secret-code&state=trip-1");
    await visit("?state=trip-1", trips(["trip-1"]));
    await visit("?error=ada%40example.com%0Afake+line&state=trip-1", trips(["trip-1"]));
    api.answer = { failure: "account_not_linked" };
    await visit("?code=secret-code&state=trip-1", trips(["trip-1"]));
    expect(logged()).toEqual(["cancelled", "other_trip", "no_trip", "no_code", "other", "account_not_linked"].map((reason) => `google sign-in failed: reason=${reason}`));
  });

  it("never lands on another site or a sign-in page after, whether it worked or not", async () => {
    for (const next of ["https://evil.example/", "//evil.example", "/beta/login", "/beta/auth/google"]) {
      expect(where(await visit("?code=c&state=trip-1", trips(["trip-1", next])))).toBe("/beta");
      expect(where(await visit("?error=access_denied&state=trip-1", trips(["trip-1", next])))).toBe("/beta/login?error=google-cancelled");
    }
  });

  it("does nothing without a sign-in address, or with Google switched off", async () => {
    vi.stubEnv("SIGN_IN_URL", "");
    expect(landing(await visit("?code=c&state=trip-1", trips(["trip-1"])))[1]).toBe("google");
    vi.stubEnv("SIGN_IN_URL", "https://api.postsocial.test/auth");
    vi.stubEnv("GOOGLE_SIGN_IN", "off");
    expect(landing(await visit("?code=c&state=trip-1", trips(["trip-1"])))[1]).toBe("google");
    expect(api.calls).toEqual([]);
  });
});
