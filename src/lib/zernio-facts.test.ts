import { expect, it } from "vitest";
import { monthlyBill } from "@/lib/pricing";
import { ZERNIO_QUESTIONS, zernioBill, zernioPrice } from "./zernio-facts";

// The totals Zernio prints on its own pricing page for 10, 20, 100 and 1,000 accounts.
it("bills Zernio's accounts the way its pricing page does", () => {
  expect([0, 1, 2, 3, 10, 20, 100, 1000].map(zernioBill)).toEqual([0, 0, 0, 6, 48, 78, 318, 1218]);
  expect([2, 5, 10, 20].map(zernioPrice)).toEqual(["$0", "$18", "$48", "$78"]);
});

// The "is it cheaper" answer says Post Social costs less for accounts, so the prices behind it
// are pinned here: a price change on either side must fail this test first.
it("says where each one is cheaper, and the bills agree", () => {
  for (const accounts of [1, 2]) expect([monthlyBill(accounts).total, zernioBill(accounts)]).toEqual([0, 0]);
  for (let accounts = 3; accounts <= 2000; accounts++) expect(monthlyBill(accounts).total).toBeLessThan(zernioBill(accounts));
  expect(ZERNIO_QUESTIONS.cheaper.a).toBe("For connected accounts, yes. Two are free on both. Five are $15 a month against $18, ten are $40 against $48 and twenty are $65 against $78. Zernio costs less for posts to X, which it bills at X's own rates, and its free automation allowance is larger.");
});
