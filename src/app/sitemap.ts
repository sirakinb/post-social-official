import type { MetadataRoute } from "next";
import { SITE } from "@/lib/api-docs";
import { BLOG_PATH, BLOG_POSTS, blogPath } from "@/lib/blog";
import { PUBLIC_PATHS } from "@/lib/public-pages";

// The public pages, for search engines and AI crawlers (src/lib/public-pages.ts). Blog pages
// also say when they last changed, so a new or edited post is picked up again.
export default function sitemap(): MetadataRoute.Sitemap {
  const changed = new Map(BLOG_POSTS.map((post) => [blogPath(post.slug), post.updatedAt ?? post.publishedAt]));
  const newest = BLOG_POSTS.map((post) => post.updatedAt ?? post.publishedAt).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  if (newest) changed.set(BLOG_PATH, newest);
  return PUBLIC_PATHS.map((path) => ({ url: path === "/" ? SITE : `${SITE}${path}`, ...(changed.has(path) ? { lastModified: new Date(changed.get(path)!) } : {}) }));
}
