import { expect, it } from "vitest";
import { HOOTSUITE } from "@/content/alternatives/shared";
import { HOOTSUITE_CREDITS, HOOTSUITE_NONPROFIT_OFF, HOOTSUITE_PLANS, HOOTSUITE_SOURCES, HOOTSUITE_TRIAL, hootsuiteBill, hootsuiteCheaperFrom, hootsuitePlanFor } from "./hootsuite-facts";
import { monthlyBill } from "./pricing";

// The figures Hootsuite prints on www.hootsuite.com/plans, as read on December 30, 2026.
it("holds every listed plan's price, accounts and seats", () => {
  expect(HOOTSUITE_PLANS.map(({ name, price, yearly, yearTotal }) => [name, price, yearly, yearTotal])).toEqual([
    ["Essentials", 99, 69, 828],
    ["Standard", 149, 99, 1188],
    ["Professional", 299, 199, 2388],
    ["Advanced", 499, 399, 4788],
  ]);
  expect(HOOTSUITE_PLANS.map(({ accounts, perUser }) => [accounts, perUser])).toEqual([[5, false], [10, true], [Infinity, true], [Infinity, true]]);
  expect([HOOTSUITE_TRIAL.days, ...HOOTSUITE_TRIAL.postsPerDay, HOOTSUITE_CREDITS]).toEqual([14, 10, 20, 100]);
});

it("keeps each yearly total twelve times its monthly figure", () => {
  for (const { name, yearly, yearTotal } of HOOTSUITE_PLANS) expect(yearly * 12, name).toBe(yearTotal);
  // Paying for the year is always the cheaper month.
  for (const { name, price, yearly } of HOOTSUITE_PLANS) expect(yearly, name).toBeLessThan(price);
});

it("holds the nonprofit prices, each within the discount Hootsuite prints", () => {
  expect(HOOTSUITE_PLANS.map(({ nonprofit }) => nonprofit)).toEqual([27, 39, 79, 159]);
  expect(HOOTSUITE_NONPROFIT_OFF).toBe(60);
  for (const { name, yearly, nonprofit } of HOOTSUITE_PLANS) expect((1 - nonprofit / yearly) * 100, name).toBeLessThanOrEqual(HOOTSUITE_NONPROFIT_OFF + 1);
});

it("bills a seat for every user, except on Essentials", () => {
  expect(hootsuiteBill("Essentials")).toBe(99);
  expect(hootsuiteBill("Essentials", 3)).toBe(99);
  expect(hootsuiteBill("Standard", 3)).toBe(447);
  expect(hootsuiteBill("Standard", 3, "yearly")).toBe(297);
  expect(hootsuiteBill("Standard", 2, "yearly")).toBe(198);
  expect(hootsuiteBill("Advanced", 1, "yearly")).toBe(399);
});

it("picks the smallest plan that covers the accounts", () => {
  expect([1, 5, 6, 10, 11, 500].map((accounts) => hootsuitePlanFor(accounts).name)).toEqual(["Essentials", "Essentials", "Standard", "Standard", "Professional", "Professional"]);
});

it("finds where one Hootsuite user costs less than Post Social", () => {
  expect(hootsuiteCheaperFrom("yearly")).toBe(74);
  expect(hootsuiteCheaperFrom("monthly")).toBe(135);
  // One account below each, Post Social is still the cheaper or the same.
  expect(monthlyBill(73).total).toBeLessThanOrEqual(199);
  expect(monthlyBill(74).total).toBeGreaterThan(199);
  expect(monthlyBill(134).total).toBeLessThanOrEqual(299);
  expect(monthlyBill(135).total).toBeGreaterThan(299);
});

// The alternatives lists print the same plans, so those pages and the pricing guide cannot drift apart.
it("is what the alternatives lists read", () => {
  expect(HOOTSUITE.price).toEqual({ text: "$69/month on Essentials, billed yearly", source: "www.hootsuite.com/plans" });
  expect(HOOTSUITE.free).toEqual({ text: "A 14-day trial.", source: "www.hootsuite.com/plans" });
  expect(HOOTSUITE.about).toEqual([{ text: "Essentials covers one user and up to five accounts. The inbox starts on Standard, at $99 per user a month billed yearly, and content approvals on Advanced, at $399.", source: "www.hootsuite.com/plans" }]);
  expect(HOOTSUITE_SOURCES.plans).toBe("www.hootsuite.com/plans");
});
