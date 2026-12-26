import { TOOLS_TITLE } from "@/lib/free-tools";
import { shareCard } from "@/lib/share-card";

// The share card for the list of free tools, drawn from its title (src/lib/share-card.tsx).
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social: free tools";

export default function ToolsShareImage() {
  return shareCard({ title: TOOLS_TITLE, section: "No sign-up", address: "postsocial.xyz/tools" });
}
