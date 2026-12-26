import { expect, it } from "vitest";
import { BLOTATO_PLANS, blotato, blotatoBill, blotatoCheaperFrom } from "@/content/alternatives/blotato";
import { automationBill, monthlyBill } from "@/lib/pricing";
import { BLOTATO_AUTOMATIONS, BLOTATO_QUESTIONS, BLOTATO_QUEUE, BLOTATO_TRIAL, blotatoOption } from "./blotato-facts";

// The plans and extra-account prices Blotato prints (www.blotato.com/pricing).
it("picks the cheapest Blotato plan that holds the accounts, with its extra slots", () => {
  expect([2, 5, 10, 25, 50, 100].map((accounts) => blotatoOption(accounts).total)).toEqual([29, 29, 54, 97, 97, 197]);
  expect([2, 5, 10, 25, 50, 100].map((accounts) => blotatoOption(accounts).plan.name)).toEqual(["Solo", "Solo", "Solo", "Team", "Team", "Agency"]);
  expect([5, 10, 25, 60].map((accounts) => blotatoOption(accounts).extra)).toEqual([0, 5, 0, 10]);
  // The same total /alternatives/blotato works out, at every size.
  for (let accounts = 1; accounts <= 200; accounts++) expect(blotatoOption(accounts).total).toBe(blotatoBill(accounts));
});

// /alternatives/blotato states the same trial, queue and contacts, so the two pages must not drift apart.
it("agrees with the Blotato alternatives page", () => {
  expect(BLOTATO_PLANS.map(({ name, price, accounts, extra }) => [name, price, accounts, extra])).toEqual([["Solo", 29, 5, 5], ["Team", 97, 50, 3], ["Agency", 197, 100, 2]]);
  expect(BLOTATO_QUEUE).toHaveLength(BLOTATO_PLANS.length);
  expect(blotato.reasons.map(({ text }) => text)).toEqual(expect.arrayContaining([
    `There is no free plan. The trial lasts ${BLOTATO_TRIAL.days} days and covers up to ${BLOTATO_TRIAL.publishedPosts} published posts.`,
    `The queue has a ceiling: ${BLOTATO_QUEUE[0]} scheduled posts on Solo and ${BLOTATO_QUEUE[1].toLocaleString("en-US")} on Team.`,
  ]));
  expect(blotato.stay.map(({ text }) => text).join(" ")).toContain(`Solo includes ${BLOTATO_AUTOMATIONS.soloContacts.toLocaleString("en-US")} active contacts`);
});

// The "is it cheaper" answer and the "better pick" section quote these bills, so they are pinned
// here: a price change on either side must fail this test first.
it("quotes bills that match both price lists", () => {
  expect([2, 5, 10, 25, 50].map((accounts) => monthlyBill(accounts).total)).toEqual([0, 15, 40, 77.5, 140]);
  expect(blotatoCheaperFrom()).toBe(33);
  expect(automationBill(BLOTATO_AUTOMATIONS.soloContacts)).toBe(28);
  expect(BLOTATO_QUESTIONS.cheaper.a).toBe("For up to 32 accounts, yes. Two are free, five are $15 a month against $29 on Blotato's Solo plan, and ten are $40 against $54. From 33 accounts Blotato's Team plan, $97 a month for up to 50, costs less. Blotato's price also covers AI image and video credits.");
  expect(BLOTATO_QUESTIONS.free.a).toBe("No. Its 7-day trial needs a card, covers up to 5 published posts and leaves out the API and the MCP server. Post Social's first two accounts stay free, agent tools included.");
});
