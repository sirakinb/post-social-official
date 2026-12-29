import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell } from "@/components/blog/blog-parts";
import { SchedulerLogos } from "@/components/scheduler-logo";
import { Label } from "@/components/landing/site-chrome";
import { GUIDES_DESCRIPTION, GUIDES_PATH, GUIDES_TITLE, PRICING_GUIDES } from "@/lib/pricing-guides";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `${GUIDES_TITLE}: what social media tools cost · Post Social`,
  description: GUIDES_DESCRIPTION,
  alternates: { canonical: `${SITE}${GUIDES_PATH}`, types: { "text/markdown": `${SITE}${markdownPath(GUIDES_PATH)}` } },
};

export default function PricingGuidesPage() {
  return (
    <BlogShell>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:px-8 md:pb-32 md:pt-20">
        <Label>{GUIDES_TITLE}</Label>
        <h1 className="lp-h2 mt-3">What does it <span className="lp-display lp-ink">really cost?</span></h1>
        <p className="mt-4 max-w-xl leading-relaxed text-[#FAF6F0]/65">
          Pick a tool to see what each of its plans costs, what the free plan or trial covers and which fees come on top, read from its own pricing page.
        </p>
        <ul className="mt-10 grid gap-4">
          {PRICING_GUIDES.map(({ href, title, summary, logos }) => (
            <li key={href}>
              <Link href={href} className="lp-card group flex items-center gap-5 p-6 transition hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-[#FFC48A]">
                <div>
                  <SchedulerLogos names={logos} className="size-9 rounded-[9px]" />
                  <h2 className="mt-4 text-xl font-medium tracking-tight">{title}</h2>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65">{summary}</p>
                </div>
                <span aria-hidden="true" className="ml-auto text-2xl text-[#FFC48A] motion-safe:transition-transform motion-safe:group-hover:translate-x-1">→</span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </BlogShell>
  );
}
