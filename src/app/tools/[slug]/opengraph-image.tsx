import { FREE_TOOLS, TOOLS_TITLE, freeTool, toolName } from "@/lib/free-tools";
import { shareCard } from "@/lib/share-card";

// The share card for a free tool, drawn from its name (src/lib/share-card.tsx).
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social: free tool";
export const generateStaticParams = () => FREE_TOOLS.map(({ slug }) => ({ slug }));

export default async function ToolShareImage({ params }: { params: Promise<{ slug: string }> }) {
  const tool = freeTool((await params).slug);
  return shareCard({ title: tool ? `Free ${toolName(tool)}` : TOOLS_TITLE, section: "Free tool", address: "postsocial.xyz/tools" });
}
