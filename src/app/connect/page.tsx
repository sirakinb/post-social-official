import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell } from "@/components/blog/blog-parts";
import { Label } from "@/components/landing/site-chrome";
import { CONNECT_DESCRIPTION, CONNECT_GUIDES, CONNECT_PATH, CONNECT_TITLE, connectName, connectPath } from "@/lib/connect-guides";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";

const title = "Connect Claude and ChatGPT to Instagram, TikTok and LinkedIn · Post Social";
const url = `${SITE}${CONNECT_PATH}`;

export const metadata: Metadata = {
  title,
  description: CONNECT_DESCRIPTION,
  alternates: { canonical: url, types: { "text/markdown": `${SITE}${markdownPath(CONNECT_PATH)}` } },
  openGraph: { title, description: CONNECT_DESCRIPTION, siteName: "Post Social", type: "website", url },
  twitter: { card: "summary_large_image", title, description: CONNECT_DESCRIPTION },
};

// The list of guides, built from the same list as their pages (src/lib/connect-guides.ts).
export default function ConnectGuidesPage() {
  return (
    <BlogShell>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:px-8 md:pb-32 md:pt-20">
        <Label>Guides</Label>
        <h1 className="lp-h2 mt-3">{CONNECT_TITLE}</h1>
        <p className="mt-4 max-w-xl leading-relaxed text-[#FAF6F0]/65">Pick the AI you use and the network you post to. Each guide has the steps, things to ask and what it can&apos;t do.</p>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2">
          {CONNECT_GUIDES.map((guide) => (
            <li key={guide.slug}>
              <article className="lp-card relative h-full p-6 transition hover:bg-white/[0.06]">
                <h2 className="text-lg font-medium tracking-[-0.02em]">
                  <Link href={connectPath(guide.slug)} className="after:absolute after:inset-0 after:rounded-[18px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[#FFC48A]">{connectName(guide)}</Link>
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65">{guide.description}</p>
              </article>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-[#FAF6F0]/65">Using something else? <Link href="/docs/connect" className="underline">Steps for Claude Code, Codex, Grok and other AI apps</Link>.</p>
      </main>
    </BlogShell>
  );
}
