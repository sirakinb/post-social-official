import type { ConnectGuide } from "@/lib/connect-guides";
import { ACCOUNTS_COST, CLAUDE_STEP, CONTROL, SIGN_UP, UPLOAD } from "./shared";

export const claudeTiktok: ConnectGuide = {
  slug: "claude-tiktok",
  app: "Claude",
  network: "TikTok",
  updated: "2026-12-22",
  title: "Connect Claude to TikTok: post videos and track views",
  description: "Connect Claude to your TikTok account. Schedule videos and photo carousels, send drafts to your TikTok inbox, and ask which videos get the most views.",
  answer: "Add the Post Social connector to Claude and sign in with TikTok once. Claude can then schedule a video, send it to your TikTok inbox so you finish it there, and tell you how each one is doing. It works with your own account and your own videos.",
  need: ["A TikTok account, personal or business.", SIGN_UP, "Claude on the web, on your computer or on your phone.", "Your video as an MP4, MOV or WebM file."],
  steps: [
    { title: "Connect TikTok to Post Social", text: "Sign up, open Accounts and choose TikTok. You approve the access on TikTok's own page." },
    CLAUDE_STEP,
    { title: "Choose how posts arrive", text: "Tell Claude \"Send my TikTok posts to my inbox first\" if you want to add a sound or effects in the app before posting. Otherwise posts go out directly at the time you set." },
  ],
  asks: [
    { say: "Post this video to TikTok on Friday at 7 pm, visible to everyone. Write a short caption with a hook.", then: "Claude writes the caption, checks the video's length and format, and schedules it with the audience you asked for." },
    { say: "Turn these eight photos into a TikTok carousel with a title.", then: "It attaches the photos in order. TikTok takes up to 35 images in one post." },
    { say: "Which of my TikToks from the last 30 days got the most views?", then: "It reads views, likes, comments and shares for the videos on your account and ranks them." },
    { say: "Post the same clip to TikTok, Reels and Shorts, a day apart.", then: "It makes three posts from one file, each checked against that network's limits." },
  ],
  can: ["Publish or schedule videos and photo carousels.", "Send a post to your TikTok inbox to finish by hand.", "Set who can see it: everyone, friends, followers or only you.", "Pick a frame of the video as the cover.", "Read views, likes, comments and shares for each video, and your follower count over time."],
  cannot: ["Read or answer TikTok comments and DMs.", "Show watch time, reach or saves for TikTok. TikTok doesn't pass those to Post Social.", "Add a trending sound. Send the post to your inbox and add it in the app.", UPLOAD],
  control: CONTROL,
  cost: `${ACCOUNTS_COST} Claude itself is billed by Anthropic.`,
  questions: [
    { q: "Can Claude connect to my TikTok?", a: "Yes, through a connector. Post Social's lets Claude post and schedule on your TikTok account and read how your videos are doing." },
    { q: "Is there a TikTok MCP server?", a: "There are several, and they do different jobs. Some are for ads or TikTok Shop. Post Social's, at https://www.postsocial.xyz/mcp, is for your own account: publishing videos and photos and reading their results." },
    { q: "Can Claude make TikTok videos?", a: "Claude can write the script, the hook and the caption, and Post Social publishes the finished file. The video itself comes from you or from a video tool." },
    { q: "Why did my post go to my TikTok inbox?", a: "The account is set to receive posts there first. Open the notification in TikTok to finish and post it, or ask Claude to change the account to direct posting." },
  ],
};
