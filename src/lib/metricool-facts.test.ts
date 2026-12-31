import { expect, it } from "vitest";
import { metricool } from "@/content/alternatives/metricool";
import { METRICOOL } from "@/content/alternatives/shared";
import { monthlyBill } from "@/lib/pricing";
import { METRICOOL_ADDONS, METRICOOL_API_PLAN, METRICOOL_EXTRAS, METRICOOL_FAIR_USE_POSTS, METRICOOL_FREE, METRICOOL_PLANS, METRICOOL_QUESTIONS, METRICOOL_REFUND_DAYS, METRICOOL_SOURCES, metricoolBill, metricoolPlan, metricoolPlanName } from "./metricool-facts";

// The monthly and yearly prices Metricool prints for each number of brands (metricool.com/pricing).
it("picks the smallest Metricool plan that holds the brands", () => {
  expect([1, 2, 5, 6, 10, 11, 15, 25, 26, 50].map((brands) => metricoolPlan(brands).monthly)).toEqual([25, 25, 25, 45, 45, 67, 67, 107, 210, 210]);
  expect([5, 10, 15, 25, 50].map((brands) => metricoolPlan(brands).yearly)).toEqual([20, 36, 53, 85, 159]);
  expect([5, 10, 15, 25, 50].map((brands) => metricoolPlan(brands).name)).toEqual(["Starter", "Starter", "Advanced", "Advanced", "Advanced"]);
  // Past 50 brands Metricool quotes a price, so there is none to print.
  expect(() => metricoolPlan(51)).toThrow("Metricool lists no price for 51 brands");
  expect(METRICOOL_API_PLAN).toEqual({ name: "Advanced", brands: 15, monthly: 67, yearly: 53 });
});

// /alternatives/metricool states the same plans, so the two pages must not drift apart.
it("agrees with the Metricool alternatives page", () => {
  expect(metricool.short.rows).toEqual([
    [`Free, ${METRICOOL_FREE.brands} brand`, "$0"],
    ...METRICOOL_PLANS.map((plan) => [`${plan.name}, up to ${plan.brands} brands`, `$${plan.monthly}`]),
  ]);
  expect(metricool.short.note?.text).toBe(`Paying yearly brings Starter to $${metricoolPlan(5).yearly} and Advanced to $${METRICOOL_API_PLAN.yearly} a month.`);
  expect(metricool.reasons.map(({ text }) => text)).toEqual(expect.arrayContaining([
    `The free plan leaves out LinkedIn and X and stops at ${METRICOOL_FREE.postsPerMonth} scheduled posts a month.`,
    `Comment-to-DM automation, called Flows, is an add-on: $${METRICOOL_ADDONS.flows} a month for 2,500 runs.`,
  ]));
});

// The "is it cheaper" answer and the "better pick" section quote these bills, so they are pinned
// here: a price change on either side must fail this test first.
it("quotes bills that match both price lists", () => {
  expect([2, 5, 10, 25].map((accounts) => monthlyBill(accounts).total)).toEqual([0, 15, 40, 77.5]);
  expect(METRICOOL_QUESTIONS.cheaper.a).toBe("It depends on how your accounts are grouped, because Metricool bills by brand. Five accounts are $15 a month here. On Metricool they are $25 on Starter as two to five brands, or free as one brand that posts up to 20 times a month without LinkedIn or X.");
  expect(METRICOOL_QUESTIONS.free.a).toContain("Metricool's covers one brand, without LinkedIn or X, and 20 posts a month.");
  expect(METRICOOL_QUESTIONS.networks.a).toBe("It posts to Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X. Metricool covers those, with LinkedIn on paid plans and X as a paid add-on, and Pinterest and Google Business Profile.");
});

// Read again on December 31, 2026 for /guides/metricool-pricing: the free plan's other limits
// (help.metricool.com, free and paid plans), X by the year, Flows past its pack, the other
// add-ons (metricool.com/pricing), refunds and the fair use threshold.
it("holds the free plan's limits, the add-ons and the refund window", () => {
  expect(METRICOOL_FREE).toEqual({ brands: 1, postsPerMonth: 20, historyDays: 30, competitors: 5 });
  expect(METRICOOL_ADDONS).toEqual({ xPerAccount: 10, flows: 12, flowRuns: 2500 });
  expect(METRICOOL_EXTRAS).toEqual({ xPerAccountYear: 120, flowsExtraRun: 0.01, flowsFreeExtraRuns: 100, analyticsStarter: 12, analyticsAdvanced: 36, hashtagTrackerDay: 25 });
  // X billed yearly is twelve months of the monthly add-on, with no discount.
  expect(METRICOOL_ADDONS.xPerAccount * 12).toBe(METRICOOL_EXTRAS.xPerAccountYear);
  expect([METRICOOL_REFUND_DAYS, METRICOOL_FAIR_USE_POSTS]).toEqual([15, 600]);
  // Paying for the year is always the cheaper month.
  for (const { name, brands, monthly, yearly } of METRICOOL_PLANS) expect(yearly, `${name} ${brands}`).toBeLessThan(monthly);
});

it("bills one brand nothing and the rest the smallest plan that holds them", () => {
  expect([1, 2, 5, 6, 10, 15, 50].map((brands) => metricoolBill(brands))).toEqual([0, 25, 25, 45, 45, 67, 210]);
  expect([1, 5, 10, 15, 50].map((brands) => metricoolBill(brands, "yearly"))).toEqual([0, 20, 36, 53, 159]);
  expect([1, 2, 10, 11, 50].map(metricoolPlanName)).toEqual(["Free", "Starter", "Starter", "Advanced", "Advanced"]);
  expect(() => metricoolBill(51)).toThrow("Metricool lists no price for 51 brands");
});

// The alternatives lists print the same plans, so those pages and the pricing guide cannot drift apart.
it("is what the alternatives lists read", () => {
  expect(METRICOOL.price).toEqual({ text: "From $25/month on Starter, for up to 5 brands", source: "metricool.com/pricing" });
  expect(METRICOOL.free).toEqual({ text: "1 brand and 20 posts a month, without LinkedIn or X.", source: "metricool.com/pricing" });
  expect(METRICOOL.about[0].text).toContain("API access starts on Advanced, from $67 a month.");
  expect(METRICOOL_SOURCES.pricing).toBe("metricool.com/pricing");
});
