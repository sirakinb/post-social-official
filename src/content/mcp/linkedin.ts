import type { McpPage } from "@/lib/mcp-pages";
import { ACCOUNTS_COST, AGENT_COST, UPDATED, UPLOAD } from "./shared";

export const linkedin: McpPage = {
  slug: "linkedin",
  network: "LinkedIn",
  updated: UPDATED,
  title: "LinkedIn MCP server: post and schedule from your AI agent",
  description: "Post Social's MCP server lets Claude, ChatGPT or another AI agent publish and schedule text, image and video posts on your own LinkedIn profile.",
  answer: "Post Social's MCP server lets an AI agent such as Claude or ChatGPT publish and schedule posts on your own LinkedIn profile: text, images and video. You connect LinkedIn once through its official sign-in, add one server address to your agent, and ask in plain words.",
  scope: "It is a publishing tool. It does not look up profiles, search for people or jobs, or send LinkedIn messages.",
  tools: [
    { name: "list_social_accounts", does: "Finds your LinkedIn profile and the limits that apply to it." },
    { name: "validate_post", does: "Checks the text length and the files against LinkedIn's limits before anything is saved." },
    { name: "create_post", does: "Publishes now, schedules for the time you name, or saves a draft. It takes LinkedIn's own settings: text, image or video, a title for a video, and who can see the post." },
    { name: "update_post", does: "Changes the text, files or time of a draft or a scheduled post." },
    { name: "reschedule_post", does: "Moves a scheduled post that has not started sending." },
    { name: "cancel_post", does: "Cancels a draft or a scheduled post before it goes out." },
    { name: "list_post_results", does: "Shows whether the post went out, with its live link, or LinkedIn's reason if it failed." },
    { name: "import_media", does: "Copies an image or video from a public link into your library, ready to attach." },
  ],
  limits: [
    "Post types: text, image or video, posted to your own profile.",
    "Text up to 3,000 characters.",
    "Images: 1 to 20 JPEG, PNG or GIF files. Two or more show as a gallery.",
    "Video: one MP4, 3 seconds to 30 minutes, 75 KB to 500 MB.",
    "Visibility: public, which is the default, or connections only.",
    "Video cover: an image from your media library or a frame of the video.",
  ],
  cannot: [
    "Look up someone's profile, search for people or jobs, or read your feed.",
    "Send or read LinkedIn messages, or send connection requests.",
    "Post to a company Page. Posts go to your own profile.",
    "Like or comment on other people's posts.",
    "Post a poll, a document or an article. A post is text, images or one video.",
    "Count posts you wrote on LinkedIn itself. LinkedIn shares no list of a profile's posts with apps, so only posts made through Post Social are known.",
    UPLOAD,
  ],
  prompts: [
    { say: "Post this to my LinkedIn tomorrow at 9 am, for connections only: \"I'm speaking at the product meetup on Thursday. Come and say hello.\"", then: "The agent schedules a text post with visibility set to connections only." },
    { say: "Here are four photos from the workshop. Post them to LinkedIn as one post on Thursday at noon, with a short write-up.", then: "It writes the text, attaches the four images in order and schedules one post. They show as a gallery." },
    { say: "Is this draft under LinkedIn's limit? Check it before you save anything.", then: "It runs the check and reports any problem in plain words. Nothing is saved or sent." },
    { say: "Move my scheduled LinkedIn post from Friday to Monday at 8:30 am.", then: "It changes the time of the scheduled post. The post itself stays the same." },
  ],
  cost: `${ACCOUNTS_COST} A LinkedIn profile counts as one account. ${AGENT_COST}`,
  questions: [
    { q: "Is there an MCP server for LinkedIn?", a: "Post Social runs one MCP server, at https://www.postsocial.xyz/mcp, that works with LinkedIn and seven other networks. On LinkedIn it publishes and schedules text, image and video posts to your own profile through LinkedIn's official sign-in." },
    { q: "Does it search LinkedIn profiles or jobs?", a: "No. It publishes your own posts and nothing else. It does not look up profiles, search for people or jobs, read your feed or send messages." },
    { q: "Can an AI agent post to LinkedIn for me?", a: "Yes. Connect your LinkedIn profile in Post Social, add the server to your agent, and say what to post and when. Without a time the post is saved as a draft and nothing goes out." },
    { q: "How far ahead can it schedule a LinkedIn post?", a: "Up to a year ahead. You can move or cancel a scheduled post by asking, as long as it has not started sending." },
    { q: "Does the agent get my LinkedIn password?", a: "No. You sign in on LinkedIn's own page and approve posting there. The agent only talks to Post Social, and you can disconnect it at any time." },
  ],
  guides: [
    { label: "Connect Claude to LinkedIn", href: "/connect/claude-linkedin" },
    { label: "Connect ChatGPT to LinkedIn", href: "/connect/chatgpt-linkedin" },
  ],
};
