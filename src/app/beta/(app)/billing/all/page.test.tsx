import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BillingOverview } from "../../../../../../backend/lib/billing-overview";
import AllBillingPage from "./page";

const server = vi.hoisted(() => ({ overview: null as unknown, calls: [] as string[] }));
vi.mock("@/lib/beta/workspace", () => ({
  loadViewer: async () => ({ viewer: { email: "owner@postsocial.example" }, workspace: null }),
  callServerResult: async (action: string) => {
    server.calls.push(action);
    return server.overview ? { data: server.overview, error: null } : { data: null, error: "That page was not found." };
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

const zero = { accounts: 0, x: 0, dms: 0, total: 0 };
type Row = BillingOverview["workspaces"][number];
const row = (over: Partial<Row>): Row => ({
  id: "w", name: "Workspace", created: "2026-11-01", owner_email: "someone@example.com", heard_from: null, internal: false, plan: "free", comped: false, card: "none", subscription_status: null,
  accounts: { connected: 0, billed: null, monthly: 0 },
  posts: 0,
  x: { posts: 0, link_posts: 0, charged: 0, limit: 0, percent: null, cost: 0 },
  dms: { sent: 0, people: 0, billable_people: 0, charged: 0, limit: null, people_limit: 100, percent: 0 },
  attention: [],
  expected: zero,
  paid: { this_month: zero, all_time: zero, invoices: 0, last_paid: null, unpaid: 0 },
  ...over,
});
const totals = (over: Partial<BillingOverview["totals"]["all"]>) => ({ workspaces: 0, with_card: 0, need_attention: 0, expected: zero, paid_this_month: zero, paid_all_time: zero, unpaid: 0, x_cost: 0, x_charged: 0, posts: 0, dms_sent: 0, ...over });

const overview: BillingOverview = {
  month: "2026-12",
  generated_at: "2026-12-12T15:00:00.000Z",
  stripe: "ok",
  payments_complete: true,
  automations_charging: true,
  totals: {
    outside: totals({ workspaces: 2, with_card: 1, need_attention: 1, expected: { accounts: 10, x: 0.9, dms: 4, total: 14.9 }, paid_this_month: { accounts: 10, x: 1, dms: 0.4, total: 11.4 }, paid_all_time: { accounts: 30, x: 6, dms: 4, total: 40 }, x_cost: 0.82, x_charged: 0.9 }),
    all: totals({ workspaces: 3, with_card: 2, expected: { accounts: 25, x: 0.9, dms: 4, total: 29.9 }, paid_all_time: { accounts: 50, x: 6, dms: 4, total: 60 }, x_cost: 1, x_charged: 0.9 }),
  },
  by_month: [
    { month: "2026-12", outside: { accounts: 10, x: 1, dms: 0.4, total: 11.4 }, all: { accounts: 25, x: 1, dms: 0.4, total: 26.4 } },
    { month: "2026-10", outside: zero, all: { accounts: 5, x: 0, dms: 0, total: 5 } },
  ],
  removed_workspaces: { customers: 1, paid_all_time: { accounts: 5, x: 0, dms: 0, total: 5 } },
  other_payments: { invoices: 12, paid: 6500 },
  workspaces: [
    row({ id: "w-free", name: "Free one", owner_email: "free@example.com", attention: ["Automated DMs paused: needs a card"] }),
    row({
      id: "w-paying", name: "Paying one", owner_email: "pat@customer.example", heard_from: "TikTok", plan: "paid", card: "working",
      accounts: { connected: 4, billed: 4, monthly: 10 },
      posts: 42,
      x: { posts: 10, link_posts: 2, charged: 0.9, limit: 10, percent: 9, cost: 0.82 },
      dms: { sent: 350, people: 300, billable_people: 300, charged: 4, limit: 10, people_limit: 600, percent: 50 },
      expected: { accounts: 10, x: 0.9, dms: 4, total: 14.9 },
      paid: { this_month: { accounts: 10, x: 1, dms: 0.4, total: 11.4 }, all_time: { accounts: 30, x: 6, dms: 4, total: 40 }, invoices: 3, last_paid: "2026-12-02T01:00:00.000Z", unpaid: 0 },
    }),
    row({ id: "w-ours", name: "Our test", owner_email: "tester@postsocial.example", internal: true, plan: "tester", comped: true, card: "not_billed", dms: { sent: 1, people: 1, billable_people: 0, charged: 0, limit: null, people_limit: null, percent: null } }),
  ],
};

const show = async (query: { show?: string } = {}) => render(await AllBillingPage({ searchParams: Promise.resolve(query) }));
const section = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  server.overview = overview;
  server.calls = [];
});

describe("Billing, all customers", () => {
  it("is not found for anyone the server refuses", async () => {
    server.overview = null;
    await expect(AllBillingPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NOT_FOUND");
    expect(server.calls).toEqual(["billing_overview"]);
  });

  it("shows customers' totals and where the money comes from", async () => {
    await show();
    const top = within(section("Totals"));
    expect(top.getByText("$14.90")).toBeInTheDocument();
    expect(top.getByText("$11.40")).toBeInTheDocument();
    expect(top.getByText("$40.00")).toBeInTheDocument();
    expect(top.getByText("1 of 2")).toBeInTheDocument();
    expect(top.getByText("1 to look at")).toBeInTheDocument();

    const sources = within(section("Where revenue comes from"));
    const accounts = within(sources.getByText("Connected accounts").closest("tr")!);
    expect(accounts.getByText("$10.00", { selector: "td:nth-child(2)" })).toBeInTheDocument();
    expect(accounts.getByText("$30.00")).toBeInTheDocument();
    // Shares of what was paid: $30, $6 and $4 of $40.
    expect(accounts.getByText("75%")).toBeInTheDocument();
    expect(within(sources.getByText("X posts").closest("tr")!).getByText("15%")).toBeInTheDocument();
    expect(within(sources.getByText("Automated DMs").closest("tr")!).getByText("10%")).toBeInTheDocument();
    expect(sources.getByText(/cost us about \$0\.82 and bill \$0\.90/)).toBeInTheDocument();
  });

  it("lists each customer with what they use and what they paid, biggest first, without our own", async () => {
    await show();
    const list = within(section("Workspaces"));
    const names = list.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent);
    expect(names).toEqual([expect.stringContaining("Paying one"), expect.stringContaining("Free one")]);
    const paying = within(list.getByText("Paying one").closest("tr")!);
    expect(paying.getByText("pat@customer.example")).toBeInTheDocument();
    expect(paying.getByText("Card on file")).toBeInTheDocument();
    // How they said they heard about Post Social; nothing for someone who didn't say.
    expect(paying.getByText("Heard from: TikTok")).toBeInTheDocument();
    expect(within(list.getByText("Free one").closest("tr")!).queryByText(/Heard from/)).not.toBeInTheDocument();
    expect(paying.getByText("$0.90 of $10.00")).toBeInTheDocument();
    // Posts on every platform, then X posts; DMs sent, with the people billed for below.
    expect(paying.getByText("42")).toBeInTheDocument();
    expect(paying.getByText("350")).toBeInTheDocument();
    expect(paying.getByText("300 of 600 people · $4.00")).toBeInTheDocument();
    expect(paying.getByText("$14.90")).toBeInTheDocument();
    expect(paying.getByText("$40.00")).toBeInTheDocument();
    expect(paying.getByText("3 payments")).toBeInTheDocument();
    expect(within(list.getByText("Free one").closest("tr")!).getByText("Automated DMs paused: needs a card")).toBeInTheDocument();
    expect(list.queryByText("Our test")).not.toBeInTheDocument();
    // Only months with money from customers.
    const months = within(section("Paid by month"));
    expect(months.getByText("December 2026")).toBeInTheDocument();
    expect(months.queryByText("October 2026")).not.toBeInTheDocument();
    // The Stripe account's other payments are named, never added in.
    expect(months.getByText("Leaves out $6,500.00 from 12 payments in the same Stripe account that aren't for Post Social.")).toBeInTheDocument();
  });

  it("adds our own workspaces and removed ones when asked", async () => {
    await show({ show: "everyone" });
    expect(within(section("Totals")).getByText("$60.00")).toBeInTheDocument();
    const list = within(section("Workspaces"));
    const ours = within(list.getByText("Our test").closest("tr")!);
    expect(ours.getByText("Ours")).toBeInTheDocument();
    // Not billed, so no limit to show.
    expect(ours.getByText("1 person · $0.00")).toBeInTheDocument();
    expect(within(section("Paid by month")).getByText("October 2026")).toBeInTheDocument();
    expect(screen.getByText(/\$5\.00 from 1 Stripe customer whose workspace no longer exists/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "With our own" })).toHaveAttribute("aria-current", "page");
  });

  it("says so when Stripe can't be read, and falls back to expected shares", async () => {
    server.overview = { ...overview, stripe: "unavailable", by_month: [], totals: { ...overview.totals, outside: totals({ workspaces: 2, expected: { accounts: 10, x: 0, dms: 10, total: 20 } }) }, workspaces: overview.workspaces.map((w) => ({ ...w, paid: null })) };
    await show();
    expect(screen.getByRole("status")).toHaveTextContent("Stripe didn't answer");
    expect(screen.getByText("Share of expected")).toBeInTheDocument();
    expect(within(screen.getByText("Connected accounts").closest("tr")!).getByText("50%")).toBeInTheDocument();
    expect(within(section("Paid by month")).getByText("Payments aren't shown.")).toBeInTheDocument();
  });
});
