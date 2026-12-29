import type { PricingContent } from "@/components/compare/pricing-article";
import { forPeople } from "@/content/alternatives/manychat";
import { OUR_NETWORKS, OURS } from "@/content/alternatives/shared";
import { MANYCHAT_ARCHIVED, MANYCHAT_CHECKED, MANYCHAT_FREE, MANYCHAT_PAID, MANYCHAT_PLANS, MANYCHAT_REFUND_DAYS, MANYCHAT_SEAT, MANYCHAT_SOURCES, MANYCHAT_TRIAL, manychatBill, type ManychatPaidPlan } from "@/lib/manychat-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, PRICE_BANDS, automationBill, automationPriceText, monthlyBill } from "@/lib/pricing";

// /guides/manychat-pricing. ManyChat's figures live in src/lib/manychat-facts.ts, the same ones
// /alternatives/manychat uses; Post Social's are worked out from its own price list.
const { pricing: PRICING, archive: ARCHIVE } = MANYCHAT_SOURCES;
const BILLING = "www.postsocial.xyz/docs/billing";
const AUTOMATIONS = "www.postsocial.xyz/docs/automations";

const [FREE, ESSENTIAL, PRO, BUSINESS, ADVANCED] = MANYCHAT_PLANS;
// "A, B and C", the way the rest of the site writes a list.
const AND = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });
const count = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) => `$${Number.isInteger(n) ? count(n) : n.toFixed(2)}`;
// A price per contact, with as many decimals as ManyChat prints: $0.10, $0.025, $0.0028.
const rate = (n: number) => `$${n.toFixed(Math.max(2, (String(n).split(".")[1] ?? "").length))}`;
const each = (value: (plan: ManychatPaidPlan) => string) => AND.format(MANYCHAT_PAID.map((plan) => `${value(plan)} on ${plan.name}`));

// One post that does well: this many people in a month, on Essential.
export const EXAMPLE_PEOPLE = 1000;
// Pro's channels and contacts on Post Social: the accounts past the free ones, plus the people.
export const proOnPostSocial = () => monthlyBill(PRO.channels).total + automationBill(PRO.contacts);

export const manychatPricing: PricingContent = {
  slug: "manychat-pricing",
  rival: "manychat",
  tool: "ManyChat",
  title: "ManyChat pricing: every plan, the free plan and extra fees",
  description: "What each ManyChat plan costs billed monthly and yearly, what the free plan and 14-day trial cover, what extra contacts cost, and the same people on Post Social.",
  intro: "ManyChat charges by active contacts, the people you exchange messages with in a month. Here is each plan's price, what the free plan leaves out, the fees on top and the same people on Post Social.",
  howChecked: {
    text: `ManyChat's site turns automated readers away, so on ${MANYCHAT_CHECKED} its figures were read from the copy of its pricing page the Internet Archive saved on ${MANYCHAT_ARCHIVED}. Prices are in USD before tax and depend on your billing country.`,
    source: ARCHIVE,
  },
  plans: {
    text: { text: "A person counts as one active contact for the month, however many messages you exchange, through an automation, a broadcast or the inbox.", source: PRICING },
    table: {
      caption: "ManyChat plans: the price billed monthly, the price billed yearly and the active contacts included",
      columns: ["Plan", "Billed monthly", "Billed yearly", "Active contacts a month"],
      rows: MANYCHAT_PLANS.map(({ name, price, yearly, yearTotal, contacts }) => [name, usd(price), price ? `${usd(yearly)} a month (${usd(yearTotal)} a year)` : usd(0), count(contacts)]),
    },
    note: { text: `Free and Essential connect ${FREE.channels} channels from Instagram, TikTok, Messenger and Telegram. Pro connects ${PRO.channels} and adds WhatsApp, SMS and email. Business and Advanced connect every channel.`, source: PRICING },
  },
  free: {
    heading: "What the free plan and the trial cover",
    facts: [
      { text: `The free plan covers ${FREE.contacts} active contacts a month on ${FREE.channels} channels, with up to ${MANYCHAT_FREE.liveAutomations} live automations and ${FREE.users} user. No card is needed, and extra contacts are not sold on it.`, source: PRICING },
      { text: "It includes keyword triggers, a DM for a comment and story replies. Collecting emails, the follower check, conditions and A/B tests need a paid plan, and the first message to each person carries a \"Powered by Manychat\" line.", source: PRICING },
      { text: `${AND.format([...MANYCHAT_TRIAL.plans])} can be tried free for ${MANYCHAT_TRIAL.days} days. A trial for Business or Advanced is not listed.`, source: PRICING },
    ],
  },
  fees: [
    { text: `A contact past the allowance costs ${each(({ extra }) => rate(extra))} when the plan is billed monthly. Billed yearly, the rates are ${AND.format(MANYCHAT_PAID.map(({ extraYearly }) => rate(extraYearly)))}.`, source: PRICING },
    { text: "Automations keep running past the allowance, and extra contacts are billed monthly, on yearly plans too. You can cap how many you pay for. An upgrade in the same billing cycle drops the overage so far.", source: PRICING },
    { text: `An example: one post brings ${count(EXAMPLE_PEOPLE)} people in a month on ${ESSENTIAL.name}. That is ${usd(ESSENTIAL.price)} plus ${count(EXAMPLE_PEOPLE - ESSENTIAL.contacts)} extra contacts at ${rate(ESSENTIAL.extra)}, or ${usd(manychatBill("Essential", EXAMPLE_PEOPLE))}. Moving to ${PRO.name} that month costs ${usd(PRO.price)} instead.`, source: PRICING },
    { text: `One more inbox seat is ${usd(MANYCHAT_SEAT.price)} on ${AND.format([...MANYCHAT_SEAT.plans])}. Whether that is per month is not listed, nor are prices for WhatsApp and SMS messages.`, source: PRICING },
  ],
  ours: {
    heading: "The same number of people on Post Social",
    text: { text: `Post Social has no plans. An automation is billed by the people it sends a DM to in a calendar month: ${automationPriceText()}.`, source: BILLING },
    table: {
      caption: "ManyChat and Post Social for the same number of people a month",
      columns: ["People a month", "ManyChat, billed monthly", "ManyChat, billed yearly", "Post Social"],
      rows: MANYCHAT_PLANS.map(({ name, price, yearly, contacts }) => [`${count(contacts)} (${name})`, usd(price), usd(yearly), forPeople(contacts)]),
    },
    note: { text: `Every price is for one month. Post Social's column covers ${FREE_ACCOUNTS} connected accounts, which are free. Each account from the third to the tenth adds ${usd(PRICE_BANDS[0].perAccount)} a month, so ${PRO.name}'s ${PRO.channels} channels and ${count(PRO.contacts)} people come to ${usd(proOnPostSocial())} against ${usd(PRO.yearly)} on ManyChat billed yearly.`, source: OURS },
    facts: [
      { text: `The ${count(EXAMPLE_PEOPLE)} people in the example above cost ${forPeople(EXAMPLE_PEOPLE)}. Only people an automation sends a DM to are counted, not replies you type yourself in the inbox. You set a monthly limit, ${usd(AUTOMATION_PRICES.defaultMonthlyCap)} to start.`, source: BILLING },
      { text: `The follow check and the email question are part of the free ${AUTOMATION_PRICES.freePeople} people.`, source: AUTOMATIONS },
      { text: `It is also a scheduler. Claude, ChatGPT or another AI agent can publish the post to ${OUR_NETWORKS}, set up the automation under it and report who replied. [How automations work](/docs/automations).` },
    ],
  },
  better: [
    { text: "You talk to people on WhatsApp, SMS, Telegram, TikTok or by email. Post Social's automations run on Instagram and Facebook Pages, and on Threads they reply under the comment.", source: PRICING },
    { text: `Your conversations branch, or a team shares the inbox. ManyChat has conditions and A/B tests from ${ESSENTIAL.name}, Manychat AI replies from ${PRO.name} and assigned conversations on ${BUSINESS.name}. A Post Social automation follows a fixed set of steps.`, source: PRICING },
    { text: `You message close to a plan's full allowance every month and pay yearly. At ${count(ADVANCED.contacts)} people, ${ADVANCED.name} works out to ${usd(ADVANCED.yearly)} a month against ${forPeople(ADVANCED.contacts)}, with ${ADVANCED.users} users and every channel.`, source: PRICING },
  ],
  questions: [
    { q: "Is ManyChat free?", a: `Yes. The free plan needs no card and covers ${FREE.contacts} active contacts a month, ${FREE.channels} channels and up to ${MANYCHAT_FREE.liveAutomations} live automations. Collecting emails and the follower check need a paid plan.` },
    { q: "How much does ManyChat cost a month?", a: `Billed monthly, ${AND.format(MANYCHAT_PAID.map(({ name, price }) => `${name} is ${usd(price)}`))}. Billed yearly they work out to ${AND.format(MANYCHAT_PAID.map(({ yearly }) => usd(yearly)))} a month, before tax.` },
    { q: "What happens when I go over my active contacts on ManyChat?", a: `On a paid plan automations keep running and each extra contact is charged, from ${rate(ESSENTIAL.extra)} on ${ESSENTIAL.name} down to ${rate(ADVANCED.extra)} on ${ADVANCED.name}. You can cap how many you pay for, or allow none.` },
    { q: "Does ManyChat have a free trial?", a: `${AND.format([...MANYCHAT_TRIAL.plans])} can be tried free for ${MANYCHAT_TRIAL.days} days, and a plan cancelled within ${MANYCHAT_REFUND_DAYS} days of buying it can be refunded through its support team.` },
    { q: "Is ManyChat's yearly billing worth it?", a: `It takes ${ESSENTIAL.yearlyOff}% off ${ESSENTIAL.name}, ${PRO.yearlyOff}% off ${PRO.name} and ${BUSINESS.yearlyOff}% off ${BUSINESS.name} and ${ADVANCED.name}. You pay for the year up front, extra contacts are still billed monthly, and you cannot downgrade or move to monthly billing until the year ends.` },
  ],
};
