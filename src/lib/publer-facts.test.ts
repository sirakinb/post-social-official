import { expect, it } from "vitest";
import { monthlyBill } from "@/lib/pricing";
import { PUBLER_QUESTIONS, publerBill, publerCheaperAt } from "./publer-facts";

// The prices Publer's calculator shows (publer.com/plans, billed monthly), read at each of these
// account counts on December 25, 2026.
it("works out Publer's monthly bill the way its price calculator does", () => {
  const counts = [1, 2, 3, 4, 5, 9, 10, 11, 20, 25, 50, 100];
  expect(counts.map((accounts) => publerBill("professional", accounts))).toEqual([5, 9, 12, 16, 20, 36, 36, 40, 72, 92, 180, 360]);
  expect(counts.map((accounts) => publerBill("business", accounts))).toEqual([10, 17, 21, 28, 35, 63, 63, 70, 126, 161, 315, 630]);
  expect(publerBill("professional", 0)).toBe(0);
});

// The "is it cheaper" answer and the "better pick" section quote these, so they are pinned here:
// a price change on either side must fail this test first.
it("says where each Publer plan costs less than Post Social", () => {
  expect([2, 3, 5, 10, 12, 13, 25].map((accounts) => monthlyBill(accounts).total)).toEqual([0, 5, 15, 40, 45, 47.5, 77.5]);
  expect(publerCheaperAt("professional")).toEqual([10, 11, 12]);
  expect(publerCheaperAt("business")).toEqual([]);
  expect(PUBLER_QUESTIONS.cheaper.a).toBe("Against Business, the Publer plan with the API, the MCP server and analytics, yes at every size: five accounts are $15 a month against $35. Against Professional, five are $15 against $20, but from 10 to 12 accounts Professional costs less.");
  expect(PUBLER_QUESTIONS.free.a).toBe("Post Social's covers two accounts with no limit on queued posts, and includes the API, the MCP server and analytics. Publer's covers 3 accounts, none on X, each holding 10 scheduled posts, and keeps 24 hours of post history.");
});
