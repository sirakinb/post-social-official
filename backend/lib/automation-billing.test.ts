import { describe, expect, it } from "vitest";
import type { Sql } from "./access";
import { AUTOMATION_NEEDS_CARD_REASON, AUTOMATION_OVER_CAP_REASON, automationPause, automationThisMonth, chargesFromSetting, peopleWithin, releaseAutomationPerson, reserveAutomationPerson } from "./automation-billing";
import { automationCents } from "./pricing";

const person = { workspaceId: "w1", accountId: "acc", personId: "fan" };

function fakeSql(answer: Record<string, unknown>[] = []) {
  const calls: Array<{ query: string; params: unknown[] }> = [];
  const sql = (async (query: string, params: unknown[] = []) => {
    calls.push({ query, params });
    return answer;
  }) as Sql;
  return { sql, calls };
}

describe("counting the people automations DM", () => {
  it("asks the database to count a person with the prices, charging only from the start date", async () => {
    const before = fakeSql([{ reserve_automation_person: "new" }]);
    await expect(reserveAutomationPerson(before.sql, person, "2027-01-05", new Date("2027-01-04T12:00:00Z"))).resolves.toBe("new");
    expect(before.calls[0].params).toEqual(["w1", "acc", "fan", false, 100, 1000, 20, 5]);

    const after = fakeSql([{ reserve_automation_person: "over_cap" }]);
    await expect(reserveAutomationPerson(after.sql, person, "2027-01-05", new Date("2027-01-05T12:00:00Z"))).resolves.toBe("over_cap");
    expect(after.calls[0].params[3]).toBe(true);

    // No setting: the date in the code decides, and that day has passed.
    const unset = fakeSql([{ reserve_automation_person: "new" }]);
    await reserveAutomationPerson(unset.sql, person, null);
    expect(unset.calls[0].params[3]).toBe(true);
  });

  it("uncounts a person whose DM failed, only if they were counted just now", async () => {
    const { sql, calls } = fakeSql();
    await releaseAutomationPerson(sql, person);
    expect(calls[0].query).toContain("FROM public.automation_people");
    expect(calls[0].query).toContain("created_at >= now() - interval '15 minutes'");
    expect(calls[0].params).toEqual(["w1", "acc", "fan"]);
  });

  it("totals this month: everyone reached, and the cost of those charged for", async () => {
    await expect(automationThisMonth(fakeSql([{ people: 640, billable: 600 }]).sql, "w1")).resolves.toEqual({ people: 640, billable_people: 600, spent: 10 });
    await expect(automationThisMonth(fakeSql().sql, "w1")).resolves.toEqual({ people: 0, billable_people: 0, spent: 0 });
  });

  it("works out how many people a monthly limit allows, matching the bill", () => {
    expect(peopleWithin(0)).toBe(100);
    expect(peopleWithin(10)).toBe(600);
    expect(peopleWithin(18)).toBe(1000);
    expect(peopleWithin(20)).toBe(1400);
    expect(peopleWithin(-3)).toBe(100);
    // The last person a limit allows costs no more than the limit; two more would cost more.
    for (const dollars of [1, 7.5, 10, 18, 18.01, 25.5, 100]) {
      const allowed = peopleWithin(dollars);
      expect(automationCents(allowed), `$${dollars}`).toBeLessThanOrEqual(dollars * 100);
      expect(automationCents(allowed + 2), `$${dollars}`).toBeGreaterThan(dollars * 100);
    }
  });

  it("reads the start-date setting, treating unset or unreadable as not set", () => {
    expect(chargesFromSetting((name) => (name === "AUTOMATION_CHARGES_FROM" ? " 2027-01-05 " : ""))).toBe("2027-01-05");
    expect(chargesFromSetting(() => "")).toBeNull();
    expect(chargesFromSetting(() => { throw new Error("Missing setting"); })).toBeNull();
    expect(chargesFromSetting(undefined)).toBeNull();
  });

  it("says in plain words why a DM wasn't sent", () => {
    expect(AUTOMATION_NEEDS_CARD_REASON).toBe("Not sent: this month's 100 free people are used up. Add a card on the Billing page to keep sending.");
    expect(AUTOMATION_OVER_CAP_REASON).toContain("monthly limit for automated DMs");
  });
});

describe("automationPause", () => {
  const on = "2027-01-05";
  const now = new Date("2027-02-01T00:00:00Z");
  const state = (row: { plan: string; status: string | null; cap_cents: number; used: number }) => fakeSql([row]).sql;

  it("is never paused before charging starts or on a plan that isn't billed", async () => {
    await expect(automationPause(state({ plan: "free", status: null, cap_cents: 1000, used: 5000 }), "w1", "2999-01-01", now)).resolves.toBeNull();
    await expect(automationPause(state({ plan: "free", status: null, cap_cents: 1000, used: 5000 }), "w1", on, new Date("2027-01-01T00:00:00Z"))).resolves.toBeNull();
    await expect(automationPause(state({ plan: "tester", status: null, cap_cents: 1000, used: 5000 }), "w1", on, now)).resolves.toBeNull();
  });

  it("pauses at the free people without a working card", async () => {
    await expect(automationPause(state({ plan: "free", status: null, cap_cents: 1000, used: 99 }), "w1", on, now)).resolves.toBeNull();
    await expect(automationPause(state({ plan: "free", status: null, cap_cents: 1000, used: 100 }), "w1", on, now)).resolves.toMatchObject({ reason: "needs_card" });
    // A paid plan whose card stopped working counts as no card.
    await expect(automationPause(state({ plan: "paid", status: "unpaid", cap_cents: 1000, used: 100 }), "w1", on, now)).resolves.toMatchObject({ reason: "needs_card" });
  });

  it("pauses at the monthly limit with a card", async () => {
    await expect(automationPause(state({ plan: "paid", status: "active", cap_cents: 1000, used: 599 }), "w1", on, now)).resolves.toBeNull();
    const paused = await automationPause(state({ plan: "paid", status: "active", cap_cents: 1000, used: 600 }), "w1", on, now);
    expect(paused).toEqual({ reason: "over_cap", message: "This workspace reached its monthly limit for automated DMs, so automations aren't messaging new people. Raise the limit on the Billing page, or they start again next month." });
    // A $0 limit still allows the free people.
    await expect(automationPause(state({ plan: "paid", status: "past_due", cap_cents: 0, used: 99 }), "w1", on, now)).resolves.toBeNull();
    await expect(automationPause(state({ plan: "paid", status: "past_due", cap_cents: 0, used: 100 }), "w1", on, now)).resolves.toMatchObject({ reason: "over_cap" });
  });
});
