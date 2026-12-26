import type { SkillPage } from "@/lib/skill-pages";

// The template for a new skill page. Copy this file, rename it to the skill's slug, fill in every
// value in CAPITALS, and add it to SKILLS in src/lib/skill-pages.ts. The steps and the checks
// each value has to pass are in docs/skill-pages.md.
//
// This file is never listed in SKILLS, so it is never a page.
export const template: SkillPage = {
  // The address, /skills/<slug>. Lowercase words joined by hyphens: "ai-micro-drama".
  slug: "SKILL-SLUG",
  // The short name on the card: "AI micro drama".
  name: "SKILL NAME",
  // The page's title: what the visitor gets done. "Make your own AI micro drama".
  title: "WHAT THE VISITOR GETS DONE",
  // One line on the card, in the visitor's words, ending with a full stop.
  job: "ONE LINE IN THE VISITOR'S WORDS.",
  // The kind of work: "Video", "Writing", "Planning".
  category: "CATEGORY",
  // For search results and share cards. 160 characters at most. Say it is a free prompt.
  description: "A free prompt that WHAT IT DOES.",
  // The whole page in two or three sentences: what to do with the prompt and what comes back.
  answer: "COPY THE PROMPT, PASTE IT INTO YOUR AI AGENT, AND WHAT HAPPENS.",
  // What "Copy prompt" copies. Plain text, complete in itself: who does what, the rules, where to
  // start, the steps, and how to work with the person. 300 to 1,200 words. No keys, no names of
  // real people, and nothing the agent would need this site for.
  prompt: "THE PROMPT",
  // Where it goes, in one sentence.
  pasteInto: "Paste it into Claude Code, Codex or another AI agent.",
  // The day it goes live, with the offset: "2026-12-19T19:00:00-05:00".
  publishedAt: "2026-01-01T09:00:00-05:00",
  // The day the page last changed, YYYY-MM-DD. The sitemap shows it. Change it with the page.
  updated: "2026-01-01",
  // The body: at least 600 words. Each heading is the question a reader would ask. Blocks are
  // the blog's: { p }, { h3 }, { list }, { steps } and { code }.
  sections: [
    { id: "what-it-is", heading: "WHAT IS IT?", blocks: [{ p: "WHAT THE VISITOR IS MAKING." }] },
    { id: "what-you-need", heading: "WHAT DO YOU NEED BEFORE YOU START?", blocks: [{ list: ["ONE THING.", "ANOTHER."] }] },
    { id: "how-to-use-it", heading: "HOW DO YOU USE THE PROMPT?", blocks: [{ steps: ["FIRST.", "THEN."] }] },
  ],
  // Exactly four: the most searched questions this page can answer. Each `query` is a search as
  // people type it; note its monthly searches and the day you read them in this file's top
  // comment. Every fact in an answer needs a source.
  faq: [
    { query: "REAL SEARCH 1", q: "QUESTION 1?", a: "ANSWER 1." },
    { query: "REAL SEARCH 2", q: "QUESTION 2?", a: "ANSWER 2." },
    { query: "REAL SEARCH 3", q: "QUESTION 3?", a: "ANSWER 3." },
    { query: "REAL SEARCH 4", q: "QUESTION 4?", a: "ANSWER 4." },
  ],
  // The page's one call to action: the part of the job Post Social does.
  cta: {
    heading: "WHAT IS DONE. NOW THE PART POST SOCIAL DOES.",
    text: "WHAT POST SOCIAL DOES FOR THIS JOB.",
    button: "DO IT WITH POST SOCIAL",
  },
};
