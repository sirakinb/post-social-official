import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell, JsonLd } from "@/components/blog/blog-parts";
import { Label } from "@/components/landing/site-chrome";
import { FREE_TOOLS, TOOLS_DESCRIPTION, TOOLS_PATH, TOOLS_TITLE, toolName, toolPath, toolsJsonLd, toolSummary } from "@/lib/free-tools";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";

// The list of free tools. It is built from the same list as the tool pages
// (src/lib/free-tools.ts), so a new tool appears here without another change.
const title = `${TOOLS_TITLE} · Post Social`;
const url = `${SITE}${TOOLS_PATH}`;

export const metadata: Metadata = {
  title,
  description: TOOLS_DESCRIPTION,
  alternates: { canonical: url, types: { "text/markdown": `${SITE}${markdownPath(TOOLS_PATH)}` } },
  openGraph: { title, description: TOOLS_DESCRIPTION, siteName: "Post Social", type: "website", url },
  twitter: { card: "summary_large_image", title, description: TOOLS_DESCRIPTION },
};

export default function FreeToolsPage() {
  return (
    <BlogShell>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:px-8 md:pb-32 md:pt-20">
        <JsonLd data={toolsJsonLd()} />
        <Label>No sign-up</Label>
        <h1 className="lp-h2 mt-3">{TOOLS_TITLE}</h1>
        <p className="mt-4 max-w-xl leading-relaxed text-[#FAF6F0]/65">
          Answer four short questions and get a bio or headline that fits the platform&apos;s character limit. Nothing you type is sent anywhere.
        </p>

        <ul className="mt-12 grid gap-4 sm:grid-cols-2">
          {FREE_TOOLS.map((tool) => (
            <li key={tool.slug}>
              <article className="lp-card relative h-full p-6 transition hover:bg-white/[0.06]">
                <h2 className="text-lg font-medium tracking-[-0.02em]">
                  <Link href={toolPath(tool.slug)} className="after:absolute after:inset-0 after:rounded-[18px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[#FFC48A]">
                    {toolName(tool)}
                  </Link>
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65">{toolSummary(tool)}</p>
              </article>
            </li>
          ))}
        </ul>
      </main>
    </BlogShell>
  );
}
