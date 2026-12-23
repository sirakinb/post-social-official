import type { BlogPost } from "@/lib/blog";

// The facts here are checked against the code in src/lib/blog.test.ts: the listing below must
// match server.json, the tool count must hold, and every link to this site must lead somewhere.
export const postSocialOfficialMcpRegistry: BlogPost = {
  slug: "post-social-official-mcp-registry",
  title: "Post Social is now in the official MCP Registry",
  description: "Post Social is listed in the official MCP Registry as xyz.postsocial/post-social. See what the listing holds, how to check it, and how to connect your AI agent.",
  category: "Product",
  publishedAt: "2026-12-05T17:30:00-05:00",
  answer:
    "Post Social is now listed in the official MCP Registry under the name `xyz.postsocial/post-social`. Any AI agent, app or directory that reads the registry can look it up by that name and get the one address it needs, `https://www.postsocial.xyz/mcp`, to schedule, publish and track posts on eight social platforms.",
  sections: [
    {
      id: "what-is-the-mcp-registry",
      heading: "What is the official MCP Registry?",
      blocks: [
        { p: "The Model Context Protocol (MCP) is the open standard AI agents use to connect to outside tools. An MCP server is the thing an agent connects to. Post Social's server is what lets Claude, ChatGPT or any AI agent publish to your social accounts." },
        { p: "The [official MCP Registry](https://registry.modelcontextprotocol.io) is the public catalog of those servers, kept by the MCP project itself. It works like a phone book: each entry gives a server's name, what it does and the address to connect to. Other directories copy from it, so one accurate entry there travels to many places." },
      ],
    },
    {
      id: "what-the-listing-contains",
      heading: "What does Post Social's listing contain?",
      blocks: [
        { p: "The whole listing is one small file, `server.json`, kept in our [public repository](https://github.com/sirakinb/post-social-official). This is what the registry holds for us today, with the two icon links left out:" },
        {
          code: JSON.stringify(
            {
              name: "xyz.postsocial/post-social",
              title: "Post Social",
              description: "Schedule, publish and track social posts on TikTok, Instagram, YouTube, LinkedIn, X and three more.",
              version: "1.0.1",
              websiteUrl: "https://www.postsocial.xyz",
              repository: { url: "https://github.com/sirakinb/post-social-official", source: "github" },
              remotes: [{ type: "streamable-http", url: "https://www.postsocial.xyz/mcp" }],
            },
            null,
            2,
          ),
        },
        {
          list: [
            "**name** is the unique name agents and directories look us up by.",
            "**remotes** is the address an agent connects to. There is nothing to install, because the server runs on our side.",
            "**repository** links the source code, which is public.",
            "**version** goes up each time the listing changes. A test in our code fails if this file and the live server ever disagree.",
          ],
        },
      ],
    },
    {
      id: "why-the-name-is-xyz-postsocial",
      heading: "Why is the name xyz.postsocial/post-social?",
      blocks: [
        { p: "Registry names are web addresses written backwards. `xyz.postsocial` is `postsocial.xyz` in reverse, and `post-social` is the server's own name." },
        { p: "The reason is proof. To publish under a domain's name, you have to show the registry that you control that domain. We did it by adding a record to the DNS settings of postsocial.xyz, which only the domain's owner can do. Nobody else can publish an entry that starts with `xyz.postsocial`." },
        { p: "That prefix is how you tell the real Post Social from a lookalike. Check that the name starts with `xyz.postsocial/` and that the address is on `www.postsocial.xyz`." },
      ],
    },
    {
      id: "how-to-find-it",
      heading: "How do you find Post Social in the registry?",
      blocks: [
        { p: "The registry is open to read, with no account and no key. Search for us by name:" },
        { code: 'curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=postsocial"' },
        { p: "Or ask for the newest version of our entry directly:" },
        { code: 'curl "https://registry.modelcontextprotocol.io/v0.1/servers/xyz.postsocial%2Fpost-social/versions/latest"' },
        { p: "Both answer with the listing above and the date the registry published it. The search shows every version we have published, and the second command shows only the newest." },
      ],
    },
    {
      id: "how-to-connect-your-ai-agent",
      heading: "How do you connect your AI agent?",
      blocks: [
        { p: "Claude and ChatGPT now list Post Social, so there you search for it. Every other app uses the same address: `https://www.postsocial.xyz/mcp`. Most apps then send you to Post Social to sign in and press Allow, so there is no key to copy." },
        { h3: "Claude" },
        { steps: ["Open [claude.ai/customize/connectors](https://claude.ai/customize/connectors).", "Search for Post Social and choose Connect to Claude, or Add.", "Claude opens Post Social. Sign in and press Allow."] },
        { h3: "ChatGPT" },
        { steps: ["Open [chatgpt.com/plugins](https://chatgpt.com/plugins).", "Search for Post Social and install it.", "Choose Connect if ChatGPT asks, sign in to Post Social and press Allow."] },
        { h3: "Claude Code" },
        { p: "Run this, then type `/mcp` in Claude Code and choose Authenticate:" },
        { code: "claude mcp add --transport http post-social https://www.postsocial.xyz/mcp" },
        { h3: "Cursor" },
        { p: "Add this to `~/.cursor/mcp.json`, then press Connect next to Post Social in Cursor's MCP settings:" },
        { code: JSON.stringify({ mcpServers: { "post-social": { url: "https://www.postsocial.xyz/mcp" } } }, null, 2) },
        { p: "Codex, Grok, Meta Muse, Hermes and OpenClaw work too. The steps for each one are in the [connect guide](/docs/connect)." },
      ],
    },
    {
      id: "what-your-agent-can-do",
      heading: "What can your agent do once it is connected?",
      blocks: [
        { p: "Post Social gives an agent more than 50 tools. They cover what you can do in the web app yourself:" },
        {
          list: [
            "**Post and schedule.** Check a post before it goes out, save a draft, publish now or at a set time, reschedule, cancel, and retry a post that failed.",
            "**Media.** Bring in a photo or video from a link, or upload a file, and check that it is ready to post.",
            "**Accounts and profiles.** See which accounts are connected, group them into profiles, and send you a link to connect a new one.",
            "**Stats.** Read how each post did, and how an account is doing over time.",
            "**Comments and messages.** Read and reply to comments and direct messages on Instagram and Facebook Pages, and set up automations that message people who comment.",
            "**Usage and billing.** See what your workspace is using and set monthly limits.",
          ],
        },
        { p: "The eight platforms are Instagram, Facebook Pages, Threads, YouTube Shorts, TikTok, LinkedIn, Bluesky and X. Every tool, with what it takes, is in the [tools reference](/docs/tools)." },
        { p: "You stay in charge. Your agent posts what you tell it to, when you tell it to. Tools that send or delete something are marked that way, so apps that support it ask you to confirm first. You connect your social accounts yourself: an agent can send you the link, but it never signs in for you." },
      ],
    },
    {
      id: "what-is-visible-without-sign-in",
      heading: "What can someone see without signing in?",
      blocks: [
        { p: "Only the list of tools: their names, what each one does and what it takes. Directories ask for that list so they can show what a server offers, and it says nothing our public API description doesn't already say." },
        { p: "Everything else needs you to sign in. Connecting an app, running a tool and reading anything in your workspace all ask for your Post Social account first." },
      ],
    },
    {
      id: "what-comes-next",
      heading: "What comes next?",
      blocks: [
        { p: "When the listing changes, we publish a new version to the registry, and the older versions stay on record there. If you run a directory or build an AI app that reads the registry, our entry is ready to use." },
        { p: "This is also the first post on the Post Social blog. We will use it for product news and for guides on publishing with AI agents. New features keep going in the [changelog](/changelog) too." },
      ],
    },
    {
      id: "how-to-get-started",
      heading: "How do you get started?",
      blocks: [
        {
          steps: [
            "[Start for free](/beta/signup). Your first 2 social accounts are free, with no card needed.",
            "Connect a social account in the web app.",
            "Add `https://www.postsocial.xyz/mcp` to your AI app, using the steps above or the ones in the [connect guide](/docs/connect).",
            "Ask your agent to schedule your first post. The [quickstart](/docs/quickstart) walks through it.",
          ],
        },
      ],
    },
  ],
  faq: [
    { q: "Is Post Social's MCP server free to use?", a: "Yes, to start. Your first 2 social accounts are free, with no card needed. After that you pay per connected account, as shown on the [pricing page](/pricing)." },
    { q: "Do I need an API key to connect?", a: "Not in most apps. Claude, ChatGPT, Cursor, Grok and others send you to Post Social to sign in and approve them. API keys are for scripts, and for apps that only take keys, such as Meta Muse." },
    { q: "Do I have to install anything?", a: "No. The server runs on our side. You add one address, `https://www.postsocial.xyz/mcp`, to your AI app." },
    { q: "Which social platforms can my agent post to?", a: "Instagram, Facebook Pages, Threads, YouTube Shorts, TikTok, LinkedIn, Bluesky and X." },
    { q: "How do I know a registry entry is really Post Social?", a: "The name starts with `xyz.postsocial/` and the address is on `www.postsocial.xyz`. Only the owner of postsocial.xyz can publish under that name." },
    { q: "Can my agent post without asking me?", a: "Your agent does what you direct. If you want to see a post before it goes out, ask your agent to save it as a draft. It is published only when you say so." },
  ],
};
