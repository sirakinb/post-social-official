import type { Question } from "@/components/compare/parts";
import { NETWORKS, ourPrice } from "@/lib/postiz-facts";
import { monthlyBill } from "@/lib/pricing";

// What /compare/buffer says about Buffer, in one place. Read from Buffer's own pages on
// December 22, 2026; each figure below names the page it came from.
export const BUFFER_CHECKED = "December 22, 2026";
// The prices, the Free plan, the trial, the Team plan and the request limits were read again on
// this day for /guides/buffer-pricing. The prices were the same.
export const BUFFER_PRICES_CHECKED = "January 1, 2027";

export const BUFFER_SOURCES = {
  pricing: "buffer.com/pricing", // the Free plan, the trial, post limits, networks, API limits, the Team plan
  rates: "buffer.com/pricing.md", // the same page as text: the rate per channel in each range, monthly and yearly
  mcp: "buffer.com/mcp", // the MCP server and the plans it comes with
  tools: "developers.buffer.com/guides/integrations/mcp.html", // every tool the MCP server has
  restMigration: "developers.buffer.com/guides/rest-migration.html", // GraphQL replacing the older REST API
} as const;

// Buffer's Free plan: this many channels, each holding this many scheduled posts at a time, for
// this many users. It keeps `historyDays` of analytics.
export const BUFFER_FREE = { channels: 3, scheduledPerChannel: 10, users: 1, historyDays: 30 } as const;
export const BUFFER_TRIAL_DAYS = 14;

// Essentials, billed monthly: the price per channel. Each rate applies only to the channels
// inside its range, and on a paid plan every channel is billed, the three free ones included.
export const BUFFER_ESSENTIALS = [
  { to: 10, perChannel: 6 },
  { to: 25, perChannel: 4 },
  { to: 50, perChannel: 3 },
  { to: Infinity, perChannel: 1 },
] as const;

// Team, billed monthly: the same ranges. Only the first ten channels and those past fifty cost
// more than on Essentials.
export const BUFFER_TEAM = [
  { to: 10, perChannel: 12 },
  { to: 25, perChannel: 4 },
  { to: 50, perChannel: 3 },
  { to: Infinity, perChannel: 2 },
] as const;

// Billed yearly, for each of the first ten channels: the price a month and the one payment a year.
// Buffer words it as two months off.
export const BUFFER_YEARLY = { perChannelMonth: 5, perChannelYear: 60, teamPerChannelMonth: 10, teamPerChannelYear: 120, monthsOff: 2 } as const;
export const BUFFER_TEAM_PER_CHANNEL = BUFFER_TEAM[0].perChannel;

// Nonprofits and charities get this much off paid plans, in percent.
export const BUFFER_NONPROFIT_OFF = 50;

// Unlimited scheduling on a paid plan sits under this fair use cap per channel.
export const BUFFER_FAIR_USE_POSTS = 5000;

// A monthly bill, in dollars, for this many channels at these rates.
function billed(channels: number, bands: readonly { to: number; perChannel: number }[]) {
  let total = 0;
  let from = 0;
  for (const band of bands) {
    total += Math.max(0, Math.min(channels, band.to) - from) * band.perChannel;
    from = band.to;
  }
  return total;
}

// Billed yearly, as the price a month Buffer prints: twelve months for the price of ten, to the
// nearest dollar.
const yearly = (monthly: number) => Math.round((monthly * (12 - BUFFER_YEARLY.monthsOff)) / 12);

// Buffer's monthly bill, in dollars, for this many channels: on Essentials, on Team, and each
// billed yearly. Each takes the channels and nothing else, so they are safe to hand to map().
export const bufferBill = (channels: number) => billed(channels, BUFFER_ESSENTIALS);
export const bufferTeamBill = (channels: number) => billed(channels, BUFFER_TEAM);
export const bufferYearly = (channels: number) => yearly(bufferBill(channels));
export const bufferTeamYearly = (channels: number) => yearly(bufferTeamBill(channels));

// The same as text: "$30".
export const bufferPrice = (channels: number) => `$${bufferBill(channels)}`;

// The first account count where Essentials costs less than Post Social.
export function bufferCheaperFrom() {
  for (let accounts = 1; accounts <= 2000; accounts++) if (bufferBill(accounts) < monthlyBill(accounts).total) return accounts;
  return null;
}

// Requests Buffer's API and MCP server accept together, by plan: in 24 hours, and in 30 days
// for each channel, up to `monthMax` for the account.
export const BUFFER_API_LIMITS = {
  free: { perDay: 600, perChannelMonth: 1000, monthMax: 3000 },
  essentials: { perDay: 1800, perChannelMonth: 3000, monthMax: 30000 },
  team: { perDay: 6000, perChannelMonth: 10000, monthMax: 100000 },
} as const;

// Post Social's limits, as listed on /docs/limits (src/app/docs/limits/page.tsx).
export const OUR_LIMITS = { postsPerMonth: 3000, apiCallsPerDayFree: 5000, apiCallsPerDayPaid: 50000 } as const;

// The networks Buffer publishes to that Post Social does not.
export const BUFFER_EXTRA_NETWORKS = "Pinterest, Mastodon, Google Business Profile and Substack";

export const BUFFER_QUESTIONS = {
  cheaper: {
    q: "Is Post Social cheaper than Buffer?",
    a: `From four accounts up to ${(bufferCheaperFrom() ?? 0) - 1}, yes. Five are ${ourPrice(5)} a month against ${bufferPrice(5)} on Buffer's Essentials plan, ten are ${ourPrice(10)} against ${bufferPrice(10)} and twenty-five are ${ourPrice(25)} against ${bufferPrice(25)}. One or two accounts are free on both. With three, Buffer's Free plan costs nothing if ${BUFFER_FREE.scheduledPerChannel} scheduled posts per channel are enough, and from ${bufferCheaperFrom()} accounts Buffer costs less.`,
  },
  free: {
    q: "How do the free plans compare?",
    a: `Post Social's covers two accounts with no limit on how many posts wait in the queue, and those two stay free when you pay for more. Buffer's covers ${BUFFER_FREE.channels} channels, each holding ${BUFFER_FREE.scheduledPerChannel} scheduled posts at a time, and a paid plan bills every channel.`,
  },
  networks: {
    q: "Does Post Social post to the same networks as Buffer?",
    a: `It posts to ${NETWORKS}. Buffer covers those and ${BUFFER_EXTRA_NETWORKS}.`,
  },
  agent: {
    q: "Can my AI agent use Post Social the way it uses Buffer?",
    a: "Yes. On both, Claude, ChatGPT and other AI agents connect through an MCP server and can schedule posts and read results. On Post Social the agent can also answer comments and DMs and set up comment-to-DM automations.",
  },
} satisfies Record<string, Question>;
