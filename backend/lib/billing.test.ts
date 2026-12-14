import { describe, expect, it } from "vitest";
import type { Sql } from "./access";
import { flushReports, setErrorReporter } from "./telemetry";
import { accountLimitMessage, addUsageToInvoice, billFinalUsage, billingStatus, confirmCheckout, formEncode, handleStripeEvent, setAutomationCap, setXCap, startCheckout, syncAccountQuantity, verifyStripeSignature, type Stripe } from "./billing";

const WORKSPACE = "22222222-2222-4222-8222-222222222222";
const REFERRAL = "98288128-0d5f-45a9-88b3-ef95b229f798";
const person = { userId: "11111111-1111-4111-8111-111111111111", displayName: "Ada", entryPoint: "ui" as const };

type State = { plan_id: string; plan_name: string; connected: number; stripe_customer_id?: string | null; stripe_subscription_id?: string | null; subscription_status?: string | null; billed_quantity?: number | null; x_monthly_cap_cents?: number; automation_monthly_cap_cents?: number; dms?: { people: number; billable: number }; affiliate_referral?: string | null; workspaceGone?: boolean };

// A database that answers the few queries billing makes, and records the rest.
function fakeSql(state: State, role = "owner") {
  const writes: Array<{ query: string; params: unknown[] }> = [];
  const sql = (async (query: string, params: unknown[] = []) => {
    if (query.includes("FROM public.workspace_members m")) return [{ role, actor_id: "actor-1" }];
    if (query.includes("FROM public.plans p")) return [state];
    if (query.includes("FROM auth.users")) return [{ email: "ada@example.com" }];
    // This month's people DMed by automations.
    if (query.includes("FROM public.automation_people")) return [state.dms ?? { people: 0, billable: 0 }];
    writes.push({ query, params });
    // Saving a subscription answers with a row unless the workspace is gone.
    if (query.includes("INSERT INTO public.workspace_billing")) return state.workspaceGone ? [] : [{ set_billing_plan: null }];
    return [];
  }) as Sql;
  return { sql, writes };
}

function fakeStripe(responses: Record<string, unknown> = {}) {
  const calls: Array<{ method: string; path: string; params?: Record<string, unknown> }> = [];
  const stripe: Stripe = {
    async request(method, path, params) {
      calls.push({ method, path, params });
      const key = Object.keys(responses).find((k) => `${method} ${path}`.startsWith(k));
      return (key ? responses[key] : {}) as never;
    },
  };
  return { stripe, calls };
}

describe("formEncode", () => {
  it("encodes nested objects and arrays the way Stripe expects", () => {
    const body = formEncode({ mode: "subscription", line_items: [{ price: "p1", quantity: 3 }], metadata: { workspace_id: "w" }, skip: undefined, expand: ["subscription"] });
    expect([...body]).toEqual([
      ["mode", "subscription"],
      ["line_items[0][price]", "p1"],
      ["line_items[0][quantity]", "3"],
      ["metadata[workspace_id]", "w"],
      ["expand[0]", "subscription"],
    ]);
  });
});

describe("verifyStripeSignature", () => {
  const secret = "whsec_test";
  async function sign(body: string, t: number) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`));
    return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  it("accepts Stripe's signature and refuses anything else", async () => {
    const now = 1_800_000_000_000;
    const t = now / 1000;
    const body = '{"type":"customer.subscription.updated"}';
    const v1 = await sign(body, t);
    await expect(verifyStripeSignature(body, `t=${t},v1=${v1}`, secret, now)).resolves.toBe(true);
    await expect(verifyStripeSignature(`${body} `, `t=${t},v1=${v1}`, secret, now)).resolves.toBe(false);
    await expect(verifyStripeSignature(body, `t=${t},v1=${"0".repeat(64)}`, secret, now)).resolves.toBe(false);
    await expect(verifyStripeSignature(body, null, secret, now)).resolves.toBe(false);
  });

  it("refuses an old signature (a replay)", async () => {
    const t = 1_800_000_000;
    const body = "{}";
    await expect(verifyStripeSignature(body, `t=${t},v1=${await sign(body, t)}`, secret, (t + 301) * 1000)).resolves.toBe(false);
  });
});

describe("accountLimitMessage", () => {
  it("points Free workspaces to the Billing page", () => {
    const message = accountLimitMessage(new Error("Your Free plan allows 2 connected accounts. Disconnect one first."), "https://www.postsocial.xyz");
    expect(message).toContain("first 2 accounts are free");
    expect(message).toContain("https://www.postsocial.xyz/beta/billing");
    expect(accountLimitMessage(new Error("Your Free plan allows 2 connected accounts."))).not.toContain("(");
  });
  it("keeps other plans' wording and ignores unrelated errors", () => {
    expect(accountLimitMessage(new Error("Your Tester plan allows 50 connected accounts."), "x")).toContain("Tester plan allows 50");
    expect(accountLimitMessage(new Error("connection reset"), "x")).toBeNull();
  });
});

describe("billingStatus", () => {
  it("shows the estimate with the monthly credit", async () => {
    const { sql } = fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 12, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 12, x_monthly_cap_cents: 2500 });
    const status = await billingStatus({ sql, stripe: null, webAppUrl: "" }, person, { workspace_id: WORKSPACE });
    expect(status.estimate).toEqual({ monthly_total: 45, credit: 10, bands: [expect.objectContaining({ units: 10, perAccount: 5 }), expect.objectContaining({ units: 2, perAccount: 2.5 })] });
    expect(status.x).toMatchObject({ monthly_cap: 25, set_cap: 25, spent: 0 });
    expect(status.can_manage).toBe(true);
    expect(status.available).toBe(false);
  });

  it("has no estimate for comped (tester) workspaces", async () => {
    const { sql } = fakeSql({ plan_id: "tester", plan_name: "Tester", connected: 30 });
    const status = await billingStatus({ sql, stripe: null, webAppUrl: "" }, person, { workspace_id: WORKSPACE });
    expect(status.plan.comped).toBe(true);
    expect(status.estimate).toBeNull();
    expect(status.x.monthly_cap).toBeNull();
  });

  it("stops X without a card (there's no free X allowance)", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2, x_monthly_cap_cents: 1000 });
    const status = await billingStatus({ sql, stripe: null, webAppUrl: "" }, person, { workspace_id: WORKSPACE });
    expect(status.x).toMatchObject({ monthly_cap: 0, set_cap: 10, free_monthly: 0, price_per_post: 0.05 });
  });
});

describe("billingStatus for automated DMs", () => {
  const from = "2026-01-01"; // charging already on
  const deps = (sql: Sql, automationChargesFrom: string | null = from) => ({ sql, stripe: null, webAppUrl: "", automationChargesFrom });

  it("shows the people reached but charges and limits nothing where charging hasn't started", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2, dms: { people: 340, billable: 0 } });
    const status = await billingStatus(deps(sql, "2999-01-05"), person, { workspace_id: WORKSPACE });
    expect(status.automations).toMatchObject({ people: 340, billable_people: 0, spent: 0, charging: false, charges_from: "2999-01-05", monthly_cap: null, people_limit: null, paused: false, free_people: 100, band_people: 1000, price_per_person: 0.02, price_per_person_after: 0.005 });
    expect(status.upcoming?.lines.map((l) => l.label)).toEqual(["Connected accounts"]);
    // With no setting, the date in the code decides: charging since December 4, 2026.
    const live = await billingStatus(deps(sql, null), person, { workspace_id: WORKSPACE });
    expect(live.automations).toMatchObject({ charging: true, charges_from: "2026-12-04", people_limit: 100 });
  });

  it("holds a workspace without a card to the free people", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2, dms: { people: 100, billable: 100 } });
    const status = await billingStatus(deps(sql), person, { workspace_id: WORKSPACE });
    expect(status.automations).toMatchObject({ charging: true, charges_from: from, monthly_cap: 0, set_cap: 10, people_limit: 100, paused: true, spent: 0 });
  });

  it("gives a paying workspace its own limit, and adds the people to the next bill", async () => {
    const paying = { plan_id: "paid", plan_name: "Paid", connected: 2, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 2 };
    const { sql } = fakeSql({ ...paying, dms: { people: 250, billable: 250 } });
    const status = await billingStatus(deps(sql), person, { workspace_id: WORKSPACE });
    expect(status.automations).toMatchObject({ billable_people: 250, spent: 3, monthly_cap: 10, set_cap: 10, people_limit: 600, paused: false });
    expect(status.upcoming).toMatchObject({ total: 3, lines: [{ label: "Connected accounts", amount: 0 }, { label: "Automated DMs", detail: "250 people this month · first 100 free", amount: 3 }] });

    const atLimit = fakeSql({ ...paying, automation_monthly_cap_cents: 2000, dms: { people: 1400, billable: 1400 } });
    expect((await billingStatus(deps(atLimit.sql), person, { workspace_id: WORKSPACE })).automations).toMatchObject({ set_cap: 20, people_limit: 1400, paused: true, spent: 20 });
  });

  it("never limits a comped (tester) workspace", async () => {
    const { sql } = fakeSql({ plan_id: "tester", plan_name: "Tester", connected: 30, dms: { people: 900, billable: 0 } });
    const status = await billingStatus(deps(sql), person, { workspace_id: WORKSPACE });
    expect(status.automations).toMatchObject({ people: 900, monthly_cap: null, people_limit: null, paused: false });
  });
});

describe("startCheckout", () => {
  it("opens Stripe Checkout for the connected accounts ($0 with 2), with the signed-in email for receipts", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
    const { stripe, calls } = fakeStripe({ "GET /v1/prices": { data: [{ id: "price_accounts" }] }, "POST /v1/checkout/sessions": { url: "https://checkout.stripe.com/c/pay/cs_test" } });
    const result = await startCheckout({ sql, stripe, webAppUrl: "https://www.postsocial.xyz" }, person, { workspace_id: WORKSPACE });
    expect(result.url).toBe("https://checkout.stripe.com/c/pay/cs_test");
    const session = calls.find((c) => c.path === "/v1/checkout/sessions")!.params!;
    expect(session).toMatchObject({ mode: "subscription", client_reference_id: WORKSPACE, metadata: { workspace_id: WORKSPACE }, subscription_data: { metadata: { workspace_id: WORKSPACE } } });
    expect(session.line_items).toEqual([{ price: "price_accounts", quantity: 2 }]);
    expect(session.customer_email).toBe("ada@example.com");
    expect(session.success_url).toBe("https://www.postsocial.xyz/beta/billing?checkout={CHECKOUT_SESSION_ID}");
  });

  it("passes DataFast's visitor and session ids on in the checkout's metadata", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
    const { stripe, calls } = fakeStripe({ "GET /v1/prices": { data: [{ id: "price_accounts" }] }, "POST /v1/checkout/sessions": { url: "https://checkout.stripe.com/c/pay/cs_test" } });
    await startCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, datafast_visitor_id: "df_visitor-123", datafast_session_id: "df_session.456" });
    expect(calls.find((c) => c.path === "/v1/checkout/sessions")!.params!.metadata).toEqual({ workspace_id: WORKSPACE, datafast_visitor_id: "df_visitor-123", datafast_session_id: "df_session.456" });
  });

  it("leaves out DataFast ids that are missing or don't look like ids", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
    const { stripe, calls } = fakeStripe({ "GET /v1/prices": { data: [{ id: "price_accounts" }] }, "POST /v1/checkout/sessions": { url: "https://checkout.stripe.com/c/pay/cs_test" } });
    await startCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, datafast_visitor_id: "x".repeat(101), datafast_session_id: "a b<script>" });
    expect(calls.find((c) => c.path === "/v1/checkout/sessions")!.params!.metadata).toEqual({ workspace_id: WORKSPACE });
  });

  it("uses the workspace as the checkout reference when there is no referral", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
    const { stripe, calls } = fakeStripe({ "GET /v1/prices": { data: [{ id: "price_accounts" }] }, "POST /v1/checkout/sessions": { url: "https://checkout.stripe.com/c/pay/cs_test" } });
    await startCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, referral: "" });
    expect(calls.find((c) => c.path === "/v1/checkout/sessions")!.params!.client_reference_id).toBe(WORKSPACE);
  });

  it("passes a Rewardful referral as the checkout reference and keeps the workspace in metadata", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
    const { stripe, calls } = fakeStripe({ "GET /v1/prices": { data: [{ id: "price_accounts" }] }, "POST /v1/checkout/sessions": { url: "https://checkout.stripe.com/c/pay/cs_test" } });
    await startCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, referral: REFERRAL });
    expect(calls.find((c) => c.path === "/v1/checkout/sessions")!.params!).toMatchObject({ client_reference_id: REFERRAL, metadata: { workspace_id: WORKSPACE }, subscription_data: { metadata: { workspace_id: WORKSPACE } } });
  });

  it("falls back to the referral saved at sign-up when this browser has none", async () => {
    const saved = "5d2a7c1e-3b4f-4a6d-9e8c-0f1a2b3c4d5e";
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2, affiliate_referral: saved });
    const { stripe, calls } = fakeStripe({ "GET /v1/prices": { data: [{ id: "price_accounts" }] }, "POST /v1/checkout/sessions": { url: "https://checkout.stripe.com/c/pay/cs_test" } });
    for (const referral of [undefined, "", "not-a-uuid"]) {
      calls.length = 0;
      await startCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, referral });
      expect(calls.find((c) => c.path === "/v1/checkout/sessions")!.params!).toMatchObject({ client_reference_id: saved, metadata: { workspace_id: WORKSPACE } });
    }
    // The referral this browser holds comes first.
    calls.length = 0;
    await startCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, referral: REFERRAL });
    expect(calls.find((c) => c.path === "/v1/checkout/sessions")!.params!.client_reference_id).toBe(REFERRAL);
  });

  it("drops a referral that isn't a UUID", async () => {
    for (const referral of ["not-a-uuid", "98288128-0d5f-45a9-88b3-ef95b229f79", `${REFERRAL}x`, " ", 42, null]) {
      const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
      const { stripe, calls } = fakeStripe({ "GET /v1/prices": { data: [{ id: "price_accounts" }] }, "POST /v1/checkout/sessions": { url: "https://checkout.stripe.com/c/pay/cs_test" } });
      await startCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, referral });
      expect(calls.find((c) => c.path === "/v1/checkout/sessions")!.params!.client_reference_id).toBe(WORKSPACE);
    }
  });

  it("sends people back to the copy of the app they came from, if it's allowed", async () => {
    const run = async (origin: string) => {
      const { stripe, calls } = fakeStripe({ "GET /v1/prices": { data: [{ id: "price_accounts" }] } });
      await startCheckout({ sql: fakeSql({ plan_id: "free", plan_name: "Free", connected: 1 }).sql, stripe, webAppUrl: "https://www.postsocial.xyz", allowedOrigins: ["https://post-social-*-app-build-26.vercel.app"] }, person, { workspace_id: WORKSPACE, return_origin: origin });
      return calls.find((c) => c.path === "/v1/checkout/sessions")!.params!.cancel_url;
    };
    expect(await run("https://post-social-git-x-app-build-26.vercel.app")).toBe("https://post-social-git-x-app-build-26.vercel.app/beta/billing");
    expect(await run("https://evil.example")).toBe("https://www.postsocial.xyz/beta/billing");
  });

  it("is only for owners and admins", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 }, "member");
    await expect(startCheckout({ sql, stripe: fakeStripe().stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE })).rejects.toMatchObject({ status: 403 });
  });

  it("refuses comped workspaces and ones already paying", async () => {
    const stripe = fakeStripe().stripe;
    await expect(startCheckout({ sql: fakeSql({ plan_id: "tester", plan_name: "Tester", connected: 2 }).sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE })).rejects.toMatchObject({ status: 409 });
    const paying = fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 4, stripe_subscription_id: "sub_1", subscription_status: "active" }).sql;
    await expect(startCheckout({ sql: paying, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE })).rejects.toMatchObject({ status: 409 });
  });
});

describe("confirmCheckout", () => {
  it("turns on Paid for a completed checkout of this workspace", async () => {
    const { sql, writes } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
    const { stripe } = fakeStripe({ "GET /v1/checkout/sessions/": { client_reference_id: WORKSPACE, status: "complete", subscription: { id: "sub_1", status: "active", customer: "cus_1", items: { data: [{ quantity: 2 }] } } } });
    await expect(confirmCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, session_id: "cs_test_abcdefghijkl" })).resolves.toEqual({ paid: true });
    expect(writes[0].params).toEqual([WORKSPACE, "cus_1", "sub_1", "active", 2, true]);
  });

  it("recognises the workspace from the metadata when the reference holds a referral", async () => {
    const { sql, writes } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
    const { stripe } = fakeStripe({ "GET /v1/checkout/sessions/": { client_reference_id: REFERRAL, metadata: { workspace_id: WORKSPACE }, status: "complete", subscription: { id: "sub_1", status: "active", customer: "cus_1", items: { data: [{ quantity: 2 }] } } } });
    await expect(confirmCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, session_id: "cs_test_abcdefghijkl" })).resolves.toEqual({ paid: true });
    expect(writes[0].params).toEqual([WORKSPACE, "cus_1", "sub_1", "active", 2, true]);
  });

  it("still accepts a checkout started before referrals, which has no metadata", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
    const { stripe } = fakeStripe({ "GET /v1/checkout/sessions/": { client_reference_id: WORKSPACE, metadata: {}, status: "complete", subscription: { id: "sub_1", status: "active", customer: "cus_1", items: { data: [{ quantity: 2 }] } } } });
    await expect(confirmCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, session_id: "cs_test_abcdefghijkl" })).resolves.toEqual({ paid: true });
  });

  it("refuses a session whose metadata names another workspace, whatever its reference says", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
    const { stripe } = fakeStripe({ "GET /v1/checkout/sessions/": { client_reference_id: WORKSPACE, metadata: { workspace_id: "33333333-3333-4333-8333-333333333333" }, status: "complete", subscription: null } });
    await expect(confirmCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, session_id: "cs_test_abcdefghijkl" })).rejects.toMatchObject({ status: 404 });
  });

  it("refuses another workspace's checkout and malformed ids", async () => {
    const { sql } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 });
    const { stripe } = fakeStripe({ "GET /v1/checkout/sessions/": { client_reference_id: "someone-else", status: "complete", subscription: null } });
    await expect(confirmCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, session_id: "cs_test_abcdefghijkl" })).rejects.toMatchObject({ status: 404 });
    await expect(confirmCheckout({ sql, stripe, webAppUrl: "" }, person, { workspace_id: WORKSPACE, session_id: "../../v1/customers" })).rejects.toMatchObject({ status: 400 });
  });
});

describe("syncAccountQuantity", () => {
  it("charges a new account right away for the rest of the billing month", async () => {
    const { sql, writes } = fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 5, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 4 });
    const { stripe, calls } = fakeStripe({ "GET /v1/subscriptions/sub_1": { items: { data: [{ id: "si_1", quantity: 4 }] } } });
    await expect(syncAccountQuantity({ sql, stripe, webAppUrl: "" }, WORKSPACE)).resolves.toBe(5);
    expect(calls.at(-1)).toEqual({ method: "POST", path: "/v1/subscription_items/si_1", params: { quantity: 5, proration_behavior: "always_invoice" } });
    expect(writes[0].params).toEqual([WORKSPACE, 5]);
  });

  it("lowers the next bill when an account goes, without a refund, down to the accounts connected ($0 with 2 or fewer)", async () => {
    const { sql } = fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 1, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 5 });
    const { stripe, calls } = fakeStripe({ "GET /v1/subscriptions/sub_1": { items: { data: [{ id: "si_1", quantity: 5 }] } } });
    await expect(syncAccountQuantity({ sql, stripe, webAppUrl: "" }, WORKSPACE)).resolves.toBe(1);
    expect(calls.at(-1)).toEqual({ method: "POST", path: "/v1/subscription_items/si_1", params: { quantity: 1, proration_behavior: "none" } });
  });

  it("leaves a cancelling subscription alone unless an account is added, which is still charged", async () => {
    const idle = fakeStripe({ "GET /v1/subscriptions/sub_1": { cancel_at_period_end: true, items: { data: [{ id: "si_1", quantity: 0 }] } } });
    await syncAccountQuantity({ sql: fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 0, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 0 }).sql, stripe: idle.stripe, webAppUrl: "" }, WORKSPACE);
    await syncAccountQuantity({ sql: fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 1, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 5 }).sql, stripe: fakeStripe({ "GET /v1/subscriptions/sub_1": { cancel_at_period_end: true, items: { data: [{ id: "si_1", quantity: 5 }] } } }).stripe, webAppUrl: "" }, WORKSPACE);
    expect(idle.calls.filter((c) => c.method === "POST")).toEqual([]);

    const adding = fakeStripe({ "GET /v1/subscriptions/sub_1": { cancel_at_period_end: true, items: { data: [{ id: "si_1", quantity: 3 }] } } });
    await syncAccountQuantity({ sql: fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 4, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 3 }).sql, stripe: adding.stripe, webAppUrl: "" }, WORKSPACE);
    expect(adding.calls.at(-1)).toEqual({ method: "POST", path: "/v1/subscription_items/si_1", params: { quantity: 4, proration_behavior: "always_invoice" } });
  });

  it("doesn't raise an older subscription to 3 accounts unless an account was added", async () => {
    const { stripe, calls } = fakeStripe({ "GET /v1/subscriptions/sub_1": { items: { data: [{ id: "si_1", quantity: 0 }] } } });
    await syncAccountQuantity({ sql: fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 0, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 0 }).sql, stripe, webAppUrl: "" }, WORKSPACE);
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);

    const older = fakeStripe({ "GET /v1/subscriptions/sub_1": { items: { data: [{ id: "si_1", quantity: 2 }] } } });
    await syncAccountQuantity({ sql: fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 3, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 2 }).sql, stripe: older.stripe, webAppUrl: "" }, WORKSPACE);
    expect(older.calls.at(-1)).toEqual({ method: "POST", path: "/v1/subscription_items/si_1", params: { quantity: 3, proration_behavior: "always_invoice" } });
  });

  it("does nothing when the count matches or there is no subscription", async () => {
    const { stripe, calls } = fakeStripe();
    await syncAccountQuantity({ sql: fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 4, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 4 }).sql, stripe, webAppUrl: "" }, WORKSPACE);
    await syncAccountQuantity({ sql: fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 2, stripe_subscription_id: "sub_1", subscription_status: "active", billed_quantity: 2 }).sql, stripe, webAppUrl: "" }, WORKSPACE);
    await syncAccountQuantity({ sql: fakeSql({ plan_id: "free", plan_name: "Free", connected: 2 }).sql, stripe, webAppUrl: "" }, WORKSPACE);
    expect(calls).toEqual([]);
  });
});

describe("setXCap", () => {
  it("saves the cap in cents and checks the range", async () => {
    const { sql, writes } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 1 });
    await expect(setXCap({ sql, stripe: null, webAppUrl: "" }, person, { workspace_id: WORKSPACE, monthly_cap: "12.5" })).resolves.toEqual({ monthly_cap: 12.5 });
    expect(writes[0].params).toEqual([WORKSPACE, 1250]);
    await expect(setXCap({ sql, stripe: null, webAppUrl: "" }, person, { workspace_id: WORKSPACE, monthly_cap: "-1" })).rejects.toMatchObject({ status: 400 });
  });
});

describe("setAutomationCap", () => {
  it("saves the limit in cents, says how many people it allows, and checks the range", async () => {
    const { sql, writes } = fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 1 });
    await expect(setAutomationCap({ sql, stripe: null, webAppUrl: "" }, person, { workspace_id: WORKSPACE, monthly_cap: "20" })).resolves.toEqual({ monthly_cap: 20, people_limit: 1400 });
    expect(writes[0].query).toContain("automation_monthly_cap_cents");
    expect(writes[0].params).toEqual([WORKSPACE, 2000]);
    for (const bad of ["-1", "10001", "lots", "", null]) {
      await expect(setAutomationCap({ sql, stripe: null, webAppUrl: "" }, person, { workspace_id: WORKSPACE, monthly_cap: bad })).rejects.toMatchObject({ status: 400 });
    }
  });

  it("is only for owners and admins", async () => {
    const { sql } = fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 1 }, "member");
    await expect(setAutomationCap({ sql, stripe: null, webAppUrl: "" }, person, { workspace_id: WORKSPACE, monthly_cap: 5 })).rejects.toMatchObject({ status: 403 });
  });
});

describe("handleStripeEvent", () => {
  it("answers a subscription event for a workspace that no longer exists as received, and bills nothing", async () => {
    const { sql, writes } = fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 0, workspaceGone: true });
    const { stripe, calls } = fakeStripe();
    const event = { type: "customer.subscription.deleted", data: { object: { id: "sub_1", status: "active", customer: "cus_1", metadata: { workspace_id: WORKSPACE } } } };
    await expect(handleStripeEvent({ sql, stripe, webAppUrl: "" }, event)).resolves.toEqual({ handled: false, reason: "workspace_gone" });
    // The save only happens where the workspace exists, and no final invoice is attempted.
    expect(writes[0].query).toContain("WHERE EXISTS (SELECT 1 FROM public.workspaces WHERE id = $1::uuid)");
    expect(calls).toEqual([]);
  });

  it("records subscription changes and treats deletion as cancelled", async () => {
    const { sql, writes } = fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 3 });
    const event = { type: "customer.subscription.deleted", data: { object: { id: "sub_1", status: "active", customer: "cus_1", metadata: { workspace_id: WORKSPACE } } } };
    await expect(handleStripeEvent({ sql, stripe: null, webAppUrl: "" }, event)).resolves.toEqual({ handled: true });
    expect(writes[0].params).toEqual([WORKSPACE, "cus_1", "sub_1", "canceled", null, false]);
  });

  it("records a subscription_started event when a paid subscription is created", async () => {
    const sent: Array<{ event: string; properties: Record<string, unknown> }> = [];
    setErrorReporter({ captureException: async () => undefined, capture: async (event, properties) => void sent.push({ event, properties: properties ?? {} }) });
    const { sql } = fakeSql({ plan_id: "paid", plan_name: "Paid", connected: 3 });
    const created = (status: string) => ({ type: "customer.subscription.created", data: { object: { id: "sub_1", status, customer: "cus_1", metadata: { workspace_id: WORKSPACE }, items: { data: [{ quantity: 3 }] } } } });
    await handleStripeEvent({ sql, stripe: null, webAppUrl: "" }, created("active"));
    await handleStripeEvent({ sql, stripe: null, webAppUrl: "" }, created("incomplete"));
    await handleStripeEvent({ sql, stripe: null, webAppUrl: "" }, { type: "customer.subscription.updated", data: { object: { id: "sub_1", status: "active", customer: "cus_1", metadata: { workspace_id: WORKSPACE } } } });
    await flushReports();
    setErrorReporter(null);
    expect(sent).toEqual([{ event: "subscription_started", properties: { workspace_id: WORKSPACE, accounts: 3 } }]);
  });

  it("ignores other events and subscriptions without a workspace", async () => {
    const { sql, writes } = fakeSql({ plan_id: "free", plan_name: "Free", connected: 0 });
    await handleStripeEvent({ sql, stripe: null, webAppUrl: "" }, { type: "invoice.paid", data: { object: {} } });
    await handleStripeEvent({ sql, stripe: null, webAppUrl: "" }, { type: "customer.subscription.updated", data: { object: { id: "s", status: "active", customer: "c" } } });
    expect(writes).toEqual([]);
  });
});

describe("addUsageToInvoice", () => {
  const invoice = { id: "in_1", customer: "cus_1", status: "draft", billing_reason: "subscription_cycle" };
  function db(months: Array<{ month: string; posts: number; link_posts: number; total_cents: number; billed_cents: number }>, alreadySaved = false) {
    const queries: Array<{ query: string; params: unknown[] }> = [];
    const sql = (async (query: string, params: unknown[] = []) => {
      queries.push({ query, params });
      if (query.includes("FROM public.x_charges c")) return months.map((m) => ({ workspace_id: WORKSPACE, ...m }));
      if (query.includes("INSERT INTO public.x_invoice_lines")) return alreadySaved ? [] : [{ month: params[2] }];
      return [];
    }) as Sql;
    return { sql, queries };
  }

  it("adds each month's X posts, minus what was billed already", async () => {
    const { sql } = db([
      { month: "2026-09-01", posts: 80, link_posts: 2, total_cents: 206, billed_cents: 50 },
      { month: "2026-10-01", posts: 30, link_posts: 0, total_cents: 60, billed_cents: 0 },
    ]);
    const { stripe, calls } = fakeStripe();
    await expect(addUsageToInvoice({ sql, stripe, webAppUrl: "" }, invoice)).resolves.toEqual({ added: 216 });
    expect(calls).toHaveLength(2);
    expect(calls[0].params).toMatchObject({ customer: "cus_1", invoice: "in_1", currency: "usd", amount: 156, description: "X posts, September 2026: 80 posts (2 with a link)" });
    expect(calls[1].params).toMatchObject({ amount: 60, description: "X posts, October 2026: 30 posts" });
  });

  it("bills X posts on one last invoice when a paid plan ends, and creates none when there's nothing to bill", async () => {
    const owed = fakeStripe({ "POST /v1/invoices": { id: "in_final" } });
    await expect(billFinalUsage({ sql: db([{ month: "2026-11-01", posts: 4, link_posts: 0, total_cents: 20, billed_cents: 0 }]).sql, stripe: owed.stripe, webAppUrl: "" }, "cus_1")).resolves.toEqual({ added: 20 });
    expect(owed.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /v1/invoices", "POST /v1/invoiceitems", "POST /v1/invoices/in_final/finalize"]);
    expect(owed.calls[1].params).toMatchObject({ invoice: "in_final", amount: 20 });

    const nothing = fakeStripe({ "POST /v1/invoices": { id: "in_empty" } });
    await expect(billFinalUsage({ sql: db([]).sql, stripe: nothing.stripe, webAppUrl: "" }, "cus_1")).resolves.toEqual({ added: 0 });
    expect(nothing.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /v1/invoices", "DELETE /v1/invoices/in_empty"]);
  });

  it("never adds a line twice, and leaves other invoices alone", async () => {
    const { stripe, calls } = fakeStripe();
    await addUsageToInvoice({ sql: db([{ month: "2026-10-01", posts: 100, link_posts: 0, total_cents: 200, billed_cents: 0 }], true).sql, stripe, webAppUrl: "" }, invoice);
    await addUsageToInvoice({ sql: db([{ month: "2026-10-01", posts: 100, link_posts: 0, total_cents: 200, billed_cents: 0 }]).sql, stripe, webAppUrl: "" }, { ...invoice, status: "open" });
    await addUsageToInvoice({ sql: db([{ month: "2026-10-01", posts: 100, link_posts: 0, total_cents: 200, billed_cents: 0 }]).sql, stripe, webAppUrl: "" }, { ...invoice, billing_reason: "subscription_create" });
    expect(calls).toEqual([]);
  });

  it("forgets the saved line when Stripe fails, so the retry adds it", async () => {
    const { sql, queries } = db([{ month: "2026-10-01", posts: 100, link_posts: 0, total_cents: 200, billed_cents: 0 }]);
    const stripe: Stripe = { request: async () => { throw new Error("Stripe down"); } };
    await expect(addUsageToInvoice({ sql, stripe, webAppUrl: "" }, invoice)).rejects.toThrow("Stripe down");
    expect(queries.at(-1)!.query).toContain("DELETE FROM public.x_invoice_lines");
  });
});

describe("automated DMs on the invoice", () => {
  const invoice = { id: "in_1", customer: "cus_1", status: "draft", billing_reason: "subscription_cycle" };
  function db(months: Array<{ month: string; people: number; billed_cents: number }>, opts: { alreadySaved?: boolean; x?: Array<Record<string, unknown>> } = {}) {
    const queries: Array<{ query: string; params: unknown[] }> = [];
    const sql = (async (query: string, params: unknown[] = []) => {
      queries.push({ query, params });
      if (query.includes("FROM public.x_charges c")) return (opts.x ?? []).map((m) => ({ workspace_id: WORKSPACE, ...m }));
      if (query.includes("INSERT INTO public.x_invoice_lines")) return [{ month: params[2] }];
      if (query.includes("FROM public.automation_people p")) return months.map((m) => ({ workspace_id: WORKSPACE, ...m }));
      if (query.includes("INSERT INTO public.automation_invoice_lines")) return opts.alreadySaved ? [] : [{ month: params[2] }];
      return [];
    }) as Sql;
    return { sql, queries };
  }

  it("adds each month's people past the free 100, minus what was billed already", async () => {
    const { sql, queries } = db([
      { month: "2026-11-01", people: 650, billed_cents: 300 }, // $11.00 for the month, $3.00 on the last invoice
      { month: "2026-12-01", people: 2500, billed_cents: 0 },
      { month: "2027-01-01", people: 80, billed_cents: 0 }, // inside the free people: no line
    ]);
    const { stripe, calls } = fakeStripe();
    await expect(addUsageToInvoice({ sql, stripe, webAppUrl: "" }, invoice)).resolves.toEqual({ added: 800 + 2550 });
    expect(calls).toHaveLength(2);
    expect(calls[0].params).toMatchObject({ customer: "cus_1", invoice: "in_1", currency: "usd", amount: 800, description: "Automated DMs, November 2026: 650 people, first 100 free, $3.00 billed already", metadata: { workspace_id: WORKSPACE, month: "2026-11-01", usage: "automated_dms" } });
    expect(calls[1].params).toMatchObject({ amount: 2550, description: "Automated DMs, December 2026: 2,500 people, first 100 free" });
    // Only people counted as charged for are billed.
    expect(queries.find((q) => q.query.includes("FROM public.automation_people p"))!.query).toContain("WHERE p.billable");
  });

  it("goes on the same invoice as X posts, and on the last invoice when a paid plan ends", async () => {
    const both = db([{ month: "2026-11-01", people: 200, billed_cents: 0 }], { x: [{ month: "2026-11-01", posts: 4, link_posts: 0, total_cents: 20, billed_cents: 0 }] });
    const renewal = fakeStripe();
    await expect(addUsageToInvoice({ sql: both.sql, stripe: renewal.stripe, webAppUrl: "" }, invoice)).resolves.toEqual({ added: 220 });
    expect(renewal.calls.map((c) => (c.params as { description: string }).description)).toEqual(["X posts, November 2026: 4 posts", "Automated DMs, November 2026: 200 people, first 100 free"]);

    const final = fakeStripe({ "POST /v1/invoices": { id: "in_final" } });
    await expect(billFinalUsage({ sql: db([{ month: "2026-11-01", people: 101, billed_cents: 0 }]).sql, stripe: final.stripe, webAppUrl: "" }, "cus_1")).resolves.toEqual({ added: 2 });
    expect(final.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /v1/invoices", "POST /v1/invoiceitems", "POST /v1/invoices/in_final/finalize"]);
    expect(final.calls[0].params).toMatchObject({ description: "Usage since your last bill (your paid plan ended)" });
    expect(final.calls[1].params).toMatchObject({ invoice: "in_final", amount: 2, description: "Automated DMs, November 2026: 101 people, first 100 free" });
  });

  it("forgets every line saved for a last invoice that had to be thrown away, so the retry bills them", async () => {
    // X posts are added, then Stripe fails on the automated DMs: the draft is deleted, X line and all.
    const { sql, queries } = db([{ month: "2026-11-01", people: 300, billed_cents: 0 }], { x: [{ month: "2026-11-01", posts: 4, link_posts: 0, total_cents: 20, billed_cents: 0 }] });
    const calls: string[] = [];
    const stripe: Stripe = {
      request: async (method, path, params) => {
        calls.push(`${method} ${path}`);
        if (path === "/v1/invoiceitems" && String((params as { description?: string })?.description).startsWith("Automated DMs")) throw new Error("Stripe down");
        return { id: "in_final" } as never;
      },
    };
    await expect(billFinalUsage({ sql, stripe, webAppUrl: "" }, "cus_1")).rejects.toThrow("Stripe down");
    expect(calls.at(-1)).toBe("DELETE /v1/invoices/in_final");
    const forgotten = queries.filter((q) => q.query.startsWith("DELETE FROM public.") && q.query.endsWith("WHERE stripe_invoice_id = $1")).map((q) => [q.query.split(" ")[2], q.params]);
    expect(forgotten).toEqual([["public.x_invoice_lines", ["in_final"]], ["public.automation_invoice_lines", ["in_final"]]]);
  });

  it("never adds a line twice, and forgets the saved line when Stripe fails so the retry adds it", async () => {
    const repeat = fakeStripe();
    await addUsageToInvoice({ sql: db([{ month: "2026-11-01", people: 300, billed_cents: 0 }], { alreadySaved: true }).sql, stripe: repeat.stripe, webAppUrl: "" }, invoice);
    expect(repeat.calls).toEqual([]);

    const { sql, queries } = db([{ month: "2026-11-01", people: 300, billed_cents: 0 }]);
    const down: Stripe = { request: async () => { throw new Error("Stripe down"); } };
    await expect(addUsageToInvoice({ sql, stripe: down, webAppUrl: "" }, invoice)).rejects.toThrow("Stripe down");
    expect(queries.at(-1)!.query).toContain("FROM public.automation_invoice_lines");
    expect(queries.at(-1)!.params).toEqual(["in_1", "2026-11-01"]);
  });
});
