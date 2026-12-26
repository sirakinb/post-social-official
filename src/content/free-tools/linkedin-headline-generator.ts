import type { FreeTool } from "@/lib/free-tools";

// The four questions are the most searched ones this page can answer. Each `query` is a search
// as people type it, with its average monthly searches in the United States (DataForSEO, which
// reads Google Ads' numbers, on 2026-12-19): "what is the headline on linkedin" 1,000; "what
// should my linkedin headline be" 480; "linkedin headline for students" 260; "where is the
// headline on linkedin" 90. The page's own search, "linkedin headline generator", had 720;
// "linkedin bio generator" had 90, which is why this page writes headlines.
// Sources for the facts, both read on 2026-12-19: what a headline is, where it shows and how to
// change it are in LinkedIn Help, "Edit your headline" (linked in the first answer). LinkedIn
// Help states no limit; the 220 characters are from LinkedIn's own Talent Blog (limitSource).
export const linkedinHeadlineGenerator: FreeTool = {
  slug: "linkedin-headline-generator",
  updated: "2026-12-25",
  platform: "LinkedIn",
  field: "headline",
  limit: 220,
  limitSource: "https://www.linkedin.com/business/talent/blog/product-tips/recruiters-with-eye-catching-linkedin-profile-headlines",
  lineBreaks: false,
  boxes: {
    role: { placeholder: "Product designer at Acme" },
    audience: { label: "Who you help", placeholder: "B2B software teams" },
    proof: { placeholder: "Led 40+ product launches" },
    action: { label: "What you're open to", placeholder: "Open to new roles" },
  },
  description: "A free LinkedIn headline generator. Answer four short questions and get headlines that fit LinkedIn's 220 characters, ready to copy. No sign-up.",
  intro: "Answer four short questions and get headlines that fit LinkedIn's 220 characters, ready to copy. Free, with no sign-up.",
  explainer: {
    heading: "How the LinkedIn headline generator works",
    paragraphs: [
      "Your headline is the line under your name on your LinkedIn profile, and it shows in search results too. LinkedIn gives you 220 characters for it. This generator helps you use them. Say what you do, who you help, one thing worth knowing and what you're open to. It arranges your answers into several headlines, each inside the limit, with a character count beside it.",
      "Each headline is written on one line, ready to paste into the Headline box. Pick the one that sounds like you and copy it. There is no account to create and nothing to install.",
      "A good headline says more than your job title, which your profile already shows. Lead with what you do, in the words a recruiter or client would search for. Add who you help or one result you can stand behind. End with what you're open to, if anything. Then keep posting, so the profile behind the headline stays active.",
    ],
  },
  faq: [
    {
      query: "what is the headline on linkedin",
      q: "What is the headline on LinkedIn?",
      a: "It is the text below your name in the introduction section of your profile, and it is displayed in search results, according to [LinkedIn Help](https://www.linkedin.com/help/linkedin/answer/a542926/edit-your-headline). It is usually created when you add your current position, but it can say something different from your job title.",
    },
    {
      query: "what should my linkedin headline be",
      q: "What should my LinkedIn headline be?",
      a: "What you do, who you help and one result or fact that sets you apart. Use the words a recruiter or client would type into search. LinkedIn's own advice is not to stop at your job title: [you get 220 characters](https://www.linkedin.com/business/talent/blog/product-tips/recruiters-with-eye-catching-linkedin-profile-headlines), so use them to show who you are.",
    },
    {
      query: "linkedin headline for students",
      q: "What should a student put in a LinkedIn headline?",
      a: "What you study and where, one thing you have done, such as a project or an internship, and the kind of work you want. In this generator, put your degree under What you do and the role you're looking for under What you're open to.",
    },
    {
      query: "where is the headline on linkedin",
      q: "Where is the headline on LinkedIn, and how do I change it?",
      a: "It sits under your name at the top of your profile. To change it, open your profile and choose the Edit icon in the introduction section. Type or paste into the Headline box, then choose Save.",
    },
  ],
  cta: {
    heading: "Your headline is ready. Now fill the profile behind it.",
    text: "Schedule your LinkedIn posts in Post Social, or tell your AI agent what to post.",
    button: "Schedule your posts in Post Social",
  },
};
