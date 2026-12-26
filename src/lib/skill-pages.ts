// The skills at /skills/<slug>. A skill is a repeatable process that tells an AI agent how to do
// a piece of work, of any kind, not only content. A visitor copies it as a prompt and pastes it
// into their own agent (Claude Code, Codex and others), and each has a page that explains it.
// They need no account and call nothing in Post Social; they are made to be found in search.
// Each skill is one file of plain data in src/content/skills, listed in SKILLS below. The pages,
// the sitemap, llms.txt and the data search engines read (JSON-LD) are all built from that data.
// How to add one: docs/skill-pages.md.
//
// Not the same thing as src/lib/agent-skills.ts, which serves the instructions an agent loads to
// use Post Social itself (/.well-known/agent-skills).
import { breadcrumbs, plain, PUBLISHER, type BlogSection } from "@/lib/blog";
import { SITE } from "@/lib/site";
import { aiMicroDrama } from "@/content/skills/ai-micro-drama";

export type SkillQuestion = {
  q: string;
  /** May use `code`, **bold** and [links](https://...), like a blog post. */
  a: string;
  /** The search people really type that this question comes from. Kept as a record; not shown. */
  query: string;
};

export type SkillPage = {
  /** The address: /skills/<slug>. Never changed once live. */
  slug: string;
  /** The skill's short name, on its card and in lists: "AI micro drama". */
  name: string;
  /** The page's title, written as what the visitor gets done. */
  title: string;
  /** One line on the card, in the visitor's words: "Make a micro drama series with my AI agent." */
  job: string;
  /** The kind of work, shown as a small label: "Video". */
  category: string;
  /** For search results and share cards, 160 characters at most. */
  description: string;
  /** The opening paragraph: the whole page in two or three sentences. */
  answer: string;
  /** What "Copy prompt" copies. Plain text the agent reads, complete in itself. */
  prompt: string;
  /** Where the prompt goes, in one sentence under the button. */
  pasteInto: string;
  /** ISO 8601 with offset. */
  publishedAt: string;
  updatedAt?: string;
  /** The day the page last changed, YYYY-MM-DD, for the sitemap. Set it when you change the page. */
  updated: string;
  /** The page's body, in the blog's blocks. Each heading is the question a reader would ask. */
  sections: BlogSection[];
  /** Exactly four questions, each taken from a real search. */
  faq: SkillQuestion[];
  /** The page's one call to action. */
  cta: { heading: string; text: string; button: string };
};

const SKILLS: SkillPage[] = [aiMicroDrama];

export const SKILL_PAGES: readonly SkillPage[] = SKILLS;
export const SKILLS_PATH = "/skills";
export const SKILLS_TITLE = "Skills for your AI agent";
export const SKILLS_DESCRIPTION = "Repeatable processes you copy and paste into Claude Code, Codex or another AI agent to get a piece of work done. Free, with a page that explains each.";

export const skillPath = (slug: string) => `${SKILLS_PATH}/${slug}`;
export const skillPage = (slug: string) => SKILL_PAGES.find((skill) => skill.slug === slug) ?? null;

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Words in the page's body, without the prompt. */
export const skillWords = (skill: SkillPage) =>
  words(
    [skill.answer, ...skill.sections.flatMap((section) => [section.heading, ...section.blocks.flatMap((block) => ("p" in block ? [block.p] : "h3" in block ? [block.h3] : "list" in block ? block.list : "steps" in block ? block.steps : [block.code]))]), ...skill.faq.flatMap((item) => [item.q, item.a])]
      .map(plain)
      .join(" "),
  );

export const promptWords = (skill: SkillPage) => words(skill.prompt);

/** What search engines and AI answers read about a skill: the article, where it sits, and its questions. */
export function skillJsonLd(skill: SkillPage) {
  const url = `${SITE}${skillPath(skill.slug)}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        "@id": `${url}#skill`,
        headline: skill.title,
        description: skill.description,
        url,
        mainEntityOfPage: url,
        datePublished: skill.publishedAt,
        dateModified: skill.updatedAt ?? skill.publishedAt,
        articleSection: skill.category,
        wordCount: skillWords(skill),
        inLanguage: "en",
        isAccessibleForFree: true,
        author: { "@id": PUBLISHER["@id"] },
        publisher: { "@id": PUBLISHER["@id"] },
      },
      breadcrumbs([
        { name: "Home", path: "/" },
        { name: "Skills", path: SKILLS_PATH },
        { name: skill.name, path: skillPath(skill.slug) },
      ]),
      { "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: skill.faq.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: plain(item.a) } })) },
      PUBLISHER,
    ],
  };
}

/** What search engines and AI answers read about the list of skills. */
export function skillsJsonLd() {
  const url = `${SITE}${SKILLS_PATH}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#skills`,
        name: SKILLS_TITLE,
        description: SKILLS_DESCRIPTION,
        url,
        inLanguage: "en",
        publisher: { "@id": PUBLISHER["@id"] },
        mainEntity: {
          "@type": "ItemList",
          itemListElement: SKILL_PAGES.map((skill, index) => ({ "@type": "ListItem", position: index + 1, name: skill.name, url: `${SITE}${skillPath(skill.slug)}` })),
        },
      },
      breadcrumbs([
        { name: "Home", path: "/" },
        { name: "Skills", path: SKILLS_PATH },
      ]),
      PUBLISHER,
    ],
  };
}
