import type { AlternativesContent } from "@/components/compare/alternatives-article";
import { ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, automationBill, monthlyBill } from "@/lib/pricing";
import { BUFFER, HOW_CHECKED, METRICOOL, OUR_NETWORKS, OURS, POSTIZ, PRICE_CAPTION, PUBLER, ZERNIO, postSocial } from "./shared";

const PRICING = "www.blotato.com/pricing";
const MCP = "www.blotato.com/mcp";

// Blotato's plans, billed monthly, with the price of each account past the included ones.
export const BLOTATO_PLANS = [
  { name: "Solo", price: 29, accounts: 5, extra: 5 },
  { name: "Team", price: 97, accounts: 50, extra: 3 },
  { name: "Agency", price: 197, accounts: 100, extra: 2 },
] as const;

// The cheapest way to hold this many accounts on Blotato.
export const blotatoBill = (accounts: number) => Math.min(...BLOTATO_PLANS.map((plan) => plan.price + Math.max(0, accounts - plan.accounts) * plan.extra));

// The first account count where Blotato costs less than Post Social.
export function blotatoCheaperFrom() {
  for (let accounts = 1; accounts <= 500; accounts++) if (blotatoBill(accounts) < monthlyBill(accounts).total) return accounts;
  return null;
}

export const blotato: AlternativesContent = {
  slug: "blotato",
  tool: "Blotato",
  title: "6 best Blotato alternatives, with prices compared",
  description: "What Blotato costs, what its trial leaves out, and six tools to consider instead, with what each is best for and what five accounts cost.",
  intro: "Blotato makes AI images and videos and posts them for you, by hand or through an agent. If you already have your content, or want to try the agent side before paying, you may not need everything in the plan.",
  howChecked: HOW_CHECKED,
  short: {
    text: { text: "Blotato has three plans, each with a set number of accounts and a monthly pot of AI credits for images and videos.", source: PRICING },
    caption: "Blotato plans, billed monthly, and Post Social for as many accounts",
    columns: ["Plan", "Price a month", "Accounts", "Post Social for as many"],
    rows: BLOTATO_PLANS.map(({ name, price, accounts }) => [name, `$${price}`, String(accounts), ourPrice(accounts)]),
    note: { text: "Post Social's column is for accounts only. It does not include AI image or video generation.", source: OURS },
  },
  good: [
    { text: "It makes the content too: AI images, videos, voiceovers and captions, from templates or your own notes.", source: PRICING },
    { text: "Its agent tools post, schedule, answer comments and DMs, and set up comment-to-DM automations.", source: MCP },
    { text: "It also publishes to Pinterest, Slack and Discord.", source: "www.blotato.com" },
  ],
  reasons: [
    { text: "There is no free plan. The trial lasts 7 days and covers up to 5 published posts.", source: PRICING },
    { text: "The trial leaves out the API and the MCP server, so you can't try it with Claude or ChatGPT until you pay.", source: PRICING },
    { text: "The price is the same whether you connect one account or five, and whether or not you use the AI credits.", source: PRICING },
    { text: "The queue has a ceiling: 200 scheduled posts on Solo and 1,000 on Team.", source: PRICING },
  ],
  answers: [
    { text: `Your first ${FREE_ACCOUNTS} accounts stay free for as long as you use them.`, source: OURS },
    { text: "The MCP server, the REST API and the command line tool are part of the free tier, so your agent can post on day one. [Connect Claude to Instagram](/connect/claude-instagram)." },
    { text: `You pay by the account and nothing for tools you don't use. Three accounts are ${ourPrice(3)} a month and five are ${ourPrice(5)}.`, source: OURS },
    { text: "There is no limit on how many posts wait in the queue.", source: OURS },
  ],
  priceColumn: "Five accounts",
  priceCaption: PRICE_CAPTION,
  alternatives: [
    postSocial("Posting content you already have through an AI agent", [
      { text: `Bring your own video, photos or text. Your agent checks them against each network's limits, schedules them on ${OUR_NETWORKS}, and tells you when each one is live.` },
      { text: `It also answers comments and DMs, and DMs people who comment a keyword. The first ${AUTOMATION_PRICES.freePeople} people a month are free, with the follow check and the email question included. [How automations work](/docs/automations).` },
      { text: "It does not generate images or videos. Make those in the tool you like, give your agent the link and it takes over from there." },
    ]),
    POSTIZ,
    ZERNIO,
    PUBLER,
    BUFFER,
    METRICOOL,
  ],
  move: [
    "Download the videos and images you want to keep from Blotato.",
    "List what is still scheduled, and the keywords and DMs of any automations.",
    "Sign up for Post Social and connect the same accounts.",
    "Add Post Social to [Claude](/connect/claude-instagram) or [ChatGPT](/connect/chatgpt-instagram), or point your n8n or Make workflow at the [REST API](/docs/api).",
    "Turn Blotato's automations off before you turn the new ones on, so nobody gets two DMs, then cancel the plan.",
  ],
  stay: [
    { text: "Stay with Blotato if its AI images, videos and voiceovers are what you use it for, or if you post to Pinterest, Slack or Discord.", source: PRICING },
    { text: `It also costs less for a long account list. From ${blotatoCheaperFrom()} accounts up, Team covers up to 50 for $97 a month. And if your automations reach thousands of people, compare the totals: Solo includes 3,000 active contacts, while 3,000 people here are $${automationBill(3000)} a month.`, source: PRICING },
  ],
  questions: [
    { q: "Is Blotato free?", a: "No. There is a 7-day trial with 300 AI credits and up to five published posts. It does not include the API or the MCP server. Plans start at $29 a month." },
    { q: "How much does Blotato cost per month?", a: "Solo is $29 for five accounts, Team is $97 for 50 and Agency is $197 for 100. Extra accounts cost $5, $3 or $2 a month each, depending on the plan." },
    { q: "Is Blotato worth it?", a: "If you use the AI video and image generation most weeks, the price covers a tool you would otherwise pay for separately. If you only need to schedule and reply, you can pay less: five accounts are $15 a month on Post Social and $18 on Zernio." },
    { q: "Can I use Post Social with n8n?", a: "Yes, through the REST API with an API key, or through the MCP server. Both are part of the free tier." },
  ],
};
