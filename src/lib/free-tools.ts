// The free tools at /tools/<slug>: pages anyone can use with no account, made to be found in
// search. Each tool is one file of plain data in src/content/free-tools, listed in TOOLS below.
// The page, the sitemap, llms.txt and the data search engines read (JSON-LD) are all built from
// that data, so a new tool needs no other change. How to add one: docs/free-tool-pages.md.
import { breadcrumbs, plain, PUBLISHER } from "@/lib/blog";
import { SITE } from "@/lib/site";
import { blueskyBioGenerator } from "@/content/free-tools/bluesky-bio-generator";
import { instagramBioGenerator } from "@/content/free-tools/instagram-bio-generator";
import { linkedinHeadlineGenerator } from "@/content/free-tools/linkedin-headline-generator";
import { threadsBioGenerator } from "@/content/free-tools/threads-bio-generator";
import { tiktokBioGenerator } from "@/content/free-tools/tiktok-bio-generator";
import { xBioGenerator } from "@/content/free-tools/x-bio-generator";

export type FreeToolQuestion = {
  /** The question as the page asks it. */
  q: string;
  /** The answer. May use `code`, **bold** and [links](https://...), like a blog post. */
  a: string;
  /** The search people really type that this question comes from. Kept as a record; not shown. */
  query: string;
};

/** The tool's four boxes: what you do, who it's for, one thing worth knowing, what to do next. */
export type FreeToolBox = "role" | "audience" | "proof" | "action";

export type FreeTool = {
  /** The address: /tools/<slug>. Never changed once live. */
  slug: string;
  /** The platform's name as people write it: "Instagram", "X". */
  platform: string;
  /** Another name people still search for, shown in brackets after the platform: "Twitter" for X. */
  alias?: string;
  /** What the tool writes, in the platform's own word: "bio", or "headline" on LinkedIn. */
  field: string;
  /** The platform's character limit for that field. */
  limit: number;
  /** The page the limit comes from: the platform's own wherever it publishes the number. */
  limitSource: string;
  /** False when the platform shows the text on one line (X's bio, LinkedIn's headline). */
  lineBreaks: boolean;
  /** Other words for the tool's four boxes, where the usual ones don't suit the platform. */
  boxes?: Partial<Record<FreeToolBox, { label?: string; placeholder?: string }>>;
  /** One or two sentences for search results and share cards, 160 characters at most. */
  description: string;
  /** The line under the page's title. */
  intro: string;
  /** The explainer under the tool: 140 to 160 words in all. */
  explainer: { heading: string; paragraphs: string[] };
  /** Exactly four questions, each taken from a real search. */
  faq: FreeToolQuestion[];
  /** The page's one call to action. */
  cta: { heading: string; text: string; button: string };
  /** The day the page last changed, YYYY-MM-DD, for the sitemap. Set it when you change the page. */
  updated: string;
};

const TOOLS: FreeTool[] = [instagramBioGenerator, linkedinHeadlineGenerator, tiktokBioGenerator, xBioGenerator, threadsBioGenerator, blueskyBioGenerator];

export const FREE_TOOLS: readonly FreeTool[] = TOOLS;
export const TOOLS_PATH = "/tools";
/** The page that lists every tool, /tools. */
export const TOOLS_TITLE = "Free tools";
export const TOOLS_DESCRIPTION = "Free bio and headline generators for Instagram, LinkedIn, TikTok, X, Threads and Bluesky. Each one fits the platform's character limit. No sign-up.";

export const toolPath = (slug: string) => `${TOOLS_PATH}/${slug}`;
export const freeTool = (slug: string) => FREE_TOOLS.find((tool) => tool.slug === slug) ?? null;

/** "Instagram bio", or "X (Twitter) bio": what the tool writes, as the page's title shows it. */
export const toolSubject = (tool: FreeTool) => `${tool.platform}${tool.alias ? ` (${tool.alias})` : ""} ${tool.field}`;

/** "Instagram bio generator": the page's title and its name everywhere else. */
export const toolName = (tool: FreeTool) => `${toolSubject(tool)} generator`;

/** One line for the list of tools: "Bios that fit in 150 characters, ready to copy." */
export const toolSummary = (tool: FreeTool) => `${tool.field[0].toUpperCase()}${tool.field.slice(1)}s that fit in ${tool.limit} characters, ready to copy.`;

export const explainerWords = (tool: FreeTool) => tool.explainer.paragraphs.map(plain).join(" ").split(/\s+/).filter(Boolean).length;

/** What search engines and AI answers read about a tool: the free app, where it sits, and its questions. */
export function toolJsonLd(tool: FreeTool) {
  const url = `${SITE}${toolPath(tool.slug)}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        "@id": `${url}#tool`,
        name: toolName(tool),
        description: tool.description,
        url,
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Any",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        inLanguage: "en",
        publisher: { "@id": PUBLISHER["@id"] },
      },
      breadcrumbs([
        { name: "Home", path: "/" },
        { name: TOOLS_TITLE, path: TOOLS_PATH },
        { name: toolName(tool), path: toolPath(tool.slug) },
      ]),
      { "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: tool.faq.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: plain(item.a) } })) },
      PUBLISHER,
    ],
  };
}

/** What search engines and AI answers read about the list of tools. */
export function toolsJsonLd() {
  const url = `${SITE}${TOOLS_PATH}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#tools`,
        name: TOOLS_TITLE,
        description: TOOLS_DESCRIPTION,
        url,
        inLanguage: "en",
        publisher: { "@id": PUBLISHER["@id"] },
        mainEntity: {
          "@type": "ItemList",
          itemListElement: FREE_TOOLS.map((tool, index) => ({ "@type": "ListItem", position: index + 1, name: toolName(tool), url: `${SITE}${toolPath(tool.slug)}` })),
        },
      },
      breadcrumbs([
        { name: "Home", path: "/" },
        { name: TOOLS_TITLE, path: TOOLS_PATH },
      ]),
      PUBLISHER,
    ],
  };
}
