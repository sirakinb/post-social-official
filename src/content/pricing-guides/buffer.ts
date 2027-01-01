import type { PricingContent } from "@/components/compare/pricing-article";
import { OURS } from "@/content/alternatives/shared";
import { BUFFER_API_LIMITS, BUFFER_ESSENTIALS, BUFFER_FAIR_USE_POSTS, BUFFER_FREE, BUFFER_NONPROFIT_OFF, BUFFER_PRICES_CHECKED, BUFFER_SOURCES, BUFFER_TEAM, BUFFER_TRIAL_DAYS, BUFFER_YEARLY, OUR_LIMITS, bufferBill, bufferCheaperFrom, bufferTeamBill, bufferTeamYearly, bufferYearly } from "@/lib/buffer-facts";
import { ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, PRICE_BANDS, xPriceText } from "@/lib/pricing";

// /guides/buffer-pricing. Buffer's figures live in src/lib/buffer-facts.ts, the same ones
// /compare/buffer and /alternatives/buffer use; Post Social's are worked out from its own
// price list.
const { pricing: PRICING, rates: RATES, mcp: MCP } = BUFFER_SOURCES;
const BILLING = "www.postsocial.xyz/docs/billing";
const LIMITS = "www.postsocial.xyz/docs/limits";

const count = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) => `$${Number.isInteger(n) ? count(n) : n.toFixed(2)}`;
// "$6, $4, $3 and $1": a plan's rate in each range of channels.
const AND = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });
const rates = (bands: readonly { perChannel: number }[]) => AND.format(bands.map(({ perChannel }) => usd(perChannel)));

// The channel counts Buffer prints a total for, on both plans and both billing periods.
export const PLAN_CHANNELS = [1, 3, 5, 10, 25, 50];
// The account counts priced on both tools. Buffer prints a yearly price for each of them.
export const EXAMPLE_ACCOUNTS = [3, 5, 10, 25, 50];
// A mixed range: this many channels on Essentials are ten at the first rate and the rest at the second.
export const MIXED = 12;
// The first channel past the Free plan: all of them are billed from here.
export const FIRST_PAID = BUFFER_FREE.channels + 1;
// From this many accounts, Essentials billed monthly costs less than Post Social.
export const CHEAPER_FROM = bufferCheaperFrom()!;
// What Team costs over Essentials a month, from ten channels to fifty.
export const TEAM_EXTRA = bufferTeamBill(10) - bufferBill(10);
// A long list of accounts, past the point where Buffer costs less.
export const LONG_LIST = 100;

// A month on Essentials for this many channels. Up to three can stay on the Free plan, and the cell says so.
const onBuffer = (channels: number) => (channels <= BUFFER_FREE.channels ? `${usd(0)} on Free, ${usd(bufferBill(channels))} on Essentials` : usd(bufferBill(channels)));

export const bufferPricing: PricingContent = {
  slug: "buffer-pricing",
  rival: "buffer",
  tool: "Buffer",
  title: "Buffer pricing: per-channel rates, Free and Team plans",
  description: "What Buffer costs per channel on Essentials and Team, billed monthly and yearly, where the Free plan stops, and the same accounts priced on Post Social.",
  intro: "Buffer charges by the channel, its word for a connected social account, and the rate for each one drops as you add more. There is a Free plan for three channels and two paid plans.",
  howChecked: {
    text: `every figure was read from Buffer's own pages on ${BUFFER_PRICES_CHECKED}. Prices are in USD before tax.`,
    source: PRICING,
  },
  plans: {
    text: { text: `Essentials is ${rates(BUFFER_ESSENTIALS)} a channel a month for channels 1 to 10, 11 to 25, 26 to 50 and past 50. Team is ${rates(BUFFER_TEAM)}. Each rate covers only the channels in its range, so ${MIXED} channels on Essentials are ${usd(bufferBill(MIXED))}.`, source: RATES },
    table: {
      caption: "Buffer's monthly total by number of channels: Essentials and Team, each billed monthly and billed yearly",
      columns: ["Channels", "Essentials, billed monthly", "Essentials, billed yearly", "Team, billed monthly", "Team, billed yearly"],
      rows: PLAN_CHANNELS.map((channels) => [String(channels), usd(bufferBill(channels)), usd(bufferYearly(channels)), usd(bufferTeamBill(channels)), usd(bufferTeamYearly(channels))]),
    },
    note: { text: `Every price is for one month. Yearly billing takes ${BUFFER_YEARLY.monthsOff} months off: one channel for a year is ${usd(BUFFER_YEARLY.perChannelYear)} on Essentials and ${usd(BUFFER_YEARLY.teamPerChannelYear)} on Team.`, source: PRICING },
  },
  free: {
    heading: "What the Free plan and the trial cover",
    facts: [
      { text: `The Free plan has no end date. It covers ${BUFFER_FREE.channels} channels and ${BUFFER_FREE.users} user, and each channel holds ${BUFFER_FREE.scheduledPerChannel} scheduled posts at a time. When one is published, its place opens again.`, source: PRICING },
      { text: `It keeps ${BUFFER_FREE.historyDays} days of analytics. First comments, the hashtag manager and reports start on Essentials.`, source: PRICING },
      { text: `Both paid plans have a ${BUFFER_TRIAL_DAYS}-day free trial. If you add no payment details, the account moves to Free when it ends and channels past the third are locked.`, source: PRICING },
      { text: `The API and the MCP server come with Free too: ${count(BUFFER_API_LIMITS.free.perChannelMonth)} requests a month for each channel, up to ${count(BUFFER_API_LIMITS.free.monthMax)}.`, source: PRICING },
    ],
  },
  fees: [
    { text: "No add-ons are listed. X, the comment inbox and the writing assistant are part of every plan.", source: PRICING },
    { text: `A paid plan bills every channel, the ${BUFFER_FREE.channels} free ones included. ${BUFFER_FREE.channels} channels cost ${usd(0)} on Free, and ${FIRST_PAID} cost ${usd(bufferBill(FIRST_PAID))} a month on Essentials.`, source: PRICING },
    { text: `Team is ${usd(TEAM_EXTRA)} a month more than Essentials from 10 channels to 50. Users are not charged: Essentials has ${BUFFER_FREE.users}, Team has no limit.`, source: RATES },
    { text: `Requests from the API and the MCP server are capped: ${count(BUFFER_API_LIMITS.essentials.perChannelMonth)} a month for each channel on Essentials, up to ${count(BUFFER_API_LIMITS.essentials.monthMax)}, and ${count(BUFFER_API_LIMITS.team.perChannelMonth)} on Team, up to ${count(BUFFER_API_LIMITS.team.monthMax)}. A price for more is not listed.`, source: PRICING },
    { text: `Scheduling on paid plans has no set limit, under a fair use cap of ${count(BUFFER_FAIR_USE_POSTS)} posts a channel.`, source: PRICING },
    { text: `One thing takes money off: nonprofits and charities get ${BUFFER_NONPROFIT_OFF}% off paid plans.`, source: PRICING },
  ],
  ours: {
    heading: "The same accounts on Post Social",
    text: { text: `Post Social also charges by the connected account, and has no plans. ${FREE_ACCOUNTS} accounts are free, the third to the tenth are ${usd(PRICE_BANDS[0].perAccount)} a month each, the ${PRICE_BANDS[1].from}th to the ${PRICE_BANDS[1].to}th are ${usd(PRICE_BANDS[1].perAccount)} and the rest ${usd(PRICE_BANDS[2].perAccount)}.`, source: OURS },
    table: {
      caption: "Buffer Essentials billed monthly and billed yearly, and Post Social, for the same number of social accounts",
      columns: ["Social accounts", "Buffer Essentials, billed monthly", "Buffer Essentials, billed yearly", "Post Social"],
      rows: EXAMPLE_ACCOUNTS.map((accounts) => [String(accounts), onBuffer(accounts), usd(bufferYearly(accounts)), ourPrice(accounts)]),
    },
    note: { text: `Every price is for one month, before posts to X. Past ${BUFFER_FREE.channels} accounts, Post Social costs less in each row. From ${CHEAPER_FROM} accounts, Essentials billed monthly costs less, and billed yearly sooner.`, source: OURS },
    facts: [
      { text: `The ${FREE_ACCOUNTS} free accounts stay free when you pay for more, and no account has a limit on waiting posts.`, source: OURS },
      { text: `Posts to X are billed by use on top: ${xPriceText()}.`, source: BILLING },
      { text: `Your AI agent, in Claude or ChatGPT, schedules posts, answers comments and DMs, and sets up automations that DM people who comment, free for the first ${AUTOMATION_PRICES.freePeople} people a month. [What your agent can do](/docs/tools).` },
      { text: `The free tier allows ${count(OUR_LIMITS.apiCallsPerDayFree)} API calls a day, and ${count(OUR_LIMITS.apiCallsPerDayPaid)} with a card on file.`, source: LIMITS },
      { text: "Buffer has an MCP server on every plan too, Free included, inside that plan's request limits.", source: MCP },
    ],
  },
  better: [
    { text: `You have exactly ${BUFFER_FREE.channels} channels, and ${BUFFER_FREE.scheduledPerChannel} waiting posts on each is enough. That is ${usd(0)} on Buffer's Free plan against ${ourPrice(BUFFER_FREE.channels)} a month on Post Social.`, source: PRICING },
    { text: `You run a very long list of accounts. ${LONG_LIST} channels are ${usd(bufferBill(LONG_LIST))} a month on Essentials against ${ourPrice(LONG_LIST)} on Post Social.`, source: RATES },
    { text: "You post to X many times a day. X is inside the channel price on Buffer, and Post Social bills each post to X.", source: PRICING },
    { text: "You publish to Pinterest, Mastodon or Google Business Profile. Post Social does not post to them.", source: PRICING },
    { text: "Several people work on the same channels. Team adds unlimited team members, access levels and approval steps.", source: PRICING },
  ],
  questions: [
    { q: "Is Buffer free?", a: `Yes. The Free plan has no end date: ${BUFFER_FREE.channels} channels, ${BUFFER_FREE.users} user and ${BUFFER_FREE.scheduledPerChannel} scheduled posts waiting on each channel at a time.` },
    { q: "How much does Buffer cost a month?", a: `Billed monthly, Essentials is ${usd(BUFFER_ESSENTIALS[0].perChannel)} a channel for the first ten, so one channel is ${usd(bufferBill(1))}, five are ${usd(bufferBill(5))} and ten are ${usd(bufferBill(10))}. Team is ${usd(BUFFER_TEAM[0].perChannel)} a channel. Billed yearly they work out to ${usd(BUFFER_YEARLY.perChannelMonth)} and ${usd(BUFFER_YEARLY.teamPerChannelMonth)} a channel a month, before tax.` },
    { q: "What happens to my free channels when I upgrade Buffer?", a: `They are billed too. A paid plan charges for every connected channel, so going from ${BUFFER_FREE.channels} channels to ${FIRST_PAID} on Essentials costs ${usd(bufferBill(FIRST_PAID))} a month, not ${usd(BUFFER_ESSENTIALS[0].perChannel)}.` },
    { q: "What is the difference between Buffer Essentials and Team?", a: `Team adds unlimited team members, access levels, approval steps and branded reports, and higher request limits. It is ${usd(BUFFER_TEAM[0].perChannel)} a channel for the first ten instead of ${usd(BUFFER_ESSENTIALS[0].perChannel)}, which comes to ${usd(TEAM_EXTRA)} a month more from 10 channels to 50.` },
    { q: "How long is Buffer's free trial?", a: `${BUFFER_TRIAL_DAYS} days, on either paid plan. Without payment details, the account moves to the Free plan when the trial ends.` },
  ],
};
