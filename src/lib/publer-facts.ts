import type { Question } from "@/components/compare/parts";
import { ourPrice } from "@/lib/postiz-facts";
import { monthlyBill } from "@/lib/pricing";

// What /compare/publer says about Publer, in one place. Read from Publer's own pages on
// December 25, 2026; each figure below names the page it came from.
export const PUBLER_CHECKED = "December 25, 2026";

export const PUBLER_SOURCES = {
  plans: "publer.com/plans", // the Free plan, the price calculator, yearly billing, the tenth account, VAT, the networks
  business: "publer.com/plans/business", // the 14-day trial
  mcp: "publer.com/integrations/mcp", // what an AI agent can do through the MCP server
  mcpSetup: "publer.com/help/en/article/how-to-set-up-and-use-publers-mcp-server-14orlq0", // the plans the MCP server comes with
  api: "publer.com/docs", // the REST API: the plans it comes with and the requests it accepts
  limits: "publer.com/docs/getting-started/rate-limits", // posts a day per account, by plan
} as const;

// Publer's Free plan: this many accounts, none of them on X, each holding this many scheduled
// posts at a time, with this many hours of post history. Paid plans start with a trial.
export const PUBLER_FREE = { accounts: 3, scheduledPerAccount: 10, historyHours: 24 } as const;
export const PUBLER_TRIAL_DAYS = 14;

// Publer's two paid plans, billed monthly, as its price calculator works them out: `one` for a
// single account, `two` for a pair, and `each` for every account once there are three or more.
// The API, the MCP server and analytics come with Business only.
export const PUBLER_PLANS = {
  professional: { name: "Professional", one: 5, two: 9, each: 4 },
  business: { name: "Business", one: 10, two: 17, each: 7 },
} as const;
export type PublerPlan = keyof typeof PUBLER_PLANS;

// Every tenth account is free, and yearly billing takes this many percent off.
export const PUBLER_FREE_EVERY = 10;
export const PUBLER_YEARLY_PERCENT_OFF = 20;

// Publer's monthly bill on a paid plan, in dollars, for this many accounts.
export function publerBill(plan: PublerPlan, accounts: number) {
  const { one, two, each } = PUBLER_PLANS[plan];
  if (accounts <= 0) return 0;
  if (accounts === 1) return one;
  if (accounts === 2) return two;
  return (accounts - Math.floor(accounts / PUBLER_FREE_EVERY)) * each;
}

// The same as text: "$20".
export const publerPrice = (plan: PublerPlan, accounts: number) => `$${publerBill(plan, accounts)}`;

// The account counts where this Publer plan costs less than Post Social.
export function publerCheaperAt(plan: PublerPlan) {
  const counts: number[] = [];
  for (let accounts = 1; accounts <= 2000; accounts++) if (publerBill(plan, accounts) < monthlyBill(accounts).total) counts.push(accounts);
  return counts;
}

// Posts a day Publer publishes for one account on Professional. Business allows more, and
// Publer says it can lift these for a paid customer who asks.
export const PUBLER_DAILY = { instagram: 20, x: 50 } as const;

// Requests Publer's API accepts from one user.
export const PUBLER_API_LIMIT = { requests: 100, minutes: 2 } as const;

// The networks Publer publishes to that Post Social does not.
export const PUBLER_EXTRA_NETWORKS = "Pinterest, Mastodon, Google Business Profile, Telegram and WordPress";

const { professional, business } = PUBLER_PLANS;
const cheaper = publerCheaperAt("professional");

export const PUBLER_QUESTIONS = {
  cheaper: {
    q: "Is Post Social cheaper than Publer?",
    a: `Against ${business.name}, the Publer plan with the API, the MCP server and analytics, yes at every size: five accounts are ${ourPrice(5)} a month against ${publerPrice("business", 5)}. Against ${professional.name}, five are ${ourPrice(5)} against ${publerPrice("professional", 5)}, but from ${cheaper[0]} to ${cheaper[cheaper.length - 1]} accounts ${professional.name} costs less.`,
  },
  free: {
    q: "How do the free plans compare?",
    a: `Post Social's covers two accounts with no limit on queued posts, and includes the API, the MCP server and analytics. Publer's covers ${PUBLER_FREE.accounts} accounts, none on X, each holding ${PUBLER_FREE.scheduledPerAccount} scheduled posts, and keeps ${PUBLER_FREE.historyHours} hours of post history.`,
  },
  agent: {
    q: "Can my AI agent use Post Social the way it uses Publer?",
    a: `Yes. On both, an AI agent connects through an MCP server to schedule posts and read results. Post Social's is in the free tier and also covers comments, DMs and comment-to-DM automations. Publer's comes with ${business.name}.`,
  },
} satisfies Record<string, Question>;
