import type { FreeTool } from "@/lib/free-tools";

// The template for a new free tool page. Copy this file, rename it to the page's slug, fill in
// every value in CAPITALS, and add it to TOOLS in src/lib/free-tools.ts. The steps and the
// checks each value has to pass are in docs/free-tool-pages.md.
//
// This file is never listed in TOOLS, so it is never a page.
export const template: FreeTool = {
  // The address, /tools/<slug>. Lowercase words joined by hyphens: "tiktok-bio-generator".
  slug: "PLATFORM-FIELD-generator",
  // The day the page last changed, YYYY-MM-DD. The sitemap shows it. Change it with the page.
  updated: "2026-01-01",
  // The platform as people write it: "TikTok", "X", "LinkedIn", "Threads", "Bluesky".
  platform: "PLATFORM",
  // What the tool writes, in the platform's own word. "bio" for most; LinkedIn calls it a "headline".
  field: "FIELD",
  // The character limit, read from the platform's own help page on the day you write this.
  limit: 0,
  // That help page. It must be the platform's own site, not a blog that repeats the number.
  limitSource: "https://PLATFORM-HELP-PAGE",
  // false when the platform shows the text on one line (X's bio, LinkedIn's headline). The tool
  // then writes one-line versions only.
  lineBreaks: true,
  // Optional. `alias: "Twitter"` adds a name people still search for, in brackets after the
  // platform. `boxes` changes a box's label or example where the usual words don't suit, as in
  // linkedin-headline-generator.ts.
  // For search results and share cards. 160 characters at most. Say it is free and needs no sign-up.
  description: "A free PLATFORM FIELD generator. Answer four short questions and get FIELDS that fit PLATFORM's LIMIT characters, ready to copy. No sign-up.",
  // The line under the title. Same promise in one sentence.
  intro: "Answer four short questions and get FIELDS that fit PLATFORM's LIMIT characters, ready to copy. Free, with no sign-up.",
  // 140 to 160 words across the paragraphs. Three paragraphs: what the tool does with the limit,
  // how to use what it gives you, and what makes a good FIELD on this platform.
  explainer: {
    heading: "How the PLATFORM FIELD generator works",
    paragraphs: ["WHAT THE TOOL DOES, AND THE LIMIT.", "HOW TO USE THE RESULT.", "WHAT MAKES A GOOD FIELD ON PLATFORM."],
  },
  // Exactly four: the most searched questions this page can answer. Each `query` is a search as
  // people type it; note its monthly searches and the day you read them in this file's top
  // comment. Every fact in an answer needs a source: link the platform's own page in the answer.
  faq: [
    { query: "REAL SEARCH 1", q: "QUESTION 1?", a: "ANSWER 1." },
    { query: "REAL SEARCH 2", q: "QUESTION 2?", a: "ANSWER 2." },
    { query: "REAL SEARCH 3", q: "QUESTION 3?", a: "ANSWER 3." },
    { query: "REAL SEARCH 4", q: "QUESTION 4?", a: "ANSWER 4." },
  ],
  // The page's one call to action. Post Social schedules posts, not FIELDS, so invite people to
  // schedule the posts that go with their new FIELD. Name only what Post Social can post there.
  cta: {
    heading: "Your FIELD is ready. Now fill the profile behind it.",
    text: "Schedule your PLATFORM posts in Post Social, or tell your AI agent what to post.",
    button: "Schedule your posts in Post Social",
  },
};
