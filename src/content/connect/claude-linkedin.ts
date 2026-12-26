import type { ConnectGuide } from "@/lib/connect-guides";
import { ACCOUNTS_COST, CLAUDE_STEP, CONTROL, SIGN_UP, UPLOAD } from "./shared";

export const claudeLinkedin: ConnectGuide = {
  slug: "claude-linkedin",
  app: "Claude",
  network: "LinkedIn",
  updated: "2026-12-25",
  title: "Connect Claude to LinkedIn: write and schedule your posts",
  description: "Connect Claude to your LinkedIn profile. Turn notes into posts of up to 3,000 characters, add an image gallery or a video, and schedule them by asking.",
  answer: "Add the Post Social connector to Claude and sign in with LinkedIn once. Claude can then turn your notes into a post, publish it to your own profile or schedule it, and tell you how the posts it made are doing. It does not search LinkedIn, look up other people or send messages.",
  need: ["A LinkedIn account. Posts go to your own profile.", SIGN_UP, "Claude on the web, on your computer or on your phone."],
  steps: [
    { title: "Connect LinkedIn to Post Social", text: "Sign up, open Accounts and choose LinkedIn. You sign in on LinkedIn's own page and approve posting. Post Social never sees your password." },
    CLAUDE_STEP,
    { title: "Check which profile it sees", text: "Ask \"Which LinkedIn account can you see in Post Social?\" Claude answers with the name on your profile. LinkedIn gives Post Social no @handle, so the account goes by that name." },
  ],
  asks: [
    { say: "Here are my notes from a talk I gave. Turn them into a LinkedIn post under 3,000 characters and save it as a draft.", then: "Claude writes the post and checks its length against LinkedIn's limit. Nothing goes out until you give a time." },
    { say: "Post these six photos from the conference as one LinkedIn post tomorrow at 9 am.", then: "It schedules one post with all six. Two or more images show as a gallery, and one post takes up to 20." },
    { say: "Share this update with my connections only, not publicly.", then: "It sets the post's visibility to connections only. Public is the default." },
    { say: "Which of the LinkedIn posts you made for me this month got the most likes and comments?", then: "It reads the likes and comments on the posts made through Post Social and ranks them. Posts you wrote on LinkedIn itself are not counted." },
  ],
  can: ["Publish or schedule text, image and video posts to your own LinkedIn profile.", "Write posts of up to 3,000 characters.", "Attach 1 to 20 JPEG, PNG or GIF images. Two or more show as a gallery.", "Post one MP4 video of 3 seconds to 30 minutes, with a title and a cover.", "Set who sees a post: everyone, or your connections only.", "Read likes and comments for the LinkedIn posts made through Post Social."],
  cannot: ["Look up other people's profiles, or search LinkedIn for people or jobs.", "Send or read LinkedIn messages, or send connection requests.", "Post to a Company Page. Posts go to your own profile.", "Read or answer comments on your LinkedIn posts.", "Count posts you wrote on LinkedIn itself. Its numbers cover the posts made through Post Social.", "Post a document, a poll or an article. A post is text, images or one video.", UPLOAD],
  control: CONTROL,
  cost: `${ACCOUNTS_COST} Claude itself is billed by Anthropic.`,
  questions: [
    { q: "Can Claude post to LinkedIn?", a: "Not on its own, but through a connector it can. With Post Social's connector, Claude publishes or schedules text, image and video posts to your own LinkedIn profile at the time you give." },
    { q: "Is there a LinkedIn MCP server?", a: "Post Social's MCP server at https://www.postsocial.xyz/mcp works with LinkedIn. It publishes and schedules posts to your own profile through LinkedIn's official sign-in, and reads the likes and comments on those posts. It does not look up other people's profiles, search for people or jobs, or send messages." },
    { q: "Can Claude read my LinkedIn feed or other people's posts?", a: "No. Post Social works with your own account only: it sends the posts you ask for and reads how those posts did. It does not open your feed, other profiles or search results." },
    { q: "How long can a LinkedIn post be?", a: "Up to 3,000 characters. Post Social checks the length before a post is saved, so Claude can shorten a draft that runs over." },
    { q: "Can Claude post to my connections only?", a: "Yes. Ask Claude to make the post visible to connections only. If you don't say, the post is public." },
  ],
};
