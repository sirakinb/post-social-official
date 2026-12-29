import { expect, it } from "vitest";
import { MANYCHAT_PLANS as LISTED, forPeople, manychat } from "@/content/alternatives/manychat";
import { MANYCHAT_FREE, MANYCHAT_PAID, MANYCHAT_PLANS, MANYCHAT_REFUND_DAYS, MANYCHAT_SEAT, MANYCHAT_TRIAL, manychatBill } from "./manychat-facts";

// The figures ManyChat prints on manychat.com/pricing, as read on December 29, 2026.
it("holds every plan's price, contacts and overage rate", () => {
  expect(MANYCHAT_PLANS.map(({ name, price, yearly, yearTotal, contacts }) => [name, price, yearly, yearTotal, contacts])).toEqual([
    ["Free", 0, 0, 0, 25],
    ["Essential", 17, 14, 168, 250],
    ["Pro", 39, 29, 348, 2500],
    ["Business", 99, 69, 828, 7500],
    ["Advanced", 199, 139, 1668, 25000],
  ]);
  expect(MANYCHAT_PLANS.map(({ extra, extraYearly }) => [extra, extraYearly])).toEqual([[null, null], [0.1, 0.082], [0.05, 0.038], [0.025, 0.018], [0.004, 0.0028]]);
  expect(MANYCHAT_PLANS.map(({ channels, users, seats }) => [channels, users, seats])).toEqual([[2, 1, 1], [2, 2, 1], [3, 3, 2], [Infinity, 5, 3], [Infinity, 10, 5]]);
  expect(MANYCHAT_PAID.map(({ name }) => name)).toEqual(["Essential", "Pro", "Business", "Advanced"]);
  expect([MANYCHAT_FREE.liveAutomations, MANYCHAT_TRIAL.days, MANYCHAT_REFUND_DAYS, MANYCHAT_SEAT.price]).toEqual([4, 14, 30, 25]);
});

it("keeps each yearly price twelve times its monthly figure", () => {
  for (const { name, yearly, yearTotal } of MANYCHAT_PLANS) expect(yearly * 12, name).toBe(yearTotal);
  // The discount is the one ManyChat prints beside each yearly price, within a point of the sums.
  expect(MANYCHAT_PAID.map(({ yearlyOff }) => yearlyOff)).toEqual([18, 25, 30, 30]);
  for (const { name, price, yearly, yearlyOff } of MANYCHAT_PAID) expect(Math.abs((1 - yearly / price) * 100 - yearlyOff), name).toBeLessThan(1);
});

it("bills contacts past the allowance at the plan's rate", () => {
  expect(manychatBill("Essential", 250)).toBe(17);
  expect(manychatBill("Essential", 1000)).toBe(92);
  expect(manychatBill("Pro", 3000)).toBe(64);
  expect(manychatBill("Free", 500)).toBe(0);
});

// /alternatives/manychat lists the same plans, so the two pages cannot drift apart.
it("is what the ManyChat alternatives page reads", () => {
  expect(LISTED).toBe(MANYCHAT_PLANS);
  expect(manychat.short.rows).toEqual(MANYCHAT_PLANS.map(({ name, price, contacts }) => [name, `$${price}`, contacts.toLocaleString("en-US"), forPeople(contacts)]));
  expect(manychat.questions.find(({ q }) => q === "How much does ManyChat cost?")!.a).toContain("Essential is $17 for 250 active contacts, Pro is $39 for 2,500 active contacts");
});
