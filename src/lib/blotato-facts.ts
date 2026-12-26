import type { Question } from "@/components/compare/parts";
import { BLOTATO_PLANS, blotatoCheaperFrom } from "@/content/alternatives/blotato";
import { ourPrice } from "@/lib/postiz-facts";

// What /compare/blotato says about Blotato, in one place. Read from Blotato's own pages on
// December 24, 2026; each figure below names the page it came from. The plans and their prices
// live with /alternatives/blotato (src/content/alternatives/blotato.ts), so the two pages agree.
export const BLOTATO_CHECKED = "December 24, 2026";

export const BLOTATO_SOURCES = {
  pricing: "www.blotato.com/pricing", // plans, extra accounts, the trial, the queue, credits, automations, monthly billing only
  mcp: "www.blotato.com/mcp", // the MCP server's tools, the networks, that it is hosted and not self-hostable
  analytics: "help.blotato.com/web-app-features/analytics", // which posts its analytics cover
  limits: "help.blotato.com/api-and-mcp-concepts/rate-limits", // requests a minute, by operation
} as const;

// There is no free plan. The trial needs a card, lasts this many days and covers this many
// published posts in total. It leaves out the API and the MCP server.
export const BLOTATO_TRIAL = { days: 7, publishedPosts: 5 } as const;

// Posts that can wait in the queue at one time, in the order of BLOTATO_PLANS.
export const BLOTATO_QUEUE = [200, 1000, 10000] as const;

// DM automations: every plan covers this many accounts, and each extra one is a monthly fee.
// Solo includes this many active contacts a month (anyone Blotato messages or replies to), and
// bills each one past them.
export const BLOTATO_AUTOMATIONS = { accounts: 2, extraAccount: 9, soloContacts: 3000, soloExtraContact: 0.02 } as const;

// AI credits a month on Solo, spent on generated images and videos.
export const BLOTATO_SOLO_CREDITS = 1250;

// Posts the API accepts a minute.
export const BLOTATO_POSTS_PER_MINUTE = 30;

// The networks Blotato publishes to that Post Social does not.
export const BLOTATO_EXTRA_NETWORKS = "Pinterest, Slack, Discord, Google Business Profile and Telegram";

// The cheapest way to hold this many accounts on Blotato: the plan, the extra account slots
// bought on top of it and the monthly total in dollars.
export function blotatoOption(accounts: number) {
  const options = BLOTATO_PLANS.map((plan) => {
    const extra = Math.max(0, accounts - plan.accounts);
    return { plan, extra, total: plan.price + extra * plan.extra };
  });
  return options.reduce((best, option) => (option.total < best.total ? option : best));
}

const [solo, team] = BLOTATO_PLANS;

export const BLOTATO_QUESTIONS = {
  cheaper: {
    q: "Is Post Social cheaper than Blotato?",
    a: `For up to ${(blotatoCheaperFrom() ?? 0) - 1} accounts, yes. Two are free, five are ${ourPrice(5)} a month against $${blotatoOption(5).total} on Blotato's ${solo.name} plan, and ten are ${ourPrice(10)} against $${blotatoOption(10).total}. From ${blotatoCheaperFrom()} accounts Blotato's ${team.name} plan, $${team.price} a month for up to ${team.accounts}, costs less. Blotato's price also covers AI image and video credits.`,
  },
  free: {
    q: "Does Blotato have a free plan?",
    a: `No. Its ${BLOTATO_TRIAL.days}-day trial needs a card, covers up to ${BLOTATO_TRIAL.publishedPosts} published posts and leaves out the API and the MCP server. Post Social's first two accounts stay free, agent tools included.`,
  },
  agent: {
    q: "Can my AI agent use Post Social the way it uses Blotato?",
    a: "Yes. On both, an AI agent connects through an MCP server to schedule posts, read results, answer comments and DMs and set up automations. Post Social's agent tools are in the free tier. Blotato's need a paid plan, and also make images and videos.",
  },
} satisfies Record<string, Question>;
