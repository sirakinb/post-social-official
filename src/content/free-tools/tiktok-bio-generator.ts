import type { FreeTool } from "@/lib/free-tools";

// The four questions are the most searched ones this page can answer. Each `query` is a search
// as people type it, with its average monthly searches in the United States (DataForSEO, which
// reads Google Ads' numbers, on 2026-12-19): "how to add link to tiktok bio" 6,600; "where is
// the bio on tiktok" 320; "how to change bio on tiktok" 140; "what to put in tiktok bio" 110.
// The page's own search, "tiktok bio generator", had 320.
// Sources for the facts, both read on TikTok's Help Center on 2026-12-19: the 80-character limit
// and the steps to change a bio ("Changing account bio", limitSource), and who can add a link
// and how ("Adding a website link to your profile", linked in that answer).
export const tiktokBioGenerator: FreeTool = {
  slug: "tiktok-bio-generator",
  updated: "2026-12-25",
  platform: "TikTok",
  field: "bio",
  limit: 80,
  limitSource: "https://www.tiktok.com/support/faq_detail?id=7096681482017692162",
  lineBreaks: true,
  description: "A free TikTok bio generator. Answer four short questions and get bios that fit TikTok's 80 characters, ready to copy. No sign-up.",
  intro: "Answer four short questions and get bios that fit TikTok's 80 characters, ready to copy. Free, with no sign-up.",
  explainer: {
    heading: "How the TikTok bio generator works",
    paragraphs: [
      "TikTok gives your bio 80 characters, about one short sentence, so every word has to earn its place. This generator does the fitting for you. Say what you do, who it's for, one thing worth knowing and what people should do next. It arranges your answers into several bios, each inside the limit, with a character count beside it.",
      "Eighty characters rarely holds all four answers. When they don't fit, the generator leaves one out and says so, which is why shorter answers give you more to choose from. Copy the bio you like and paste it into TikTok. There is no account to create.",
      "A good TikTok bio says what your videos are about, in the words a viewer would use, then gives one reason to follow or one next step. Skip the greeting and the list of hobbies. Then keep posting, so the profile behind the bio stays active.",
    ],
  },
  faq: [
    {
      query: "how to add link to tiktok bio",
      q: "How do I add a link to my TikTok bio?",
      a: "In the TikTok app, tap Profile, then Edit profile, then Add next to Links. TikTok offers this [if you have at least 1,000 followers or a Verified Business Account](https://www.tiktok.com/support/faq_detail?id=7581821550328896012). The link has its own box, so it doesn't use any of your 80 characters.",
    },
    {
      query: "where is the bio on tiktok",
      q: "Where is the bio on TikTok?",
      a: "It is the short text on a profile page, above the videos. To see or write your own, open your profile and tap Edit profile, then Bio.",
    },
    {
      query: "how to change bio on tiktok",
      q: "How do I change my bio on TikTok?",
      a: "Open your profile and tap Edit profile, then Bio. Type or paste your new bio and tap Save. A bio can't be longer than 80 characters, according to [TikTok's Help Center](https://www.tiktok.com/support/faq_detail?id=7096681482017692162). Every bio this generator writes stays inside 80 and shows its count.",
    },
    {
      query: "what to put in tiktok bio",
      q: "What should I put in my TikTok bio?",
      a: "What your videos are about, who they're for and one next step, in that order. With 80 characters there is no room for more, so use the words a viewer would search for and cut anything that could describe any account.",
    },
  ],
  cta: {
    heading: "Your bio is ready. Now fill the profile behind it.",
    text: "Schedule your TikTok videos and photo posts in Post Social, or tell your AI agent what to post.",
    button: "Schedule your posts in Post Social",
  },
};
