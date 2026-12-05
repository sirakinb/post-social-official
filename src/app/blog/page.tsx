import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell, JsonLd } from "@/components/blog/blog-parts";
import { Label } from "@/components/landing/site-chrome";
import { BLOG_DESCRIPTION, BLOG_FEED_PATH, BLOG_PATH, BLOG_POSTS, BLOG_TITLE, blogJsonLd, blogPath, postDay, readingMinutes } from "@/lib/blog";
import { SITE } from "@/lib/site";

const title = "Blog · Post Social";

export const metadata: Metadata = {
  title,
  description: BLOG_DESCRIPTION,
  alternates: { canonical: `${SITE}${BLOG_PATH}`, types: { "application/rss+xml": `${SITE}${BLOG_FEED_PATH}` } },
  openGraph: { title, description: BLOG_DESCRIPTION, siteName: "Post Social", type: "website", url: `${SITE}${BLOG_PATH}` },
  twitter: { card: "summary_large_image", title, description: BLOG_DESCRIPTION },
};

export default function BlogPage() {
  return (
    <BlogShell>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:px-8 md:pb-32 md:pt-20">
        <JsonLd data={blogJsonLd()} />
        <Label>Blog</Label>
        <h1 className="lp-h2 mt-3">{BLOG_TITLE}</h1>
        <p className="mt-4 max-w-xl leading-relaxed text-[#FAF6F0]/65">{BLOG_DESCRIPTION}</p>

        <ul className="mt-12 space-y-4">
          {BLOG_POSTS.map((post) => (
            <li key={post.slug}>
              <article className="lp-card relative p-6 transition hover:bg-white/[0.06] md:p-7">
                <p className="lp-label">{post.category}</p>
                <p className="mt-2 text-xs text-[#FAF6F0]/50">
                  <time dateTime={post.publishedAt}>{postDay(post.publishedAt)}</time> · {readingMinutes(post)} min read
                </p>
                <h2 className="mt-3 text-xl font-medium tracking-[-0.02em] md:text-2xl">
                  <Link href={blogPath(post.slug)} className="after:absolute after:inset-0 after:rounded-[18px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[#FFC48A]">
                    {post.title}
                  </Link>
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65">{post.description}</p>
              </article>
            </li>
          ))}
        </ul>

        <p className="mt-10 text-sm text-[#FAF6F0]/50">
          Follow along with the <a href={BLOG_FEED_PATH} className="text-[#FAF6F0]/75 underline decoration-white/25 underline-offset-4 hover:text-[#FAF6F0]">RSS feed</a>.
        </p>
      </main>
    </BlogShell>
  );
}
