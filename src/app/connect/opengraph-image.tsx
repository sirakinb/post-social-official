import { CONNECT_TITLE } from "@/lib/connect-guides";
import { shareCard } from "@/lib/share-card";

// The share card for the list of connect guides, drawn from its title (src/lib/share-card.tsx).
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social: connect guides";

export default function ConnectShareImage() {
  return shareCard({ title: CONNECT_TITLE, section: "Connect guides", address: "postsocial.xyz/connect" });
}
