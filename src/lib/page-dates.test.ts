// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import { ALTERNATIVES } from "./alternatives";
import { BLOG_POSTS, blogPath } from "./blog";
import { CHANGELOG } from "./changelog";
import { COMPARISONS } from "./comparisons";
import { CONNECT_GUIDES, connectPath } from "./connect-guides";
import { DOCS_PAGES } from "./docs-nav";
import { FREE_TOOLS, toolPath } from "./free-tools";
import { MCP_PAGES, MCP_PATH, mcpPath } from "./mcp-pages";
import { newest, pageDate } from "./page-dates";
import { GUIDES_PATH, GUIDES_UPDATED, PRICING_GUIDES } from "./pricing-guides";
import { PUBLIC_PATHS } from "./public-pages";
import { SITE } from "./site";
import { SKILL_PAGES, skillPath } from "./skill-pages";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const path = (url: string) => url.slice(SITE.length) || "/";

describe("when each page last changed", () => {
  it("gives every path in the sitemap a last-changed date", () => {
    const missing = sitemap().filter((entry) => !entry.lastModified).map((entry) => entry.url);
    expect(missing).toEqual([]);
  });

  it("uses real days: written as dates, none ahead of today, and never the time the site was built", () => {
    const tomorrow = Date.now() + 36 * 60 * 60 * 1000;
    for (const entry of sitemap()) {
      const changed = String(entry.lastModified);
      expect(changed, entry.url).toMatch(/^\d{4}-\d{2}-\d{2}($|T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$)/);
      expect(Date.parse(changed), entry.url).toBeLessThan(tomorrow);
      expect(changed).toBe(pageDate(path(entry.url)));
    }
    // Pages from different months, so the dates cannot all be one build's.
    expect(new Set(sitemap().map((entry) => String(entry.lastModified).slice(0, 10))).size).toBeGreaterThan(1);
  });

  it("reads each listed page's day from its own entry", () => {
    const listed: [string, string][] = [
      ...COMPARISONS.map(({ href, updated }): [string, string] => [href, updated]),
      ...ALTERNATIVES.map(({ href, updated }): [string, string] => [href, updated]),
      ...PRICING_GUIDES.map(({ href, updated }): [string, string] => [href, updated]),
      ...CONNECT_GUIDES.map((guide): [string, string] => [connectPath(guide.slug), guide.updated]),
      ...FREE_TOOLS.map((tool): [string, string] => [toolPath(tool.slug), tool.updated]),
      ...SKILL_PAGES.map((skill): [string, string] => [skillPath(skill.slug), skill.updated]),
      ...MCP_PAGES.map((page): [string, string] => [mcpPath(page.slug), page.updated]),
      ...DOCS_PAGES.map((page): [string, string] => [page.href, page.updated]),
    ];
    for (const [href, updated] of listed) {
      expect(updated, href).toMatch(DAY);
      expect(pageDate(href), href).toBe(updated);
    }
    for (const post of BLOG_POSTS) expect(pageDate(blogPath(post.slug))).toBe(post.updatedAt ?? post.publishedAt);
  });

  it("keeps a skill's day in step with the dates the page itself shows", () => {
    for (const skill of SKILL_PAGES) expect(skill.updated >= (skill.updatedAt ?? skill.publishedAt).slice(0, 10), skill.slug).toBe(true);
  });

  it("dates the changelog by its newest entry, and each directory by the newest page it lists", () => {
    const release = [...CHANGELOG].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    expect(pageDate("/changelog")).toBe(release.at.slice(0, 10));
    expect(pageDate("/blog")).toBe(newest(BLOG_POSTS.map((post) => post.updatedAt ?? post.publishedAt)));
    for (const [directory, days] of [["/compare", COMPARISONS.map(({ updated }) => updated)], ["/alternatives", ALTERNATIVES.map(({ updated }) => updated)], [GUIDES_PATH, [GUIDES_UPDATED, ...PRICING_GUIDES.map(({ updated }) => updated)]], ["/connect", CONNECT_GUIDES.map(({ updated }) => updated)], ["/tools", FREE_TOOLS.map(({ updated }) => updated)], ["/skills", SKILL_PAGES.map(({ updated }) => updated)], [MCP_PATH, MCP_PAGES.map(({ updated }) => updated)]] as const) {
      for (const updated of days) expect(pageDate(directory)! >= updated, directory).toBe(true);
    }
  });

  it("picks the latest of days and times", () => {
    expect(newest(["2026-12-19", "2026-12-22", "2026-12-20"])).toBe("2026-12-22");
    expect(newest(["2026-12-22", "2026-12-23T09:00:00-05:00"])).toBe("2026-12-23T09:00:00-05:00");
    expect(newest([])).toBeUndefined();
  });
});

describe("docs pages that only say coming soon", () => {
  const soon = DOCS_PAGES.filter((page) => page.soon);

  it("stay out of the sitemap and ask not to be indexed, and keep their place in the docs menu", () => {
    const urls = sitemap().map((entry) => entry.url);
    for (const page of soon) {
      expect(urls).not.toContain(`${SITE}${page.href}`);
      expect(readFileSync(`src/app${page.href}/page.tsx`, "utf8"), page.href).toMatch(/robots:\s*\{\s*index:\s*false/);
    }
  });

  it("no longer count the recipes: listed once in the sitemap, dated, and open to search engines", () => {
    expect(soon.map((page) => page.href)).not.toContain("/docs/guides");
    const entries = sitemap().filter((entry) => entry.url === `${SITE}/docs/guides`);
    expect(entries).toHaveLength(1);
    expect(entries[0].lastModified).toBe(DOCS_PAGES.find((page) => page.href === "/docs/guides")?.updated);
    const page = readFileSync("src/app/docs/guides/page.tsx", "utf8");
    expect(page).not.toMatch(/robots|noindex/);
    expect(page).not.toMatch(/ComingSoon|Coming soon/);
  });

  it("leaves every other public page in the sitemap", () => {
    const urls = sitemap().map((entry) => path(entry.url));
    expect(urls).toEqual(PUBLIC_PATHS.filter((href) => !soon.some((page) => page.href === href)));
    for (const page of DOCS_PAGES.filter((page) => !page.soon)) expect(urls).toContain(page.href);
  });
});
