import type { Question } from "@/components/compare/parts";
import { facebook } from "@/content/mcp/facebook";
import { instagram } from "@/content/mcp/instagram";
import { linkedin } from "@/content/mcp/linkedin";
import { tiktok } from "@/content/mcp/tiktok";
import { x } from "@/content/mcp/x";
import { youtube } from "@/content/mcp/youtube";

// What Post Social's MCP server does on one network (/mcp-servers/<slug>). There is one server,
// at /mcp, for all eight networks: each page describes that server on its network, never a
// server of its own. Adding a page here gives it a card on /mcp-servers, a sitemap entry, a
// Markdown version and a line in llms.txt.
export type McpPage = {
  slug: string;
  network: string; // as the network writes its own name: "LinkedIn", "X"
  updated: string; // the day this page's content last changed, as an ISO day ("2026-12-25")
  title: string; // for search results
  description: string; // also the text on its card
  answer: string; // the short answer, first on the page
  scope?: string; // what people often expect and it does not do, said right under the answer
  tools: { name: string; does: string }[]; // tool names as in backend/lib/api/operations.ts
  limits: string[]; // formats and limits, as on /docs/platforms
  cannot: string[];
  prompts: { say: string; then: string }[];
  cost: string;
  questions: Question[]; // plain text: they also go out as structured data
  guides: { label: string; href: string }[]; // the connect guides for this network, if any
};

// How to add the server in one app. The steps are the ones on /docs/connect.
export type McpSetup = { app: string; anchor: string; text: string; code?: string };

export const MCP_PATH = "/mcp-servers";
export const MCP_TITLE = "One MCP server for eight social networks";
export const MCP_DESCRIPTION = "Post Social is one MCP server that lets an AI agent post, schedule and read results on LinkedIn, Instagram, X, YouTube, TikTok, Facebook, Threads and Bluesky.";
export const MCP_UPDATED = "2026-12-25"; // the day the list page itself last changed
export const mcpPath = (slug: string) => `${MCP_PATH}/${slug}`;
export const mcpName = (page: Pick<McpPage, "network">) => `${page.network} MCP server`;

export const MCP_PAGES: McpPage[] = [linkedin, instagram, x, youtube, tiktok, facebook];
export const mcpPage = (slug: string) => MCP_PAGES.find((page) => page.slug === slug);
