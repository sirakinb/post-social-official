import type { FreeTool } from "@/lib/free-tools";

// The four questions are the most searched ones this page can answer. Each `query` is a search
// as people type it, with its average monthly searches in the United States (DataForSEO, which
// reads Google Ads' numbers, on 2026-12-19): "how to make a good twitter bio" 210; "how to
// change bio on twitter" 70; "what is a twitter bio" 50; "twitter bio character limit" 30.
// People still search for Twitter far more than X ("twitter bio generator" 170, "x bio
// generator" 10), so the page says both names.
// Source for the facts: X's Help Center, "How to customize your profile" (limitSource), read on
// 2026-12-19: the 160-character limit, the steps, and the other boxes under Edit profile.
export const xBioGenerator: FreeTool = {
  slug: "x-bio-generator",
  updated: "2026-12-25",
  platform: "X",
  alias: "Twitter",
  field: "bio",
  limit: 160,
  limitSource: "https://help.x.com/en/managing-your-account/how-to-customize-your-profile",
  lineBreaks: false,
  description: "A free X (Twitter) bio generator. Answer four short questions and get bios that fit X's 160 characters, ready to copy. No sign-up.",
  intro: "Answer four short questions and get bios that fit X's 160 characters, ready to copy. Free, with no sign-up.",
  explainer: {
    heading: "How the X bio generator works",
    paragraphs: [
      "Your bio is the first thing people read on your X profile, and X, which many people still call Twitter, gives you 160 characters for it. This generator helps you spend them well. Say what you do, who it's for, one thing worth knowing and what people should do next. It arranges your answers into several bios, each inside the limit, with a character count beside it.",
      "Each bio is written on one line, ready to paste into the Bio box. Pick the one that sounds like you and copy it. There is no account to create and nothing to install.",
      "A good X bio says what you post about, so a visitor knows what following you will put in their feed. Lead with what you do, in the words people would search for. Add one fact that sets you apart, and end with one next step. Then keep posting, so the profile behind the bio stays active.",
    ],
  },
  faq: [
    {
      query: "how to make a good twitter bio",
      q: "How do I make a good X (Twitter) bio?",
      a: "Say what you post about, who it's for and one thing that sets you apart, then end with a next step. Use plain words a visitor would search for. Then read it as a stranger would: if it could describe any account, make it more specific.",
    },
    {
      query: "how to change bio on twitter",
      q: "How do I change my bio on X?",
      a: "Go to your profile and choose Edit profile. Type or paste your new bio into the Bio box, then choose Save. The steps are the same on x.com and in the app, according to [X's Help Center](https://help.x.com/en/managing-your-account/how-to-customize-your-profile).",
    },
    {
      query: "what is a twitter bio",
      q: "What is a bio on X?",
      a: "A short description of you or your business that appears on your profile. It is one of the things you set under Edit profile, along with your name, photo, location and website.",
    },
    {
      query: "twitter bio character limit",
      q: "What is the X bio character limit?",
      a: "160 characters. Your name, location and website have their own boxes under Edit profile, so they don't use any of the 160. Every bio this generator writes stays inside 160 and shows its count.",
    },
  ],
  cta: {
    heading: "Your bio is ready. Now fill the profile behind it.",
    text: "Schedule your X posts in Post Social, or tell your AI agent what to post.",
    button: "Schedule your posts in Post Social",
  },
};
