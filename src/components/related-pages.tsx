import Link from "next/link";
import { BULLETS, H2 } from "@/components/compare/parts";
import { ALTERNATIVES } from "@/lib/alternatives";
import { COMPARISONS } from "@/lib/comparisons";
import { CONNECT_GUIDES, CONNECT_PATH } from "@/lib/connect-guides";
import { FREE_TOOLS, toolName, toolPath } from "@/lib/free-tools";
import { PRICING_GUIDES } from "@/lib/pricing-guides";

// The "Related pages" list near the end of an alternatives page, a comparison page, a pricing
// guide and a free tool page, just above the last button band. It gives each of those pages
// links from its neighbours, so readers and search engines can get from one to the next. The
// lists are built from the same lists the pages come from, so a new page is linked without
// another change.

export type RelatedLink = { href: string; label: string };

// "/compare/buffer" and "/alternatives/buffer" are about the same tool.
const tool = (href: string) => href.slice(href.lastIndexOf("/") + 1);
const link = ({ href, title }: { href: string; title: string }): RelatedLink => ({ href, label: title });

// What the tool costs: "/guides/buffer-pricing" for "/compare/buffer" and "/alternatives/buffer".
const pricing = (path: string) => PRICING_GUIDES.filter(({ rival }) => rival === tool(path));

/** For /alternatives/<tool>: the comparison with that tool and its pricing guide when there are any, then the other alternatives pages. */
export function alternativesRelated(path: string): RelatedLink[] {
  return [...COMPARISONS.filter(({ href }) => tool(href) === tool(path)), ...pricing(path), ...ALTERNATIVES.filter(({ href }) => href !== path)].map(link);
}

/** For /compare/<tool>: that tool's alternatives page and its pricing guide when there are any, then the other comparisons. */
export function comparisonRelated(path: string): RelatedLink[] {
  return [...ALTERNATIVES.filter(({ href }) => tool(href) === tool(path)), ...pricing(path), ...COMPARISONS.filter(({ href }) => href !== path)].map(link);
}

/** For /guides/<tool>-pricing: that tool's alternatives page and comparison when there are any, the other pricing guides, then Post Social's own prices. */
export function pricingGuideRelated(path: string): RelatedLink[] {
  const rival = PRICING_GUIDES.find(({ href }) => href === path)?.rival;
  return [
    ...[...ALTERNATIVES, ...COMPARISONS].filter(({ href }) => tool(href) === rival).map(link),
    ...PRICING_GUIDES.filter(({ href }) => href !== path).map(link),
    { href: "/pricing", label: "Post Social pricing" },
  ];
}

const AND = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

/** For /tools/<slug>: the other free tools, then the connect guides. */
export function toolRelated(slug: string): RelatedLink[] {
  const apps = [...new Set(CONNECT_GUIDES.map(({ app }) => app))];
  return [...FREE_TOOLS.filter((other) => other.slug !== slug).map((other) => ({ href: toolPath(other.slug), label: toolName(other) })), { href: CONNECT_PATH, label: `Connect ${AND.format(apps)} to your social accounts` }];
}

export function RelatedPages({ links, heading = "Related pages" }: { links: RelatedLink[]; heading?: string }) {
  if (!links.length) return null;
  return (
    <section aria-labelledby="related-pages">
      <h2 id="related-pages" className={H2}>{heading}</h2>
      <ul className={BULLETS}>
        {links.map(({ href, label }) => <li key={href}><Link href={href} className="underline">{label}</Link></li>)}
      </ul>
    </section>
  );
}
