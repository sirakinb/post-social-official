// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined, broken: false }));
vi.mock("next/headers", () => ({
  cookies: async () => {
    if (jar.broken) throw new Error("no request here");
    return { get: (name: string) => (name === "rewardful.referral" && jar.value !== undefined ? { value: jar.value } : undefined) };
  },
}));

import { browserReferral, referralFromCookie } from "./affiliate-referral";

const REFERRAL = "98288128-0d5f-45a9-88b3-ef95b229f798";
// What Rewardful's script stores: the referral as JSON, with more than the ID in it.
const stored = JSON.stringify({ id: REFERRAL, link_token: "ada", affiliate: { name: "Ada" }, cookie: { domain: "postsocial.xyz" } });

beforeEach(() => {
  jar.value = undefined;
  jar.broken = false;
});

describe("referralFromCookie", () => {
  it("reads the referral ID from the cookie Rewardful's script writes", () => {
    expect(referralFromCookie(stored)).toBe(REFERRAL);
  });

  it("reads it when the value is still percent-encoded", () => {
    expect(referralFromCookie(encodeURIComponent(stored))).toBe(REFERRAL);
  });

  it("gives nothing for a missing, broken or made-up value", () => {
    for (const value of [undefined, "", "not json", "%E0%A4%A", "null", "[]", JSON.stringify({ id: "not-a-uuid" }), JSON.stringify({ id: 42 }), JSON.stringify({ referral: REFERRAL }), `{"id":"${REFERRAL}","pad":"${"x".repeat(5000)}"}`]) {
      expect(referralFromCookie(value)).toBeUndefined();
    }
  });
});

describe("browserReferral", () => {
  it("is the referral in this browser's cookie", async () => {
    jar.value = stored;
    expect(await browserReferral()).toBe(REFERRAL);
  });

  it("is nothing without the cookie, or where no cookie can be read", async () => {
    expect(await browserReferral()).toBeUndefined();
    jar.value = stored;
    jar.broken = true;
    expect(await browserReferral()).toBeUndefined();
  });
});
