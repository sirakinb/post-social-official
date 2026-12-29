import { ALTERNATIVES } from "@/lib/alternatives";
import { BLOG_PATH, BLOG_POSTS, blogPath } from "@/lib/blog";
import { COMPARISONS } from "@/lib/comparisons";
import { CONNECT_GUIDES, CONNECT_PATH, connectPath } from "@/lib/connect-guides";
import { DOCS_PAGES } from "@/lib/docs-nav";
import { FREE_TOOLS, TOOLS_PATH, toolPath } from "@/lib/free-tools";
import { MCP_PAGES, MCP_PATH, mcpPath } from "@/lib/mcp-pages";
import { GUIDES_PATH, PRICING_GUIDES } from "@/lib/pricing-guides";
import { SKILL_PAGES, SKILLS_PATH, skillPath } from "@/lib/skill-pages";
import { trimTrailingSlashes } from "../../backend/lib/text";

// The public pages: listed in the sitemap, and served as Markdown to agents that ask for it
// (Accept: text/markdown). Docs pages come from the docs map, blog posts from the blog's list,
// free tools from the tools' list and skills from the skills' list, so a new one of those is
// included without another change.
// How the public pages may be used (contentsignals.org): in search results, as input to AI
// answers, and for AI training. Post Social wants to be found and quoted by AI, so all three
// are yes. Shown in robots.txt and on Markdown responses.
export const CONTENT_SIGNAL = "search=yes, ai-input=yes, ai-train=yes";

// Link headers on the home page (RFC 8288, RFC 9727 section 3): where agents find the API
// catalog, the API description, the docs and the plain-text and auth summaries.
export const HOME_LINKS = [
  '</.well-known/api-catalog>; rel="api-catalog"',
  '</api/v1/openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"',
  '</docs>; rel="service-doc"; type="text/html"',
  '</llms.txt>; rel="describedby"; type="text/plain"',
  '</auth.md>; rel="describedby"; type="text/markdown"',
].join(", ");

const PAGES = ["/", "/pricing", "/compare", ...COMPARISONS.map(({ href }) => href), "/alternatives", ...ALTERNATIVES.map(({ href }) => href), GUIDES_PATH, ...PRICING_GUIDES.map(({ href }) => href), CONNECT_PATH, ...CONNECT_GUIDES.map(({ slug }) => connectPath(slug)), MCP_PATH, ...MCP_PAGES.map(({ slug }) => mcpPath(slug)), "/affiliates", "/changelog", BLOG_PATH, TOOLS_PATH, SKILLS_PATH, "/privacy", "/terms", "/data-deletion"];

export const PUBLIC_PATHS: readonly string[] = [...new Set([...PAGES, ...BLOG_POSTS.map((post) => blogPath(post.slug)), ...FREE_TOOLS.map((tool) => toolPath(tool.slug)), ...SKILL_PAGES.map((skill) => skillPath(skill.slug)), ...DOCS_PAGES.map((page) => page.href)])];

const PUBLIC_SET = new Set(PUBLIC_PATHS);

// "/docs/quickstart/" and "/docs/quickstart" are the same page.
export function publicPath(pathname: string): string | null {
  if (pathname.length > 512) return null;
  const path = pathname.length > 1 ? trimTrailingSlashes(pathname) : pathname;
  return PUBLIC_SET.has(path) ? path : null;
}

// Where a page's Markdown lives: /markdown for the home page, /markdown/docs/quickstart for a
// docs page. Agents can also fetch these addresses directly.
export const markdownPath = (path: string) => (path === "/" ? "/markdown" : `/markdown${path}`);

// True when the request prefers Markdown: text/markdown is listed (q > 0) and ranks at least as
// high as text/html. Browsers never send it, so they keep getting HTML.
export function wantsMarkdown(accept: string | null): boolean {
  if (!accept) return false;
  let markdown = 0;
  let html = 0;
  for (const part of accept.split(",")) {
    const [type, ...params] = part.trim().toLowerCase().split(";");
    const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const weight = q ? Number(q.slice(2)) : 1;
    const value = Number.isFinite(weight) ? weight : 0;
    if (type.trim() === "text/markdown" || type.trim() === "text/x-markdown") markdown = Math.max(markdown, value);
    if (type.trim() === "text/html") html = Math.max(html, value);
  }
  return markdown > 0 && markdown >= html;
}
