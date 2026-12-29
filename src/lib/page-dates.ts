import { ALTERNATIVES } from "@/lib/alternatives";
import { BLOG_PATH, BLOG_POSTS, blogPath } from "@/lib/blog";
import { CHANGELOG } from "@/lib/changelog";
import { COMPARISONS } from "@/lib/comparisons";
import { CONNECT_GUIDES, CONNECT_PATH, connectPath } from "@/lib/connect-guides";
import { DOCS_PAGES } from "@/lib/docs-nav";
import { FREE_TOOLS, TOOLS_PATH, toolPath } from "@/lib/free-tools";
import { MCP_PAGES, MCP_PATH, MCP_UPDATED, mcpPath } from "@/lib/mcp-pages";
import { GUIDES_PATH, GUIDES_UPDATED, PRICING_GUIDES } from "@/lib/pricing-guides";
import { SKILL_PAGES, SKILLS_PATH, skillPath } from "@/lib/skill-pages";

// When each public page last changed, for the sitemap (src/app/sitemap.ts). Search engines use
// the date to decide what to read again, so it has to be true: it is written down beside the
// page and changed by hand with the page, never taken from the time the site was built.
//
// Pages that come from a list (comparisons, alternatives, pricing guides, connect guides, free
// tools, skills, MCP pages, docs, blog posts) carry their own day in that list. The pages below
// have no list, so their days live here. Each was first read from the last commit to the page's file
// (`git log -1 --format=%cs -- src/app/<page>/page.tsx`); set it to the day you change the page.
const PAGES: Record<string, string> = {
  "/": "2026-12-25",
  "/pricing": "2026-12-25",
  "/compare": "2026-12-20",
  "/alternatives": "2026-12-22",
  [CONNECT_PATH]: "2026-12-22",
  [TOOLS_PATH]: "2026-12-19",
  [SKILLS_PATH]: "2026-12-19",
  "/affiliates": "2026-12-22",
  "/privacy": "2026-12-22",
  "/terms": "2026-12-22",
  "/data-deletion": "2026-12-22",
};

/** The latest of some dates. Days (YYYY-MM-DD) and full times both work. */
export function newest(dates: readonly string[]): string | undefined {
  return [...dates].sort((a, b) => Date.parse(b) - Date.parse(a))[0];
}

const day = (iso: string) => iso.slice(0, 10);

function build(): Map<string, string> {
  const dates = new Map<string, string>(Object.entries(PAGES));
  // A page that lists others changes when one of them is added or edited, so it takes the
  // latest day among its own and theirs.
  const listing = (path: string, own: string | undefined, entries: [path: string, updated: string][]) => {
    for (const [entry, updated] of entries) dates.set(entry, updated);
    const latest = newest([...(own ? [own] : []), ...entries.map(([, updated]) => updated)]);
    if (latest) dates.set(path, latest);
  };

  listing("/compare", PAGES["/compare"], COMPARISONS.map(({ href, updated }) => [href, updated]));
  listing("/alternatives", PAGES["/alternatives"], ALTERNATIVES.map(({ href, updated }) => [href, updated]));
  listing(GUIDES_PATH, GUIDES_UPDATED, PRICING_GUIDES.map(({ href, updated }) => [href, updated]));
  listing(CONNECT_PATH, PAGES[CONNECT_PATH], CONNECT_GUIDES.map((guide) => [connectPath(guide.slug), guide.updated]));
  listing(TOOLS_PATH, PAGES[TOOLS_PATH], FREE_TOOLS.map((tool) => [toolPath(tool.slug), tool.updated]));
  listing(SKILLS_PATH, PAGES[SKILLS_PATH], SKILL_PAGES.map((skill) => [skillPath(skill.slug), skill.updated]));
  listing(MCP_PATH, MCP_UPDATED, MCP_PAGES.map((page) => [mcpPath(page.slug), page.updated]));
  listing(BLOG_PATH, undefined, BLOG_POSTS.map((post) => [blogPath(post.slug), post.updatedAt ?? post.publishedAt]));
  for (const page of DOCS_PAGES) dates.set(page.href, page.updated);

  // The changelog changes when an entry is added: the day of its newest one.
  const release = newest(CHANGELOG.map((entry) => entry.at));
  if (release) dates.set("/changelog", day(release));
  return dates;
}

export const PAGE_DATES: ReadonlyMap<string, string> = build();

/** The day (or, for a blog post, the time) a public page last changed. */
export const pageDate = (path: string): string | undefined => PAGE_DATES.get(path);
