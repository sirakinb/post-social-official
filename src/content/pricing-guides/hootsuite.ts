import type { PricingContent } from "@/components/compare/pricing-article";
import { OUR_NETWORKS, OURS } from "@/content/alternatives/shared";
import { HOOTSUITE_CHECKED, HOOTSUITE_CREDITS, HOOTSUITE_NONPROFIT_OFF, HOOTSUITE_PLANS, HOOTSUITE_SOURCES, HOOTSUITE_TRIAL, hootsuiteBill, hootsuiteCheaperFrom, hootsuitePlanFor } from "@/lib/hootsuite-facts";
import { ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, PRICE_BANDS, xPriceText } from "@/lib/pricing";

// /guides/hootsuite-pricing. Hootsuite's figures live in src/lib/hootsuite-facts.ts, the same
// ones the alternatives lists use; Post Social's are worked out from its own price list.
const { plans: PLANS, terms: TERMS, nonprofit: NONPROFIT } = HOOTSUITE_SOURCES;
const BILLING = "www.postsocial.xyz/docs/billing";

const [ESSENTIALS, STANDARD, PROFESSIONAL, ADVANCED] = HOOTSUITE_PLANS;
const PER_USER = HOOTSUITE_PLANS.filter(({ perUser }) => perUser);
// "A, B and C", the way the rest of the site writes a list.
const AND = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
// A price with cents when it has them: $2.50.
const money = (n: number) => (Number.isInteger(n) ? usd(n) : `$${n.toFixed(2)}`);
const covers = (accounts: number) => (Number.isFinite(accounts) ? String(accounts) : "Unlimited");

// A small team, each person with a login: this many users on Standard.
export const EXAMPLE_USERS = 3;
// The account counts priced on both tools, each on the smallest Hootsuite plan that covers it.
export const EXAMPLE_ACCOUNTS = [5, 10, 25, 50, 100];
// From this many accounts, one Hootsuite user on a plan billed yearly costs less than Post Social.
export const CHEAPER_FROM = hootsuiteCheaperFrom("yearly")!;

export const hootsuitePricing: PricingContent = {
  slug: "hootsuite-pricing",
  rival: "hootsuite",
  tool: "Hootsuite",
  title: "Hootsuite pricing: every plan, per-user costs and the trial",
  description: "What each Hootsuite plan costs billed monthly and yearly, how per-user seats add up, what the 14-day trial covers, and the same accounts priced on Post Social.",
  intro: "Hootsuite lists four plans with prices, three of them charged per user, and each costs less a month when you pay for a year. Here is every price, what the trial covers, what comes on top and the same accounts on Post Social.",
  howChecked: {
    text: `every figure was read from Hootsuite's own pages on ${HOOTSUITE_CHECKED}. Prices are in USD before tax.`,
    source: PLANS,
  },
  plans: {
    text: { text: `${ESSENTIALS.name} is one price for one user. ${AND.format(PER_USER.map(({ name }) => name))} are charged per user, so the prices below are for each person.`, source: PLANS },
    table: {
      caption: "Hootsuite plans: the price billed monthly, the price billed yearly, and the social accounts and users each covers",
      columns: ["Plan", "Billed monthly", "Billed yearly", "Social accounts", "Users"],
      rows: [
        ...HOOTSUITE_PLANS.map(({ name, price, yearly, yearTotal, accounts, perUser }) => [name, usd(price), `${usd(yearly)} a month (${usd(yearTotal)} a year)`, covers(accounts), perUser ? "1 or more" : "1"]),
        ["Enterprise", "On request", "On request", "Unlimited", "On request"],
      ],
    },
    note: { text: `The inbox starts on ${STANDARD.name}, custom reports and automated replies on ${PROFESSIONAL.name}, and post approvals on ${ADVANCED.name}.`, source: PLANS },
  },
  free: {
    heading: "What the free trial covers",
    facts: [
      { text: `A free plan is not listed. Each of the four plans above has a ${HOOTSUITE_TRIAL.days}-day free trial, and Enterprise starts with a demo.`, source: PLANS },
      { text: `During a trial an organization can publish ${HOOTSUITE_TRIAL.postsPerDay.join(" to ")} posts a day, depending on the plan, and bulk scheduling is switched off.`, source: PLANS },
      { text: "Hootsuite may ask for a card to start one. It charges on the first day after the trial unless you cancel before then.", source: TERMS },
    ],
  },
  fees: [
    { text: `Each teammate is another seat. An example: ${EXAMPLE_USERS} people on ${STANDARD.name} are ${usd(hootsuiteBill("Standard", EXAMPLE_USERS))} a month, or ${usd(hootsuiteBill("Standard", EXAMPLE_USERS, "yearly"))} a month billed yearly. ${ESSENTIALS.name} cannot add a second user.`, source: PLANS },
    { text: `Paying month by month costs more: ${AND.format(HOOTSUITE_PLANS.map(({ name, price, yearly }) => `${usd(price - yearly)} a month more on ${name}`))}.`, source: PLANS },
    { text: "If you cancel or downgrade, you still pay for the rest of your plan term and get no refund, so a yearly plan is a year's commitment.", source: TERMS },
    { text: `Every listed plan includes ${HOOTSUITE_CREDITS} credits a month for Wisdom, its built-in assistant. The price of more credits is not listed.`, source: PLANS },
    { text: "Employee advocacy, compliance checks, advanced listening and the Salesforce link come with Enterprise only. Their prices are not listed.", source: PLANS },
    { text: `One thing takes money off: registered charities can apply for up to ${HOOTSUITE_NONPROFIT_OFF}% off plans billed yearly, which makes ${ESSENTIALS.name} ${usd(ESSENTIALS.nonprofit)} a month.`, source: NONPROFIT },
  ],
  ours: {
    heading: "The same accounts on Post Social",
    text: { text: `Post Social has no plans and no price per user. You pay for each connected account: ${FREE_ACCOUNTS} are free, the third to the tenth are ${usd(PRICE_BANDS[0].perAccount)} a month each, the ${PRICE_BANDS[1].from}th to the ${PRICE_BANDS[1].to}th are ${money(PRICE_BANDS[1].perAccount)} and the rest ${usd(PRICE_BANDS[2].perAccount)}.`, source: OURS },
    table: {
      caption: "Hootsuite with one user and Post Social for the same number of social accounts",
      columns: ["Social accounts", "Hootsuite, billed monthly", "Hootsuite, billed yearly", "Post Social"],
      rows: EXAMPLE_ACCOUNTS.map((accounts) => {
        const { name } = hootsuitePlanFor(accounts);
        return [`${accounts} (${name})`, usd(hootsuiteBill(name)), usd(hootsuiteBill(name, 1, "yearly")), ourPrice(accounts)];
      }),
    },
    note: { text: `Every price is for one month, and Hootsuite's is for one user. From ${CHEAPER_FROM} accounts, ${PROFESSIONAL.name} billed yearly costs less than Post Social.`, source: OURS },
    facts: [
      { text: `Posts to X are billed by use on top: ${xPriceText()}. Automations that DM people who comment are free for the first ${AUTOMATION_PRICES.freePeople} people a month.`, source: BILLING },
      { text: `The ${FREE_ACCOUNTS} free accounts have no end date. They come with analytics and no limit on scheduled posts.`, source: OURS },
      { text: `Claude, ChatGPT or another AI agent can publish and schedule to ${OUR_NETWORKS}, answer comments and DMs and read your results. [What your agent can do](/docs/tools).` },
      { text: "Hootsuite has MCP connectors for ChatGPT, Claude, Gemini and Copilot too, on every plan.", source: PLANS },
    ],
  },
  better: [
    { text: `Several people work on the same accounts. Hootsuite has user permissions from ${STANDARD.name}, and approvals, internal comments and messages assigned to teammates on ${ADVANCED.name}. Post Social has no approval steps.`, source: PLANS },
    { text: `One person runs a long list of accounts. ${PROFESSIONAL.name} covers unlimited accounts for ${usd(PROFESSIONAL.yearly)} a month billed yearly, which is less than Post Social from ${CHEAPER_FROM} accounts.`, source: PLANS },
    { text: `You need social listening, competitor benchmarks or ads. Listening starts on ${STANDARD.name}, and every plan boosts posts and reports on paid ads. Post Social does none of these.`, source: PLANS },
  ],
  questions: [
    { q: "Is Hootsuite free?", a: `Its plans page lists no free plan. Each of the four priced plans has a ${HOOTSUITE_TRIAL.days}-day free trial, and Hootsuite charges on the first day after it unless you cancel.` },
    { q: "How much does Hootsuite cost a month?", a: `Billed monthly, ${ESSENTIALS.name} is ${usd(ESSENTIALS.price)}, and ${AND.format(PER_USER.map(({ name, price }) => `${name} is ${usd(price)}`))} per user. Billed yearly they work out to ${AND.format(HOOTSUITE_PLANS.map(({ yearly }) => usd(yearly)))} a month, before tax. Enterprise is priced on request.` },
    { q: "What is the cheapest Hootsuite plan?", a: `${ESSENTIALS.name}: ${usd(ESSENTIALS.yearly)} a month billed yearly (${usd(ESSENTIALS.yearTotal)} for the year) or ${usd(ESSENTIALS.price)} billed monthly, for one user and ${ESSENTIALS.accounts} social accounts. It has no inbox, which starts on ${STANDARD.name}.` },
    { q: "Does Hootsuite charge per user?", a: `${AND.format(PER_USER.map(({ name }) => name))} do: every user is a seat at the plan's price. ${ESSENTIALS.name} includes one user, so a second person means moving to ${STANDARD.name} with two seats, ${usd(hootsuiteBill("Standard", 2, "yearly"))} a month billed yearly.` },
    { q: "Does Hootsuite have a nonprofit discount?", a: `Yes. Registered charities can apply for up to ${HOOTSUITE_NONPROFIT_OFF}% off plans billed yearly: ${usd(ESSENTIALS.nonprofit)} a month on ${ESSENTIALS.name}, and ${AND.format(PER_USER.map(({ nonprofit }) => usd(nonprofit)))} per user on ${AND.format(PER_USER.map(({ name }) => name))}.` },
  ],
};
