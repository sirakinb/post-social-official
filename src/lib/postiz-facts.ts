import type { Question } from "@/components/compare/parts";
import { monthlyBill } from "@/lib/pricing";

// What the Postiz pages (/compare/postiz and /alternatives/postiz) say about Postiz, in one
// place so the two agree. Read from postiz.com/pricing and postiz.com/mcp on December 20, 2026.
export const POSTIZ_CHECKED = "December 20, 2026";
export const POSTIZ_PRICING = "postiz.com/pricing";
export const POSTIZ_MCP = "postiz.com/mcp";

// Postiz Cloud's plans, billed monthly. `channels` is how many accounts the plan connects.
export const POSTIZ_PLANS = [
  { name: "Standard", price: 29, channels: 5 },
  { name: "Team", price: 39, channels: 10 },
  { name: "Pro", price: 49, channels: 30 },
  { name: "Ultimate", price: 99, channels: 100 },
] as const;

// The smallest Postiz plan that holds this many accounts.
export const postizPlan = (accounts: number) => POSTIZ_PLANS.find((plan) => accounts <= plan.channels) ?? POSTIZ_PLANS[POSTIZ_PLANS.length - 1];

const dollars = (amount: number) => `$${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;

// Post Social's monthly price for this many accounts, as text: "$15".
export const ourPrice = (accounts: number) => dollars(monthlyBill(accounts).total);

// The first account count, past the free ones, where Postiz's plan costs less than Post Social.
export function postizCheaperFrom(start = 1) {
  for (let accounts = start; accounts <= 100; accounts++) if (postizPlan(accounts).price < monthlyBill(accounts).total) return accounts;
  return null;
}

export const NETWORKS = "Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X";

// Questions both pages answer the same way.
export const POSTIZ_QUESTIONS = {
  cheaper: {
    q: "Is Post Social cheaper than Postiz?",
    a: `For up to nine accounts, yes. Two accounts are free, five are ${ourPrice(5)} a month and nine are ${ourPrice(9)}, against $${postizPlan(5).price} or $${postizPlan(9).price} on Postiz. At ten accounts the two are a dollar apart, and from ${postizCheaperFrom(11)} accounts up Postiz's ${postizPlan(14).name} plan at $${postizPlan(14).price} a month costs less.`,
  },
  networks: {
    q: "Does Post Social post to the same networks as Postiz?",
    a: `It posts to ${NETWORKS}. Postiz covers those and more than 20 others, such as Reddit, Discord and Pinterest.`,
  },
  agent: {
    q: "Can my AI agent use Post Social the way it uses Postiz?",
    a: "Yes. Claude, ChatGPT and other AI agents connect through the MCP server, the REST API or the command line tool, and most sign in without a key. They can schedule and publish posts, read results, answer comments and DMs and set up automations.",
  },
  switching: {
    q: "How long does it take to switch from Postiz?",
    a: "A few minutes for each account: sign in with the network once and it is connected. Posts already scheduled in Postiz do not move over by themselves, so ask your AI agent to schedule them again in Post Social.",
  },
  selfHost: {
    q: "Can I host Post Social myself?",
    a: "No. Post Social runs the service for you, so there is nothing to install or update. If you need the scheduler on your own server, Postiz or Mixpost is the better fit.",
  },
} satisfies Record<string, Question>;
