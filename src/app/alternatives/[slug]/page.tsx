import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlternativesArticle, alternativesPath } from "@/components/compare/alternatives-article";
import { ALTERNATIVES_CONTENT } from "@/content/alternatives";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";

// Every alternatives page with a file in src/content/alternatives. /alternatives/postiz has a
// page of its own; anything else is a 404.
export const dynamicParams = false;
export const generateStaticParams = () => ALTERNATIVES_CONTENT.map(({ slug }) => ({ slug }));

type Props = { params: Promise<{ slug: string }> };
const find = async (params: Props["params"]) => {
  const { slug } = await params;
  return ALTERNATIVES_CONTENT.find((content) => content.slug === slug);
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const content = await find(params);
  if (!content) return {};
  const path = alternativesPath(content.slug);
  const title = `${content.title} · Post Social`;
  return {
    title,
    description: content.description,
    alternates: { canonical: `${SITE}${path}`, types: { "text/markdown": `${SITE}${markdownPath(path)}` } },
    openGraph: { title, description: content.description, siteName: "Post Social", type: "article", url: `${SITE}${path}` },
    twitter: { card: "summary_large_image", title, description: content.description },
  };
}

export default async function AlternativesToPage({ params }: Props) {
  const content = await find(params);
  if (!content) notFound();
  return <AlternativesArticle content={content} />;
}
