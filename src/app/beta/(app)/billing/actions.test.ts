// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: {} as Record<string, string> }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name in jar.cookies ? { value: jar.cookies[name] } : undefined), set: () => {} }),
  headers: async () => new Headers({ host: "www.postsocial.test", "x-forwarded-proto": "https" }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/sign-in/session", () => ({ sessionToken: async () => "person-token" }));

import { addCard } from "./actions";

const WORKSPACE = "22222222-2222-4222-8222-222222222222";
const FROM_FORM = "98288128-0d5f-45a9-88b3-ef95b229f798";
const FROM_COOKIE = "5d2a7c1e-3b4f-4a6d-9e8c-0f1a2b3c4d5e";
const CHECKOUT = "https://checkout.stripe.com/c/pay/cs_test";

const sent: Array<Record<string, unknown>> = [];

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

beforeEach(() => {
  sent.length = 0;
  jar.cookies = {};
  vi.stubEnv("API_BASE_URL", "https://api.postsocial.test/api");
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ url: CHECKOUT }), { status: 200 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Add a card: the affiliate referral sent with the checkout", () => {
  it("is the one Rewardful's script put in the form", async () => {
    jar.cookies = { "rewardful.referral": JSON.stringify({ id: FROM_COOKIE }) };
    await expect(addCard(form({ workspace_id: WORKSPACE, referral: FROM_FORM }))).rejects.toThrow(`REDIRECT ${CHECKOUT}`);
    expect(sent[0]).toMatchObject({ action: "billing_checkout", workspace_id: WORKSPACE, referral: FROM_FORM, return_origin: "https://www.postsocial.test" });
  });

  it("is read from Rewardful's cookie when the script hasn't filled the form yet", async () => {
    jar.cookies = { "rewardful.referral": JSON.stringify({ id: FROM_COOKIE }) };
    await expect(addCard(form({ workspace_id: WORKSPACE }))).rejects.toThrow(`REDIRECT ${CHECKOUT}`);
    expect(sent[0].referral).toBe(FROM_COOKIE);
    sent.length = 0;
    await expect(addCard(form({ workspace_id: WORKSPACE, referral: "" }))).rejects.toThrow(`REDIRECT ${CHECKOUT}`);
    expect(sent[0].referral).toBe(FROM_COOKIE);
  });

  it("is left out when this browser has none, so the server uses the one saved at sign-up", async () => {
    await expect(addCard(form({ workspace_id: WORKSPACE }))).rejects.toThrow(`REDIRECT ${CHECKOUT}`);
    expect(sent[0]).not.toHaveProperty("referral");
  });
});
