import type { Question } from "@/components/compare/parts";
import { NETWORKS, ourPrice } from "@/lib/postiz-facts";

// What /compare/metricool says about Metricool, in one place. Read from Metricool's own pages
// on December 23, 2026; each figure below names the page it came from.
export const METRICOOL_CHECKED = "December 23, 2026";
// The prices, the free plan, the add-ons and the refund rules were read again on this day for
// /guides/metricool-pricing. The prices were the same.
export const METRICOOL_PRICES_CHECKED = "December 31, 2026";

export const METRICOOL_SOURCES = {
  pricing: "metricool.com/pricing", // plans by brand, monthly and yearly, add-ons, networks, the inbox, the fair use note
  free: "help.metricool.com/main-differences-between-free-and-paid-plans-bl0v9", // what Free covers, and that it does not expire
  mcp: "metricool.com/metricool-mcp-claude", // the MCP server and every tool it has
  mcpLimits: "help.metricool.com/mcp-limits-and-plan-requirements-h72jg", // the plans the MCP server comes with, and what it leaves out
  api: "help.metricool.com/mcp-vs-api-access-what-is-the-difference-5y3ib", // what the API is, how it is called and which plans have it
  x: "help.metricool.com/your-guide-to-the-x-twitter-add-on-wt5wy", // the X add-on by the month and by the year
  flows: "help.metricool.com/your-guide-to-the-flows-add-on-fy0m9", // the Flows pack, runs past it and what counts as a run
  refunds: "help.metricool.com/metricool-refund-policy-0lrpo", // the 15 days after a first purchase, renewals, yearly plans
  terms: "metricool.com/legal-terms", // the fair use threshold
} as const;

// Metricool bills by brand, not by account. A brand holds one profile on each network, so two
// accounts on the same network are two brands. Free covers this many brands and posts a month,
// and leaves out LinkedIn and X. It keeps `historyDays` of analytics and follows `competitors`
// competitors on each network.
export const METRICOOL_FREE = { brands: 1, postsPerMonth: 20, historyDays: 30, competitors: 5 } as const;

// The paid plans, in dollars before tax: `monthly` when billed monthly, `yearly` per month when
// billed yearly. Each holds up to `brands` brands. Past 50, Metricool quotes a price.
export const METRICOOL_PLANS = [
  { name: "Starter", brands: 5, monthly: 25, yearly: 20 },
  { name: "Starter", brands: 10, monthly: 45, yearly: 36 },
  { name: "Advanced", brands: 15, monthly: 67, yearly: 53 },
  { name: "Advanced", brands: 25, monthly: 107, yearly: 85 },
  { name: "Advanced", brands: 50, monthly: 210, yearly: 159 },
] as const;

// The smallest paid plan that holds this many brands.
export function metricoolPlan(brands: number) {
  const plan = METRICOOL_PLANS.find((option) => brands <= option.brands);
  if (!plan) throw new Error(`Metricool lists no price for ${brands} brands`);
  return plan;
}

export type MetricoolBilling = "monthly" | "yearly";

/** The plan this many brands need: Free for one, then the smallest paid plan that holds them. */
export const metricoolPlanName = (brands: number) => (brands <= METRICOOL_FREE.brands ? "Free" : metricoolPlan(brands).name);

/** A month on Metricool for this many brands, in dollars, before add-ons. */
export const metricoolBill = (brands: number, billing: MetricoolBilling = "monthly") => (brands <= METRICOOL_FREE.brands ? 0 : metricoolPlan(brands)[billing]);

// The API starts on this plan.
export const METRICOOL_API_PLAN = metricoolPlan(15);

// Paid extras, in dollars a month, on top of a paid plan: X for each connected X account, and
// Flows (comment-to-DM and other automations) for a pack of runs.
export const METRICOOL_ADDONS = { xPerAccount: 10, flows: 12, flowRuns: 2500 } as const;

// More on the same add-ons. X on a yearly plan is one payment a year for each X account. A Flows
// run past the pack costs `flowsExtraRun` when Flows is set to keep going, nothing is charged
// below `flowsFreeExtraRuns` extra runs in a month, and the pack costs the same billed yearly.
// Advanced Analytics starts at one price on Starter and another on Advanced. The hashtag tracker
// is charged by the day.
export const METRICOOL_EXTRAS = { xPerAccountYear: 120, flowsExtraRun: 0.01, flowsFreeExtraRuns: 100, analyticsStarter: 12, analyticsAdvanced: 36, hashtagTrackerDay: 25 } as const;

// A first purchase can be refunded in full within this many calendar days. Renewals cannot.
export const METRICOOL_REFUND_DAYS = 15;

// "Unlimited" posts on paid plans sit under a fair use policy with this base threshold of posts
// for each brand a month.
export const METRICOOL_FAIR_USE_POSTS = 600;

// The networks Metricool publishes to that Post Social does not.
export const METRICOOL_EXTRA_NETWORKS = "Pinterest and Google Business Profile";

export const METRICOOL_QUESTIONS = {
  cheaper: {
    q: "Is Post Social cheaper than Metricool?",
    a: `It depends on how your accounts are grouped, because Metricool bills by brand. Five accounts are ${ourPrice(5)} a month here. On Metricool they are $${metricoolPlan(5).monthly} on ${metricoolPlan(5).name} as two to five brands, or free as one brand that posts up to ${METRICOOL_FREE.postsPerMonth} times a month without LinkedIn or X.`,
  },
  free: {
    q: "How do the free plans compare?",
    a: `Neither is a trial. Post Social's covers two accounts with no limit on scheduled posts, and those two stay free when you pay for more. Metricool's covers one brand, without LinkedIn or X, and ${METRICOOL_FREE.postsPerMonth} posts a month.`,
  },
  networks: {
    q: "Does Post Social post to the same networks as Metricool?",
    a: `It posts to ${NETWORKS}. Metricool covers those, with LinkedIn on paid plans and X as a paid add-on, and ${METRICOOL_EXTRA_NETWORKS}.`,
  },
  agent: {
    q: "Can my AI agent use Post Social the way it uses Metricool?",
    a: "Yes. On both, Claude, ChatGPT and other AI agents connect through an MCP server, free plan included, to schedule posts and read results. On Post Social the agent also answers comments and DMs and sets up automations. On Metricool it also reads competitors and ad campaigns.",
  },
} satisfies Record<string, Question>;
