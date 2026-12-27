// The blog at /blog. Each post is one file of plain data in src/content/blog, listed in POSTS
// below. The pages, the share image, the feed, the sitemap, llms.txt and the data search
// engines read (JSON-LD) are all built from that data, so a new post needs no other change.
import { SITE } from "@/lib/site";
import { december20Updates } from "@/content/blog/december-20-2026-product-updates";
import { postSocialOfficialMcpRegistry } from "@/content/blog/post-social-official-mcp-registry";
import { schedulersInsideClaudeOrChatgpt } from "@/content/blog/social-media-schedulers-inside-claude-or-chatgpt";
import { schedulersWithAnMcpServer } from "@/content/blog/social-media-schedulers-with-an-mcp-server";
import { whereToFindPostSocial } from "@/content/blog/where-to-find-post-social";

// Text in a post may use three marks: `code`, **bold** and [a link](/docs). Nothing else is
// read as markup, and a post can never carry HTML.
export type BlogBlock =
  | { p: string }
  | { h3: string }
  | { list: string[] }
  | { steps: string[] }
  | { code: string };

export type BlogSection = {
  /** The heading's anchor: lowercase words joined by hyphens, unique within the post. */
  id: string;
  /** Written as the question a reader would ask. */
  heading: string;
  blocks: BlogBlock[];
};

export type BlogPost = {
  /** The address: /blog/<slug>. Never changed once published. */
  slug: string;
  title: string;
  /** One or two sentences that answer the title. Shown in search results and share cards. */
  description: string;
  category: string;
  /** ISO 8601 with offset, e.g. "2026-12-05T17:00:00-05:00". */
  publishedAt: string;
  updatedAt?: string;
  /** The opening paragraph: the whole post in two or three sentences, for readers and AI answers. */
  answer: string;
  sections: BlogSection[];
  faq: { q: string; a: string }[];
  /** Pages on this site to read next, listed under "Related pages" at the end of the post. */
  related?: { href: string; label: string }[];
};

const POSTS: BlogPost[] = [schedulersWithAnMcpServer, schedulersInsideClaudeOrChatgpt, whereToFindPostSocial, december20Updates, postSocialOfficialMcpRegistry];

/** Newest first. */
export const BLOG_POSTS: readonly BlogPost[] = [...POSTS].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

export const BLOG_PATH = "/blog";
export const BLOG_FEED_PATH = "/blog/rss.xml";
export const BLOG_TITLE = "The Post Social blog";
export const BLOG_DESCRIPTION = "Product news and guides for people who publish to social media with AI agents.";

export const blogPath = (slug: string) => `${BLOG_PATH}/${slug}`;
export const blogPost = (slug: string) => BLOG_POSTS.find((post) => post.slug === slug) ?? null;

export type Inline = { text: string; kind: "text" | "code" | "bold" } | { text: string; kind: "link"; href: string };

// Splits text into plain runs, `code`, **bold** and [links](address). A link is kept only when
// it goes to this site (/path) or to an https address; anything else stays as plain text.
export function inline(text: string): Inline[] {
  const parts: Inline[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(((?:\/(?!\/)|https:\/\/)[^\s)]*)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push({ kind: "text", text: text.slice(last, match.index) });
    if (match[1] !== undefined) parts.push({ kind: "code", text: match[1] });
    else if (match[2] !== undefined) parts.push({ kind: "bold", text: match[2] });
    else parts.push({ kind: "link", text: match[3], href: match[4] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts;
}

/** The text without its marks, for search engines, the feed and share cards. */
export const plain = (text: string) => inline(text).map((part) => part.text).join("");

const blockTexts = (block: BlogBlock): string[] =>
  "p" in block ? [block.p] : "h3" in block ? [block.h3] : "list" in block ? block.list : "steps" in block ? block.steps : [block.code];

/** Every piece of text in a post, in reading order, marks included. */
export function postTexts(post: BlogPost): string[] {
  return [post.answer, ...post.sections.flatMap((section) => [section.heading, ...section.blocks.flatMap(blockTexts)]), ...post.faq.flatMap((item) => [item.q, item.a])];
}

export const wordCount = (post: BlogPost) => postTexts(post).map(plain).join(" ").split(/\s+/).filter(Boolean).length;

/** Minutes to read at about 220 words a minute, never less than one. */
export const readingMinutes = (post: BlogPost) => Math.max(1, Math.round(wordCount(post) / 220));

const dayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" });
export const postDay = (iso: string) => dayFormat.format(new Date(iso));

const absolute = (path: string) => `${SITE}${path}`;

export const PUBLISHER = {
  "@type": "Organization",
  "@id": `${SITE}/#organization`,
  name: "Post Social",
  url: SITE,
  logo: { "@type": "ImageObject", url: absolute("/post-social-icon-1024.png"), width: 1024, height: 1024 },
};

export const breadcrumbs = (trail: { name: string; path: string }[]) => ({
  "@type": "BreadcrumbList",
  itemListElement: trail.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, item: item.path === "/" ? SITE : absolute(item.path) })),
});

/** What search engines and AI answers read about the blog's front page. */
export function blogJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Blog",
        "@id": `${absolute(BLOG_PATH)}#blog`,
        name: BLOG_TITLE,
        description: BLOG_DESCRIPTION,
        url: absolute(BLOG_PATH),
        inLanguage: "en",
        publisher: { "@id": PUBLISHER["@id"] },
        blogPost: BLOG_POSTS.map((post) => ({ "@type": "BlogPosting", headline: post.title, url: absolute(blogPath(post.slug)), datePublished: post.publishedAt })),
      },
      breadcrumbs([
        { name: "Home", path: "/" },
        { name: "Blog", path: BLOG_PATH },
      ]),
      PUBLISHER,
    ],
  };
}

/** What search engines and AI answers read about one post: the article, where it sits, and its questions. */
export function postJsonLd(post: BlogPost) {
  const url = absolute(blogPath(post.slug));
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${url}#post`,
        headline: post.title,
        description: post.description,
        url,
        mainEntityOfPage: url,
        image: `${url}/opengraph-image`,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt ?? post.publishedAt,
        articleSection: post.category,
        wordCount: wordCount(post),
        inLanguage: "en",
        isPartOf: { "@id": `${absolute(BLOG_PATH)}#blog` },
        author: { "@id": PUBLISHER["@id"] },
        publisher: { "@id": PUBLISHER["@id"] },
      },
      breadcrumbs([
        { name: "Home", path: "/" },
        { name: "Blog", path: BLOG_PATH },
        { name: post.title, path: blogPath(post.slug) },
      ]),
      ...(post.faq.length
        ? [{ "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: post.faq.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: plain(item.a) } })) }]
        : []),
      PUBLISHER,
    ],
  };
}

const xml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** The feed (RSS 2.0) at /blog/rss.xml. */
export function blogFeed() {
  const items = BLOG_POSTS.map((post) => {
    const url = absolute(blogPath(post.slug));
    return [
      "    <item>",
      `      <title>${xml(post.title)}</title>`,
      `      <link>${url}</link>`,
      `      <guid isPermaLink="true">${url}</guid>`,
      `      <pubDate>${new Date(post.publishedAt).toUTCString()}</pubDate>`,
      `      <category>${xml(post.category)}</category>`,
      `      <description>${xml(post.description)}</description>`,
      "    </item>",
    ].join("\n");
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${xml(BLOG_TITLE)}</title>`,
    `    <link>${absolute(BLOG_PATH)}</link>`,
    `    <description>${xml(BLOG_DESCRIPTION)}</description>`,
    "    <language>en</language>",
    `    <atom:link href="${absolute(BLOG_FEED_PATH)}" rel="self" type="application/rss+xml" />`,
    ...(BLOG_POSTS[0] ? [`    <lastBuildDate>${new Date(BLOG_POSTS[0].updatedAt ?? BLOG_POSTS[0].publishedAt).toUTCString()}</lastBuildDate>`] : []),
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
