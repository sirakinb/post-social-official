import { MCP_PAGES, MCP_TITLE, mcpName, mcpPage } from "@/lib/mcp-pages";
import { shareCard } from "@/lib/share-card";

// The share card for one network's MCP server page, drawn from its name (src/lib/share-card.tsx).
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social: MCP server";
export const generateStaticParams = () => MCP_PAGES.map(({ slug }) => ({ slug }));

export default async function McpPageShareImage({ params }: { params: Promise<{ slug: string }> }) {
  const page = mcpPage((await params).slug);
  return shareCard({ title: page ? mcpName(page) : MCP_TITLE, section: "MCP server", address: "postsocial.xyz/mcp-servers" });
}
