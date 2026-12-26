import type { ConnectGuide } from "@/lib/connect-guides";
import { ACCOUNTS_COST, CHATGPT_STEP, CONTROL, SIGN_UP, UPLOAD } from "./shared";

export const chatgptTiktok: ConnectGuide = {
  slug: "chatgpt-tiktok",
  app: "ChatGPT",
  network: "TikTok",
  updated: "2026-12-22",
  title: "Connect ChatGPT to TikTok: from script to scheduled post",
  description: "Connect ChatGPT to your TikTok account with a plugin. Write the hook and caption together, schedule the video and check how it did.",
  answer: "Install the Post Social plugin in ChatGPT and sign in with TikTok once. You can write a script in ChatGPT, film it, and come back to the same chat to schedule the video with its caption. A week later, ask how it did.",
  need: ["A TikTok account, personal or business.", SIGN_UP, "ChatGPT on the web or on your computer.", "The finished video, or photos for a carousel."],
  steps: [
    { title: "Connect TikTok to Post Social", text: "Sign up, open Accounts and choose TikTok. TikTok asks you to approve what Post Social may do." },
    CHATGPT_STEP,
    { title: "Add your video", text: "Ask ChatGPT for an upload link, open it and drop the file in. Then say when to post it. A public link to the file works too." },
  ],
  asks: [
    { say: "Write five hooks for a video about my morning routine. I'll film the best one.", then: "This part is plain ChatGPT. Keep the chat open for the next step." },
    { say: "I've uploaded the video. Use the hook we picked and schedule it for tomorrow at 8 am, for everyone.", then: "It finds the newest file in your library, adds the caption and schedules the post." },
    { say: "Send this one to my TikTok inbox so I can add a sound.", then: "The post waits in TikTok's inbox for you to finish." },
    { say: "How did my last ten videos do? What should I film next?", then: "It reads their views, likes, comments and shares and suggests ideas from the ones that worked." },
  ],
  can: ["Publish or schedule videos of at least 3 seconds, up to your account's own maximum length.", "Post photo carousels of 1 to 35 images.", "Write captions of up to 2,200 characters for a video and 4,000 for photos.", "Send posts to your TikTok inbox instead of publishing them.", "Read results for each video and follow your follower count."],
  cannot: ["Film or edit the video.", "Read or answer TikTok comments and DMs.", "See watch time, reach or saves. TikTok doesn't pass those to Post Social.", UPLOAD],
  control: CONTROL,
  cost: `${ACCOUNTS_COST} ChatGPT itself is billed by OpenAI.`,
  questions: [
    { q: "Can ChatGPT post on TikTok?", a: "With the Post Social plugin, yes. Give it the video, the caption and a time, and choose who can see it. It can also send the post to your TikTok inbox for you to finish." },
    { q: "Can ChatGPT schedule TikTok videos?", a: "Yes. Say the day and time in your own words. You can move or cancel the post later by asking, as long as it hasn't started sending." },
    { q: "Are you allowed to post AI content on TikTok?", a: "TikTok allows it and asks creators to label realistic AI-made video, images and audio. Using ChatGPT to write a caption or schedule your own video is not the same as posting AI-made footage. When the footage is AI-made, send the post to your inbox and turn the label on in TikTok." },
    { q: "Can ChatGPT see my TikTok analytics?", a: "It can read views, likes, comments and shares for the videos on your account, and your follower count over time. Watch time and saves stay in TikTok's own app." },
  ],
};
