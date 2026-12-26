import type { FreeTool } from "@/lib/free-tools";

// The four questions are the most searched ones this page can answer. Each `query` is a search
// as people type it, with its average monthly searches in the United States (DataForSEO, which
// reads Google Ads' numbers, on 2026-12-19): "how to remove threads from instagram bio" 320;
// "threads bio ideas" 30; "how to change bio on threads" 10; "threads bio character limit" 10.
// The page's own search, "threads bio generator", had 10: few people search for this yet.
// Sources for the facts, read on 2026-12-19: the steps to edit a bio and to hide the Threads
// badge are in the Threads Help Center (linked in those answers). Meta publishes no limit for
// the bio. The 150 characters are from Sprout Social's guide (limitSource), which says "about
// 150"; other guides that tested the app agree. Check it in the app before relying on it.
export const threadsBioGenerator: FreeTool = {
  slug: "threads-bio-generator",
  updated: "2026-12-25",
  platform: "Threads",
  field: "bio",
  limit: 150,
  limitSource: "https://sproutsocial.com/insights/threads-seo/",
  lineBreaks: true,
  description: "A free Threads bio generator. Answer four short questions and get bios that fit in 150 characters, ready to copy. No sign-up.",
  intro: "Answer four short questions and get bios that fit in 150 characters, the length a Threads bio has room for, ready to copy. Free, with no sign-up.",
  explainer: {
    heading: "How the Threads bio generator works",
    paragraphs: [
      "Your bio is the first thing people read on your Threads profile, and it has room for about 150 characters, the same as Instagram's. This generator helps you spend them well. Say what you do, who it's for, one thing worth knowing and what people should do next. It arranges your answers into several bios, each inside 150, with a character count beside it.",
      "Pick the one that sounds like you and copy it. Line breaks are kept, so it pastes in the way you see it here. There is no account to create and nothing to install.",
      "A good Threads bio tells a visitor what you talk about, because Threads is a place for conversation. Lead with what you do, in the words people would search for. Add one fact that sets you apart, and end with one next step. Then keep posting, so the profile behind the bio stays active.",
    ],
  },
  faq: [
    {
      query: "how to remove threads from instagram bio",
      q: "How do I remove Threads from my Instagram bio?",
      a: "That is the Threads badge on your Instagram profile. On Instagram, go to your profile, choose Edit profile and turn off Show Threads badge, as [the Threads Help Center](https://help.threads.com/7450633834981594/) describes. Turning it off also removes the Instagram badge from your Threads profile.",
    },
    {
      query: "threads bio ideas",
      q: "What should I put in my Threads bio?",
      a: "Four things, in this order: what you do, who it's for, one fact that sets you apart, and what you want a visitor to do next. Use the words your audience would type into search, and leave out anything that could describe any account.",
    },
    {
      query: "how to change bio on threads",
      q: "How do I change my bio on Threads?",
      a: "Go to your profile and choose Edit profile. Choose Bio, type or paste your new bio, then choose Done. Choose Done once more to save, as [Threads' steps for editing a profile](https://help.threads.com/759628745637994/) show.",
    },
    {
      query: "threads bio character limit",
      q: "What is the Threads bio character limit?",
      a: "About 150 characters, the same as Instagram. Meta's help pages don't give a number, so this comes from [Sprout Social's guide to Threads](https://sproutsocial.com/insights/threads-seo/). Every bio this generator writes stays inside 150 and shows its count.",
    },
  ],
  cta: {
    heading: "Your bio is ready. Now fill the profile behind it.",
    text: "Schedule your Threads posts in Post Social, or tell your AI agent what to post.",
    button: "Schedule your posts in Post Social",
  },
};
