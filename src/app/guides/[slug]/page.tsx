import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PricingArticle, pricingPath } from "@/components/compare/pricing-article";
import { PRICING_CONTENT } from "@/content/pricing-guides";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";

// Every pricing guide with a file in src/content/pricing-guides. Anything else is a 404.
export const dynamicParams = false;
export const generateStaticParams = () => PRICING_CONTENT.map(({ slug }) => ({ slug }));

type Props = { params: Promise<{ slug: string }> };
const find = async (params: Props["params"]) => {
  const { slug } = await params;
  return PRICING_CONTENT.find((content) => content.slug === slug);
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const content = await find(params);
  if (!content) return {};
  const path = pricingPath(content);
  const title = `${content.title} · Post Social`;
  return {
    title,
    description: content.description,
    alternates: { canonical: `${SITE}${path}`, types: { "text/markdown": `${SITE}${markdownPath(path)}` } },
    openGraph: { title, description: content.description, siteName: "Post Social", type: "article", url: `${SITE}${path}` },
    twitter: { card: "summary_large_image", title, description: content.description },
  };
}

export default async function PricingGuidePage({ params }: Props) {
  const content = await find(params);
  if (!content) notFound();
  return <PricingArticle content={content} />;
}
