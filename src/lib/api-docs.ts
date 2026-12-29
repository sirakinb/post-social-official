// What the docs page and /llms.txt say about the API, built from the same operations list
// the REST API and MCP server use, so the docs always match the server.
import { ALTERNATIVES } from "@/lib/alternatives";
import { COMPARISONS } from "@/lib/comparisons";
import { CONNECT_DESCRIPTION, CONNECT_GUIDES, CONNECT_PATH, CONNECT_TITLE, connectName, connectPath } from "@/lib/connect-guides";
import { accessLevel, availableOperations, VIDEO_COVERS_HELP } from "../../backend/lib/api/operations";
import type { Platform } from "../../backend/lib/connections/platforms";

import { BLOG_POSTS, blogPath } from "@/lib/blog";
import { FREE_TOOLS, TOOLS_DESCRIPTION, TOOLS_PATH, TOOLS_TITLE, toolName, toolPath } from "@/lib/free-tools";
import { MCP_DESCRIPTION, MCP_PAGES, MCP_PATH, MCP_TITLE, mcpName, mcpPath } from "@/lib/mcp-pages";
import { GUIDES_DESCRIPTION, GUIDES_PATH, GUIDES_TITLE, PRICING_GUIDES } from "@/lib/pricing-guides";
import { SKILL_PAGES, SKILLS_DESCRIPTION, SKILLS_PATH, SKILLS_TITLE, skillPath } from "@/lib/skill-pages";
import { automationNote, xPriceText } from "@/lib/pricing";
import { SITE } from "@/lib/site";

export { SITE };
export const MCP_URL = `${SITE}/mcp`;
export const API_URL = `${SITE}/api/v1`;

export function documentedOperations() {
  // Stats operations are listed when either source is on: platforms' own APIs or public pages.
  const list = (value: string | undefined) => (value ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  const analyticsPlatforms = [...new Set([...list(process.env.ANALYTICS_PLATFORMS), ...list(process.env.ANALYTICS_PUBLIC_PLATFORMS)])] as Platform[];
  // The Inbox tools (comments, DMs, contacts, automations) are always listed: the Inbox has been
  // open to everyone since November 21, 2026, and the website has no switch of its own for it.
  return availableOperations({ analyticsPlatforms, inbox: { all: true, workspaces: [] } }).map((op) => ({
    name: op.name,
    title: op.title,
    description: op.description,
    method: op.method,
    path: `/api${op.path}`,
    cli: `postsocial ${op.name.replace(/_/g, "-")}`,
    destructive: Boolean(op.destructive),
    readOnly: Boolean(op.readOnly),
    access: accessLevel(op),
    options: Object.entries(op.input.properties).map(([name, schema]) => ({
      name,
      required: (op.input.required ?? []).includes(name),
      type: String((schema as { type?: string }).type ?? "string"),
      description: String((schema as { description?: string }).description ?? ""),
    })),
  }));
}

export function llmsText() {
  const ops = documentedOperations();
  return [
    "# Post Social",
    "",
    "> Post Social connects an AI to a person's social accounts (Instagram, Facebook Pages, Threads, YouTube, TikTok, LinkedIn, Bluesky, X) so the AI can publish, schedule and track posts as the person directs.",
    "",
    "## Connect",
    `- MCP server (streamable HTTP): ${MCP_URL}. Sign-in is OAuth 2.1 with dynamic client registration and PKCE (discovery at ${SITE}/.well-known/oauth-protected-resource/mcp), or send an API key: Authorization: Bearer ps_live_... Scopes: posts (read and post) or posts.read (read only; the person can also choose read only on the sign-in screen).`,
    `- REST API: ${API_URL}; OpenAPI 3.1 at ${API_URL}/openapi.json. Errors are {"error":{"code","message"}}; writes accept an Idempotency-Key header.`,
    "- CLI: npx postsocial login, then npx postsocial <command> (JSON in, JSON out). npx postsocial upload --file ./clip.mp4 uploads local media.",
    `- Docs for people: ${SITE}/docs`,
    `- Every public page is also available as Markdown: send Accept: text/markdown, or open ${SITE}/markdown plus the page's path (e.g. ${SITE}/markdown/docs/quickstart).`,
    "",
    "## How to post",
    "1. list_social_accounts for account ids and limits.",
    "2. Media must be in Post Social and ready: import_media from a public link (poll get_media), or upload with the CLI.",
    "3. validate_post, then create_post with scheduled_at (ISO 8601; one call per post for a series), or publish: \"now\" to send right away. Without either, create_post only saves a draft and posts nothing.",
    "4. TikTok posts go direct by default (set privacy_level to the audience the person asked for), or to the creator's TikTok inbox: per post with delivery_mode, or per account with set_tiktok_delivery.",
    "5. A post is live only when list_post_results shows published with a live_url.",
    "",
    "## Comments, DMs and automations",
    "- Comments and DMs come from the person's connected Instagram accounts and Facebook Pages: list_comments, list_conversations, list_contacts.",
    "- Replies go to real people, so send only what the person asked for: reply_to_comment, dm_commenter (one DM per comment, within 7 days of it: check can_dm) and send_message (only within 24 hours of the person's last message: check can_reply).",
    `- create_automation sets up an automation: when someone comments a keyword, Post Social DMs them; with trigger it starts from a DM with a keyword, a story reply or a story mention instead. Only when the person asked for it. What automated DMs cost: ${SITE}/docs/billing. The guide to send the person: ${SITE}/docs/automations`,
    "- An automation can run steps after the first DM: require_follow (Instagram) sends the links only to people who follow the account, collect_email asks for their email and saves it on the contact. The first DM then carries a button, and the links go with reward_message once the steps are passed. get_automation shows how far each person got and the emails collected.",
    "- Collected emails can go to the person's own tools: list_integrations shows the beehiiv publications and Mailchimp audiences they connected, and an automation's lead_destinations names the ones its emails go to. beehiiv and Mailchimp are connected by the person on the Integrations page (never ask for an API key in chat).",
    "",
    "## Video covers",
    `- ${VIDEO_COVERS_HELP}`,
    "",
    "## Pricing",
    `- Connected accounts 1 and 2 are free (no card). Then per account per month: $5 for accounts 3–10, $2.50 for 11–100, $1 for 101 and up; usage based, prorated for the days an account is connected. X posts ${xPriceText()} (a card is needed), under a monthly cap the person sets.${automationNote() ? ` ${automationNote()}` : ""} Details: ${SITE}/docs/billing`,
    "",
    "## Tools (MCP name = REST operationId; CLI command uses hyphens)",
    `Each tool is marked read (changes nothing), write (changes something in the workspace) or sensitive write (sends or changes something public or to other people, acts on someone else's comment, starts automatic sending, removes an account's access or raises a spending limit: ask the person every time). An app connected as read only (OAuth scope posts.read) gets the read tools only. Details: ${SITE}/docs/tools`,
    ...ops.map((op) => `- ${op.name} (${op.method} ${op.path}; ${op.access}): ${op.description}`),
    "",
    "## Blog",
    ...BLOG_POSTS.map((post) => `- [${post.title}](${SITE}${blogPath(post.slug)}): ${post.description}`),
    "",
    "## Guides and comparisons",
    `- [${CONNECT_TITLE}](${SITE}${CONNECT_PATH}): ${CONNECT_DESCRIPTION}`,
    ...CONNECT_GUIDES.map((guide) => `- [${connectName(guide)}](${SITE}${connectPath(guide.slug)}): ${guide.description}`),
    `- [${MCP_TITLE}](${SITE}${MCP_PATH}): ${MCP_DESCRIPTION}`,
    ...MCP_PAGES.map((page) => `- [${mcpName(page)}](${SITE}${mcpPath(page.slug)}): ${page.description}`),
    ...[...ALTERNATIVES, ...COMPARISONS].map((page) => `- [${page.title}](${SITE}${page.href}): ${page.summary}`),
    `- [${GUIDES_TITLE}](${SITE}${GUIDES_PATH}): ${GUIDES_DESCRIPTION}`,
    ...PRICING_GUIDES.map((page) => `- [${page.title}](${SITE}${page.href}): ${page.summary}`),
    "",
    "## Free tools (no account needed)",
    `- [${TOOLS_TITLE}](${SITE}${TOOLS_PATH}): ${TOOLS_DESCRIPTION}`,
    ...FREE_TOOLS.map((tool) => `- [${toolName(tool)}](${SITE}${toolPath(tool.slug)}): ${tool.description}`),
    "",
    "## Skills (prompts to paste into an AI agent, no account needed)",
    `- [${SKILLS_TITLE}](${SITE}${SKILLS_PATH}): ${SKILLS_DESCRIPTION}`,
    ...SKILL_PAGES.map((skill) => `- [${skill.title}](${SITE}${skillPath(skill.slug)}): ${skill.description}`),
    "",
  ].join("\n");
}
