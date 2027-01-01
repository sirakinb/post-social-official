import { expect, it } from "vitest";
import { monthlyBill } from "@/lib/pricing";
import { BUFFER_API_LIMITS, BUFFER_FREE, BUFFER_QUESTIONS, BUFFER_TEAM_PER_CHANNEL, BUFFER_YEARLY, bufferBill, bufferCheaperFrom, bufferPrice, bufferTeamBill, bufferTeamYearly, bufferYearly } from "./buffer-facts";

// The monthly Essentials totals Buffer prints for 1, 3, 5, 10, 25 and 50 channels (buffer.com/pricing.md).
it("bills Buffer's channels the way its pricing page does", () => {
  expect([0, 1, 3, 5, 10, 25, 50, 100].map(bufferBill)).toEqual([0, 6, 18, 30, 60, 120, 195, 245]);
  expect([2, 5, 10, 25].map(bufferPrice)).toEqual(["$12", "$30", "$60", "$120"]);
});

// The same table's other three columns: Essentials billed yearly, Team billed monthly and Team
// billed yearly, for 1, 3, 5, 10, 25 and 50 channels.
it("bills the Team plan and yearly billing the way its pricing page does", () => {
  const channels = [1, 3, 5, 10, 25, 50];
  expect(channels.map(bufferYearly)).toEqual([5, 15, 25, 50, 100, 163]);
  expect(channels.map(bufferTeamBill)).toEqual([12, 36, 60, 120, 180, 255]);
  expect(channels.map(bufferTeamYearly)).toEqual([10, 30, 50, 100, 150, 213]);
  expect(BUFFER_TEAM_PER_CHANNEL).toBe(12);
  // One channel for a year is one payment of this much.
  expect([BUFFER_YEARLY.perChannelYear, BUFFER_YEARLY.teamPerChannelYear]).toEqual([60, 120]);
  expect([bufferYearly(1), bufferTeamYearly(1)]).toEqual([BUFFER_YEARLY.perChannelMonth, BUFFER_YEARLY.teamPerChannelMonth]);
  // Team costs the same flat amount more than Essentials from ten channels to fifty.
  for (let n = 10; n <= 50; n++) expect(bufferTeamBill(n) - bufferBill(n), String(n)).toBe(60);
  expect(bufferTeamBill(51) - bufferBill(51)).toBe(61);
  expect(Object.values(BUFFER_API_LIMITS).map(({ monthMax }) => monthMax)).toEqual([3000, 30000, 100000]);
});

// The "is it cheaper" answer names the range where Post Social costs less, so the prices behind
// it are pinned here: a price change on either side must fail this test first.
it("says where each one is cheaper, and the bills agree", () => {
  // One or two accounts are free on both; three are free on Buffer's Free plan only.
  for (const accounts of [1, 2]) expect(monthlyBill(accounts).total).toBe(0);
  expect(BUFFER_FREE.channels).toBe(3);
  expect(monthlyBill(3).total).toBe(5);
  expect(bufferCheaperFrom()).toBe(87);
  for (let accounts = 4; accounts < 87; accounts++) expect(monthlyBill(accounts).total).toBeLessThan(bufferBill(accounts));
  for (let accounts = 87; accounts <= 2000; accounts++) expect(bufferBill(accounts)).toBeLessThan(monthlyBill(accounts).total);
  expect([monthlyBill(100).total, bufferBill(100)]).toEqual([265, 245]);
  expect(BUFFER_QUESTIONS.cheaper.a).toBe("From four accounts up to 86, yes. Five are $15 a month against $30 on Buffer's Essentials plan, ten are $40 against $60 and twenty-five are $77.50 against $120. One or two accounts are free on both. With three, Buffer's Free plan costs nothing if 10 scheduled posts per channel are enough, and from 87 accounts Buffer costs less.");
});
