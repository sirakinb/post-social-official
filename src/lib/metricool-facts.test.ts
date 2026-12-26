import { expect, it } from "vitest";
import { metricool } from "@/content/alternatives/metricool";
import { monthlyBill } from "@/lib/pricing";
import { METRICOOL_ADDONS, METRICOOL_API_PLAN, METRICOOL_FREE, METRICOOL_PLANS, METRICOOL_QUESTIONS, metricoolPlan } from "./metricool-facts";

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
