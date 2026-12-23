import type { Question } from "@/components/compare/parts";
import { NETWORKS, ourPrice } from "@/lib/postiz-facts";
import { monthlyBill } from "@/lib/pricing";

// What /compare/buffer says about Buffer, in one place. Read from Buffer's own pages on
// December 22, 2026; each figure below names the page it came from.
export const BUFFER_CHECKED = "December 22, 2026";

export const BUFFER_SOURCES = {
  pricing: "buffer.com/pricing", // the Free plan, the trial, post limits, networks, API limits, the Team plan
  rates: "buffer.com/pricing.md", // the same page as text: the rate per channel in each range, monthly and yearly
  mcp: "buffer.com/mcp", // the MCP server and the plans it comes with
  tools: "developers.buffer.com/guides/integrations/mcp.html", // every tool the MCP server has
  restMigration: "developers.buffer.com/guides/rest-migration.html", // GraphQL replacing the older REST API
} as const;

// Buffer's Free plan: this many channels, each holding this many scheduled posts at a time.
export const BUFFER_FREE = { channels: 3, scheduledPerChannel: 10 } as const;
export const BUFFER_TRIAL_DAYS = 14;

// Essentials, billed monthly: the price per channel. Each rate applies only to the channels
// inside its range, and on a paid plan every channel is billed, the three free ones included.
export const BUFFER_ESSENTIALS = [
  { to: 10, perChannel: 6 },
  { to: 25, perChannel: 4 },
  { to: 50, perChannel: 3 },
  { to: Infinity, perChannel: 1 },
] as const;

// Essentials billed yearly, and the Team plan billed monthly, for each of the first ten channels.
export const BUFFER_YEARLY = { perChannelMonth: 5, perChannelYear: 60 } as const;
export const BUFFER_TEAM_PER_CHANNEL = 12;

// Unlimited scheduling on a paid plan sits under this fair use cap per channel.
export const BUFFER_FAIR_USE_POSTS = 5000;

// Buffer's monthly bill on Essentials, in dollars, for this many channels.
export function bufferBill(channels: number) {
  let total = 0;
  let from = 0;
  for (const band of BUFFER_ESSENTIALS) {
    total += Math.max(0, Math.min(channels, band.to) - from) * band.perChannel;
    from = band.to;
  }
  return total;
}

// The same as text: "$30".
export const bufferPrice = (channels: number) => `$${bufferBill(channels)}`;

// The first account count where Essentials costs less than Post Social.
export function bufferCheaperFrom() {
  for (let accounts = 1; accounts <= 2000; accounts++) if (bufferBill(accounts) < monthlyBill(accounts).total) return accounts;
  return null;
}

// Requests Buffer's API and MCP server accept together, by plan.
export const BUFFER_API_LIMITS = {
  free: { perDay: 600, perChannelMonth: 1000 },
  essentials: { perDay: 1800, perChannelMonth: 3000 },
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
