import type { AlternativesContent } from "@/components/compare/alternatives-article";
import { ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, xPriceText } from "@/lib/pricing";
import { BUFFER, HOOTSUITE, HOW_CHECKED, LATER, OUR_NETWORKS, OURS, POSTIZ, PRICE_CAPTION, PUBLER, postSocial } from "./shared";

const PRICING = "metricool.com/pricing";
const MCP = "metricool.com/es/mcp-metricool-claude";

export const metricool: AlternativesContent = {
  slug: "metricool",
  tool: "Metricool",
  title: "6 best Metricool alternatives, with prices compared",
  description: "What Metricool costs, what its free plan leaves out, and six tools to consider instead, with what each is best for and what five accounts cost.",
  intro: "Metricool is strong on analytics and reports. It fits less well if LinkedIn or X is where you post most, if you run two accounts on the same network, or if you want an AI agent to answer people and not only read the numbers.",
  howChecked: HOW_CHECKED,
  short: {
    text: { text: "Metricool charges by brand. A brand holds one profile on each network, so a second Instagram account is a second brand.", source: PRICING },
    caption: "Metricool plans, billed monthly",
    columns: ["Plan", "Price a month"],
    rows: [["Free, 1 brand", "$0"], ["Starter, up to 5 brands", "$25"], ["Starter, up to 10 brands", "$45"], ["Advanced, up to 15 brands", "$67"], ["Advanced, up to 25 brands", "$107"], ["Advanced, up to 50 brands", "$210"]],
    note: { text: "Paying yearly brings Starter to $20 and Advanced to $53 a month.", source: PRICING },
  },
  good: [
    { text: "It compares you with competitors, up to 100 of them on Starter, and exports PDF and PowerPoint reports.", source: PRICING },
    { text: "Meta, Google and TikTok ad campaigns sit next to your posts, and its agent tools can read them too.", source: MCP },
    { text: "Its MCP server is on every plan, the free one included.", source: MCP },
  ],
  reasons: [
    { text: "The free plan leaves out LinkedIn and X and stops at 20 scheduled posts a month.", source: PRICING },
    { text: "X is a paid add-on, and the API starts on Advanced, from $67 a month.", source: PRICING },
    { text: "Its agent tools list posts, analytics, competitors and ads. Reading and answering comments or DMs is not on that list.", source: MCP },
    { text: "Comment-to-DM automation, called Flows, is an add-on: $12 a month for 2,500 runs.", source: PRICING },
  ],
  answers: [
    { text: `LinkedIn is included from the first account, and there is no limit on scheduled posts. Your first ${FREE_ACCOUNTS} accounts stay free.`, source: OURS },
    { text: `The REST API and the MCP server come with the free tier. X needs a card and is billed by the post: ${xPriceText()}.`, source: OURS },
    { text: "Your agent reads and answers comments on Instagram, Facebook Pages and Threads, and DMs on Instagram and Facebook Pages." },
    { text: `Comment-to-DM automations are free for the first ${AUTOMATION_PRICES.freePeople} people each month, with a follow check on Instagram and an email question built in. [How automations work](/docs/automations).` },
  ],
  priceColumn: "Five accounts",
  priceCaption: PRICE_CAPTION,
  alternatives: [
    postSocial("Acting on the numbers through your AI agent", [
      { text: "Ask Claude or ChatGPT which post did best last month and why, then have it schedule the next one. On Instagram, Facebook, Threads, TikTok and YouTube the answer covers every post on the account, including ones you made in the network's own app." },
      { text: `It publishes to ${OUR_NETWORKS}, and the same agent answers comments and DMs. Two Instagram accounts are two accounts, not two brands with empty slots in them.` },
      { text: "Analytics show engagement, reach, watch time, follower growth, audience and best times. There is no competitor tracking, ad reporting or PDF export, so keep Metricool if clients expect those." },
    ]),
    BUFFER,
    PUBLER,
    HOOTSUITE,
    LATER,
    POSTIZ,
  ],
  move: [
    "In Metricool, export the reports you want to keep. The free plan shows the last 30 days.",
    "Note what is still scheduled and for which networks.",
    "Sign up for Post Social and connect your accounts. Recent posts already on your Instagram, Facebook, Threads, TikTok and YouTube accounts are read in, so your analytics don't start empty.",
    "Add Post Social to Claude or ChatGPT. [Steps for each app](/docs/connect).",
    "Ask your agent to schedule the posts again, then let the old plan run out.",
  ],
  stay: [
    { text: `Stay with Metricool if reports, competitor tracking or ad campaigns are the reason you pay for it. It is also good value for a few brands that are on every network: Starter's $25 covers up to five brands, while ten accounts here are ${ourPrice(10)} a month.`, source: PRICING },
  ],
  questions: [
    { q: "Is Metricool free?", a: "There is a free plan for one brand. It schedules up to 20 posts a month, shows 30 days of analytics and leaves out LinkedIn and X." },
    { q: "How much does Metricool cost per month?", a: "Billed monthly, Starter is $25 for up to five brands or $45 for up to ten, and Advanced runs from $67 for 15 brands to $210 for 50. Paying yearly brings the starting prices down to $20 and $53." },
    { q: "Does Metricool work with Claude and ChatGPT?", a: "Yes, its MCP server works with both on every plan. Its tools read analytics and schedule posts. If you also want the agent to answer comments and DMs, Post Social's tools do that." },
    { q: "Is Post Social cheaper than Metricool?", a: `It depends on how your accounts are spread. Five accounts are ${ourPrice(5)} a month against $25 on Starter. If you fill several brands with a profile on every network, Metricool costs less.` },
    { q: "Is Metricool better than Hootsuite?", a: "For one person or a small agency, Metricool costs much less and has a free plan. Hootsuite is built for larger teams, with approvals and message routing, and starts at $69 a month billed yearly for one user and five accounts." },
  ],
};
