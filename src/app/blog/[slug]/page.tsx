import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Block, BlogShell, JsonLd, Rich } from "@/components/blog/blog-parts";
import { PrimaryCta } from "@/components/landing/site-chrome";
import { BLOG_FEED_PATH, BLOG_PATH, BLOG_POSTS, blogPath, blogPost, plain, postDay, postJsonLd, readingMinutes } from "@/lib/blog";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";

// Only the posts that exist: anything else is a 404, never a page made on request.
export const dynamicParams = false;
export const generateStaticParams = () => BLOG_POSTS.map((post) => ({ slug: post.slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = blogPost((await params).slug);
  if (!post) return {};
  const url = `${SITE}${blogPath(post.slug)}`;
  return {
    title: `${post.title} · Post Social`,
    description: post.description,
    alternates: { canonical: url, types: { "application/rss+xml": `${SITE}${BLOG_FEED_PATH}`, "text/markdown": `${SITE}${markdownPath(blogPath(post.slug))}` } },
    openGraph: {
      title: post.title,
      description: post.description,
      siteName: "Post Social",
      type: "article",
      url,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt ?? post.publishedAt,
      section: post.category,
      authors: ["Post Social"],
    },
    twitter: { card: "summary_large_image", title: post.title, description: post.description },
  };
}

const QUIET_LINK = "text-[#FAF6F0]/75 underline decoration-white/25 underline-offset-4 transition hover:text-[#FAF6F0]";

export default async function BlogPostPage({ params }: Props) {
  const post = blogPost((await params).slug);
  if (!post) notFound();
  const contents = [...post.sections.map((section) => ({ id: section.id, label: section.heading })), ...(post.faq.length ? [{ id: "questions", label: "Questions and answers" }] : [])];

  return (
    <BlogShell>
      <main className="mx-auto max-w-2xl px-5 pb-24 pt-10 [overflow-wrap:anywhere] sm:px-8 md:pb-32 md:pt-16">
        <JsonLd data={postJsonLd(post)} />
        <article>
          <header>
            <nav aria-label="Breadcrumb" className="text-sm text-[#FAF6F0]/50">
              {/* The slash between them is drawn, not written, so it stays out of the Markdown version. */}
              <ol className="flex flex-wrap items-center gap-2">
                <li><Link href="/" className="hover:text-[#FAF6F0]">Home</Link></li>
                <li className="flex items-center gap-2 before:content-['/']"><Link href={BLOG_PATH} className="hover:text-[#FAF6F0]">Blog</Link></li>
              </ol>
            </nav>
            <p className="lp-label mt-8">{post.category}</p>
            <h1 className="lp-h2 mt-3 text-balance">{post.title}</h1>
            <p className="mt-4 text-sm text-[#FAF6F0]/50">
              Post Social · <time dateTime={post.publishedAt}>{postDay(post.publishedAt)}</time> · {readingMinutes(post)} min read
            </p>
            {post.updatedAt && (
              <p className="mt-1 text-sm text-[#FAF6F0]/50">
                Updated <time dateTime={post.updatedAt}>{postDay(post.updatedAt)}</time>
              </p>
            )}
          </header>

          {/* The answer first: the whole post in a few sentences, for readers and for AI answers. */}
          <p className="mt-8 text-lg leading-relaxed text-[#FAF6F0]/90 md:text-xl md:leading-relaxed">
            <Rich text={post.answer} />
          </p>

          <nav aria-label="On this page" className="lp-card mt-10 p-5 md:p-6">
            <p className="lp-label">On this page</p>
            <ol className="mt-3 space-y-2 text-[15px] text-[#FAF6F0]/70">
              {contents.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} className="transition hover:text-[#FAF6F0]">{item.label}</a>
                </li>
              ))}
            </ol>
          </nav>

          {post.sections.map((section) => (
            <section key={section.id} aria-labelledby={section.id} className="mt-14">
              <h2 id={section.id} className="scroll-mt-8 text-2xl font-medium tracking-[-0.025em] md:text-[1.75rem]">{section.heading}</h2>
              <div className="mt-4 space-y-4 text-[16px] leading-[1.75] text-[#FAF6F0]/72">
                {section.blocks.map((block, index) => (
                  <Block key={index} block={block} />
                ))}
              </div>
            </section>
          ))}

          {post.faq.length > 0 && (
            <section aria-labelledby="questions" className="mt-14">
              <h2 id="questions" className="scroll-mt-8 text-2xl font-medium tracking-[-0.025em] md:text-[1.75rem]">Questions and answers</h2>
              <div className="mt-5 space-y-3">
                {post.faq.map((item) => (
                  <div key={item.q} className="lp-card p-5">
                    <h3 className="font-medium text-[#FAF6F0]">{item.q}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65"><Rich text={item.a} /></p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Links to the post's neighbours, so readers and search engines can go on from here. */}
          {post.related && post.related.length > 0 && (
            <section aria-labelledby="related-pages" className="mt-14">
              <h2 id="related-pages" className="scroll-mt-8 text-2xl font-medium tracking-[-0.025em] md:text-[1.75rem]">Related pages</h2>
              <ul className="mt-4 list-disc space-y-2 pl-5 text-[16px] leading-[1.75] text-[#FAF6F0]/72 marker:text-[#FFC48A]/80">
                {post.related.map(({ href, label }) => (
                  <li key={href} className="pl-1"><Link href={href} className="text-[#FFC48A] underline decoration-[#FFC48A]/35 underline-offset-4 transition hover:decoration-[#FFC48A]">{label}</Link></li>
                ))}
              </ul>
            </section>
          )}
        </article>

        <aside aria-label="Try Post Social" className="lp-card mt-16 p-6 text-center md:p-8">
          <p className="text-xl font-medium tracking-[-0.02em]">Tell your AI agent what to post.</p>
          <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-[#FAF6F0]/65">Post Social publishes it to your social accounts.</p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
            <PrimaryCta />
            <Link href="/docs/connect" className={QUIET_LINK}>Connect your AI agent</Link>
          </div>
        </aside>

        <p className="mt-10 flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#FAF6F0]/50">
          <Link href={BLOG_PATH} className={QUIET_LINK}>All posts</Link>
          <a href={markdownPath(blogPath(post.slug))} className={QUIET_LINK} title={`${plain(post.title)} as Markdown, for AI agents`}>Read as Markdown</a>
          <a href={BLOG_FEED_PATH} className={QUIET_LINK}>RSS feed</a>
        </p>
      </main>
    </BlogShell>
  );
}
