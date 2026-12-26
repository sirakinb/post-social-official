import type { McpPage } from "@/lib/mcp-pages";
import { ACCOUNTS_COST, AGENT_COST, UPDATED, UPLOAD } from "./shared";

export const youtube: McpPage = {
  slug: "youtube",
  network: "YouTube",
  updated: UPDATED,
  title: "YouTube MCP server: upload Shorts and videos by asking",
  description: "Post Social's MCP server lets an AI agent upload and schedule YouTube Shorts and regular videos with a title, tags and visibility, and read watch time.",
  answer: "Post Social's MCP server lets an AI agent upload and schedule YouTube Shorts and regular videos on your channel, with the title, description, tags and visibility you ask for. It also reads how your videos and your channel are doing, watch time included. You add one server address to Claude, ChatGPT or another agent.",
  tools: [
    { name: "request_upload_link", does: "Gives you a link where you drop the video file, since a file dropped into a chat does not reach Post Social." },
    { name: "import_media", does: "Copies a video from a public link into your library instead." },
    { name: "validate_post", does: "Checks the title, the description and the video against YouTube's limits before anything is saved." },
    { name: "create_post", does: "Uploads one video as a Short or a regular video, now or at the time you name. It takes the title, description, tags, category, who can see it, made for kids, and whether subscribers are told." },
    { name: "list_post_results", does: "Shows whether the upload went through, with the video's link, or YouTube's reason if it failed." },
    { name: "list_analytics", does: "Lists your videos with views, likes and comments, plus minutes watched and how much of each video people watched." },
    { name: "get_analytics_overview", does: "Shows the channel's numbers for a period: minutes watched, subscribers gained and lost, who is watching and where the views came from." },
  ],
  limits: [
    "Post types: a Short or a regular video, one video per post.",
    "A Short is vertical or square and up to 3 minutes. Anything wider or longer posts as a regular video, and you can also choose.",
    "Regular videos can be up to 12 hours on YouTube. YouTube limits channels that haven't verified a phone number to 15 minutes.",
    "Files can be up to 20 GB with a card on file, and 1 GB on the Free plan.",
    "A title is required, up to 100 characters. Descriptions up to 5,000 characters. Neither can contain < or >.",
    "Visibility: public, unlisted or private.",
    "Tags up to 500 characters in all.",
    "Cover: an image from your media library or a frame of the video.",
  ],
  cannot: [
    "Reply to, hide or delete YouTube comments. Those are left to a person.",
    "Change a video once it is up: its title, description, cover, playlists or subtitles.",
    "Add end screens or cards. No app can set those. You add them in YouTube Studio.",
    "Put more than one video in a post.",
    "Show watch time right away. YouTube counts it two to three days late.",
    UPLOAD,
  ],
  prompts: [
    { say: "Upload this clip as a YouTube Short, public, with the title \"Three knife skills in 40 seconds\" and the tags cooking and knife skills.", then: "The agent checks the clip's shape and length, then uploads it as a Short with that title and those tags." },
    { say: "Upload my long video now and have YouTube make it public on Friday at 3 pm Eastern. Don't tell subscribers.", then: "It uploads the video as private with YouTube's own scheduling, so it has finished processing by the time it goes public." },
    { say: "Check this title and description against YouTube's limits before you save anything.", then: "It runs the check and reports any problem in plain words, such as a title over 100 characters." },
    { say: "Which of my videos from the last 30 days kept people watching longest?", then: "It reads minutes watched and the share of each video people watched, and ranks your videos." },
  ],
  cost: `${ACCOUNTS_COST} A YouTube channel counts as one account. Files over 1 GB need a card on file. ${AGENT_COST}`,
  questions: [
    { q: "Is there an MCP server for YouTube?", a: "Post Social runs one MCP server, at https://www.postsocial.xyz/mcp, that works with YouTube and seven other networks. On YouTube it uploads and schedules Shorts and regular videos on your channel and reads their stats, watch time included." },
    { q: "Can an AI agent upload a long YouTube video?", a: "Yes. Regular videos can be up to 12 hours on YouTube, and a file can be up to 20 GB with a card on file or 1 GB on the Free plan. YouTube limits channels that haven't verified a phone number to 15 minutes." },
    { q: "What decides whether an upload is a Short?", a: "Its shape and length. A vertical or square video of up to 3 minutes posts as a Short. Anything wider or longer posts as a regular video. You can also say which one you want." },
    { q: "Can it schedule a YouTube video?", a: "Yes, in two ways. Post Social can upload the video at the time you name. Or it uploads now as private and YouTube makes the video public at your time, which suits long videos because processing is finished by then." },
    { q: "Can the agent answer YouTube comments?", a: "No. The agent does not reply to, hide or delete YouTube comments. It can draft a reply for you to send yourself." },
  ],
  guides: [],
};
