import type { McpPage } from "@/lib/mcp-pages";
import { X_PRICES, xPriceText } from "@/lib/pricing";
import { ACCOUNTS_COST, AGENT_COST, UPDATED, UPLOAD, X_COST } from "./shared";

export const x: McpPage = {
  slug: "x",
  network: "X",
  updated: UPDATED,
  title: "X MCP server: post and schedule to X from your AI agent",
  description: "Post Social's MCP server lets an AI agent post and schedule text, images and video to your X account. X posts are paid per post and need a card.",
  answer: `Post Social's MCP server lets an AI agent post and schedule to your X account: text, up to four images, one GIF or one video. X posts are paid per post (${xPriceText()}), so posting to X needs a card on file. You add one server address to Claude, ChatGPT or another agent and ask in plain words.`,
  tools: [
    { name: "create_post", does: "Publishes now, schedules for the time you name, or saves a draft. It takes X's own settings: text, image or video, and a description for each image." },
    { name: "validate_post", does: "Counts the post the way X does, where a link counts as 23 characters and an emoji as 2, and checks the files." },
    { name: "reschedule_post", does: "Moves a scheduled X post to a new time, as long as it has not started sending." },
    { name: "list_post_results", does: "Shows whether the post went out, with its live link, or the reason if it failed. A post stopped by your monthly X limit says so." },
    { name: "get_billing", does: "Shows what you have spent on X posts this month against your monthly limit." },
    { name: "set_x_monthly_limit", does: "Changes the most you can spend on X posts in a month, when you ask for it." },
    { name: "list_analytics", does: "Lists your X posts with views, likes, replies, reposts, quotes and bookmarks." },
  ],
  limits: [
    "Post types: text, image or video.",
    "Text up to 280 characters. A link counts as 23 and an emoji as 2.",
    "Images: up to 4 JPEG, PNG or WebP files of up to 5 MB each, or one GIF of up to 15 MB.",
    "Video: one MP4 or MOV, up to 2 minutes 20 seconds and 512 MB.",
    "Each image can carry its own description (alt text).",
  ],
  cannot: [
    "Post to X without a card on file. Every X post is billed, from the first one.",
    "Read or answer replies, mentions or DMs on X.",
    "Post a thread or a poll. Each post is one post of up to 280 characters.",
    "Follow accounts, like posts or repost.",
    "Set a cover image for a video on X.",
    "Refresh X stats on request. They update on their own: when posted, a day later, then weekly for 30 days.",
    UPLOAD,
  ],
  prompts: [
    { say: "Post this to X now: \"Office hours start in ten minutes. Bring your questions.\"", then: "The agent checks the length and publishes one text post right away." },
    { say: "Schedule these three posts to X for 9 am on Monday, Wednesday and Friday. Keep each under 280 characters and leave the links out.", then: "It makes three scheduled posts, one per day. Without links, each one is billed at the lower price." },
    { say: "How much have I spent on X posts this month, and what is my limit?", then: "It reads your X spending for the month and the limit you set." },
    { say: "Which of my X posts got the most views in the last 30 days?", then: "It sorts your posts by views and lists the top ones with their other numbers." },
  ],
  cost: `${ACCOUNTS_COST} ${X_COST} ${AGENT_COST}`,
  questions: [
    { q: "Is there an MCP server for X?", a: "Post Social runs one MCP server, at https://www.postsocial.xyz/mcp, that works with X and seven other networks. On X it posts and schedules text, images and video on your own account, and reads how those posts did." },
    { q: "Why does posting to X cost money?", a: `X charges apps for each post they send. Post Social bills X posts by use: ${xPriceText()}. Reading your posts and their stats costs you nothing.` },
    { q: "How do I keep X spending under control?", a: `You set a monthly limit for X posts, which starts at $${X_PRICES.defaultMonthlyCap}. At the limit, new X posts fail with a note saying so until next month or until you raise it. Posts to your other networks keep going.` },
    { q: "Does a link change the price of an X post?", a: `Yes. X posts are ${xPriceText()}. Leave the link out of the post and put it in your bio, and the post is billed at the lower price.` },
    { q: "Can the agent read replies to my X posts?", a: "No. It can read the numbers for each post, such as views, likes and how many replies it got, but not the replies themselves, your mentions or your DMs." },
  ],
  guides: [],
};
