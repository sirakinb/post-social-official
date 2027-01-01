import { BLOTATO_PLANS } from "@/content/alternatives/blotato";
import type { BlogPost } from "@/lib/blog";
import { BLOTATO_TRIAL } from "@/lib/blotato-facts";
import { BUFFER_API_LIMITS, BUFFER_ESSENTIALS, BUFFER_FREE } from "@/lib/buffer-facts";
import { METRICOOL_FREE, metricoolPlan } from "@/lib/metricool-facts";
import { NETWORKS, POSTIZ_PLANS } from "@/lib/postiz-facts";
import { FREE_ACCOUNTS, PRICE_BANDS } from "@/lib/pricing";
import { PUBLER_PLANS, PUBLER_TRIAL_DAYS } from "@/lib/publer-facts";
import { ZERNIO_BANDS, ZERNIO_FREE_ACCOUNTS } from "@/lib/zernio-facts";

// Answers the tracked question "What is the best social media scheduler I can use from inside
// Claude or ChatGPT?" (PEN-157). Every tool here was read on its own pages on the day below:
// where it is listed, the plans the connection comes with and what an agent may do through it.
// Prices and plan limits come from the facts files the comparison pages use, so the pages
// agree. When a tool changes, change the facts file, this text and `updatedAt` together. The
// tests in src/lib/blog.test.ts hold the figures to those files.
export const SCHEDULERS_CHECKED = "December 26, 2026";

// The seven, in the order the post lists them. Zernio is listed in ChatGPT only: Claude takes
// its address as a custom connector.
export const SCHEDULERS_LISTED = ["Post Social", "Buffer", "Metricool", "Publer", "Postiz", "Blotato", "Zernio"] as const;

const [solo] = BLOTATO_PLANS;
const [standard] = POSTIZ_PLANS;
const starter = metricoolPlan(METRICOOL_FREE.brands + 1);

export const schedulersInsideClaudeOrChatgpt: BlogPost = {
  slug: "social-media-schedulers-inside-claude-or-chatgpt",
  title: "Social media schedulers you can use inside Claude or ChatGPT",
  description: "Seven social media schedulers you can add from inside Claude or ChatGPT: what your agent can do in each, which plans include it and what each one costs.",
  category: "Guides",
  publishedAt: "2026-12-26T09:00:00-05:00",
  updatedAt: "2026-12-31T23:30:00-05:00",
  answer: `Seven social media schedulers can be added from inside Claude or ChatGPT: ${SCHEDULERS_LISTED.slice(0, -1).join(", ")} and ${SCHEDULERS_LISTED[SCHEDULERS_LISTED.length - 1]}. You add one in the chat app, sign in, and ask your agent to schedule posts. They differ in what the agent may do after that and in the plan you need. Post Social, Buffer, Metricool and Zernio include it on a free plan. Checked on ${SCHEDULERS_CHECKED}.`,
  sections: [
    {
      id: "the-seven",
      heading: "Which schedulers can you add inside Claude or ChatGPT?",
      blocks: [
        { p: `Each signs you in from the chat, with no key to copy. Prices are for monthly billing. Each figure links to its source, read on ${SCHEDULERS_CHECKED}.` },
        { h3: "Post Social" },
        {
          p: `Listed in [Claude's connectors](https://claude.ai/customize/connectors) and [ChatGPT's plugins](https://chatgpt.com/plugins). Your agent schedules and publishes to ${NETWORKS}, reads results, answers comments and DMs, and sets up comment-to-DM automations. All of that is on the [free plan](/pricing): ${FREE_ACCOUNTS} accounts, no card. More accounts are $${PRICE_BANDS[0].perAccount} each a month, less from the eleventh. X posts are billed by use. [Setup steps](/docs/connect).`,
        },
        { h3: "Buffer" },
        {
          p: `Listed in [Claude](https://buffer.com/integrations/claude) and [ChatGPT's plugins](https://buffer.com/integrations/chatgpt), on every plan. [Free](https://buffer.com/pricing) covers ${BUFFER_FREE.channels} channels, ${BUFFER_FREE.scheduledPerChannel} scheduled posts on each, and ${BUFFER_API_LIMITS.free.perDay} requests a day. Your agent creates, edits and deletes posts, saves ideas and reads post metrics. Its [tool list](https://developers.buffer.com/guides/integrations/mcp.html) has none for comments or DMs. Paid plans start at $${BUFFER_ESSENTIALS[0].perChannel} a channel a month.`,
        },
        { h3: "Metricool" },
        {
          p: `Listed in [Claude's connectors](https://help.metricool.com/how-to-connect-metricools-mcp-with-claude-0l84v) and [ChatGPT's apps](https://help.metricool.com/how-to-connect-metricools-mcp-with-chatgpt-0lrl3), on every plan. [Free](https://metricool.com/pricing/) covers ${METRICOOL_FREE.brands} brand and ${METRICOOL_FREE.postsPerMonth} scheduled posts a month, without LinkedIn or X. Your agent schedules posts and reads analytics, competitors and ad campaigns. Inbox messages and comments are [not available through it](https://help.metricool.com/mcp-limits-and-plan-requirements-h72jg). Paid plans start at $${starter.monthly} a month for up to ${starter.brands} brands.`,
        },
        { h3: "Publer" },
        {
          p: `Listed in [Claude's directory](https://publer.com/help/en/article/how-to-connect-claude-with-publers-mcp-1s22vvm/) and [ChatGPT's plugins](https://publer.com/help/en/article/how-to-connect-chatgpt-with-publers-mcp-2pw2bc/), on Business and Enterprise plans only. [Business](https://publer.com/help/en/article/what-is-included-in-publer-business-1c57hsq/) starts at $${PUBLER_PLANS.business.one} a month for one account, with a ${PUBLER_TRIAL_DAYS}-day trial. Your agent drafts, schedules and recycles posts and reads analytics. In ChatGPT it saves drafts unless you ask it to schedule. Replies to comments or DMs: not listed.`,
        },
        { h3: "Postiz" },
        {
          p: `Listed in [Claude's directory](https://postiz.com/claude) and [ChatGPT's](https://postiz.com/chatgpt), on every plan. There is no free plan: a 7-day trial, then [from $${standard.price} a month](https://postiz.com/pricing) for ${standard.channels} channels. Your agent schedules to [more than 30 networks](https://postiz.com/mcp) and reads analytics. The Claude listing leaves out image and video generation. Comment replies are [not offered to agents](https://docs.postiz.com/mcp/introduction). You can also host Postiz yourself.`,
        },
        { h3: "Blotato" },
        {
          p: `Listed in [Claude's connectors](https://www.blotato.com/mcp) and [ChatGPT's plugins](https://www.blotato.com/chatgpt), on paid plans. There is no free plan, and the ${BLOTATO_TRIAL.days}-day trial [leaves out the connection](https://www.blotato.com/pricing). ${solo.name} is $${solo.price} a month with ${solo.accounts} accounts. Your agent publishes to 13 networks, answers Instagram and Facebook comments and DMs, sets up DM automations and makes images and videos. The Claude listing [leaves out the image and video tools](https://help.blotato.com/start-with-an-ai-agent/mcp/setup).`,
        },
        { h3: "Zernio" },
        {
          p: `Listed in [ChatGPT's plugins](https://zernio.com/chatgpt), where it covers posts and analytics only. In Claude you add it [by its address](https://docs.zernio.com/mcp/setup); there your agent also answers comments and DMs and runs ads. The first ${ZERNIO_FREE_ACCOUNTS} accounts are free, then [$${ZERNIO_BANDS[0].perAccount} an account a month](https://zernio.com/pricing) up to ten. Zernio says it is built for developers.`,
        },
      ],
    },
    {
      id: "free-plans",
      heading: "Which ones can you use from a chat for free?",
      blocks: [
        {
          list: [
            `**Post Social:** ${FREE_ACCOUNTS} accounts, no limit on scheduled posts, every agent tool.`,
            `**Zernio:** ${ZERNIO_FREE_ACCOUNTS} accounts, every feature.`,
            `**Buffer:** ${BUFFER_FREE.channels} channels, ${BUFFER_FREE.scheduledPerChannel} scheduled posts on each.`,
            `**Metricool:** ${METRICOOL_FREE.brands} brand, ${METRICOOL_FREE.postsPerMonth} posts a month, no LinkedIn or X.`,
          ],
        },
        { p: "Publer, Postiz and Blotato need a paid plan before your agent can connect." },
      ],
    },
    {
      id: "which-to-pick",
      heading: "Which one fits what you want your agent to do?",
      blocks: [
        {
          list: [
            "**Answer comments and DMs:** Post Social or Blotato in either app, Zernio in Claude. The first two also set up comment-to-DM automations.",
            "**Start with three free channels, or post to Mastodon:** Buffer.",
            "**Report on competitors and ad campaigns:** Metricool.",
            "**Recycle evergreen posts:** Publer.",
            "**Host the scheduler on your own server, or reach more than 30 networks:** Postiz.",
            "**Have the agent make the images and videos too:** Blotato.",
            "**Run ads from Claude:** Zernio.",
          ],
        },
      ],
    },
    {
      id: "not-on-the-list",
      heading: "Which well-known schedulers are not on the list?",
      blocks: [
        { p: "**Hootsuite** has [connectors you add by address](https://www.hootsuite.com/integrations/mcp). Perch, for content, [can't publish or schedule](https://help.hootsuite.com/s/article/perch-mcp-connector): it saves drafts. Parliament [shares posts](https://help.hootsuite.com/s/article/parliament-mcp-connector) your company approved for employees, on [Enterprise](https://www.hootsuite.com/plans)." },
        { p: "**Later** and **Sprout Social:** a connector for Claude or ChatGPT is not listed on [Later's pricing page](https://later.com/pricing/) or [Sprout Social's](https://sproutsocial.com/pricing/)." },
      ],
    },
  ],
  faq: [
    {
      q: "What is the best social media scheduler to use from inside Claude or ChatGPT?",
      a: "It depends on the job. To schedule posts and read results on a free plan: Post Social, Buffer or Metricool, in both apps. To answer comments and DMs too: Post Social or Blotato, and Post Social includes it on the free plan. To host the scheduler yourself: Postiz.",
    },
    {
      q: "Do I need an API key or any code?",
      a: "No. Search for the tool in Claude's connectors or ChatGPT's plugins, add it, then sign in and approve access. Zernio in Claude is the one exception: you paste its address first.",
    },
    {
      q: "Does connecting a scheduler to Claude or ChatGPT cost extra?",
      a: "None of the seven lists a separate charge for the connection. You pay the scheduler's plan where one is needed, and Claude or ChatGPT to its maker.",
    },
    {
      q: "Can my agent post without asking me first?",
      a: "Post Social saves a post with no time as a draft, and an app can be connected as [read only](/docs/safety). Buffer's docs say its create tool can publish immediately. With any of them, ask for a draft first.",
    },
  ],
  related: [
    { href: "/mcp-servers", label: "One MCP server for eight social networks" },
    { href: "/connect", label: "Connect Claude and ChatGPT to Instagram, TikTok and LinkedIn" },
    { href: "/compare", label: "Compare social media schedulers" },
    { href: "/alternatives", label: "Alternatives to ManyChat, Buffer, Metricool, Blotato and Postiz" },
    { href: "/pricing", label: "Post Social pricing" },
    { href: "/blog/where-to-find-post-social", label: "Where to find Post Social: ChatGPT, Claude, Gemini CLI and more" },
  ],
};
