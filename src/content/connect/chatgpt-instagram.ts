import type { ConnectGuide } from "@/lib/connect-guides";
import { ACCOUNTS_COST, AUTOMATION_COST, CHATGPT_STEP, CONTROL, SIGN_UP, UPLOAD } from "./shared";

export const chatgptInstagram: ConnectGuide = {
  slug: "chatgpt-instagram",
  app: "ChatGPT",
  network: "Instagram",
  updated: "2026-12-22",
  title: "Connect ChatGPT to Instagram: schedule posts and answer DMs",
  description: "Connect ChatGPT to your Instagram account with a plugin. Plan a week of posts, schedule them, answer comments and DMs, and see what worked.",
  answer: "Install the Post Social plugin in ChatGPT and sign in with your Instagram account once. From then on a caption you write together doesn't have to be copied anywhere: ChatGPT can schedule the post, and later show you the comments, the DMs and the numbers.",
  need: ["An Instagram Business or Creator account.", SIGN_UP, "ChatGPT on the web or on your computer."],
  steps: [
    { title: "Connect Instagram to Post Social", text: "Sign up, open Accounts and choose Instagram. The sign-in happens on Instagram's own page, where you approve what Post Social may do." },
    CHATGPT_STEP,
    { title: "Check that it can see your account", text: "Ask \"What accounts do I have in Post Social?\" or type @ and pick Post Social. If Instagram is on the list, go ahead with your first post." },
  ],
  asks: [
    { say: "Here are my notes from this week. Turn them into four Instagram captions and schedule them for weekdays at noon.", then: "ChatGPT writes the captions with you and schedules each one with the photo or video you name from your library." },
    { say: "Make this into a carousel: these five photos, in this order.", then: "It attaches the photos in order and checks the post before it is saved." },
    { say: "What did people ask in my DMs today? Draft answers I can approve.", then: "It reads the conversations that are still open for a reply and sends the answers you approve." },
    { say: "Compare my Reels with my photo posts over the last three months.", then: "It reads the results by post type and tells you which gets more engagement for the followers you had." },
  ],
  can: ["Publish or schedule images, Reels and carousels, or save them as drafts.", "Use a public link to a photo or video, or files already in your Post Social library.", "Reply to comments, and send a DM to someone who commented within the last 7 days.", "Create a comment-to-DM automation, with an email question if you want one.", "Move or cancel a scheduled post.", "Read results per post and per account."],
  cannot: ["Post to a personal Instagram account.", "Send an image made in the chat straight to Instagram. Save it, then add it through an upload link.", "Write to people who haven't contacted you.", UPLOAD],
  control: CONTROL,
  cost: `${ACCOUNTS_COST} ${AUTOMATION_COST} ChatGPT itself is billed by OpenAI.`,
  questions: [
    { q: "Can ChatGPT integrate with Instagram?", a: "Yes, through a plugin. Post Social's connects ChatGPT to an Instagram Business or Creator account, so it can schedule and publish posts, answer comments and DMs and read results." },
    { q: "Can ChatGPT post to Instagram for me?", a: "With the Post Social plugin, yes. Tell it what to post and when. If you don't give a time, the post is saved as a draft and nothing goes out." },
    { q: "Do I need Developer mode?", a: "No. Post Social is in ChatGPT's plugin directory, so you search for it and sign in. Adding the address by hand is only a fallback, for example when you can't find it there." },
    { q: "Can ChatGPT read my Instagram comments and DMs?", a: "Once you connect the account and allow it, yes. It sees comments on your posts and the DMs sent to you. If you would rather it didn't change anything, choose read only when you sign in." },
    { q: "Can ChatGPT open an Instagram link I paste?", a: "That is separate from this plugin, and it may not work. For your own posts you don't need links: ask about the post by its date or caption, and ChatGPT looks it up in Post Social." },
  ],
};
