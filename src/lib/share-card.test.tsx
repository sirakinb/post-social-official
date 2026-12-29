// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { alternativesName } from "@/components/compare/alternatives-article";
import { pricingName } from "@/components/compare/pricing-article";
import { ALTERNATIVES_CONTENT } from "@/content/alternatives";
import { PRICING_CONTENT } from "@/content/pricing-guides";
import { BLOG_POSTS, BLOG_TITLE, postDay } from "./blog";
import { CONNECT_GUIDES, CONNECT_TITLE, connectName } from "./connect-guides";
import { FREE_TOOLS, TOOLS_TITLE, toolName } from "./free-tools";
import { MCP_PAGES, MCP_TITLE, mcpName } from "./mcp-pages";
import { GUIDES_TITLE } from "./pricing-guides";
import { ShareCardArt, contentType, size } from "./share-card";
import { SKILL_PAGES, SKILLS_TITLE } from "./skill-pages";

// The picture itself is drawn by Next when the site is built. Here the drawing is kept as it
// was handed over, so the words on each card can be read.
vi.mock("@/app/fonts", () => ({ Fraunces: { variable: "font-fraunces" }, GeistPixelGrid: { variable: "font-pixel" } }));
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(public element: ReactElement, public options: unknown) {}
  },
}));

type Card = { element: ReactElement; options: unknown };
type CardModule = { default: (props: { params: Promise<{ slug: string }> }) => Card | Promise<Card>; alt: string; size: unknown; contentType: string; generateStaticParams?: () => { slug: string }[] };

const words = (card: Card) => renderToStaticMarkup(card.element).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
// The mock above changes what a card file returns, so each is read as the shape it has here.
const card = async (module: Promise<unknown>) => (await module) as CardModule;
const draw = async (module: CardModule, slug = "") => words(await module.default({ params: Promise.resolve({ slug }) }));

describe("the share card", () => {
  it("is 1200 by 630 and shows the site's name, the page's title, its section and its address", () => {
    expect(size).toEqual({ width: 1200, height: 630 });
    expect(contentType).toBe("image/png");
    const text = renderToStaticMarkup(<ShareCardArt title="7 best Buffer alternatives" section="Alternatives" address="postsocial.xyz/alternatives" />);
    for (const part of ["Post Social", "7 best Buffer alternatives", "Alternatives", "postsocial.xyz/alternatives"]) expect(text).toContain(part);
  });
});

describe("each page's share card", () => {
  it("names every alternatives page", async () => {
    const page = await card(import("@/app/alternatives/[slug]/opengraph-image"));
    expect(page.generateStaticParams!()).toEqual(ALTERNATIVES_CONTENT.map(({ slug }) => ({ slug })));
    for (const content of ALTERNATIVES_CONTENT) expect(await draw(page, content.slug)).toContain(alternativesName(content));
  });

  it("names every pricing guide", async () => {
    const page = await card(import("@/app/guides/[slug]/opengraph-image"));
    expect(page.generateStaticParams!()).toEqual(PRICING_CONTENT.map(({ slug }) => ({ slug })));
    for (const content of PRICING_CONTENT) {
      const text = await draw(page, content.slug);
      for (const part of [pricingName(content), GUIDES_TITLE, "postsocial.xyz/guides"]) expect(text).toContain(part);
    }
    expect(await draw(page, "nope")).toContain(GUIDES_TITLE);
  });

  it("names every connect guide, and the list", async () => {
    const page = await card(import("@/app/connect/[slug]/opengraph-image"));
    expect(page.generateStaticParams!()).toEqual(CONNECT_GUIDES.map(({ slug }) => ({ slug })));
    for (const guide of CONNECT_GUIDES) expect(await draw(page, guide.slug)).toContain(connectName(guide));
    expect(await draw(await card(import("@/app/connect/opengraph-image")))).toContain(CONNECT_TITLE);
  });

  it("names every free tool, and the list", async () => {
    const page = await card(import("@/app/tools/[slug]/opengraph-image"));
    expect(page.generateStaticParams!()).toEqual(FREE_TOOLS.map(({ slug }) => ({ slug })));
    for (const tool of FREE_TOOLS) expect(await draw(page, tool.slug)).toContain(`Free ${toolName(tool)}`);
    expect(await draw(await card(import("@/app/tools/opengraph-image")))).toContain(TOOLS_TITLE);
  });

  it("names every skill, and the list", async () => {
    const page = await card(import("@/app/skills/[slug]/opengraph-image"));
    expect(page.generateStaticParams!()).toEqual(SKILL_PAGES.map(({ slug }) => ({ slug })));
    for (const skill of SKILL_PAGES) expect(await draw(page, skill.slug)).toContain(skill.title);
    expect(await draw(await card(import("@/app/skills/opengraph-image")))).toContain(SKILLS_TITLE);
  });

  it("names every MCP server page, and the list", async () => {
    const page = await card(import("@/app/mcp-servers/[slug]/opengraph-image"));
    expect(page.generateStaticParams!()).toEqual(MCP_PAGES.map(({ slug }) => ({ slug })));
    for (const server of MCP_PAGES) expect(await draw(page, server.slug)).toContain(mcpName(server));
    expect(await draw(await card(import("@/app/mcp-servers/opengraph-image")))).toContain(MCP_TITLE);
  });

  it("names every blog post with its day, as before, and the list", async () => {
    const page = await card(import("@/app/blog/[slug]/opengraph-image"));
    for (const post of BLOG_POSTS) {
      const text = await draw(page, post.slug);
      for (const part of [post.title, `Blog / ${post.category}`, postDay(post.publishedAt), "postsocial.xyz/blog"]) expect(text).toContain(part);
    }
    expect(await draw(await card(import("@/app/blog/opengraph-image")))).toContain(BLOG_TITLE);
  });

  it("falls back to the section's own title for an address that is not a page", async () => {
    expect(await draw(await card(import("@/app/connect/[slug]/opengraph-image")), "nope")).toContain(CONNECT_TITLE);
    expect(await draw(await card(import("@/app/blog/[slug]/opengraph-image")), "nope")).toContain(BLOG_TITLE);
  });
});

// A page that sets `openGraph` or `twitter` in its metadata replaces the site's whole entry, so
// the site-wide picture is lost unless the page brings one. This is how eight kinds of page went
// out with no og:image.
describe("pages that write their own share text", () => {
  const pages = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? pages(path.join(dir, entry.name)) : entry.name === "page.tsx" ? [path.join(dir, entry.name)] : []));

  it("each have a share card beside them, for Open Graph and for X", () => {
    const missing = pages("src/app").filter((file) => {
      const source = readFileSync(file, "utf8");
      if (!/\b(openGraph|twitter):\s*\{/.test(source) || /\bimages:/.test(source)) return false;
      const dir = path.dirname(file);
      return !existsSync(path.join(dir, "opengraph-image.tsx")) || !existsSync(path.join(dir, "twitter-image.tsx"));
    });
    expect(missing).toEqual([]);
  });

  it("each card says its size, its type and what it shows", async () => {
    const cards = import.meta.glob<CardModule>("/src/app/**/{opengraph,twitter}-image.tsx");
    expect(Object.keys(cards).length).toBeGreaterThanOrEqual(24);
    for (const [file, load] of Object.entries(cards)) {
      const card = await load();
      expect(card.size, file).toEqual(size);
      expect(card.contentType, file).toBe("image/png");
      expect(card.alt.length, file).toBeGreaterThan(5);
      expect(typeof card.default, file).toBe("function");
      // A card for a page with a slug is built for every page that exists.
      if (file.includes("[slug]")) expect(card.generateStaticParams!().length, file).toBeGreaterThan(0);
    }
  });
});
