// Post Social's prices, in one place: the landing page's calculator, the docs and the
// billing code all read these. Accounts are billed on a sliding scale: each band's rate
// applies only to the accounts inside it (graduated, not one rate for all). A month is
// 30 account-days per account, and the monthly credit covers the first 2 accounts.

export const PRICE_BANDS = [
  { from: 1, to: 10, perAccount: 5 },
  { from: 11, to: 100, perAccount: 2.5 },
  { from: 101, to: Infinity, perAccount: 1 },
] as const;

export const FREE_ACCOUNTS = 2;
export const MONTHLY_CREDIT = FREE_ACCOUNTS * PRICE_BANDS[0].perAccount; // $10

// X posts: what X charges us to post ($0.015, or $0.20 with a link) plus reading the post's
// stats on its schedule (6 reads at $0.005, see nextFetchAt "lean"), with a little over, so
// no X post costs Post Social more than it brings in. No free monthly X allowance: posting to
// X needs a card (comped plans aren't charged).
export const X_PRICES = { post: 0.05, postWithLink: 0.25, defaultMonthlyCap: 10, freeMonthly: 0 } as const;

// What an X post costs Post Social, as the lines above describe it: X's charge to post, plus
// the stats reads. An estimate for the owner's billing overview (the real figure is the X
// console's); nothing is billed from it.
export const X_COSTS = { post: 0.015, postWithLink: 0.2, statsRead: 0.005, statsReads: 6 } as const;

// Importing an X account's own posts, made outside Post Social, for Analytics (PEN-36). X
// charges statsRead for every post a read returns, and nothing is billed on for these, so
// each account may use monthlyReads post reads a calendar month (UTC): $2.00 at most. A
// post is read when it is first seen, then 1, 7 and 30 days after it went out (4 reads,
// $0.02), so the limit covers about 100 posts a month. Past it, reads wait for the next month.
export const X_IMPORT = { monthlyReads: 400, refreshDays: [1, 7, 30] } as const;

// What `posts` X posts, `linkPosts` of them with a link, cost us, in dollars.
export function xCost(posts: number, linkPosts: number) {
  const plain = Math.max(0, posts - linkPosts);
  const reads = X_COSTS.statsRead * X_COSTS.statsReads;
  return Math.round((plain * (X_COSTS.post + reads) + linkPosts * (X_COSTS.postWithLink + reads)) * 1000) / 1000;
}

const centsText = (dollars: number) => `${Math.round(dollars * 100)} cents`;

// "5 cents each, 25 cents with a link", for docs and the notes AI agents read.
export const xPriceText = () => `${centsText(X_PRICES.post)} each, ${centsText(X_PRICES.postWithLink)} with a link`;

// Automated DMs (comment-to-DM): billed by the people an automation DMs in a calendar month
// (UTC). A person counts once a month, however many DMs they get. The first 100 are free, the
// next 900 are 2 cents each, and everyone after that is half a cent. startsOn is the first day
// (UTC, YYYY-MM-DD) people are charged for: 2026-12-04, for every workspace (the owner was the
// only one using automations then, so there was nobody to give notice to). With null nothing
// would be charged or capped. AUTOMATION_CHARGES_FROM, a setting on the API and the worker,
// overrides it for one environment.
export const AUTOMATION_PRICES = { freePeople: 100, bandPeople: 1000, perPerson: 0.02, perPersonAfter: 0.005, defaultMonthlyCap: 10, startsOn: "2026-12-04" as string | null } as const;

// The two rates in tenths of a cent, so half a cent stays a whole number (the database
// function reserve_automation_person counts in the same unit).
export const AUTOMATION_TENTHS = { perPerson: Math.round(AUTOMATION_PRICES.perPerson * 1000), perPersonAfter: Math.round(AUTOMATION_PRICES.perPersonAfter * 1000) } as const;

// What a month costs for `people` charged-for people, in whole cents (a half cent is left for
// the next bill, or dropped when the month ends on an odd count).
export function automationCents(people: number) {
  const n = Math.max(0, Math.floor(Number.isFinite(people) ? people : 0));
  const { freePeople, bandPeople } = AUTOMATION_PRICES;
  const tenths = Math.max(0, Math.min(n, bandPeople) - freePeople) * AUTOMATION_TENTHS.perPerson + Math.max(0, n - bandPeople) * AUTOMATION_TENTHS.perPersonAfter;
  return Math.floor(tenths / 10);
}

// The same in dollars, for pages and API answers.
export const automationBill = (people: number) => automationCents(people) / 100;

// The first moment people are charged for, or null while charging hasn't been switched on.
// `override` is the AUTOMATION_CHARGES_FROM setting; anything that isn't a date is ignored.
export function automationChargesFrom(override?: string | null): Date | null {
  for (const value of [override, AUTOMATION_PRICES.startsOn]) {
    const day = typeof value === "string" ? value.trim() : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const date = new Date(`${day}T00:00:00Z`);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return null;
}

export const automationCharging = (override?: string | null, now = new Date()) => {
  const from = automationChargesFrom(override);
  return from !== null && now.getTime() >= from.getTime();
};

// "the first 100 people a month are free, then 2 cents a person up to 1,000 and half a cent
// after that", for docs and the notes AI agents read.
export const automationPriceText = () => {
  const each = (dollars: number) => (Math.round(dollars * 1000) === 5 ? "half a cent" : centsText(dollars));
  return `the first ${AUTOMATION_PRICES.freePeople} people a month are free, then ${each(AUTOMATION_PRICES.perPerson)} a person up to ${AUTOMATION_PRICES.bandPeople.toLocaleString("en-US")} and ${each(AUTOMATION_PRICES.perPersonAfter)} after that`;
};

const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

// The first charged day in words ("January 5, 2027"), or null while no date is set. Prices for
// automated DMs are only stated publicly (docs, Terms, pricing page, notes for AI agents) once
// there is one: setting startsOn is what announces them.
export const automationStartDay = (startsOn: string | null = AUTOMATION_PRICES.startsOn) => (startsOn ? longDay(startsOn) : null);

// One sentence on automated DM prices for docs and the notes AI agents read; null until then.
export function automationNote(startsOn: string | null = AUTOMATION_PRICES.startsOn) {
  if (!startsOn) return null;
  return `Automated DMs (comment-to-DM automations) are charged from ${longDay(startsOn)} by the people they message, each counted once a month: ${automationPriceText()}, under a monthly limit the person sets (past the free people a card is needed).`;
}

export type BandCharge = { from: number; to: number; perAccount: number; units: number; amount: number };

const cents = (dollars: number) => Math.round(dollars * 100) / 100;

// The bill for `units` accounts held all month (fractions allowed: 15 days = 0.5).
export function monthlyBill(units: number) {
  const held = Math.max(0, Number.isFinite(units) ? units : 0);
  const bands: BandCharge[] = PRICE_BANDS.map((band) => {
    const inBand = Math.max(0, Math.min(held, band.to) - (band.from - 1));
    return { from: band.from, to: band.to, perAccount: band.perAccount, units: inBand, amount: cents(inBand * band.perAccount) };
  });
  const gross = cents(bands.reduce((sum, band) => sum + band.amount, 0));
  const credit = Math.min(gross, MONTHLY_CREDIT);
  return { units: held, bands, gross, credit, total: cents(gross - credit) };
}

// account-days ÷ 30 = billable units, the way invoices count partial months.
export const unitsFromAccountDays = (accountDays: number) => accountDays / 30;
