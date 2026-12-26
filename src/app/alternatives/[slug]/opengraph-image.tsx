import { ALTERNATIVES_CONTENT } from "@/content/alternatives";
import { shareCard } from "@/lib/share-card";

// The share card for an alternatives page, drawn from its title (src/lib/share-card.tsx). The
// title is the page's heading, written out here so the card does not load the page's own code;
// a test keeps the two the same.
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social: alternatives";
export const generateStaticParams = () => ALTERNATIVES_CONTENT.map(({ slug }) => ({ slug }));

export default async function AlternativesShareImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const content = ALTERNATIVES_CONTENT.find((page) => page.slug === slug);
  return shareCard({ title: content ? `${content.alternatives.length} best ${content.tool} alternatives` : "Alternatives, compared", section: "Alternatives", address: "postsocial.xyz/alternatives" });
}
