import { monthlyBill } from "@/lib/pricing";

// What Hootsuite charges, in one place, for /guides/hootsuite-pricing and the Hootsuite entry in
// the alternatives lists. Every figure was read from Hootsuite's own pages on December 30, 2026
// (US prices, in USD, before tax); each one below names the page it came from.
export const HOOTSUITE_CHECKED = "December 30, 2026";

export const HOOTSUITE_SOURCES = {
  plans: "www.hootsuite.com/plans", // plans, both billing periods, accounts, seats, the trial, what starts on which plan, the MCP connectors
  terms: "www.hootsuite.com/legal/terms", // the card for a trial, the charge after it, cancelling and refunds
  nonprofit: "www.hootsuite.com/about/hootgiving", // the nonprofit discount and its prices
} as const;

// Each plan with a listed price: the price billed monthly, the same per month when billed yearly,
// the yearly total, the social accounts it covers (Infinity: unlimited), whether the price is per
// user, and the nonprofit price per month billed yearly. Essentials is one user and cannot add
// more; on the others each user is another seat at the plan's price. Enterprise is priced on
// request, so it has no row here.
export const HOOTSUITE_PLANS = [
  { name: "Essentials", price: 99, yearly: 69, yearTotal: 828, accounts: 5, perUser: false, nonprofit: 27 },
  { name: "Standard", price: 149, yearly: 99, yearTotal: 1188, accounts: 10, perUser: true, nonprofit: 39 },
  { name: "Professional", price: 299, yearly: 199, yearTotal: 2388, accounts: Infinity, perUser: true, nonprofit: 79 },
  { name: "Advanced", price: 499, yearly: 399, yearTotal: 4788, accounts: Infinity, perUser: true, nonprofit: 159 },
] as const;

export type HootsuitePlan = (typeof HOOTSUITE_PLANS)[number];
export type HootsuiteBilling = "monthly" | "yearly";

// The trial: its length, and the posts an organization can publish a day while on it (the page
// says 10 to 20, depending on the plan). Bulk scheduling is off during a trial.
export const HOOTSUITE_TRIAL = { days: 14, postsPerDay: [10, 20] } as const;

// Credits for Wisdom, Hootsuite's built-in assistant, included with each listed plan every month.
export const HOOTSUITE_CREDITS = 100;

// The most the nonprofit discount takes off, in percent, on plans billed yearly.
export const HOOTSUITE_NONPROFIT_OFF = 60;

const plan = (name: HootsuitePlan["name"]) => HOOTSUITE_PLANS.find((entry) => entry.name === name)!;

/** A month on a plan for this many users, in dollars. Essentials is always one user. */
export function hootsuiteBill(name: HootsuitePlan["name"], users = 1, billing: HootsuiteBilling = "monthly") {
  const { price, yearly, perUser } = plan(name);
  return (billing === "yearly" ? yearly : price) * (perUser ? Math.max(1, users) : 1);
}

/** The smallest plan that covers this many social accounts. */
export const hootsuitePlanFor = (accounts: number): HootsuitePlan => HOOTSUITE_PLANS.find((entry) => accounts <= entry.accounts)!;

/** The first account count where Hootsuite, with one user, costs less a month than Post Social. */
export function hootsuiteCheaperFrom(billing: HootsuiteBilling = "yearly") {
  for (let accounts = 1; accounts <= 2000; accounts++) if (hootsuiteBill(hootsuitePlanFor(accounts).name, 1, billing) < monthlyBill(accounts).total) return accounts;
  return null;
}
