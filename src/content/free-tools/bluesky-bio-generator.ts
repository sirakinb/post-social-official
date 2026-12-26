import type { FreeTool } from "@/lib/free-tools";

// Almost nobody searches for these yet. Each `query` is a search as people type it, with its
// average monthly searches in the United States (DataForSEO, which reads Google Ads' numbers,
// on 2026-12-19): "bluesky bio character limit" 10; "bluesky bio ideas" 10; "bluesky profile
// description" 10; "bluesky link in bio" 10. "bluesky bio generator" had none recorded.
// Sources for the facts, read on 2026-12-19: the 256-character limit is in Bluesky's own
// definition of a profile (limitSource); the names of the Edit profile screen's boxes are from
// the Bluesky app's public code (github.com/bluesky-social/social-app); that a web address in a
// bio becomes a link is from the guide linked in that answer.
export const blueskyBioGenerator: FreeTool = {
  slug: "bluesky-bio-generator",
  updated: "2026-12-25",
  platform: "Bluesky",
  field: "bio",
  limit: 256,
  limitSource: "https://github.com/bluesky-social/bsky/blob/main/lexicons/app/bsky/actor/profile.json",
  lineBreaks: true,
  description: "A free Bluesky bio generator. Answer four short questions and get bios that fit Bluesky's 256 characters, ready to copy. No sign-up.",
  intro: "Answer four short questions and get bios that fit Bluesky's 256 characters, ready to copy. Free, with no sign-up.",
  explainer: {
    heading: "How the Bluesky bio generator works",
    paragraphs: [
      "Your bio is the first thing people read on your Bluesky profile, and Bluesky gives you 256 characters for it, more than most platforms. This generator helps you use them without rambling. Say what you do, who it's for, one thing worth knowing and what people should do next. It arranges your answers into several bios, each inside the limit, with a character count beside it.",
      "Pick the one that sounds like you and copy it. Line breaks are kept, so it pastes in the way you see it here. There is no account to create and nothing to install.",
      "A good Bluesky bio tells a visitor what you post about, so they know what following you adds to their feed. Lead with what you do, in the words people would search for. Add one fact that sets you apart, and end with one next step. Then keep posting, so the profile behind the bio stays active.",
    ],
  },
  faq: [
    {
      query: "bluesky bio character limit",
      q: "What is the Bluesky bio character limit?",
      a: "256 characters. That is the cap on a profile's description in [Bluesky's own definition of a profile](https://github.com/bluesky-social/bsky/blob/main/lexicons/app/bsky/actor/profile.json). Every bio this generator writes stays inside it and shows its count.",
    },
    {
      query: "bluesky bio ideas",
      q: "What should I put in my Bluesky bio?",
      a: "Four things, in this order: what you do, who it's for, one fact that sets you apart, and what you want a visitor to do next. Use the words your audience would type into search, and leave out anything that could describe any account.",
    },
    {
      query: "bluesky profile description",
      q: "How do I change my Bluesky profile description?",
      a: "Open your profile and choose Edit profile. Type or paste your new text into the Bio box, then choose Save. Bio and profile description are two names for the same text.",
    },
    {
      query: "bluesky link in bio",
      q: "Can I put a link in my Bluesky bio?",
      a: "Yes. Type the full web address in your bio, starting with https://, and [Bluesky turns it into a link](https://brillay.com/resources/how-to-add-a-link-to-your-bluesky-bio). The address uses some of your 256 characters, so keep it short.",
    },
  ],
  cta: {
    heading: "Your bio is ready. Now fill the profile behind it.",
    text: "Schedule your Bluesky posts in Post Social, or tell your AI agent what to post.",
    button: "Schedule your posts in Post Social",
  },
};
