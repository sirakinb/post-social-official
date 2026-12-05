import { blogFeed } from "@/lib/blog";

// The blog's feed (RSS 2.0), built with the site: it only changes when a post does.
export const dynamic = "force-static";

export function GET() {
  return new Response(blogFeed(), { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
