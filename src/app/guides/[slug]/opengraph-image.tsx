import { PRICING_CONTENT } from "@/content/pricing-guides";
import { GUIDES_TITLE } from "@/lib/pricing-guides";
import { shareCard } from "@/lib/share-card";

// The share card for a pricing guide, drawn from its name (src/lib/share-card.tsx). The name is
// the page's heading, written out here so the card does not load the page's own code; a test
// keeps the two the same.
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social: pricing guides";
export const generateStaticParams = () => PRICING_CONTENT.map(({ slug }) => ({ slug }));

export default async function PricingGuideShareImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const content = PRICING_CONTENT.find((page) => page.slug === slug);
  return shareCard({ title: content ? `${content.tool} pricing` : GUIDES_TITLE, section: GUIDES_TITLE, address: "postsocial.xyz/guides" });
}
