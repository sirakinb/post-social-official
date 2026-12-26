import type { McpPage } from "@/lib/mcp-pages";
import { ACCOUNTS_COST, AGENT_COST, UPDATED, UPLOAD } from "./shared";

export const tiktok: McpPage = {
  slug: "tiktok",
  network: "TikTok",
  updated: UPDATED,
  title: "TikTok MCP server: post videos and photo carousels",
  description: "Post Social's MCP server lets an AI agent post and schedule TikTok videos and photo carousels, directly or to your TikTok inbox, and read views and likes.",
  answer: "Post Social's MCP server lets an AI agent post and schedule TikTok videos and photo carousels on your own account. A post can go straight to your profile, or to your TikTok inbox for you to finish in the app. The agent can also read views, likes, comments and shares for your videos.",
  tools: [
    { name: "list_social_accounts", does: "Finds your TikTok account and says whether it takes posts directly or in the inbox first." },
    { name: "request_upload_link", does: "Gives you a link where you drop the video or the photos, since a file dropped into a chat does not reach Post Social." },
    { name: "validate_post", does: "Checks the caption, the format and the video's length against your TikTok account's own maximum." },
    { name: "create_post", does: "Posts or schedules one video, or 1 to 35 photos as a carousel. It takes who can see the post, whether comments, Duet and Stitch are on, the brand disclosures and the AI-made label." },
    { name: "set_tiktok_delivery", does: "Sets the account to direct posting or to inbox first, when you ask for it." },
    { name: "list_post_results", does: "Shows whether the post went out, with its live link, or TikTok's reason if it failed." },
    { name: "list_analytics", does: "Lists your videos with views, likes, comments and shares." },
  ],
  limits: [
    "Post types: one video, or 1 to 35 photos as a swipeable carousel.",
    "Video captions up to 2,200 characters. Photo captions up to 4,000, with an optional photo title of up to 90.",
    "Videos: MP4, MOV or WebM, at least 3 seconds. The longest allowed is your TikTok account's own maximum, checked before posting.",
    "Photos: JPEG, PNG or WebP.",
    "A direct post needs an audience: everyone, friends, followers or only you.",
    "Video cover: a direct post can use a frame of the video. An inbox post uses TikTok's own pick.",
    "An account set to inbox first refuses direct posts.",
  ],
  cannot: [
    "Read or answer TikTok comments and DMs.",
    "Add a sound or an effect. Send the post to your inbox and add it in the TikTok app.",
    "Show watch time, reach or saves for TikTok. The numbers it reads are views, likes, comments and shares.",
    "Use an image as the cover of a video. A direct post takes a frame of the video only.",
    "Film or edit the video.",
    UPLOAD,
  ],
  prompts: [
    { say: "Post this video to TikTok tonight at 8 pm, visible to everyone, with comments on and Duet off.", then: "The agent checks the video's length and format and schedules it with those settings." },
    { say: "Make a photo carousel from these six images with the title \"Before and after\" and send it to my TikTok inbox.", then: "It attaches the photos in order and sends the post to your inbox, where you finish it and tap Post." },
    { say: "Set my TikTok account to inbox first, so I can add a sound before each post goes out.", then: "It changes the account's delivery. From then on each post waits in your TikTok inbox." },
    { say: "Rank my TikToks from the last 30 days by views.", then: "It sorts your videos by views and lists them with their likes, comments and shares." },
  ],
  cost: `${ACCOUNTS_COST} A TikTok account counts as one account. ${AGENT_COST}`,
  questions: [
    { q: "Is there an MCP server for TikTok?", a: "Post Social runs one MCP server, at https://www.postsocial.xyz/mcp, that works with TikTok and seven other networks. On TikTok it posts and schedules videos and photo carousels on your own account and reads their views, likes, comments and shares." },
    { q: "Does the agent post directly or to my TikTok inbox?", a: "Directly, unless you choose the inbox. You can ask for the inbox for one post, or set the whole account to inbox first. An inbox post waits in the TikTok app until you finish it and tap Post." },
    { q: "Who can see a video the agent posts?", a: "You choose each time: everyone, friends, followers or only you. A direct post needs that choice, and the agent is told to use the audience you asked for and never to assume one." },
    { q: "Can the agent reply to TikTok comments?", a: "No. It does not read or answer TikTok comments or DMs. It can turn comments on or off for a post when it creates it." },
    { q: "How long can a TikTok video be?", a: "At least 3 seconds. The longest allowed is your own TikTok account's maximum, which Post Social checks before it posts." },
  ],
  guides: [
    { label: "Connect Claude to TikTok", href: "/connect/claude-tiktok" },
    { label: "Connect ChatGPT to TikTok", href: "/connect/chatgpt-tiktok" },
  ],
};
