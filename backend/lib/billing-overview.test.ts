import { describe, expect, it } from "vitest";
import type { AgentCaller, Sql } from "./access";
import type { Stripe } from "./billing";
import { adminList, billingOverview, isInternal, isOurInvoice, splitInvoice } from "./billing-overview";
import { xCost } from "./pricing";

const ADMIN = "owner@postsocial.example";
const admin = { userId: "11111111-1111-4111-8111-111111111111", displayName: "Owner", entryPoint: "ui" as const };
const NOW = new Date("2026-12-12T15:00:00Z");
const seconds = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

type WorkspaceRow = Record<string, unknown>;
const workspace = (over: WorkspaceRow): WorkspaceRow => ({
  id: "w", name: "Workspace", created: "2026-11-01", plan_id: "free", stripe_customer_id: null, subscription_status: null, billed_quantity: null,
  x_cap_cents: 1000, dm_cap_cents: 1000, connected: 0, owner_email: "someone@example.com", member_emails: ["someone@example.com"],
  heard_source: null, heard_detail: null,
  posts: 0, x_posts: 0, x_link_posts: 0, x_cents: 0, dms_sent: 0, dm_people: 0, dm_billable_people: 0, ...over,
});

function fakeSql(rows: WorkspaceRow[], opts: { signedIn?: { email: string | null; email_verified: boolean | null } | null; lines?: Array<{ stripe_invoice_id: string; kind: string; cents: number }> } = {}) {
  const queries: string[] = [];
  const sql = (async (query: string) => {
    queries.push(query);
    if (query.includes("FROM auth.users WHERE id")) return opts.signedIn === null ? [] : [opts.signedIn ?? { email: ADMIN, email_verified: true }];
    if (query.includes("FROM public.workspaces w")) return rows;
    if (query.includes("FROM public.x_invoice_lines")) return opts.lines ?? [];
    return [];
  }) as Sql;
  return { sql, queries };
}

function fakeStripe(paid: unknown[] = [], open: unknown[] = []) {
  const calls: Array<Record<string, unknown> | undefined> = [];
  const stripe: Stripe = {
    async request(_method, _path, params) {
      calls.push(params);
      return { data: params?.status === "open" ? open : paid, has_more: false } as never;
    },
  };
  return { stripe, calls };
}

describe("who can read billing across workspaces", () => {
  const rows = [workspace({})];
  const read = (signedIn: { email: string | null; email_verified: boolean | null } | null, admins = [ADMIN]) =>
    billingOverview({ sql: fakeSql(rows, { signedIn }).sql, stripe: null, admins }, admin, NOW);

  it("answers a signed-in admin", async () => {
    await expect(read({ email: "Owner@PostSocial.example", email_verified: true })).resolves.toMatchObject({ month: "2026-12" });
  });

  it("refuses everyone else the same way, before reading anything", async () => {
    for (const signedIn of [{ email: "customer@example.com", email_verified: true }, { email: ADMIN, email_verified: false }, { email: null, email_verified: true }, null]) {
      await expect(read(signedIn), JSON.stringify(signedIn)).rejects.toMatchObject({ status: 404, reason: "not_admin" });
    }
    // No admins set here: nobody gets in, even with a matching blank.
    await expect(read({ email: ADMIN, email_verified: true }, [])).rejects.toMatchObject({ status: 404 });
    const { sql, queries } = fakeSql(rows, { signedIn: { email: "customer@example.com", email_verified: true } });
    await expect(billingOverview({ sql, stripe: null, admins: [ADMIN] }, admin, NOW)).rejects.toMatchObject({ status: 404 });
    expect(queries.some((q) => q.includes("public.workspaces"))).toBe(false);
  });

  it("refuses API keys and AI apps, whoever made them", async () => {
    const key: AgentCaller = { kind: "key", credentialId: "k", workspaceId: "w", actorId: "a", mode: "live", role: "owner", displayName: "Claude", entryPoint: "mcp" };
    const { sql, queries } = fakeSql(rows);
    await expect(billingOverview({ sql, stripe: null, admins: [ADMIN] }, key, NOW)).rejects.toMatchObject({ status: 404 });
    await expect(billingOverview({ sql, stripe: null, admins: [ADMIN] }, { ...key, kind: "grant" }, NOW)).rejects.toMatchObject({ status: 404 });
    expect(queries).toEqual([]);
  });
});

describe("adminList and isInternal", () => {
  it("reads the setting as lower-case emails", () => {
    expect(adminList(" A@x.com, ,b@Y.com ")).toEqual(["a@x.com", "b@y.com"]);
    expect(adminList(undefined)).toEqual([]);
  });

  it("marks admins and their own company's addresses, but not strangers on a public mail domain", () => {
    const admins = ["aki@ourco.example", "aki@gmail.com"];
    expect(isInternal(["Aki@OurCo.example"], admins)).toBe(true);
    expect(isInternal(["aki+e2e@ourco.example"], admins)).toBe(true);
    expect(isInternal(["aki@gmail.com"], admins)).toBe(true);
    expect(isInternal(["stranger@gmail.com"], admins)).toBe(false);
    expect(isInternal(["someone@customer.example"], admins)).toBe(false);
    expect(isInternal([], admins)).toBe(false);
  });
});

describe("splitInvoice", () => {
  it("takes the usage lines we added out of what was paid; the rest is accounts", () => {
    expect(splitInvoice(1540, { x: 30, dms: 10 })).toEqual({ accounts: 1500, x: 30, dms: 10 });
    expect(splitInvoice(1500, undefined)).toEqual({ accounts: 1500, x: 0, dms: 0 });
    // Paid less than the lines (a credit or coupon): never a negative share.
    expect(splitInvoice(25, { x: 30, dms: 10 })).toEqual({ accounts: 0, x: 25, dms: 0 });
  });
});

describe("isOurInvoice", () => {
  const ours = new Set(["cus_pay"]);
  const from = (metadata: Record<string, string> | null) => ({ id: "in", customer: "cus_other", created: 0, parent: { subscription_details: { metadata } } });

  it("counts a workspace's customer, and any invoice from a Post Social subscription", () => {
    expect(isOurInvoice({ id: "in", customer: "cus_pay", created: 0 }, ours)).toBe(true);
    expect(isOurInvoice(from({ workspace_id: "w-gone" }), ours)).toBe(true);
  });

  it("leaves out everything else the Stripe account bills", () => {
    // An invoice written by hand, another product's subscription, and one with no customer.
    expect(isOurInvoice({ id: "in", customer: "cus_other", created: 0, parent: null }, ours)).toBe(false);
    expect(isOurInvoice(from({ plan: "agency" }), ours)).toBe(false);
    expect(isOurInvoice(from(null), ours)).toBe(false);
    expect(isOurInvoice({ id: "in", customer: null, created: 0, parent: { subscription_details: { metadata: { workspace_id: "w" } } } }, ours)).toBe(false);
  });
});

describe("xCost", () => {
  it("adds the stats reads to X's charge for each post", () => {
    expect(xCost(4, 1)).toBe(0.365);
    expect(xCost(0, 0)).toBe(0);
  });
});

describe("billingOverview", () => {
  const rows = [
    // A paying customer: 4 accounts ($10 a month), X posts and automated DMs this month.
    workspace({ id: "w-paying", name: "Paying", plan_id: "paid", stripe_customer_id: "cus_pay", subscription_status: "active", billed_quantity: 4, connected: 4, owner_email: "pat@customer.example", member_emails: ["pat@customer.example"], heard_source: "tiktok", posts: 42, x_posts: 10, x_link_posts: 2, x_cents: 90, dms_sent: 350, dm_people: 300, dm_billable_people: 300 }),
    // A customer whose card is failing and whose X month is used up.
    workspace({ id: "w-failing", name: "Failing", plan_id: "paid", stripe_customer_id: "cus_fail", subscription_status: "past_due", connected: 3, heard_source: "other", heard_detail: "a podcast", x_cap_cents: 500, x_posts: 100, x_cents: 500 }),
    // A free customer who used up the free automated DMs.
    workspace({ id: "w-free", name: "Free", connected: 2, heard_source: "skipped", dm_people: 100, dm_billable_people: 100 }),
    // Ours: a paid test workspace and a comped one. Neither counts as a customer.
    workspace({ id: "w-ours", name: "Ours", plan_id: "paid", stripe_customer_id: "cus_ours", subscription_status: "active", connected: 5, owner_email: "tester@postsocial.example", member_emails: ["tester@postsocial.example"] }),
    workspace({ id: "w-comped", name: "Comped", plan_id: "tester", connected: 19, owner_email: ADMIN, member_emails: [ADMIN], posts: 9, x_posts: 4, x_link_posts: 0, x_cents: 0, dms_sent: 510, dm_people: 500, dm_billable_people: 0 }),
  ];
  const paid = [
    { id: "in_dec", customer: "cus_pay", amount_paid: 1140, created: seconds("2026-12-02T00:00:00Z"), status_transitions: { paid_at: seconds("2026-12-02T01:00:00Z") } },
    { id: "in_nov", customer: "cus_pay", amount_paid: 1000, created: seconds("2026-11-02T00:00:00Z"), status_transitions: { paid_at: seconds("2026-11-02T01:00:00Z") } },
    { id: "in_ours", customer: "cus_ours", amount_paid: 1500, created: seconds("2026-12-03T00:00:00Z"), status_transitions: { paid_at: null } },
    // A customer whose workspace was removed: still ours, by the subscription the invoice came from.
    { id: "in_gone", customer: "cus_gone", amount_paid: 500, created: seconds("2026-10-25T00:00:00Z"), parent: { subscription_details: { metadata: { workspace_id: "w-gone" } } } },
    // The same Stripe account bills other work: never Post Social's money.
    { id: "in_client", customer: "cus_client", amount_paid: 415000, created: seconds("2026-12-01T00:00:00Z"), parent: null },
    { id: "in_client_jan", customer: "cus_client", amount_paid: 51900, created: seconds("2026-01-10T00:00:00Z") },
  ];
  const open = [
    { id: "in_open", customer: "cus_fail", amount_remaining: 1000, created: seconds("2026-12-05T00:00:00Z") },
    { id: "in_client_open", customer: "cus_client", amount_remaining: 250000, created: seconds("2026-12-06T00:00:00Z") },
  ];
  const lines = [{ stripe_invoice_id: "in_dec", kind: "x", cents: 100 }, { stripe_invoice_id: "in_dec", kind: "dms", cents: 40 }];
  const load = (stripe: Stripe | null = fakeStripe(paid, open).stripe) => billingOverview({ sql: fakeSql(rows, { lines }).sql, stripe, admins: [ADMIN], automationChargesFrom: "2026-12-04" }, admin, NOW);
  const find = (overview: Awaited<ReturnType<typeof load>>, id: string) => overview.workspaces.find((w) => w.id === id)!;

  it("shows each workspace's month: accounts, X and automated DMs against their limits", async () => {
    const overview = await load();
    expect(find(overview, "w-paying")).toMatchObject({
      internal: false,
      card: "working",
      accounts: { connected: 4, billed: 4, monthly: 10 },
      posts: 42,
      x: { posts: 10, link_posts: 2, charged: 0.9, limit: 10, percent: 9 },
      // 350 DMs to 300 people: 100 free, 200 at 2 cents. A $10 limit allows 600.
      dms: { sent: 350, people: 300, billable_people: 300, charged: 4, limit: 10, people_limit: 600, percent: 50 },
      expected: { accounts: 10, x: 0.9, dms: 4, total: 14.9 },
      attention: [],
    });
    expect(find(overview, "w-failing")).toMatchObject({ card: "failing", x: { limit: 5, percent: 100 }, expected: { accounts: 5, total: 10 }, attention: ["Card failing", "X limit reached", "Unpaid invoice"] });
    // Free: no card, so X can't be used and the free people are the limit.
    expect(find(overview, "w-free")).toMatchObject({ card: "none", x: { limit: 0, percent: null }, dms: { limit: null, people_limit: 100, percent: 100 }, expected: { total: 0 }, attention: ["Automated DMs paused: needs a card"] });
    // Comped: nothing is billed or limited, but its X posts still cost us.
    expect(find(overview, "w-comped")).toMatchObject({ internal: true, card: "not_billed", x: { charged: 0, limit: null, cost: 0.18 }, dms: { charged: 0, people_limit: null }, expected: { total: 0 }, attention: [] });
  });

  it("says how each workspace's owner heard about Post Social, in their own words for Other", async () => {
    const { sql, queries } = fakeSql(rows, { lines });
    const overview = await billingOverview({ sql, stripe: null, admins: [ADMIN] }, admin, NOW);
    expect(find(overview, "w-paying").heard_from).toBe("TikTok");
    expect(find(overview, "w-failing").heard_from).toBe("a podcast");
    // Another AI app, with the app they named.
    const named = await billingOverview({ sql: fakeSql([workspace({ id: "w-ai", name: "From an AI app", heard_source: "other_ai", heard_detail: "Perplexity" })], { lines }).sql, stripe: null, admins: [ADMIN] }, admin, NOW);
    expect(find(named, "w-ai").heard_from).toBe("Another AI app: Perplexity");
    // Skipped, or never asked: nothing.
    expect(find(overview, "w-free").heard_from).toBeNull();
    expect(find(overview, "w-ours").heard_from).toBeNull();
    // The answer of the person who made the workspace, for that workspace.
    expect(queries.join("\n")).toContain("LEFT JOIN public.signup_sources h ON h.user_id = w.created_by AND h.workspace_id = w.id");
  });

  it("shows what each workspace paid, by where it came from", async () => {
    const overview = await load();
    expect(find(overview, "w-paying").paid).toEqual({
      this_month: { accounts: 10, x: 1, dms: 0.4, total: 11.4 },
      all_time: { accounts: 20, x: 1, dms: 0.4, total: 21.4 },
      invoices: 2,
      last_paid: "2026-12-02T01:00:00.000Z",
      unpaid: 0,
    });
    expect(find(overview, "w-failing").paid).toMatchObject({ all_time: { total: 0 }, invoices: 0, last_paid: null, unpaid: 10 });
    expect(find(overview, "w-free").paid).toMatchObject({ all_time: { total: 0 }, invoices: 0 });
  });

  it("keeps our own workspaces and removed ones out of the customer totals", async () => {
    const overview = await load();
    expect(overview.totals.outside).toMatchObject({
      workspaces: 3,
      with_card: 1,
      need_attention: 2,
      expected: { accounts: 15, x: 5.9, dms: 4, total: 24.9 },
      paid_this_month: { accounts: 10, x: 1, dms: 0.4, total: 11.4 },
      paid_all_time: { accounts: 20, x: 1, dms: 0.4, total: 21.4 },
      unpaid: 10,
      x_charged: 5.9,
    });
    expect(overview.totals.all).toMatchObject({ workspaces: 5, with_card: 2, paid_this_month: { total: 26.4 }, paid_all_time: { total: 41.4 }, posts: 51, dms_sent: 860 });
    expect(overview.totals.outside).toMatchObject({ posts: 42, dms_sent: 350 });
    // Every X post costs us, ours included: 114 posts, 2 with a link.
    expect(overview.totals.all.x_cost).toBe(5.5);
    expect(overview.removed_workspaces).toEqual({ customers: 1, paid_all_time: { accounts: 5, x: 0, dms: 0, total: 5 } });
    // The other work billed through the same Stripe account is counted nowhere, only named.
    expect(overview.other_payments).toEqual({ invoices: 2, paid: 4669 });
    expect(overview.by_month).toEqual([
      { month: "2026-12", outside: { accounts: 10, x: 1, dms: 0.4, total: 11.4 }, all: { accounts: 25, x: 1, dms: 0.4, total: 26.4 } },
      { month: "2026-11", outside: { accounts: 10, x: 0, dms: 0, total: 10 }, all: { accounts: 10, x: 0, dms: 0, total: 10 } },
      { month: "2026-10", outside: { accounts: 0, x: 0, dms: 0, total: 0 }, all: { accounts: 5, x: 0, dms: 0, total: 5 } },
    ]);
  });

  it("asks Stripe for paid and open invoices only, and still answers without it", async () => {
    const { stripe, calls } = fakeStripe(paid, open);
    await load(stripe);
    expect(calls.map((c) => c?.status).sort()).toEqual(["open", "paid"]);

    const off = await load(null);
    expect(off).toMatchObject({ stripe: "off", totals: { outside: { expected: { total: 24.9 }, paid_all_time: { total: 0 } } } });
    expect(find(off, "w-paying").paid).toBeNull();

    const down: Stripe = { request: async () => { throw new Error("Stripe is down"); } };
    const unavailable = await load(down);
    expect(unavailable).toMatchObject({ stripe: "unavailable", by_month: [] });
    expect(find(unavailable, "w-paying")).toMatchObject({ paid: null, expected: { total: 14.9 } });
  });

  it("reads every page of invoices and says when there were too many", async () => {
    let page = 0;
    const many: Stripe = {
      async request(_method, _path, params) {
        if (params?.status === "open") return { data: [], has_more: false } as never;
        page += 1;
        return { data: [{ id: `in_${page}`, customer: "cus_pay", amount_paid: 100, created: seconds("2026-12-01T00:00:00Z") }], has_more: true } as never;
      },
    };
    const overview = await load(many);
    expect(page).toBe(20);
    expect(overview.payments_complete).toBe(false);
    expect(find(overview, "w-paying").paid).toMatchObject({ invoices: 20, all_time: { total: 20 } });
  });

  it("charges nothing for automated DMs before charging starts", async () => {
    const overview = await billingOverview({ sql: fakeSql(rows, { lines }).sql, stripe: null, admins: [ADMIN], automationChargesFrom: "2027-01-01" }, admin, NOW);
    expect(overview.automations_charging).toBe(false);
    expect(find(overview, "w-paying").dms).toMatchObject({ charged: 0, people_limit: null, percent: null });
  });
});
