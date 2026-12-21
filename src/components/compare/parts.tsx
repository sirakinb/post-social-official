import type { ReactNode } from "react";
import { PrimaryCta } from "@/components/landing/site-chrome";
import { SITE } from "@/lib/site";

// Shared pieces of the comparison (/compare/...) and alternatives (/alternatives/...) pages.
// Each page follows the same order: the tool the reader uses now and why people leave it,
// what Post Social does about each of those reasons, the details, then questions and a button.

export const H2 = "mt-14 text-2xl font-semibold";
export const BULLETS = "mt-4 list-disc space-y-2.5 pl-5 marker:text-[#FFC48A]/80";

// Where a figure was read. It follows every price and limit that isn't ours to state.
export function Source({ url }: { url: string }) {
  return <a className="text-xs text-[#cbb4ff] underline underline-offset-4 [overflow-wrap:anywhere]" href={`https://${url}`}>{url}</a>;
}

// The button band: once after the case is made, once at the end of the page.
export function StartBand({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <aside aria-label={heading} className="lp-card mt-12 p-6 text-center md:p-8">
      <p className="text-xl font-medium tracking-[-0.02em]">{heading}</p>
      <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-[#FAF6F0]/65">{children}</p>
      <div className="mt-5"><PrimaryCta /></div>
    </aside>
  );
}

export type Question = { q: string; a: string };

export function Questions({ items }: { items: Question[] }) {
  return (
    <section aria-labelledby="questions">
      <h2 id="questions" className={H2}>Questions and answers</h2>
      <div className="mt-5 space-y-3">
        {items.map((item) => (
          <div key={item.q} className="lp-card p-5">
            <h3 className="font-medium text-[#FAF6F0]">{item.q}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65">{item.a}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

// Structured data for search engines and AI answers: where the page sits, its questions and,
// on an alternatives page, the ranked list.
export function pageJsonLd({ path, name, crumbs, questions, ranked }: { path: string; name: string; crumbs: { name: string; path: string }[]; questions: Question[]; ranked?: string[] }) {
  const url = `${SITE}${path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`, itemListElement: [...crumbs, { name, path }].map((crumb, i) => ({ "@type": "ListItem", position: i + 1, name: crumb.name, item: `${SITE}${crumb.path}` })) },
      { "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: questions.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })) },
      ...(ranked ? [{ "@type": "ItemList", "@id": `${url}#list`, name, numberOfItems: ranked.length, itemListElement: ranked.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item })) }] : []),
    ],
  };
}
