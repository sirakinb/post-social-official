import type { AlternativesContent } from "@/components/compare/alternatives-article";
import { BUFFER_API_LIMITS, BUFFER_EXTRA_NETWORKS, BUFFER_FREE, BUFFER_QUESTIONS, BUFFER_SOURCES, BUFFER_TEAM_PER_CHANNEL, bufferCheaperFrom, bufferPrice } from "@/lib/buffer-facts";
import { ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, xPriceText } from "@/lib/pricing";
import { HOOTSUITE, HOW_CHECKED, LATER, METRICOOL, OUR_NETWORKS, OURS, POSTIZ, PRICE_CAPTION, PUBLER, ZERNIO, postSocial } from "./shared";

const { pricing, rates, mcp, tools } = BUFFER_SOURCES;
const LIMITS = "www.postsocial.xyz/docs/limits";

export const buffer: AlternativesContent = {
  slug: "buffer",
  tool: "Buffer",
  title: "7 best Buffer alternatives, with prices compared",
  description: "What Buffer costs for the channels you have, where its free plan stops, and seven schedulers to consider instead, with the price of five accounts on each.",
  intro: "Buffer is a tidy way to queue posts, and its free plan is a good start. People tend to look around when the queue fills up, when each new channel adds to the bill, or when they want an AI agent to handle the replies as well as the posts.",
  howChecked: HOW_CHECKED,
  short: {
    text: { text: "Buffer charges for each channel, its word for a connected account. On a paid plan every channel is billed, including the three that were free.", source: pricing },
    caption: "Buffer Essentials, billed monthly, and Post Social for as many accounts",
    columns: ["Accounts", "Buffer Essentials, a month", "Post Social, a month"],
    rows: [2, 3, 5, 10, 25].map((n) => [String(n), bufferPrice(n), ourPrice(n)]),
    note: { text: `Buffer's Free plan costs nothing for up to ${BUFFER_FREE.channels} channels, with ${BUFFER_FREE.scheduledPerChannel} scheduled posts on each.`, source: rates },
  },
  good: [
    { text: `The free plan has no end date and covers ${BUFFER_FREE.channels} channels.`, source: pricing },
    { text: "The API and the MCP server are on every plan, so Claude and ChatGPT can schedule through it for free.", source: mcp },
    { text: `It publishes to ${BUFFER_EXTRA_NETWORKS}, on top of the usual networks.`, source: pricing },
  ],
  reasons: [
    { text: `The free queue is short: ${BUFFER_FREE.scheduledPerChannel} scheduled posts per channel at a time. Posting daily, that is under two weeks.`, source: pricing },
    { text: `Going past three channels means paying for all of them. Four are ${bufferPrice(4)} a month and ten are ${bufferPrice(10)}.`, source: rates },
    { text: "Its agent tools cover posts, ideas and results. Answering comments and DMs is not on the list, so replies stay a job for you.", source: tools },
    { text: `An agent that checks in often can run into the request limits: ${BUFFER_API_LIMITS.free.perChannelMonth.toLocaleString("en-US")} a month per channel on Free and ${BUFFER_API_LIMITS.essentials.perChannelMonth.toLocaleString("en-US")} on Essentials.`, source: pricing },
  ],
  answers: [
    { text: "There is no limit on how many posts wait in the queue, on the free tier or after it.", source: OURS },
    { text: `Your first ${FREE_ACCOUNTS} accounts stay free however many you add. Four accounts are ${ourPrice(4)} a month and ten are ${ourPrice(10)}.`, source: OURS },
    { text: `Your agent reads and answers comments on Instagram, Facebook Pages and Threads, and DMs on the first two. It can also DM everyone who comments a keyword, free for the first ${AUTOMATION_PRICES.freePeople} people a month. [How automations work](/docs/automations).` },
    { text: "The free tier allows 5,000 API calls a day, and 50,000 with a card on file.", source: LIMITS },
  ],
  priceColumn: "Five accounts",
  priceCaption: PRICE_CAPTION,
  alternatives: [
    postSocial("An AI agent that posts and also replies", [
      { text: `Tell Claude, ChatGPT or another AI agent what to post, and it schedules it on ${OUR_NETWORKS}. When people answer, the same agent can show you the comments and DMs and send the replies you approve.` },
      { text: "Everything also works by hand: a composer, a calendar, an inbox and analytics. On Instagram, Facebook, Threads, TikTok and YouTube they cover every post on the account, not only the ones made here." },
      { text: `Posting to X needs a card and costs ${xPriceText()}.` },
    ]),
    PUBLER,
    METRICOOL,
    ZERNIO,
    LATER,
    POSTIZ,
    HOOTSUITE,
  ],
  move: [
    "In Buffer, note what is still in the queue and which channels it goes to.",
    "Sign up for Post Social and connect the same accounts. Each one is a sign-in with the network.",
    "Add Post Social to Claude or ChatGPT: search for it in the app's own directory and sign in. [Steps for each app](/docs/connect).",
    "Paste your queue to the agent and ask it to schedule the posts at the same times. Look them over in the calendar.",
    "When Buffer's queue is empty, cancel the plan or leave its free one in place.",
  ],
  stay: [
    { text: `Stay with Buffer if you have exactly three channels and ten waiting posts on each is plenty, or if you publish to ${BUFFER_EXTRA_NETWORKS.replace(" and ", " or ")}. Its Team plan, from $${BUFFER_TEAM_PER_CHANNEL} a channel a month, adds unlimited team members and approvals.`, source: rates },
    { text: `For a very long list of accounts it also costs less: from ${bufferCheaperFrom()} accounts up, Essentials is cheaper than Post Social.`, source: rates },
  ],
  questions: [
    { q: "Is there a free version of Buffer?", a: `Yes. Buffer's Free plan covers ${BUFFER_FREE.channels} channels, each with up to ${BUFFER_FREE.scheduledPerChannel} scheduled posts at a time, for one user.` },
    { q: "What are some free apps similar to Buffer?", a: "Post Social keeps two accounts free with no limit on scheduled posts. Publer's free plan covers three accounts without X, with ten scheduled posts each. Metricool's covers one brand and 20 posts a month. Zernio's first two accounts are free." },
    BUFFER_QUESTIONS.cheaper,
    { q: "Which one is better, Buffer or Hootsuite?", a: "Buffer suits one person or a small team with a few channels, and has a free plan. Hootsuite suits larger teams that need approvals and one shared inbox, starts at $69 a month billed yearly and offers a 14-day trial." },
    BUFFER_QUESTIONS.agent,
  ],
};
