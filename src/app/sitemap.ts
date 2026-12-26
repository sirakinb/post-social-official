import type { MetadataRoute } from "next";
import { SITE } from "@/lib/api-docs";
import { DOCS_PAGES } from "@/lib/docs-nav";
import { pageDate } from "@/lib/page-dates";
import { PUBLIC_PATHS } from "@/lib/public-pages";

// Docs pages that only say "Coming soon" stay in the docs menu but out of the sitemap, and
// their own metadata asks search engines not to index them.
const NOT_READY = new Set(DOCS_PAGES.filter((page) => page.soon).map((page) => page.href));

// The public pages, for search engines and AI crawlers (src/lib/public-pages.ts). Each says when
// it last changed (src/lib/page-dates.ts), so a new or edited page is picked up again.
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.filter((path) => !NOT_READY.has(path)).map((path) => {
    const changed = pageDate(path);
    return { url: path === "/" ? SITE : `${SITE}${path}`, ...(changed ? { lastModified: changed } : {}) };
  });
}
