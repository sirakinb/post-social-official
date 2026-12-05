import { describe, expect, it } from "vitest";
import { AUTOMATION_PRICES, MONTHLY_CREDIT, X_PRICES, automationBill, automationCents, automationCharging, automationChargesFrom, automationNote, automationPriceText, automationStartDay, monthlyBill, unitsFromAccountDays, xPriceText } from "./pricing";

describe("automated DM prices", () => {
  it("keeps the first 100 people a month free", () => {
    expect(automationCents(0)).toBe(0);
    expect(automationCents(100)).toBe(0);
    expect(AUTOMATION_PRICES).toMatchObject({ freePeople: 100, bandPeople: 1000, perPerson: 0.02, perPersonAfter: 0.005, defaultMonthlyCap: 10 });
  });
  it("charges 2 cents a person up to 1,000, then half a cent", () => {
    expect(automationCents(101)).toBe(2);
    expect(automationBill(250)).toBe(3);
    expect(automationBill(1000)).toBe(18);
    expect(automationBill(2500)).toBe(25.5);
    expect(automationBill(10000)).toBe(63);
  });
  it("bills whole cents: an odd half cent waits for the next person", () => {
    expect(automationCents(1001)).toBe(1800);
    expect(automationCents(1002)).toBe(1801);
  });
  it("ignores nonsense input", () => {
    expect(automationCents(-5)).toBe(0);
    expect(automationCents(Number.NaN)).toBe(0);
    expect(automationCents(150.9)).toBe(100);
  });
  it("charges from the start date on, which a setting can move for one environment", () => {
    // Live for everyone since December 4, 2026.
    expect(AUTOMATION_PRICES.startsOn).toBe("2026-12-04");
    expect(automationChargesFrom()?.toISOString()).toBe("2026-12-04T00:00:00.000Z");
    expect(automationCharging(undefined, new Date("2026-12-03T23:59:59Z"))).toBe(false);
    expect(automationCharging(undefined, new Date("2026-12-04T00:00:00Z"))).toBe(true);
    // The setting wins over the date in the code.
    expect(automationChargesFrom("2027-01-05")?.toISOString()).toBe("2027-01-05T00:00:00.000Z");
    expect(automationCharging("2027-01-05", new Date("2027-01-04T23:59:59Z"))).toBe(false);
    expect(automationCharging("2027-01-05", new Date("2027-01-05T00:00:00Z"))).toBe(true);
    // Anything that isn't a date is ignored, leaving the date in the code.
    for (const junk of ["soon", "2027-13-45", ""]) expect(automationChargesFrom(junk)?.toISOString()).toBe("2026-12-04T00:00:00.000Z");
  });
  it("puts the prices into words, and only says them publicly when there is a start date", () => {
    expect(automationPriceText()).toBe("the first 100 people a month are free, then 2 cents a person up to 1,000 and half a cent after that");
    expect(automationStartDay()).toBe("December 4, 2026");
    expect(automationNote()).toContain("charged from December 4, 2026");
    expect(automationNote(null)).toBeNull();
    expect(automationStartDay(null)).toBeNull();
    expect(automationStartDay("2027-01-05")).toBe("January 5, 2027");
    expect(automationNote("2027-01-05")).toBe(
      "Automated DMs (comment-to-DM automations) are charged from January 5, 2027 by the people they message, each counted once a month: the first 100 people a month are free, then 2 cents a person up to 1,000 and half a cent after that, under a monthly limit the person sets (past the free people a card is needed).",
    );
  });
});

describe("monthlyBill", () => {
  it("keeps the first 2 accounts free", () => {
    expect(monthlyBill(0).total).toBe(0);
    expect(monthlyBill(1).total).toBe(0);
    expect(monthlyBill(2).total).toBe(0);
    expect(MONTHLY_CREDIT).toBe(10);
  });
  it("charges $5 an account up to 10", () => {
    expect(monthlyBill(3).total).toBe(5);
    expect(monthlyBill(10).total).toBe(40);
  });
  it("charges each band's rate only for the accounts inside it", () => {
    // 10 × $5 + 2 × $2.50 − $10
    expect(monthlyBill(12).total).toBe(45);
    expect(monthlyBill(100).total).toBe(265);
    // 10 × $5 + 90 × $2.50 + 50 × $1 − $10
    expect(monthlyBill(150)).toMatchObject({ gross: 325, credit: 10, total: 315 });
  });
  it("bills partial months from account-days", () => {
    // 10 accounts all month, plus two accounts for 7 days each = 314 account-days
    const bill = monthlyBill(unitsFromAccountDays(314));
    expect(bill.bands[1].units).toBeCloseTo(0.4667, 3);
    expect(bill.total).toBe(41.17);
  });
  it("ignores nonsense input", () => {
    expect(monthlyBill(-5).total).toBe(0);
    expect(monthlyBill(Number.NaN).total).toBe(0);
  });
});

describe("X prices", () => {
  it("are 5 cents a post, 25 cents with a link, with no free monthly allowance", () => {
    expect(X_PRICES).toMatchObject({ post: 0.05, postWithLink: 0.25, freeMonthly: 0 });
    expect(xPriceText()).toBe("5 cents each, 25 cents with a link");
  });
  it("never cost more than they bring in: posting plus 6 stats reads at $0.005", () => {
    const read = 0.005 * 6;
    expect(X_PRICES.post).toBeGreaterThanOrEqual(0.015 + read - 1e-9);
    expect(X_PRICES.postWithLink).toBeGreaterThanOrEqual(0.2 + read - 1e-9);
  });
});
