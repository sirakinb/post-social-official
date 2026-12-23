import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell } from "@/components/blog/blog-parts";
import { SchedulerLogos } from "@/components/scheduler-logo";
import { Label } from "@/components/landing/site-chrome";
import { ALTERNATIVES } from "@/lib/alternatives";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Alternatives to ManyChat, Buffer, Metricool, Blotato and Postiz · Post Social",
  description: "Short lists of tools to consider instead of the one you use now, with prices taken from each tool's own pricing page.",
  alternates: { canonical: `${SITE}/alternatives`, types: { "text/markdown": `${SITE}/markdown/alternatives` } },
};

export default function AlternativesPage() {
  return (
    <BlogShell>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:px-8 md:pb-32 md:pt-20">
        <Label>Alternatives</Label>
        <h1 className="lp-h2 mt-3">Looking for <span className="lp-display lp-ink">something else?</span></h1>
        <p className="mt-4 max-w-xl leading-relaxed text-[#FAF6F0]/65">
          Pick the tool you use now to see what else is worth trying, what each one is best for and what it costs.
        </p>
        <ul className="mt-10 grid gap-4">
          {ALTERNATIVES.map(({ href, title, summary, logos }) => (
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
