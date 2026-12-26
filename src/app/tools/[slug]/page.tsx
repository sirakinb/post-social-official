import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BlogShell, JsonLd, Rich } from "@/components/blog/blog-parts";
import { BioGenerator } from "@/components/free-tools/bio-generator";
import { Label, PrimaryCta } from "@/components/landing/site-chrome";
import { RelatedPages, toolRelated } from "@/components/related-pages";
import { FREE_TOOLS, freeTool, toolJsonLd, toolName, toolPath, toolSubject } from "@/lib/free-tools";
import { BETA_SIGNUP, signupOpen } from "@/lib/insforge/auth-rules";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";

// A free tool page: the tool, a short explainer, four questions and one call to action. Every
// tool in src/lib/free-tools.ts gets this page; anything else is a 404.
export const dynamicParams = false;
export const generateStaticParams = () => FREE_TOOLS.map((tool) => ({ slug: tool.slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tool = freeTool((await params).slug);
  if (!tool) return {};
  const url = `${SITE}${toolPath(tool.slug)}`;
  const title = `Free ${toolName(tool)} · Post Social`;
  return {
    title,
    description: tool.description,
    alternates: { canonical: url, types: { "text/markdown": `${SITE}${markdownPath(toolPath(tool.slug))}` } },
    openGraph: { title, description: tool.description, siteName: "Post Social", type: "website", url },
    twitter: { card: "summary_large_image", title, description: tool.description },
  };
}

export default async function FreeToolPage({ params }: Props) {
  const tool = freeTool((await params).slug);
  if (!tool) notFound();

  return (
    <BlogShell>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:px-8 md:pb-32 md:pt-20">
        <JsonLd data={toolJsonLd(tool)} />
        <div className="text-center">
          <Label>Free tool</Label>
          <h1 className="lp-h2 mt-3">
            <span className="lp-display lp-ink">{toolSubject(tool)}</span> generator
          </h1>
          <p className="mx-auto mt-4 max-w-xl leading-relaxed text-[#FAF6F0]/65">{tool.intro}</p>
        </div>

        <div className="mt-10">
          <BioGenerator name={toolName(tool)} field={tool.field} limit={tool.limit} lineBreaks={tool.lineBreaks} boxes={tool.boxes} />
        </div>

        <section aria-labelledby="how-it-works" className="mt-20">
          <h2 id="how-it-works" className="text-2xl font-medium tracking-[-0.025em] md:text-[1.75rem]">{tool.explainer.heading}</h2>
          <div className="mt-4 space-y-4 text-[16px] leading-[1.75] text-[#FAF6F0]/72">
            {tool.explainer.paragraphs.map((paragraph) => (
              <p key={paragraph}><Rich text={paragraph} /></p>
            ))}
          </div>
        </section>

        <section aria-labelledby="questions" className="mt-20">
          <h2 id="questions" className="text-2xl font-medium tracking-[-0.025em] md:text-[1.75rem]">Questions and answers</h2>
          <div className="mt-5 space-y-3">
            {tool.faq.map((item) => (
              <div key={item.q} className="lp-card p-5">
                <h3 className="font-medium text-[#FAF6F0]">{item.q}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65"><Rich text={item.a} /></p>
              </div>
            ))}
          </div>
        </section>

        <RelatedPages links={toolRelated(tool.slug)} />

        <aside aria-label="Try Post Social" className="lp-card mt-20 p-6 text-center md:p-8">
          <p className="text-xl font-medium tracking-[-0.02em]">{tool.cta.heading}</p>
          <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-[#FAF6F0]/65">{tool.cta.text}</p>
          <div className="mt-5">
            {signupOpen() ? (
              <Link href={BETA_SIGNUP} className="lp-lantern inline-flex h-11 items-center rounded-full px-5 text-sm">
                {tool.cta.button}
              </Link>
            ) : (
              <PrimaryCta />
            )}
          </div>
        </aside>
      </main>
    </BlogShell>
  );
}
