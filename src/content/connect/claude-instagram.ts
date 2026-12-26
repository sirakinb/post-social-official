import type { ConnectGuide } from "@/lib/connect-guides";
import { ACCOUNTS_COST, AUTOMATION_COST, CLAUDE_STEP, CONTROL, SIGN_UP, UPLOAD } from "./shared";

export const claudeInstagram: ConnectGuide = {
  slug: "claude-instagram",
  app: "Claude",
  network: "Instagram",
  updated: "2026-12-22",
  title: "Connect Claude to Instagram: post, reply and read your stats",
  description: "Connect Claude to your Instagram account in a few minutes. Schedule Reels and carousels, answer comments and DMs, and ask which posts worked.",
  answer: "Add the Post Social connector to Claude and sign in with your Instagram account once. After that you can ask Claude to schedule a Reel, show you new comments, answer a DM or tell you which post did best. There is no code and no key to copy.",
  need: ["An Instagram Business or Creator account. A personal one can be switched for free in Instagram's settings.", SIGN_UP, "Claude on the web, on your computer or on your phone."],
  steps: [
    { title: "Connect Instagram to Post Social", text: "Sign up, open Accounts and choose Instagram. You sign in on Instagram's own page and approve the access. Post Social never sees your password." },
    CLAUDE_STEP,
    { title: "Ask for something small first", text: "Try \"Which Instagram account can you see in Post Social?\" Claude answers with your handle, and you are ready to post." },
  ],
  asks: [
    { say: "Schedule this Reel for tomorrow at 6 pm. Write three captions and let me pick.", then: "Claude drafts the captions, checks the video against Instagram's limits and schedules the one you choose." },
    { say: "Which of my posts did best in the last 30 days, and what do they have in common?", then: "It reads views, reach, likes, comments, saves and watch time for every post on the account, then compares them." },
    { say: "Show me comments I haven't answered and suggest replies.", then: "It lists them with a reply for each. They go out when you say so." },
    { say: "DM anyone who comments GUIDE on my latest post. Check they follow me first, then send this link.", then: "It sets up the automation and can tell you later how many people got the link." },
  ],
  can: ["Publish and schedule images, Reels and carousels of 2 to 10 files.", "Post a trial Reel, shown to people who don't follow you first.", "Read comments, reply, hide or delete them.", "Read DMs and answer within 24 hours of the person's last message.", "Set up comment, DM and story automations.", "Read results for each post, follower growth, audience and best times to post."],
  cannot: ["Post to a personal Instagram account. Instagram only opens this to Business and Creator accounts.", "Send a first DM to someone who hasn't written to you or commented.", "Read other people's accounts, follow people or like posts.", UPLOAD],
  control: CONTROL,
  cost: `${ACCOUNTS_COST} ${AUTOMATION_COST} Claude itself is billed by Anthropic.`,
  questions: [
    { q: "Can Claude connect to Instagram?", a: "Not on its own, but through a connector it can. With Post Social's connector Claude can publish, schedule, answer comments and DMs and read your results on an Instagram Business or Creator account." },
    { q: "Is there an Instagram MCP server for Claude?", a: "Yes, several companies make one. Many only read data for reports. Post Social's MCP server at https://www.postsocial.xyz/mcp also publishes, replies and runs automations, and it uses Instagram's official sign-in." },
    { q: "Is it safe to connect Claude to an Instagram account?", a: "You sign in on Instagram's own page, so neither Claude nor Post Social gets your password. You can give Claude read-only access, ask it to save drafts for you to approve, and disconnect it at any time." },
    { q: "How do I get Claude to analyze my Instagram?", a: "Connect the account, then ask a plain question, such as which posts reached the most people or what time your Reels do best. Claude reads your real numbers through Post Social instead of screenshots." },
    { q: "Does this work in Claude Code?", a: "Yes. A connector added in Claude also works in Claude Code when it is signed in with the same plan. You can also add it there with one command, which is in the docs." },
  ],
};
