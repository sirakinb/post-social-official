import { pageJsonLd, type Question } from "@/components/compare/parts";
import { PUBLISHER } from "@/lib/blog";
import { OUR_LIMITS } from "@/lib/buffer-facts";
import { NETWORKS, ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, PRICE_BANDS, X_PRICES, automationBill, automationPriceText, automationStartDay, monthlyBill, xPriceText } from "@/lib/pricing";
import { SITE } from "@/lib/site";

// Everything the pricing page says below its calculator, worked out from the prices the bill
// itself uses (src/lib/pricing.ts) and the limits on /docs/limits, so the page cannot drift
// from what people are charged. Rules in plain words: /docs/billing.

export const PRICING_PATH = "/pricing";

const money = (amount: number) => `$${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
const count = (n: number) => n.toLocaleString("en-US");
const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items.join(""));
const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

// Prices for automated DMs are only stated once their first charged day is set (see automationStartDay).
const automations = automationStartDay() !== null;
const { freePeople } = AUTOMATION_PRICES;

// The first paid step starts after the free accounts.
const STEPS = PRICE_BANDS.map((band, i) => ({ from: i === 0 ? FREE_ACCOUNTS + 1 : band.from, to: band.to as number, perAccount: band.perAccount as number }));
const range = (from: number, to: number) => (to === Infinity ? `${from} and up` : `${from} to ${to}`);

// The account counts the table shows.
export const ACCOUNT_COUNTS = [1, 2, 3, 5, 10, 25, 50, 100] as const;

// One row of the table: the monthly bill for this many accounts, and how it adds up
// ("2 free + 8 × $5 + 15 × $2.50"). The monthly credit pays for the free accounts at the
// first step's price, so they come off that step.
export function billRow(accounts: number) {
  const bill = monthlyBill(accounts);
  const free = Math.min(accounts, FREE_ACCOUNTS);
  const paid = bill.bands.map((band, i) => ({ units: band.units - (i === 0 ? free : 0), perAccount: band.perAccount })).filter((part) => part.units > 0);
  return {
    accounts,
    label: `${accounts} account${accounts === 1 ? "" : "s"}`,
    price: bill.total === 0 ? "Free" : ourPrice(accounts),
    sum: [`${free} free`, ...paid.map((part) => `${part.units} × ${money(part.perAccount)}`)].join(" + "),
  };
}

export const BILL_ROWS = ACCOUNT_COUNTS.map(billRow);

// How the bill is worked out, in one line.
export const STEPS_LINE = `Each price applies only to the accounts inside its step: accounts 1 to ${FREE_ACCOUNTS} are free, ${list(STEPS.map((step, i) => `${range(step.from, step.to)} are ${money(step.perAccount)}${i === 0 ? " a month each" : " each"}`))}.`;

export const FREE_ITEMS = [
  `Your first ${FREE_ACCOUNTS} accounts are free, and they stay free when you pay for more.`,
  `No limit on scheduled posts. A workspace can publish up to ${count(OUR_LIMITS.postsPerMonth)} posts a month.`,
  `Every network: ${NETWORKS}. Posting to X is the one that needs a card.`,
  `The MCP server, the REST API and the command line tool, so Claude, ChatGPT or another AI agent can do the work. Up to ${count(OUR_LIMITS.apiCallsPerDayFree)} API calls a day, your agent's included.`,
  "Analytics for the accounts you connect. X follower counts and X posts made outside Post Social need a card.",
  ...(automations ? [`Comment-to-DM automations for the first ${freePeople} people they message each month.`] : []),
];

// Example months for automated DMs: people messaged, and what that costs.
const DM_EXAMPLES = [500, 2500] as const;

export const EXTRAS = [
  ...(automations
    ? [{
        title: "Automated DMs",
        text: `Comment-to-DM automations are billed by the people they message, each counted once a calendar month however many DMs they get: ${automationPriceText()}. So ${list(DM_EXAMPLES.map((people) => `${count(people)} people in a month cost ${money(automationBill(people))}`))}. Past the free ${freePeople} you need a card, and you set a monthly limit (${money(AUTOMATION_PRICES.defaultMonthlyCap)} to start).`,
      }]
    : []),
  {
    title: "Posts to X",
    text: `Posts to X are ${xPriceText()}. They need a card, and each one is added to your monthly bill from the first post, even with one account. You set a monthly limit (${money(X_PRICES.defaultMonthlyCap)} to start). Reading posts and stats costs nothing.`,
  },
];

const limited = automations ? `X posts (${money(X_PRICES.defaultMonthlyCap)} to start) and automated DMs (${money(AUTOMATION_PRICES.defaultMonthlyCap)} to start) each have` : `X posts have`;

export const PRICING_QUESTIONS: Question[] = [
  {
    q: "Is there a free plan?",
    a: `Yes, and it is a plan, not a trial: it has no end date and needs no card. It covers ${FREE_ACCOUNTS} connected accounts with no limit on scheduled posts. The MCP server, the API and analytics are included.`,
  },
  {
    q: "What happens when I add a third account?",
    a: `You add a card, and three accounts cost ${ourPrice(FREE_ACCOUNTS + 1)} a month, because your first ${FREE_ACCOUNTS} stay free. Each account after that adds ${money(STEPS[0].perAccount)} a month up to ${STEPS[0].to} accounts, then ${money(STEPS[1].perAccount)} from account ${STEPS[1].from}. Disconnect an account and your next charge goes down.`,
  },
  {
    q: "Do I pay for scheduled posts?",
    a: `No. The bill follows the accounts you connect, not how much you post, and there is no limit on scheduled posts. Only posts to X are charged for, and a workspace can publish up to ${count(OUR_LIMITS.postsPerMonth)} posts a month.`,
  },
  {
    q: "Why do X posts cost money?",
    a: `X charges for each post made through it, and more when the post has a link. So Post Social bills X posts by use: ${xPriceText()}. Reading posts and stats costs nothing.`,
  },
  ...(automations
    ? [{
        q: "How are automated DMs billed?",
        a: `By the people an automation messages, each counted once a calendar month however many DMs they get. ${sentence(automationPriceText())} So ${count(DM_EXAMPLES[0])} people in a month cost ${money(automationBill(DM_EXAMPLES[0]))}.`,
      }]
    : []),
  {
    q: "Can I set a spending limit?",
    a: `Yes, on what is billed by use. ${limited} a monthly limit that you change on the Billing page or by asking your AI agent. At the limit${automations ? ", automations stop messaging new people and" : ""} new X posts fail with a note saying so, until next month or until you raise it.`,
  },
  {
    q: "How do I cancel?",
    a: `On the Billing page, Cancel paid plan opens the payment page where you cancel, any time. You keep the rest of the month you paid for, then the workspace goes back to Free. Nothing is deleted, but posting pauses until you are down to ${FREE_ACCOUNTS} connected accounts or add a card again.`,
  },
  {
    q: "Are annual plans offered?",
    a: "No. Billing is monthly only, so there is no yearly plan to commit to. You can cancel any time.",
  },
];

// Short enough for a search result (under 160 characters).
export const PRICING_DESCRIPTION = `Start free with ${FREE_ACCOUNTS} connected accounts and no limit on scheduled posts. Then pay per account: ${list(STEPS.map((step, i) => `${money(step.perAccount)}${i === 0 ? " a month" : ` from account ${step.from}`}`))}.`;

// Structured data for search engines and AI answers: where the page sits, its questions, and
// the app with one offer for the free accounts and one per price step. No ratings or reviews.
export function pricingJsonLd() {
  const url = `${SITE}${PRICING_PATH}`;
  const page = pageJsonLd({ path: PRICING_PATH, name: "Pricing", crumbs: [{ name: "Post Social", path: "" }], questions: PRICING_QUESTIONS });
  const quantity = (from: number, to: number) => ({ "@type": "QuantitativeValue", minValue: from, ...(to === Infinity ? {} : { maxValue: to }), unitText: "connected accounts" });
  const app = {
    "@type": "SoftwareApplication",
    "@id": `${SITE}/#app`,
    name: "Post Social",
    url: SITE,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    publisher: { "@id": PUBLISHER["@id"] },
    offers: [
      { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD", url, description: `${FREE_ACCOUNTS} connected accounts with no limit on scheduled posts. No card needed.`, eligibleQuantity: quantity(1, FREE_ACCOUNTS) },
      ...STEPS.map((step) => ({
        "@type": "Offer",
        name: `Accounts ${range(step.from, step.to)}`,
        price: step.perAccount.toFixed(2),
        priceCurrency: "USD",
        url,
        description: `${money(step.perAccount)} a month per connected account, for accounts ${range(step.from, step.to)}.`,
        priceSpecification: { "@type": "UnitPriceSpecification", price: step.perAccount.toFixed(2), priceCurrency: "USD", unitText: "connected account", billingDuration: "P1M" },
        eligibleQuantity: quantity(step.from, step.to),
      })),
    ],
  };
  return { ...page, "@graph": [...page["@graph"], app] };
}
