import { expect, it } from "vitest";
import { monthlyBill } from "@/lib/pricing";
import { POSTIZ_QUESTIONS, ourPrice, postizCheaperFrom, postizPlan } from "./postiz-facts";

it("picks the smallest Postiz plan that holds the accounts", () => {
  expect([1, 5, 6, 10, 11, 30, 31, 100].map((n) => postizPlan(n).name)).toEqual(["Standard", "Standard", "Team", "Team", "Pro", "Pro", "Ultimate", "Ultimate"]);
});

// The "is it cheaper" answer names these account counts in words, so the prices behind
// them are pinned here: a price change on either side must fail this test first.
it("says where each tool is cheaper, and the bills agree", () => {
  for (let accounts = 1; accounts <= 9; accounts++) expect(monthlyBill(accounts).total).toBeLessThan(postizPlan(accounts).price);
  expect(monthlyBill(10).total - postizPlan(10).price).toBe(1);
  expect(postizCheaperFrom(11)).toBe(14);
  for (let accounts = 14; accounts <= 30; accounts++) expect(postizPlan(accounts).price).toBeLessThan(monthlyBill(accounts).total);
  expect(POSTIZ_QUESTIONS.cheaper.a).toBe("For up to nine accounts, yes. Two accounts are free, five are $15 a month and nine are $35, against $29 or $39 on Postiz. At ten accounts the two are a dollar apart, and from 14 accounts up Postiz's Pro plan at $49 a month costs less.");
});

it("writes our prices the way the pages show them", () => {
  expect([2, 3, 5, 11].map(ourPrice)).toEqual(["$0", "$5", "$15", "$42.50"]);
});
