import { MCP_TITLE } from "@/lib/mcp-pages";
import { shareCard } from "@/lib/share-card";

// The share card for the list of MCP server pages, drawn from its title (src/lib/share-card.tsx).
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social: MCP server";

export default function McpShareImage() {
  return shareCard({ title: MCP_TITLE, section: "MCP server", address: "postsocial.xyz/mcp-servers" });
}
