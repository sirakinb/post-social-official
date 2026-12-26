import type { FreeTool } from "@/lib/free-tools";

// The four questions are the most searched ones this page can answer. Each `query` is a search
// as people type it, with its average monthly searches in the United States (DataForSEO, which
// reads Google Ads' numbers, on 2026-12-19): "how to change bio on instagram" 6,600; "how to add
// a link to instagram bio" 1,600; "what to put in instagram bio" 590; "how to enter in instagram
// bio" 320. The page's own search, "instagram bio generator", had 1,300.
// Sources for the facts: the 150-character limit and the steps to change a bio are in
// Instagram's Help Center (limitSource); the five links are from TechCrunch's report of the
// feature, linked in that answer.
export const instagramBioGenerator: FreeTool = {
  slug: "instagram-bio-generator",
  updated: "2026-12-25",
  platform: "Instagram",
  field: "bio",
  limit: 150,
  limitSource: "https://help.instagram.com/728994388226960/",
  lineBreaks: true,
  description: "A free Instagram bio generator. Answer four short questions and get bios that fit Instagram's 150 characters, ready to copy. No sign-up.",
  intro: "Answer four short questions and get bios that fit Instagram's 150 characters, ready to copy. Free, with no sign-up.",
  explainer: {
    heading: "How the Instagram bio generator works",
    paragraphs: [
      "Your bio is the first thing people read when they land on your profile, and Instagram gives you 150 characters for it. This generator helps you spend them well. Say what you do, who it's for, one thing worth knowing and what people should do next. It arranges your answers into several bios, each inside the limit, with a character count beside it.",
      "Pick the one that sounds like you and copy it. Line breaks are kept, so it pastes into Instagram the way you see it here. There is no account to create and nothing to install.",
      "A good bio tells a visitor in a few seconds whether to follow. Lead with what you do, in the words your audience would search for. Add one fact that sets you apart. End with one clear next step, such as the link under your bio. Then keep posting, so the profile behind the bio stays active.",
    ],
  },
  faq: [
    {
      query: "how to change bio on instagram",
      q: "How do I change my bio on Instagram?",
      a: "Open your profile and tap Edit profile. Type or paste your new bio into the Bio box, then tap Done. A bio can be up to 150 characters, according to [Instagram's Help Center](https://help.instagram.com/728994388226960/). Every bio this generator writes stays inside 150 and shows its count.",
    },
    {
      query: "what to put in instagram bio",
      q: "What should I put in my Instagram bio?",
      a: "Four things, in this order: what you do, who it's for, one fact that sets you apart, and what you want a visitor to do next. Use the words your audience would type into search, and leave out anything that could describe any account.",
    },
    {
      query: "how to add a link to instagram bio",
      q: "How do I add a link to my Instagram bio?",
      a: "Links have their own box, so they don't use any of your 150 characters. In the app, open Edit profile, tap Links, then Add external link. You can add up to five, [since Instagram added the feature in 2023](https://techcrunch.com/2023/04/18/instagram-takes-on-linktree-and-others-with-support-for-up-to-5-links-in-bio/). Put the most important one first.",
    },
    {
      query: "how to enter in instagram bio",
      q: "How do I start a new line in my Instagram bio?",
      a: "Write it with line breaks somewhere else, then paste it in. Every bio on this page keeps its line breaks when you copy it, so it pastes into the Bio box under Edit profile on separate lines. This generator counts each line break as one character.",
    },
  ],
  cta: {
    heading: "Your bio is ready. Now fill the profile behind it.",
    text: "Schedule your Instagram posts, Reels and carousels in Post Social, or tell your AI agent what to post.",
    button: "Schedule your posts in Post Social",
  },
};
