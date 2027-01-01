import { readdirSync, readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { ALTERNATIVES_CONTENT } from "@/content/alternatives";
import { ALTERNATIVES } from "@/lib/alternatives";
import { COMPARISONS } from "@/lib/comparisons";
import { FREE_TOOLS, toolName, toolPath } from "@/lib/free-tools";
import { PRICING_GUIDES } from "@/lib/pricing-guides";
import { PUBLIC_PATHS } from "@/lib/public-pages";
import { RelatedPages, alternativesRelated, comparisonRelated, pricingGuideRelated, toolRelated } from "./related-pages";

vi.mock("@/app/fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("@/app/waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const slug = (href: string) => href.slice(href.lastIndexOf("/") + 1);
const hrefs = (links: { href: string }[]) => links.map(({ href }) => href);
// The pricing guide about the same tool as an alternatives page or a comparison, when there is one.
const guides = (href: string) => PRICING_GUIDES.filter(({ rival }) => rival === slug(href)).map(({ href }) => href);

describe("related pages, built from the lists the pages come from", () => {
  it("gives each alternatives page every other alternatives page, and its comparison and pricing guide when there are any", () => {
    for (const page of ALTERNATIVES) {
      const links = alternativesRelated(page.href);
      const comparison = COMPARISONS.find(({ href }) => slug(href) === slug(page.href));
      expect(hrefs(links), page.href).toEqual([...(comparison ? [comparison.href] : []), ...guides(page.href), ...ALTERNATIVES.filter(({ href }) => href !== page.href).map(({ href }) => href)]);
      expect(hrefs(links)).not.toContain(page.href);
    }
    // One with a comparison and one without, by name, so an empty match would be noticed.
    expect(alternativesRelated("/alternatives/buffer")[0]).toEqual({ href: "/compare/buffer", label: "Post Social vs. Buffer" });
    expect(hrefs(alternativesRelated("/alternatives/manychat")).some((href) => href.startsWith("/compare/"))).toBe(false);
    expect(alternativesRelated("/alternatives/manychat")[0]).toEqual({ href: "/guides/manychat-pricing", label: "ManyChat pricing" });
  });

  it("gives each comparison every other comparison, and its alternatives page and pricing guide when there are any", () => {
    for (const page of COMPARISONS) {
      const links = comparisonRelated(page.href);
      const alternatives = ALTERNATIVES.find(({ href }) => slug(href) === slug(page.href));
      expect(hrefs(links), page.href).toEqual([...(alternatives ? [alternatives.href] : []), ...guides(page.href), ...COMPARISONS.filter(({ href }) => href !== page.href).map(({ href }) => href)]);
      expect(hrefs(links)).not.toContain(page.href);
    }
    expect(comparisonRelated("/compare/buffer")[0]).toEqual({ href: "/alternatives/buffer", label: "Buffer alternatives" });
  });

  it("gives each pricing guide the pages about the same tool, the other guides, then our own prices", () => {
    for (const guide of PRICING_GUIDES) {
      const links = pricingGuideRelated(guide.href);
      const same = [...ALTERNATIVES, ...COMPARISONS].filter(({ href }) => slug(href) === guide.rival).map(({ href }) => href);
      expect(hrefs(links), guide.href).toEqual([...same, ...PRICING_GUIDES.filter(({ href }) => href !== guide.href).map(({ href }) => href), "/pricing"]);
      expect(hrefs(links)).not.toContain(guide.href);
    }
    expect(pricingGuideRelated("/guides/manychat-pricing")).toEqual([{ href: "/alternatives/manychat", label: "ManyChat alternatives" }, { href: "/guides/hootsuite-pricing", label: "Hootsuite pricing" }, { href: "/guides/metricool-pricing", label: "Metricool pricing" }, { href: "/guides/buffer-pricing", label: "Buffer pricing" }, { href: "/pricing", label: "Post Social pricing" }]);
    // A tool with no alternatives page or comparison yet still links to the other guides.
    expect(pricingGuideRelated("/guides/hootsuite-pricing")).toEqual([{ href: "/guides/manychat-pricing", label: "ManyChat pricing" }, { href: "/guides/metricool-pricing", label: "Metricool pricing" }, { href: "/guides/buffer-pricing", label: "Buffer pricing" }, { href: "/pricing", label: "Post Social pricing" }]);
    // A tool with both gets its alternatives page first, then its comparison.
    expect(pricingGuideRelated("/guides/metricool-pricing").map(({ href }) => href)).toEqual(["/alternatives/metricool", "/compare/metricool", "/guides/manychat-pricing", "/guides/hootsuite-pricing", "/guides/buffer-pricing", "/pricing"]);
    expect(pricingGuideRelated("/guides/buffer-pricing").map(({ href }) => href)).toEqual(["/alternatives/buffer", "/compare/buffer", "/guides/manychat-pricing", "/guides/hootsuite-pricing", "/guides/metricool-pricing", "/pricing"]);
  });

  it("gives each free tool every other tool, then the connect guides", () => {
    for (const tool of FREE_TOOLS) {
      const links = toolRelated(tool.slug);
      expect(links.slice(0, -1)).toEqual(FREE_TOOLS.filter((other) => other.slug !== tool.slug).map((other) => ({ href: toolPath(other.slug), label: toolName(other) })));
      expect(links.at(-1)).toEqual({ href: "/connect", label: expect.stringMatching(/^Connect Claude.* to your social accounts$/) });
    }
  });

  it("links only to public pages, so every one of these pages is linked from its neighbours", () => {
    const all = [...ALTERNATIVES.flatMap(({ href }) => alternativesRelated(href)), ...COMPARISONS.flatMap(({ href }) => comparisonRelated(href)), ...PRICING_GUIDES.flatMap(({ href }) => pricingGuideRelated(href)), ...FREE_TOOLS.flatMap(({ slug }) => toolRelated(slug))];
    for (const { href, label } of all) {
      expect(PUBLIC_PATHS, href).toContain(href);
      expect(label.length).toBeGreaterThan(3);
    }
    const linked = new Set(hrefs(all));
    for (const href of [...ALTERNATIVES.map(({ href }) => href), ...COMPARISONS.map(({ href }) => href), ...PRICING_GUIDES.map(({ href }) => href), ...FREE_TOOLS.map(({ slug }) => toolPath(slug))]) expect(linked, href).toContain(href);
  });
});

describe("RelatedPages", () => {
  it("shows a heading and a list of links", () => {
    render(<RelatedPages links={[{ href: "/compare/buffer", label: "Post Social vs. Buffer" }, { href: "/alternatives/postiz", label: "Postiz alternatives" }]} />);
    const block = within(screen.getByRole("region", { name: "Related pages" }));
    expect(block.getByRole("heading", { level: 2, name: "Related pages" })).toBeInTheDocument();
    expect(block.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Post Social vs. Buffer", "/compare/buffer"], ["Postiz alternatives", "/alternatives/postiz"]]);
  });

  it("shows nothing when there is nothing to link", () => {
    const { container } = render(<RelatedPages links={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("where the block sits", () => {
  // Questions, then the related pages, then the last button band.
  const inPlace = (main: HTMLElement) => {
    const block = within(main).getByRole("region", { name: "Related pages" });
    const bands = within(main).getAllByRole("complementary");
    expect(within(main).getByRole("heading", { name: "Questions and answers" }).compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.compareDocumentPosition(bands.at(-1)!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.nextElementSibling).toBe(bands.at(-1));
    return within(block).getAllByRole("link").map((link) => link.getAttribute("href"));
  };

  it("is on every alternatives page, just above the last call to action", async () => {
    const { AlternativesArticle, alternativesPath } = await import("@/components/compare/alternatives-article");
    for (const content of ALTERNATIVES_CONTENT) {
      const { unmount } = render(<AlternativesArticle content={content} />);
      expect(inPlace(screen.getByRole("main"))).toEqual(hrefs(alternativesRelated(alternativesPath(content.slug))));
      unmount();
    }
    const { default: PostizAlternatives } = await import("@/app/alternatives/postiz/page");
    render(<PostizAlternatives />);
    expect(inPlace(screen.getByRole("main"))).toEqual(hrefs(alternativesRelated("/alternatives/postiz")));
  });

  it("is on every pricing guide, just above the last call to action", async () => {
    const { PricingArticle, pricingPath } = await import("@/components/compare/pricing-article");
    const { PRICING_CONTENT } = await import("@/content/pricing-guides");
    for (const content of PRICING_CONTENT) {
      const { unmount } = render(<PricingArticle content={content} />);
      expect(inPlace(screen.getByRole("main"))).toEqual(hrefs(pricingGuideRelated(pricingPath(content))));
      unmount();
    }
  });

  // Each comparison is a page of its own, so the list of them is read from the folder: a new
  // comparison page has to carry the block too. To fix a failure here, add
  // <RelatedPages links={comparisonRelated(PATH)} /> above the page's last <StartBand>.
  const comparisonPages = readdirSync("src/app/compare", { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);

  it("is on every comparison page, just above the last call to action", async () => {
    expect(comparisonPages.map((name) => `/compare/${name}`).sort()).toEqual(COMPARISONS.map(({ href }) => href).sort());
    const pages = import.meta.glob<{ default: () => ReactElement }>("/src/app/compare/*/page.tsx");
    for (const name of comparisonPages) {
      const source = readFileSync(`src/app/compare/${name}/page.tsx`, "utf8");
      expect(source, name).toContain("<RelatedPages links={comparisonRelated(PATH)} />");
      const { default: Page } = await pages[`/src/app/compare/${name}/page.tsx`]();
      const { unmount } = render(<Page />);
      expect(inPlace(screen.getByRole("main")), name).toEqual(hrefs(comparisonRelated(`/compare/${name}`)));
      unmount();
    }
  });
});
