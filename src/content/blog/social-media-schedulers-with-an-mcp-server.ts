import { BLOTATO_PLANS } from "@/content/alternatives/blotato";
import type { BlogPost } from "@/lib/blog";
import { BLOTATO_POSTS_PER_MINUTE, BLOTATO_SOURCES, BLOTATO_TRIAL } from "@/lib/blotato-facts";
import { BUFFER_API_LIMITS, BUFFER_ESSENTIALS, BUFFER_FREE } from "@/lib/buffer-facts";
import { METRICOOL_FREE, metricoolPlan } from "@/lib/metricool-facts";
import { NETWORKS, POSTIZ_PLANS } from "@/lib/postiz-facts";
import { FREE_ACCOUNTS, PRICE_BANDS } from "@/lib/pricing";
import { PUBLER_PLANS, PUBLER_TRIAL_DAYS } from "@/lib/publer-facts";
import { SITE } from "@/lib/site";
import { ZERNIO_BANDS, ZERNIO_FREE_ACCOUNTS } from "@/lib/zernio-facts";

// Answers the tracked question "Which social media schedulers have an MCP server so my AI agent
// can post for me?" (PEN-157). Where the post on Claude and ChatGPT says where each tool is
// listed, this one is about the server itself: its address, how you sign in, whether you can run
// it yourself and what an agent may do through it. Every tool was read on its own pages on the
// day below. Prices already in the facts files come from there, so the pages agree. When a tool
// changes, change the facts file, this text and `updatedAt` together. The tests in
// src/lib/blog.test.ts hold the figures to those files.
export const MCP_SCHEDULERS_CHECKED = "December 27, 2026";

// The ten whose server can publish and schedule, in the order the post lists them: the four
// that include it on a free plan first.
export const MCP_SCHEDULERS = ["Post Social", "Buffer", "Metricool", "Zernio", "Typefully", "Postiz", "Blotato", "Publer", "Vista Social", "Ayrshare"] as const;

// Each server's address as its maker prints it. Vista Social gives its address inside the app.
// Postiz and Publer print the one that signs you in from the browser.
export const MCP_ADDRESSES: Record<(typeof MCP_SCHEDULERS)[number], string | null> = {
  "Post Social": `${SITE}/mcp`,
  Buffer: "https://mcp.buffer.com/mcp",
  Metricool: "https://ai.metricool.com/mcp",
  Zernio: "https://mcp.zernio.com/v2/mcp",
  Typefully: "https://mcp.typefully.com/mcp",
  Postiz: "https://mcp.postiz.com/mcp-oauth-dynamic",
  Blotato: "https://mcp.blotato.com/mcp",
  Publer: "https://mcp.publer.com",
  "Vista Social": null,
  Ayrshare: "https://api.ayrshare.com/mcp",
};

// Figures for the tools that have no facts file yet, read on the day above. Vista Social's
// pricing page shows the yearly price; Ayrshare's is for monthly billing.
export const VISTA_SOCIAL = { plan: "Professional", yearly: 950, profiles: 15, users: 2, trialDays: 14 } as const;
export const AYRSHARE = { tools: 35, monthly: 149, profiles: 1 } as const;
// Hootsuite was read again on December 31, 2026. Its marketing page shows a prompt that has Perch
// post to X and Instagram; its help article (updated December 7) and developer docs say drafts only.
export const HOOTSUITE = { servers: 4 } as const;
export const ZERNIO_MCP = { tools: 42, platforms: 18 } as const;
export const BLOTATO_MCP = { tools: 36, platforms: 13 } as const;
// From /docs/limits: what one connected app may send.
export const OUR_REQUESTS_PER_MINUTE = 120;

const [solo] = BLOTATO_PLANS;
const [standard] = POSTIZ_PLANS;
const starter = metricoolPlan(METRICOOL_FREE.brands + 1);
const at = (name: (typeof MCP_SCHEDULERS)[number]) => `\`${MCP_ADDRESSES[name]}\``;

export const schedulersWithAnMcpServer: BlogPost = {
  slug: "social-media-schedulers-with-an-mcp-server",
  title: "Social media schedulers that have an MCP server",
  description: "Ten social media schedulers have an MCP server your AI agent can post through. Each one's address, sign-in, plans, price and what the agent can do.",
  category: "Guides",
  publishedAt: "2026-12-27T09:00:00-05:00",
  updatedAt: "2026-12-31T23:30:00-05:00",
  answer: `Ten social media schedulers have an MCP server that lets your AI agent publish and schedule posts: ${MCP_SCHEDULERS.slice(0, -1).join(", ")} and ${MCP_SCHEDULERS[MCP_SCHEDULERS.length - 1]}. Each one is hosted, so you give your agent an address and sign in. Post Social, Buffer, Metricool and Zernio include it on a free plan. Checked on ${MCP_SCHEDULERS_CHECKED}.`,
  sections: [
    {
      id: "the-ten",
      heading: "Which schedulers have an MCP server, and what is its address?",
      blocks: [
        { p: "Prices are for monthly billing unless marked, and each figure links to its source." },
        { h3: "Post Social" },
        {
          p: `${at("Post Social")}, on the [free plan](/pricing): ${FREE_ACCOUNTS} accounts, no card, then $${PRICE_BANDS[0].perAccount} an account a month, less from the eleventh. X posts are billed by use. More than 50 tools: your agent schedules and publishes to ${NETWORKS}, reads results, answers comments and DMs and sets up comment-to-DM automations. An app can be connected as [read only](/docs/safety).`,
        },
        { h3: "Buffer" },
        {
          p: `${at("Buffer")}, on [every plan](https://buffer.com/mcp). Free covers ${BUFFER_FREE.channels} channels with ${BUFFER_FREE.scheduledPerChannel} scheduled posts on each and [${BUFFER_API_LIMITS.free.perDay} requests a day](https://buffer.com/pricing). Paid plans start at $${BUFFER_ESSENTIALS[0].perChannel} a channel a month. [Its tools](https://developers.buffer.com/guides/integrations/mcp.html) create, edit and delete posts, save ideas and read metrics. None reads or answers comments or DMs.`,
        },
        { h3: "Metricool" },
        {
          p: `${at("Metricool")}, on [every plan](https://help.metricool.com/mcp-limits-and-plan-requirements-h72jg). [Free](https://metricool.com/pricing/) covers ${METRICOOL_FREE.brands} brand and ${METRICOOL_FREE.postsPerMonth} scheduled posts a month, without LinkedIn or X. Paid plans start at $${starter.monthly} a month for up to ${starter.brands} brands. Your agent schedules posts and reads analytics, competitors and ad campaigns. Inbox messages and comments are [not available through it](https://help.metricool.com/how-to-connect-metricools-mcp-with-claude-0l84v).`,
        },
        { h3: "Zernio" },
        {
          p: `${at("Zernio")}, on [every account](https://zernio.com/pricing): the first ${ZERNIO_FREE_ACCOUNTS} accounts are free, then $${ZERNIO_BANDS[0].perAccount} an account a month up to ten. [${ZERNIO_MCP.tools} tools](https://zernio.com/mcp) cover posts on ${ZERNIO_MCP.platforms} platforms, analytics, comments, DMs and ads. Two more reach the rest of its API.`,
        },
        { h3: "Typefully" },
        {
          p: `${at("Typefully")}. Your agent [drafts, edits and schedules](https://support.typefully.com/en/articles/13128440-typefully-mcp-server) posts for X, LinkedIn, Threads, Bluesky and Mastodon. The plans it comes with, analytics and replies: not listed there. Prices are on [its pricing page](https://typefully.com/pricing).`,
        },
        { h3: "Postiz" },
        {
          p: `${at("Postiz")}, on [every plan](https://postiz.com/pricing). There is no free plan: a 7-day trial, then from $${standard.price} a month for ${standard.channels} channels. [Its tools](https://docs.postiz.com/mcp/introduction) schedule and publish posts, read analytics and make images and videos. Reading or answering comments is not offered to agents.`,
        },
        { h3: "Blotato" },
        {
          p: `${at("Blotato")}, on [paid plans](https://www.blotato.com/pricing) only: the ${BLOTATO_TRIAL.days}-day trial leaves it out. ${solo.name} is $${solo.price} a month with ${solo.accounts} accounts. [${BLOTATO_MCP.tools} tools](https://www.blotato.com/mcp) publish to ${BLOTATO_MCP.platforms} platforms, read analytics, answer Instagram and Facebook comments and DMs, set up DM automations and make images and videos.`,
        },
        { h3: "Publer" },
        {
          p: `${at("Publer")}, on [Business and Enterprise](https://publer.com/help/en/article/how-to-set-up-and-use-publers-mcp-server-14orlq0) only. [Business](https://publer.com/help/en/article/what-is-included-in-publer-business-1c57hsq/) starts at $${PUBLER_PLANS.business.one} a month for one account, with a ${PUBLER_TRIAL_DAYS}-day trial. Your agent [schedules, publishes and recycles posts](https://publer.com/help/en/article/how-to-connect-chatgpt-with-publers-mcp-2pw2bc/) and reads analytics. A tool list: not listed.`,
        },
        { h3: "Vista Social" },
        {
          p: `You copy the address from inside the app. It comes with [all paid plans](https://vistasocial.com/integrations/mcp/), which have a ${VISTA_SOCIAL.trialDays}-day trial. A free plan is not listed. [${VISTA_SOCIAL.plan}](https://vistasocial.com/pricing/) is $${VISTA_SOCIAL.yearly} billed yearly for ${VISTA_SOCIAL.profiles} profiles and ${VISTA_SOCIAL.users} users. Vista Social says 100+ tools cover scheduling, analytics, the inbox and reports.`,
        },
        { h3: "Ayrshare" },
        {
          p: `${at("Ayrshare")}. [${AYRSHARE.tools} tools](https://www.ayrshare.com/docs/additional/mcp-action-tools) publish and schedule posts, read analytics and answer comments and messages. The plans it comes with: not listed. [Plans](https://www.ayrshare.com/pricing/) start at $${AYRSHARE.monthly} a month for ${AYRSHARE.profiles} profile.`,
        },
      ],
    },
    {
      id: "sign-in",
      heading: "Do you need an API key?",
      blocks: [
        { p: "Not in a chat app: all ten sign you in from the browser. Nine also take an API key or token, for scripts. Vista Social lists the sign-in only." },
      ],
    },
    {
      id: "run-it-yourself",
      heading: "Can you run the server yourself?",
      blocks: [
        {
          list: [
            "**Postiz:** yes. A Postiz you host [serves the same server](https://docs.postiz.com/mcp/introduction) at `/mcp`.",
            "**Zernio:** yes, as a [local process](https://docs.zernio.com/mcp/setup) started with `uvx`, with the older v1 tools.",
            "**Metricool:** its server's code is [public on GitHub and PyPI](https://help.metricool.com/faqs-about-the-metricool-mcp-1i3w0).",
          ],
        },
        { p: "The other seven list a hosted server only." },
      ],
    },
    {
      id: "no-server-that-posts",
      heading: "Which well-known schedulers did we leave out?",
      blocks: [
        { p: `**Hootsuite** has [${HOOTSUITE.servers} servers](https://www.hootsuite.com/integrations/mcp). Perch [can't publish or schedule](https://help.hootsuite.com/s/article/perch-mcp-connector): it saves drafts. Parliament [does post](https://help.hootsuite.com/s/article/parliament-mcp-connector), but only content your company approved for employees, on [Enterprise](https://www.hootsuite.com/plans).` },
        { p: "**Later** and **Sprout Social:** an MCP server is not listed on [Later's tools page](https://later.com/social-media-ai-tools/) or [Sprout Social's integrations page](https://sproutsocial.com/integrations/)." },
      ],
    },
    {
      id: "which-to-pick",
      heading: "Which server fits what you want your agent to do?",
      blocks: [
        {
          list: [
            "**Answer comments and DMs on a free plan, or connect an app as read only:** Post Social.",
            "**Start free with three channels, or post to Mastodon and Pinterest:** Buffer.",
            "**Track competitors and ad campaigns:** Metricool.",
            `**Run ads, or reach ${ZERNIO_MCP.platforms} platforms:** Zernio.`,
            "**Draft and queue posts for X, LinkedIn and Mastodon:** Typefully.",
            "**Keep everything on your own server:** Postiz.",
            "**Have the agent make the images and videos:** Blotato or Postiz.",
            "**Recycle posts, or repeat them on a schedule:** Publer.",
            "**Give a team one inbox and reports:** Vista Social.",
            "**Build posting into your own product:** Ayrshare.",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      q: "What is an MCP server for social media?",
      a: "An address that gives an AI agent a set of tools, such as create a post or read results. You add it to Claude, ChatGPT or Cursor once, then ask in plain words.",
    },
    {
      q: "Which MCP servers let an agent answer comments and DMs?",
      a: "Post Social and Blotato, on Instagram and Facebook. Zernio, Vista Social and Ayrshare list it too, on networks that vary. Buffer's and Postiz's tool lists have none, and Metricool says its server does not. Publer and Typefully: not listed.",
    },
    {
      q: "How many requests can an agent make?",
      a: `Post Social accepts [${OUR_REQUESTS_PER_MINUTE} requests a minute](/docs/limits) from each connected app. Buffer's Free plan allows ${BUFFER_API_LIMITS.free.perDay} a day. Blotato takes [${BLOTATO_POSTS_PER_MINUTE} new posts a minute](https://${BLOTATO_SOURCES.limits}). Check each tool's docs before a large job.`,
    },
  ],
  related: [
    { href: "/blog/social-media-schedulers-inside-claude-or-chatgpt", label: "Social media schedulers you can use inside Claude or ChatGPT" },
    { href: "/mcp-servers", label: "One MCP server for eight social networks" },
    { href: "/docs/connect", label: "Connect your AI agent: setup steps for each app" },
    { href: "/compare", label: "Compare social media schedulers" },
    { href: "/alternatives", label: "Alternatives to ManyChat, Buffer, Metricool, Blotato and Postiz" },
    { href: "/pricing", label: "Post Social pricing" },
  ],
};
