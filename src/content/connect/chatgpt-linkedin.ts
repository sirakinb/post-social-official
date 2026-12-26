import type { ConnectGuide } from "@/lib/connect-guides";
import { ACCOUNTS_COST, CHATGPT_STEP, CONTROL, SIGN_UP, UPLOAD } from "./shared";

export const chatgptLinkedin: ConnectGuide = {
  slug: "chatgpt-linkedin",
  app: "ChatGPT",
  network: "LinkedIn",
  updated: "2026-12-25",
  title: "Connect ChatGPT to LinkedIn: plan a week of posts",
  description: "Connect ChatGPT to your LinkedIn profile with a plugin. Plan a week of posts in one chat, read each as a draft, then schedule text, images or video.",
  answer: "Install the Post Social plugin in ChatGPT and sign in with LinkedIn once. Plan your posts for the week in one chat, read them as drafts, and have ChatGPT schedule each one to your own profile when the wording is right. It posts for you and nothing else: it can't browse LinkedIn, find people or jobs, or send messages.",
  need: ["A LinkedIn account. Your own profile is where the posts go.", SIGN_UP, "ChatGPT on the web or on your computer."],
  steps: [
    { title: "Connect LinkedIn to Post Social", text: "Sign up, open Accounts and choose LinkedIn. LinkedIn asks you, on its own page, to approve posting for you." },
    CHATGPT_STEP,
    { title: "Save a draft before you schedule", text: "Ask ChatGPT to save a short text post for LinkedIn as a draft. A post without a time is never sent, so you can read it in Post Social first and then say when it should go out." },
  ],
  asks: [
    { say: "Plan five LinkedIn posts for next week from this article, one for each weekday at 8:30 am. Show me all five before you schedule anything.", then: "ChatGPT writes the five posts for you to read. Once you agree, it schedules them one by one, each at its own time." },
    { say: "Move Wednesday's post to Thursday at noon and change its first line to this.", then: "It changes the time and the text of the scheduled post. You can cancel one the same way, as long as it hasn't started sending." },
    { say: "Post this video with the title \"Three lessons from our first year\" and use the frame at five seconds as the cover.", then: "It checks the video against LinkedIn's limits, sets the title and the cover, and saves the post for the time you give." },
    { say: "Did Monday's post go out? Give me the link.", then: "It looks up the post and answers with the link on LinkedIn, or with LinkedIn's reason if it failed." },
  ],
  can: ["Schedule text, image and video posts to your LinkedIn profile, up to a year ahead.", "Save a post as a draft and publish it when you say so.", "Change, move or cancel a scheduled post before it starts sending.", "Keep a post to your connections only instead of public.", "Use a public link to an image or video, or files already in your Post Social library.", "Tell you whether a post went out, with its link on LinkedIn.", "Read the likes and comments on posts made through Post Social."],
  cannot: ["Search LinkedIn for people or jobs, or look up someone else's profile.", "Send LinkedIn messages or connection requests.", "Read or reply to comments on your posts.", "Post as a Company Page. It posts as you, to your own profile.", "Post PDF documents, polls or articles.", UPLOAD],
  control: CONTROL,
  cost: `${ACCOUNTS_COST} ChatGPT itself is billed by OpenAI.`,
  questions: [
    { q: "Can ChatGPT post to LinkedIn for me?", a: "With the Post Social plugin, yes. Tell it what to post and when, and it goes to your own LinkedIn profile. Without a time, the post is saved as a draft and nothing goes out." },
    { q: "Is there a LinkedIn MCP server for ChatGPT?", a: "Post Social's works in ChatGPT as a plugin, and its MCP server is at https://www.postsocial.xyz/mcp. It is for posting: text, images and video to your own profile, on a schedule. It does not read other people's profiles, search for people or jobs, or send messages." },
    { q: "Can ChatGPT schedule LinkedIn posts a week ahead?", a: "Yes, and further: a post can be scheduled up to a year ahead. Give the day and time in your own words, and move or cancel the post later by asking." },
    { q: "Can ChatGPT post to a LinkedIn Company Page?", a: "No. Post Social posts to your own LinkedIn profile, not to a Company Page." },
    { q: "Can ChatGPT see my LinkedIn analytics?", a: "It can read the likes and comments on LinkedIn posts made through Post Social. Posts you published on LinkedIn itself are not counted." },
  ],
};
