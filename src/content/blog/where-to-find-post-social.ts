import type { BlogPost } from "@/lib/blog";

// Only places where Post Social is live today. When another one approves us, add it here and
// set updatedAt. Setup steps stay in /docs/connect, so they are kept in one place. The commands
// and the links into the connect guide are checked in src/lib/blog.test.ts.
export const whereToFindPostSocial: BlogPost = {
  slug: "where-to-find-post-social",
  title: "Where to find Post Social: ChatGPT, Claude, Gemini CLI and more",
  description: "Every place Post Social is listed today, from Claude and ChatGPT to Gemini CLI, Rakazo and OpenClaw, with a link to each and a first thing to ask your agent.",
  category: "Product",
  publishedAt: "2026-12-23T09:00:00-05:00",
  answer:
    "You can now add Post Social from inside Claude, ChatGPT, Codex, Gemini CLI, Rakazo and OpenClaw. It is also in three public directories of tools for AI agents: the official MCP Registry, Glama and mcptry. Pick the app you already use, sign in once, and your agent can schedule, publish and track your posts.",
  sections: [
    {
      id: "which-one",
      heading: "Which one should you use?",
      blocks: [
        { p: "The one you already have open. They all connect to the same Post Social account, so your social accounts, drafts and scheduled posts are the same wherever you ask from. You can connect more than one." },
        {
          list: [
            "**You chat with an AI agent:** Claude or ChatGPT.",
            "**You work in a terminal:** Codex or Gemini CLI.",
            "**You want an agent that works on a schedule:** Rakazo or OpenClaw.",
            "**You are comparing tools, or building something:** the MCP Registry, Glama or mcptry.",
          ],
        },
      ],
    },
    {
      id: "claude-and-chatgpt",
      heading: "How do you add it to Claude or ChatGPT?",
      blocks: [
        { h3: "Claude" },
        { p: "Post Social is in Claude's connectors. Open [claude.ai/customize/connectors](https://claude.ai/customize/connectors), search for Post Social and connect it. On a Team or Enterprise plan, an owner adds it first. Here are the [full steps for Claude](/docs/connect#claude)." },
        { p: "**First thing to ask:** “Look at my last 30 days on Instagram and tell me which three posts did best, and what they have in common.”" },
        { h3: "ChatGPT" },
        { p: "Post Social is in ChatGPT's plugins. Open [chatgpt.com/plugins](https://chatgpt.com/plugins), search for Post Social and install it. Here are the [full steps for ChatGPT](/docs/connect#chatgpt)." },
        { p: "**First thing to ask:** “Turn these notes into one LinkedIn post and one Threads post, and save both as drafts in Post Social.”" },
      ],
    },
    {
      id: "codex-and-gemini-cli",
      heading: "What if you work in a terminal?",
      blocks: [
        { h3: "Codex" },
        { p: "Codex and ChatGPT share one plugin directory. In the Codex CLI, enter `/plugins` and install Post Social. If you installed it in the ChatGPT desktop app, Codex already has it. Here are the [full steps for Codex](/docs/connect#codex)." },
        { p: "**First thing to ask:** “Read this week's release notes and draft a post about the biggest change for X and LinkedIn.”" },
        { h3: "Gemini CLI" },
        { p: "Post Social is in the [Gemini CLI extension gallery](https://geminicli.com/extensions/). The extension connects Post Social and adds a skill that shows Gemini how to post safely:" },
        { code: "gemini extensions install https://github.com/sirakinb/post-social-plugin" },
        { p: "Then start Gemini CLI and run `/mcp auth post-social` to sign in. Here are the [full steps for Gemini CLI](/docs/connect#gemini-cli)." },
        { p: "**First thing to ask:** “What do I have scheduled this week, and which days are empty?”" },
      ],
    },
    {
      id: "rakazo-and-openclaw",
      heading: "What if you want an agent that runs on its own?",
      blocks: [
        { h3: "Rakazo" },
        { p: "Rakazo is an open-source app for bots that can run tasks on a schedule. [Post Social's page on Rakazo](https://rakazo.com/integrations/post-social/) shows what a bot can do with it, and the connect guide has the [full steps for Rakazo](/docs/connect#rakazo)." },
        { p: "**First thing to ask:** “Every morning, tell me how yesterday's posts did and which Instagram comments still need a reply.”" },
        { h3: "OpenClaw" },
        { p: "Our skill is on [ClawHub](https://clawhub.ai/sirakinb/skills/post-social), the place OpenClaw agents get their skills. It teaches your agent to check a post before sending it, and to call it live only once there is a link to show you. Run this in your OpenClaw workspace:" },
        { code: "npx clawhub@latest install post-social" },
        { p: "Then connect your account with the [two commands for OpenClaw](/docs/connect#openclaw)." },
        { p: "**First thing to ask:** “Every Friday, draft three posts for next week from my notes folder and leave them for me to review.”" },
      ],
    },
    {
      id: "directories",
      heading: "Which public directories list Post Social?",
      blocks: [
        { p: "AI agents connect to outside tools through an open standard called MCP. These three directories list the tools that support it. You don't need them to connect, but they are a good way to look before you sign up:" },
        {
          list: [
            "**The official MCP Registry** is the catalog kept by the MCP project itself, and other directories copy from it. We are `xyz.postsocial/post-social` there. We wrote about [what that listing holds](/blog/post-social-official-mcp-registry).",
            "**Glama** shows [every tool Post Social gives an agent](https://glama.ai/mcp/connectors/xyz.postsocial/post-social), and checks that our server is answering.",
            "**mcptry** keeps [a page on our server](https://mcptry.com/servers/xyz.postsocial/post-social) with its own score.",
          ],
        },
      ],
    },
    {
      id: "app-not-listed",
      heading: "What if your app isn't on this list?",
      blocks: [
        { p: "It probably still works. Grok, Meta Muse, Cursor, Claude Code, Google Antigravity and Hermes connect today with one address, and so do most apps that support MCP:" },
        { code: "https://www.postsocial.xyz/mcp" },
        { p: "The [connect guide](/docs/connect) has the steps for each one. If you'd rather skip the agent, the [command line tool](/docs/cli) does the same work from a terminal or a script." },
        { p: "We'll update this page as Post Social goes live in more places." },
      ],
    },
  ],
  faq: [
    { q: "Do I need a separate Post Social account for each app?", a: "No. Sign in to the same Post Social account from each app. Your social accounts, drafts and scheduled posts are shared between them." },
    { q: "Can I let an app look without letting it post?", a: "Yes. When you sign in, choose Read only. The app can then see your posts and results but can't change or publish anything. The [safety guide](/docs/safety) explains both choices." },
    { q: "How do I disconnect an app?", a: "In Post Social, open the page where you connect AI apps, find the app under the ones you signed in to, and disconnect it. Your other apps keep working." },
    { q: "How do I know a listing is really Post Social?", a: "Check that it connects to `www.postsocial.xyz`. In the MCP Registry, our name starts with `xyz.postsocial/`, which only the owner of postsocial.xyz can use." },
  ],
};
