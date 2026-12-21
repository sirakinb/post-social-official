import type { Question } from "@/components/compare/parts";
import { NETWORKS, ourPrice } from "@/lib/postiz-facts";

// What /compare/zernio says about Zernio, in one place. Read from Zernio's own pages on
// December 21, 2026; each figure below names the page it came from.
export const ZERNIO_CHECKED = "December 21, 2026";

export const ZERNIO_SOURCES = {
  pricing: "zernio.com/pricing", // accounts, the free two, automation runs, messages, who it is built for
  x: "docs.zernio.com/platforms/twitter", // what a post to X costs
  platforms: "docs.zernio.com/platforms", // the networks
  limits: "docs.zernio.com/guides/rate-limits", // requests a minute
  mcp: "zernio.com/mcp", // the MCP server and what it costs
  mcpSetup: "docs.zernio.com/mcp/setup", // running the MCP server yourself
  home: "zernio.com", // white-label connections
} as const;

// Zernio's price per connected account, per month. The first two accounts are free and each
// rate applies only to the accounts inside its range.
export const ZERNIO_FREE_ACCOUNTS = 2;
export const ZERNIO_BANDS = [
  { to: 10, perAccount: 6 },
  { to: 100, perAccount: 3 },
  { to: Infinity, perAccount: 1 },
] as const;

// Zernio's monthly bill, in dollars, for this many accounts connected all month.
export function zernioBill(accounts: number) {
  let total = 0;
  let from = ZERNIO_FREE_ACCOUNTS;
  for (const band of ZERNIO_BANDS) {
    total += Math.max(0, Math.min(accounts, band.to) - from) * band.perAccount;
    from = band.to;
  }
  return total;
}

// The same as text: "$18".
export const zernioPrice = (accounts: number) => `$${zernioBill(accounts)}`;

// What Zernio bills on top of accounts, and its request limits.
export const ZERNIO_USAGE = {
  xPostCents: 1.5, // $0.015 a post
  xPostWithLinkCents: 20, // $0.20 with a link
  freeRuns: 2000, // automation runs a month
  dollarsPerThousandRuns: 2,
  freeMessages: 10000, // messages sent a month
  dollarsPerTenThousandMessages: 1,
  requestsPerMinuteFree: 60, // with up to 2 accounts
  requestsPerMinutePaid: 600, // from 3 accounts
} as const;

// Post Social's limits, as listed on /docs/limits (src/app/docs/limits/page.tsx).
export const OUR_LIMITS = { postsPerMonth: 3000, apiCallsPerDayFree: 5000, apiCallsPerDayPaid: 50000 } as const;

// The networks Zernio publishes to that Post Social does not.
export const ZERNIO_EXTRA_NETWORKS = "Pinterest, Google Business Profile, Telegram, Discord and Slack";

export const ZERNIO_QUESTIONS = {
  cheaper: {
    q: "Is Post Social cheaper than Zernio?",
    a: `For connected accounts, yes. Two are free on both. Five are ${ourPrice(5)} a month against ${zernioPrice(5)}, ten are ${ourPrice(10)} against ${zernioPrice(10)} and twenty are ${ourPrice(20)} against ${zernioPrice(20)}. Zernio costs less for posts to X, which it bills at X's own rates, and its free automation allowance is larger.`,
  },
  networks: {
    q: "Does Post Social post to the same networks as Zernio?",
    a: `It posts to ${NETWORKS}. Zernio covers those and others, such as ${ZERNIO_EXTRA_NETWORKS}.`,
  },
  code: {
    q: "Do I need to write code to use either one?",
    a: "Not for Post Social: connect your accounts, then ask your AI agent or schedule from the calendar yourself. Zernio says it is built for developers and teams with technical resources, and it also connects to n8n, Make and Zapier.",
  },
  selfHost: {
    q: "Can I host Post Social or Zernio myself?",
    a: "Post Social runs the service for you, so there is nothing to install or update. Zernio is hosted as well and lists no self-hosted edition, though its MCP server can run on your own machine. If you need the scheduler on your own server, Postiz or Mixpost is the better fit.",
  },
} satisfies Record<string, Question>;
