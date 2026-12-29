// What ManyChat charges, in one place, for /guides/manychat-pricing and /alternatives/manychat.
// ManyChat's own site turns automated readers away, so on December 29, 2026 every figure below
// was read from the copy of manychat.com/pricing that the Internet Archive saved on
// December 17, 2026 (the US page, in USD, before tax).
export const MANYCHAT_CHECKED = "December 29, 2026";
export const MANYCHAT_ARCHIVED = "December 17, 2026";

export const MANYCHAT_SOURCES = {
  pricing: "manychat.com/pricing", // plans, contacts, extra contacts, seats, the trial, refunds
  archive: "web.archive.org/web/20261217092231/https://manychat.com/pricing", // the copy that was read
} as const;

// Each plan: its price billed monthly, the same per month when billed yearly, the discount
// ManyChat prints for paying yearly (percent), the yearly total, the active contacts included,
// and what one contact past them costs on each billing period.
// `channels` is how many can be connected (Infinity: all of them).
export const MANYCHAT_PLANS = [
  { name: "Free", price: 0, yearly: 0, yearlyOff: 0, yearTotal: 0, contacts: 25, extra: null, extraYearly: null, channels: 2, users: 1, seats: 1 },
  { name: "Essential", price: 17, yearly: 14, yearlyOff: 18, yearTotal: 168, contacts: 250, extra: 0.1, extraYearly: 0.082, channels: 2, users: 2, seats: 1 },
  { name: "Pro", price: 39, yearly: 29, yearlyOff: 25, yearTotal: 348, contacts: 2500, extra: 0.05, extraYearly: 0.038, channels: 3, users: 3, seats: 2 },
  { name: "Business", price: 99, yearly: 69, yearlyOff: 30, yearTotal: 828, contacts: 7500, extra: 0.025, extraYearly: 0.018, channels: Infinity, users: 5, seats: 3 },
  { name: "Advanced", price: 199, yearly: 139, yearlyOff: 30, yearTotal: 1668, contacts: 25000, extra: 0.004, extraYearly: 0.0028, channels: Infinity, users: 10, seats: 5 },
] as const;

export type ManychatPlan = (typeof MANYCHAT_PLANS)[number];
export type ManychatPaidPlan = Exclude<ManychatPlan, { name: "Free" }>;
export const MANYCHAT_PAID = MANYCHAT_PLANS.filter((plan): plan is ManychatPaidPlan => plan.price > 0);

// The free plan's other limits, the trial and the refund window.
export const MANYCHAT_FREE = { liveAutomations: 4 } as const;
export const MANYCHAT_TRIAL = { days: 14, plans: ["Essential", "Pro"] } as const;
export const MANYCHAT_REFUND_DAYS = 30;

// One more inbox seat, on the plans that sell them. The page does not say per month or per year.
export const MANYCHAT_SEAT = { price: 25, plans: ["Pro", "Business", "Advanced"] } as const;

const plan = (name: ManychatPlan["name"]) => MANYCHAT_PLANS.find((entry) => entry.name === name)!;

/** A month on a plan billed monthly with this many active contacts, in dollars. */
export function manychatBill(name: ManychatPlan["name"], contacts: number) {
  const { price, contacts: included, extra } = plan(name);
  const over = Math.max(0, contacts - included);
  return Math.round((price + over * (extra ?? 0)) * 100) / 100;
}
