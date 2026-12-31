import type { PricingContent } from "@/components/compare/pricing-article";
import { OURS } from "@/content/alternatives/shared";
import { METRICOOL_ADDONS, METRICOOL_API_PLAN, METRICOOL_EXTRAS, METRICOOL_FAIR_USE_POSTS, METRICOOL_FREE, METRICOOL_PLANS, METRICOOL_PRICES_CHECKED, METRICOOL_REFUND_DAYS, METRICOOL_SOURCES, metricoolBill, metricoolPlan, metricoolPlanName } from "@/lib/metricool-facts";
import { ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, PRICE_BANDS, X_PRICES, xPriceText } from "@/lib/pricing";

// /guides/metricool-pricing. Metricool's figures live in src/lib/metricool-facts.ts, the same
// ones /compare/metricool and the alternatives lists use; Post Social's are worked out from its
// own price list.
const { pricing: PRICING, free: FREE, mcpLimits: MCP, x: X, flows: FLOWS, refunds: REFUNDS, terms: TERMS } = METRICOOL_SOURCES;
const BILLING = "www.postsocial.xyz/docs/billing";

// "A, B and C", the way the rest of the site writes a list.
const AND = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });
const OR = new Intl.ListFormat("en-GB", { style: "long", type: "disjunction" });
const count = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) => `$${Number.isInteger(n) ? count(n) : n.toFixed(2)}`;
const cents = (n: number) => `${Math.round(n * 100)} cent${Math.round(n * 100) === 1 ? "" : "s"}`;

const STARTER = METRICOOL_PLANS.filter(({ name }) => name === "Starter");
const ADVANCED = METRICOOL_PLANS.filter(({ name }) => name === "Advanced");
const LARGEST = METRICOOL_PLANS[METRICOOL_PLANS.length - 1];

// The account counts priced on both tools, grouped two ways on Metricool: every account a brand
// of its own (two Instagram accounts, say), and this many accounts on different networks to a brand.
export const EXAMPLE_ACCOUNTS = [5, 10, 15, 25, 50];
export const PER_BRAND = 5;
// An agency month, billed monthly: this many client brands, X accounts and Flows packs.
export const AGENCY = { brands: 10, xAccounts: 4, flowsPacks: 1 };
export const agencyBill = () => metricoolBill(AGENCY.brands) + AGENCY.xAccounts * METRICOOL_ADDONS.xPerAccount + AGENCY.flowsPacks * METRICOOL_ADDONS.flows;
// Posts to one X account in a month that cost the same on Post Social as Metricool's X add-on.
export const X_BREAK_EVEN = { plain: Math.round(METRICOOL_ADDONS.xPerAccount / X_PRICES.post), withLink: Math.round(METRICOOL_ADDONS.xPerAccount / X_PRICES.postWithLink) };

// A month on Metricool for this many brands. One brand is the free plan, and the cell says so.
const onMetricool = (brands: number) => (metricoolBill(brands) ? usd(metricoolBill(brands)) : `${usd(0)} (${metricoolPlanName(brands)})`);

export const metricoolPricing: PricingContent = {
  slug: "metricool-pricing",
  rival: "metricool",
  tool: "Metricool",
  title: "Metricool pricing: every plan, brand tiers and add-ons",
  description: "What Metricool costs for 5 to 50 brands billed monthly and yearly, what the free plan covers, what X and Flows add, and the same accounts on Post Social.",
  intro: "Metricool charges by the brand, in five sizes across two paid plans, and sells X, automations and deeper analytics as add-ons.",
  howChecked: {
    text: `every figure was read from Metricool's own pages on ${METRICOOL_PRICES_CHECKED}. Prices are in USD and do not include VAT.`,
    source: PRICING,
  },
  plans: {
    text: { text: "A brand is one business or client, with one profile on each network, so a second account on the same network is a second brand.", source: PRICING },
    table: {
      caption: "Metricool plans by number of brands: the price billed monthly and the price billed yearly",
      columns: ["Plan", "Billed monthly", "Billed yearly"],
      rows: [
        [`Free, ${METRICOOL_FREE.brands} brand`, usd(0), usd(0)],
        ...METRICOOL_PLANS.map(({ name, brands, monthly, yearly }) => [`${name}, up to ${brands} brands`, usd(monthly), `${usd(yearly)} a month`]),
        [`Custom, more than ${LARGEST.brands} brands`, "On request", "On request"],
      ],
    },
    note: { text: `LinkedIn, reports and full analytics history start on Starter, and the API on ${METRICOOL_API_PLAN.name}.`, source: PRICING },
  },
  free: {
    heading: "What the free plan and the trial cover",
    facts: [
      { text: `The free plan has no end date and needs no card. It covers ${METRICOOL_FREE.brands} brand and publishes up to ${METRICOOL_FREE.postsPerMonth} posts a month.`, source: FREE },
      { text: `It leaves out LinkedIn and X, keeps ${METRICOOL_FREE.historyDays} days of analytics and follows up to ${METRICOOL_FREE.competitors} competitors on each network.`, source: FREE },
      { text: "A paid plan can be tried free with a card, and Metricool charges when the trial ends unless you cancel first. The length of the trial is not listed.", source: FREE },
    ],
  },
  fees: [
    { text: `X is not part of any plan. On a paid plan it is ${usd(METRICOOL_ADDONS.xPerAccount)} a month for each connected X account, or ${usd(METRICOOL_EXTRAS.xPerAccountYear)} a year on a yearly plan.`, source: X },
    { text: `Flows, its comment and DM automations, is ${usd(METRICOOL_ADDONS.flows)} a month for ${count(METRICOOL_ADDONS.flowRuns)} runs on a paid plan. If you let it run past the pack, each extra run is ${cents(METRICOOL_EXTRAS.flowsExtraRun)}, charged from ${METRICOOL_EXTRAS.flowsFreeExtraRuns} extra runs in a month.`, source: FLOWS },
    { text: `Advanced Analytics starts at ${usd(METRICOOL_EXTRAS.analyticsStarter)} a month on Starter and ${usd(METRICOOL_EXTRAS.analyticsAdvanced)} on Advanced. The hashtag tracker is ${usd(METRICOOL_EXTRAS.hashtagTrackerDay)} a day.`, source: PRICING },
    { text: `An example: ${AGENCY.brands} client brands, ${AGENCY.xAccounts} X accounts and one Flows pack are ${usd(metricoolBill(AGENCY.brands))} plus ${usd(AGENCY.xAccounts * METRICOOL_ADDONS.xPerAccount)} plus ${usd(METRICOOL_ADDONS.flows)}, or ${usd(agencyBill())} a month billed monthly.`, source: PRICING },
    { text: `A first purchase can be refunded in full within ${METRICOOL_REFUND_DAYS} calendar days. Renewals are not, and a cancelled yearly plan runs to the end of its year with no part paid back.`, source: REFUNDS },
    { text: `Paid plans publish without a set limit, under a fair use threshold of ${METRICOOL_FAIR_USE_POSTS} posts a brand a month.`, source: TERMS },
  ],
  ours: {
    heading: "The same accounts on Post Social",
    text: { text: `Post Social has no plans and no brands. You pay for each connected account, on any network: ${FREE_ACCOUNTS} are free, the third to the tenth are ${usd(PRICE_BANDS[0].perAccount)} a month each, the ${PRICE_BANDS[1].from}th to the ${PRICE_BANDS[1].to}th are ${usd(PRICE_BANDS[1].perAccount)} and the rest ${usd(PRICE_BANDS[2].perAccount)}.`, source: OURS },
    table: {
      caption: "Metricool billed monthly, with the accounts grouped two ways, and Post Social for the same number of social accounts",
      columns: ["Social accounts", "Metricool, one account per brand", `Metricool, ${PER_BRAND} accounts per brand`, "Post Social"],
      rows: EXAMPLE_ACCOUNTS.map((accounts) => [String(accounts), onMetricool(accounts), onMetricool(accounts / PER_BRAND), ourPrice(accounts)]),
    },
    note: { text: `Prices are for one month, billed monthly, before X. With one account per brand, Post Social costs less in every row. With ${PER_BRAND} per brand, Metricool does.`, source: OURS },
    facts: [
      { text: `X needs no add-on. Posts to it are billed by use: ${xPriceText()}. Automations that DM people who comment are free for the first ${AUTOMATION_PRICES.freePeople} people a month.`, source: BILLING },
      { text: `The ${FREE_ACCOUNTS} free accounts have no end date, include LinkedIn and have no limit on scheduled posts.`, source: OURS },
      { text: "Your AI agent, in Claude or ChatGPT, schedules the posts, answers comments and DMs and sets up the automations. [What your agent can do](/docs/tools)." },
      { text: "Metricool has an MCP server on every plan too, the free one included, inside that plan's limits.", source: MCP },
    ],
  },
  better: [
    { text: `Each brand is on many networks. ${PER_BRAND} brands with ${PER_BRAND} profiles each are ${PER_BRAND * PER_BRAND} accounts: ${usd(metricoolBill(PER_BRAND))} a month on ${metricoolPlan(PER_BRAND).name} against ${ourPrice(PER_BRAND * PER_BRAND)} on Post Social.`, source: PRICING },
    { text: "Reports are the job. Metricool follows up to 100 competitors, exports PDF and PowerPoint reports and shows Meta, Google and TikTok ads beside your posts. Post Social does none of these.", source: PRICING },
    { text: `You post to X many times a day. The add-on is a flat ${usd(METRICOOL_ADDONS.xPerAccount)} a month, which costs less than Post Social past ${X_BREAK_EVEN.plain} posts a month to one account, or ${X_BREAK_EVEN.withLink} with links.`, source: X },
    { text: `Clients or teammates need their own access. ${METRICOOL_API_PLAN.name} includes team members, roles and post approvals. Post Social has no approval steps.`, source: PRICING },
  ],
  questions: [
    { q: "Is Metricool free?", a: `Yes. The free plan has no end date and needs no card: ${METRICOOL_FREE.brands} brand and ${METRICOOL_FREE.postsPerMonth} published posts a month, without LinkedIn or X.` },
    { q: "How much does Metricool cost a month?", a: `Billed monthly, Starter is ${OR.format(STARTER.map(({ monthly }) => usd(monthly)))} for up to ${OR.format(STARTER.map(({ brands }) => String(brands)))} brands, and Advanced is ${OR.format(ADVANCED.map(({ monthly }) => usd(monthly)))} for up to ${OR.format(ADVANCED.map(({ brands }) => String(brands)))}. Billed yearly they work out to ${AND.format(METRICOOL_PLANS.map(({ yearly }) => usd(yearly)))} a month, before VAT.` },
    { q: "What counts as a brand on Metricool?", a: "One business or client, with one profile on each network. Each Google Business Profile location needs a brand of its own." },
    { q: "Does Metricool charge extra for X (Twitter)?", a: `Yes. X is an add-on to Starter or Advanced: ${usd(METRICOOL_ADDONS.xPerAccount)} a month for each connected X account, or ${usd(METRICOOL_EXTRAS.xPerAccountYear)} a year on a yearly plan.` },
    { q: "Can I get a refund from Metricool?", a: `Within ${METRICOOL_REFUND_DAYS} calendar days of a first purchase, yes, in full. After that, a cancelled plan runs to the end of the period you paid for, then the account moves to the free plan with one brand active.` },
  ],
};
