import { CONNECT_GUIDES, CONNECT_TITLE, connectGuide, connectName } from "@/lib/connect-guides";
import { shareCard } from "@/lib/share-card";

// The share card for a connect guide, drawn from its title (src/lib/share-card.tsx).
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social: connect guide";
export const generateStaticParams = () => CONNECT_GUIDES.map(({ slug }) => ({ slug }));

export default async function ConnectGuideShareImage({ params }: { params: Promise<{ slug: string }> }) {
  const guide = connectGuide((await params).slug);
  return shareCard({ title: guide ? connectName(guide) : CONNECT_TITLE, section: "Connect guides", address: "postsocial.xyz/connect" });
}
