// Every Post Social capability for AIs and developers, defined once. The REST API, the MCP
// tools, the OpenAPI document (and later the CLI) are all generated from this list, so they
// cannot drift apart. Each operation runs the same service code as the web app.
import { ApiError, requireUuid, type AgentCaller, type Sql } from "../access";
import { DISPLAY_NAMES, PLATFORMS, type Platform, type Settings } from "../connections/platforms";
import { ANALYTICS_PERIODS, listAnalytics, postAnalytics, refreshAnalytics } from "../analytics";
import { DASHBOARD_PERIODS, analyticsDashboard } from "../analytics-dashboard";
import { chargesFromSetting } from "../automation-billing";
import { billingStatus, setAutomationCap, setXCap, syncAccountQuantity, type Stripe } from "../billing";
import { disconnectAccount } from "../connections/service";
import { mediaActions, type MediaDeps } from "../media/service";
import { mediaForPosts } from "../media/links";
import type { R2 } from "../media/r2";
import { postActions } from "../publishing/service";
import { listAccounts, listMedia, listPosts, listResults } from "./reads";
import { createProfile, deleteProfile, listProfiles, moveAccount, setTiktokDelivery, updateProfile } from "../connections/profiles";
import { PERIODS, usageReport } from "../usage";
import { automationNote, xPriceText } from "../pricing";
import { deleteComment, dmCommenter, getConversation, hideComment, listComments, listContacts, listConversations, replyToComment, sendMessage, setConversationStatus, updateContact } from "../inbox/inbox";
import { LIMITS, MATCH_MODES, automationPosts, createAutomation, deleteAutomation, getAutomation, listAutomations, updateAutomation, type InboxSwitch } from "../inbox/automations";
import { YOUTUBE_CATEGORIES } from "../publishing/validate";
import { CAPTIONS_MAX_CHARS, addYouTubeCaptions, deleteYouTubeCaptions, listYouTubeCaptions } from "../youtube/captions";
import { createYouTubeChannelSection, deleteYouTubeChannelSection, getYouTubeChannel, listYouTubeChannelSections, removeYouTubeWatermark, setYouTubeBanner, setYouTubeWatermark, updateYouTubeChannel, updateYouTubeChannelSection } from "../youtube/channel";
import { deleteYouTubePlaylist, listYouTubePlaylistVideos, moveInYouTubePlaylist, removeFromYouTubePlaylist, removeYouTubePlaylistCover, setYouTubePlaylistCover, updateYouTubePlaylist } from "../youtube/playlists";
import { createYouTubePlaylist, deleteYouTubeVideo, getYouTubeVideo, listYouTubePlaylists, listYouTubeVideos, updateYouTubeVideo } from "../youtube/videos";

export type ApiDeps = {
  sql: Sql;
  r2: R2;
  newId: () => string;
  webAppUrl: string;
  analyticsPlatforms: Platform[]; // platforms whose stats are switched on here (none: no stats tools)
  inbox?: InboxSwitch; // where comment-to-DM automations are switched on (none: no automation tools)
  youtubeFull?: boolean; // YouTube's channel tools are switched on for some workspace here (YOUTUBE_FULL_WORKSPACES)
  pause?: (ms: number) => Promise<void>; // how status checks wait between reads (tests skip the wait)
  setting?: Settings; // secrets: a connected account's saved access (disconnecting revokes it at the platform)
  stripe?: Stripe | null; // billing: off (null) where Stripe isn't set up
};

type JsonSchema = Record<string, unknown>;
export type Operation = {
  name: string;
  title: string;
  description: string;
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string; // `{name}` segments are taken from the input
  input: { properties: Record<string, JsonSchema>; required?: string[] };
  // Safety labels for AI apps (MCP tool annotations), checked in OpenAI's and Anthropic's reviews.
  readOnly?: boolean; // only reads: changes nothing
  // Deletes, overwrites, cancels, revokes access, or sends something that can't be taken
  // back (a post, a DM, a comment reply). Only purely additive writes leave it off.
  destructive?: boolean;
  // Reaches beyond the person's own workspace and accounts: content that goes out publicly or
  // to other people, or a fetch from any link. Off for tools bounded to their own workspace.
  openWorld?: boolean;
  // A write an AI app should ask about every time (Meta Muse's "sensitive write"): it sends
  // or changes something public or to other people (a post, a DM, a comment), acts on someone
  // else's comment, starts or changes automatic sending, changes what a scheduled post will
  // say or when it goes out, removes a social account's access, or raises what can be charged.
  sensitive?: boolean;
  creates?: boolean; // REST answers 201 Created
  strict?: boolean; // unknown input fields are refused (400) instead of ignored
  analytics?: boolean; // only offered where stats are switched on
  inbox?: boolean; // only offered where automations are switched on
  youtube?: boolean; // only offered where YouTube's channel permission is asked for (YOUTUBE_FULL_WORKSPACES)
  run: (deps: ApiDeps, caller: AgentCaller, input: Record<string, unknown>) => Promise<unknown>;
};

const id = (what: string): JsonSchema => ({ type: "string", format: "uuid", description: `The ${what} id.` });
const paging = {
  limit: { type: "integer", minimum: 1, maximum: 100, default: 25, description: "How many to return (1 to 100)." },
  offset: { type: "integer", minimum: 0, default: 0, description: "How many to skip, for paging." },
};
const schedule: JsonSchema = {
  type: "string",
  format: "date-time",
  description: "When to publish, in ISO 8601 with a timezone, e.g. 2026-10-05T15:00:00Z. Up to a year ahead.",
};

// Shared with /llms.txt so the docs and the API say the same thing about covers.
export const VIDEO_COVERS_HELP =
  "Video covers (any platform's options): cover_media_id (an image from list_media) or cover_time_ms (a frame, in milliseconds from the start), not both. Instagram Reels and YouTube take either; TikTok direct posts take a frame only; LinkedIn videos take either; TikTok drafts, Facebook, Threads, Bluesky and X can't set a cover. Instagram crops the cover to a centred square in the profile grid.";

const OPTIONS_HELP = [
  "Per-platform settings. media_type is required for Instagram, Facebook and Threads. A setting a platform doesn't take is refused, not ignored.",
  "instagram: media_type image | reel | carousel; caption (overrides the shared caption); trial_reel manual | auto (Reels only: shown to non-followers first; manual means the person shares it with followers in the Instagram app, auto means Instagram shares it if it does well; left out, a normal Reel).",
  "facebook: media_type text | link | image | reel | video; message (overrides caption); link (for link posts); title (videos).",
  "threads: media_type text | image | video | carousel; text (overrides caption).",
  `youtube (one video): media_type short (vertical or square, up to 3 min) | video (a regular video, any shape, up to 12 hours; YouTube limits channels that haven't verified a phone number to 15 min), left out it follows the video; title (required, up to 100 characters); description (up to 5,000; neither may contain < or >); privacy_status public | unlisted | private (required); tags (a list, 500 characters in all); category ${Object.keys(YOUTUBE_CATEGORIES).join(" | ")} (default people); made_for_kids (default false); notify_subscribers (default true); playlist_id (adds the video to one of the channel's playlists once it is up; only for channels that allowed managing the channel); publish_at (YouTube's own scheduling, best for long videos: the video is uploaded as soon as the post is sent and stays private, then YouTube makes it public at this time, an ISO 8601 time with a time zone at least 5 minutes later; it has finished processing by then, and the person can add an end screen and cards in YouTube Studio first; leave privacy_status out or private with it); contains_synthetic_media (true when it has realistic altered or AI-made content, which YouTube asks creators to declare); paid_promotion (true when it contains a paid promotion); embeddable (false stops other sites embedding it); public_stats_viewable (false hides the extended stats); license youtube | creative_commons; language and audio_language (codes like en or pt-BR, for the title and description and for what is spoken); recording_date (YYYY-MM-DD).`,
  VIDEO_COVERS_HELP,
  "tiktok: delivery_mode direct (posts straight away; needs privacy_level PUBLIC_TO_EVERYONE | MUTUAL_FOLLOW_FRIENDS | FOLLOWER_OF_CREATOR | SELF_ONLY, the audience the person asked for, never assumed) or inbox (a draft in the creator's TikTok inbox, where they finish it and tap Post); left out, it follows the account's tiktok_delivery from list_accounts (direct unless the person chose inbox; set_tiktok_delivery changes it); media_type video (one video) | photo (1 to 35 images as a swipeable carousel; JPEG, PNG or WebP, resized for TikTok automatically), left out it follows the media; title (photo posts only, up to 90 characters); comments_enabled, duet_enabled, stitch_enabled (default off; Duet and Stitch are video only); disclose_your_brand, disclose_branded_content; ai_generated.",
  "linkedin (the member's own profile): media_type text | image | video, left out it follows the media; text (overrides caption, up to 3,000 characters); title (videos); visibility PUBLIC (default) | CONNECTIONS. Images: 1 to 20 JPEG, PNG or GIF (2 or more show as a gallery). Videos: one MP4, 3 seconds to 30 minutes, up to 500 MB.",
  "bluesky: media_type text | image | video, left out it follows the media; text (overrides caption, up to 300 characters); alt_text (one description per image, in order). Images: 1 to 4 JPEG, PNG, WebP or GIF (larger than 1 MB are resized to fit). Videos: one MP4, up to 3 minutes and 100 MB. Links, @mentions and #hashtags become clickable.",
  `x: media_type text | image | video, left out it follows the media; text (overrides caption, up to 280 characters; links count as 23, emoji as 2); alt_text (one description per image). Images: 1 to 4 JPEG, PNG or WebP up to 5 MB, or one GIF up to 15 MB. Videos: one MP4 or MOV, up to 2 min 20 s and 512 MB. X posts are billed separately: ${xPriceText()}.`,
].join(" ");

const destinations: JsonSchema = {
  type: "array",
  minItems: 1,
  maxItems: 20,
  description: "Where the post goes: one entry per connected account (ids from list_social_accounts).",
  items: {
    type: "object",
    required: ["account_id"],
    properties: { account_id: id("connected account"), options: { type: "object", description: OPTIONS_HELP, additionalProperties: true } },
  },
};
const postBody = {
  caption: { type: "string", maxLength: 10000, description: "The shared caption. Each platform's limit is checked (see list_social_accounts capabilities)." },
  media_ids: { type: "array", maxItems: 35, items: { type: "string", format: "uuid" }, description: "Media to attach, in order (ids from list_media, import_media or an upload)." },
  destinations,
  scheduled_at: schedule,
};

// create_post never sends a post unless the request says when: a scheduled_at time, or
// publish: "now". Without either it only saves a draft, so a missing or misspelled time can
// never post by accident.
const createPostInput = {
  ...postBody,
  scheduled_at: { ...schedule, description: `${schedule.description} Without scheduled_at (or publish: "now") the post is only saved as a draft.` },
  publish: {
    type: "string",
    enum: ["now"],
    description: 'Set to "now" to publish right away. Only use it when the person asked for the post to go out now. Not with scheduled_at or draft.',
  },
  draft: { type: "boolean", default: false, description: "Only save a draft; do not send or schedule." },
};

// Comment-to-DM automations (backend/lib/inbox/automations.ts).
const automationFields = {
  name: { type: "string", maxLength: LIMITS.name, description: "A label, e.g. \"Free guide\"." },
  platform_post_id: {
    type: "string",
    description: "The post (Instagram media id or Facebook post id) it answers comments on, e.g. a post's platform id from get_post. Leave out to answer comments on every post.",
  },
  keywords: {
    type: "array",
    maxItems: LIMITS.keywords,
    items: { type: "string", maxLength: LIMITS.keyword },
    description: "Words that trigger it, e.g. [\"guide\"]. Case doesn't matter. Empty: any comment triggers it.",
  },
  match_mode: {
    type: "string",
    enum: MATCH_MODES,
    default: "word",
    description: "word: the keyword as a whole word (\"guide\" fires on \"send the guide\", not \"guidebook\"); contains: anywhere, even inside a word; exact: the whole comment.",
  },
  exclude_keywords: { type: "array", maxItems: LIMITS.keywords, items: { type: "string", maxLength: LIMITS.keyword }, description: "Comments with any of these never trigger it." },
  dm_message: {
    type: "string",
    maxLength: LIMITS.dm,
    description: "The DM sent to the commenter (Meta allows one DM per comment, within 7 days). {username} becomes their @handle (their name on Facebook).",
  },
  dm_variations: { type: "array", maxItems: LIMITS.variations, items: { type: "string", maxLength: LIMITS.dm }, description: "Other versions of the DM, picked at random so repeat DMs aren't identical." },
  dm_buttons: {
    type: "array",
    maxItems: LIMITS.buttons,
    items: {
      type: "object",
      required: ["label", "url"],
      properties: { label: { type: "string", maxLength: LIMITS.buttonLabel, description: "The words on the button." }, url: { type: "string", description: "The web address the button opens." } },
    },
    description: "Up to 3 link buttons on the DM. Clicks are counted.",
  },
  comment_reply: { type: "string", maxLength: LIMITS.reply, description: "A public reply to the comment. Optional on Instagram and Facebook, where it is posted after the DM; required on Threads and YouTube, where it is the automation's whole answer. {username} becomes the person's @handle." },
  comment_reply_variations: { type: "array", maxItems: LIMITS.variations, items: { type: "string", maxLength: LIMITS.reply }, description: "Other versions of the public reply, picked at random." },
  repeat_mode: {
    type: "string",
    enum: ["once", "every_comment"],
    default: "once",
    description: "once: each person gets the DM once, however often they comment; every_comment: every matching comment gets one.",
  },
  is_active: { type: "boolean", default: true, description: "false saves it paused." },
};
const AUTOMATION_STATS =
  "Each automation comes with its stats: triggered (comments it matched), sent, failed, skipped (e.g. the person already got the DM), clicks and people_clicked (on its link buttons).";
const INBOX_OFF: InboxSwitch = { all: false, workspaces: [] };
const automationOperations: Operation[] = [
  {
    name: "list_automations",
    inbox: true,
    title: "Comment-to-DM automations",
    description: `Lists the workspace's comment-to-DM automations: when someone comments a keyword on an Instagram or Facebook Page post, they get a DM; on Threads and YouTube, which have no DMs for apps, a public reply. ${AUTOMATION_STATS} paused is set when automations have stopped messaging new people this month (the free people are used up without a card, or the monthly limit for automated DMs is reached), with what to do about it.`,
    method: "GET",
    path: "/v1/automations",
    input: { properties: { account_id: id("connected Instagram account, Facebook Page, Threads account or YouTube channel") } },
    readOnly: true,
    run: (deps, caller, input) => listAutomations({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF, setting: deps.setting }, caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "get_automation",
    inbox: true,
    title: "One automation and its activity",
    description: `Shows one automation, its stats and its recent activity: each comment it matched (who, what they wrote), whether the DM went out (or why not), the public reply, and link clicks. ${AUTOMATION_STATS}`,
    method: "GET",
    path: "/v1/automations/{automation_id}",
    input: { properties: { automation_id: id("automation"), limit: { type: "integer", minimum: 1, maximum: 100, default: 50, description: "How much recent activity to return." } }, required: ["automation_id"] },
    readOnly: true,
    run: (deps, caller, input) => getAutomation({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, input),
  },
  {
    name: "create_automation",
    inbox: true,
    title: "Set up comment-to-DM",
    description:
      "Creates an automation on an Instagram account or Facebook Page: when someone comments one of the keywords (on one post, or every post), Post Social DMs them, with optional link buttons and an optional public reply. dm_message is required there. Threads and YouTube have no DMs for apps: on a Threads account or a YouTube channel the automation answers with comment_reply only (required; the DM fields are ignored). YouTube comments are read every 15 minutes, so a reply follows within that time, each channel gets up to 30 automatic replies a day, and the channel must have allowed managing comments (reconnect YouTube if create_automation says so). Only use it when the person asked for it; it messages real people.",
    method: "POST",
    path: "/v1/automations",
    input: { properties: { account_id: id("connected Instagram account, Facebook Page, Threads account or YouTube channel"), ...automationFields }, required: ["account_id", "name"] },
    creates: true,
    strict: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => createAutomation({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF, setting: deps.setting }, caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "update_automation",
    inbox: true,
    title: "Change or pause an automation",
    description: "Changes an automation. Send only the fields to change; is_active false pauses it, true turns it back on.",
    method: "PATCH",
    path: "/v1/automations/{automation_id}",
    input: { properties: { automation_id: id("automation"), ...automationFields }, required: ["automation_id"] },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => updateAutomation({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF, setting: deps.setting }, caller, input),
  },
  {
    name: "delete_automation",
    inbox: true,
    title: "Delete an automation",
    description: "Permanently deletes an automation and its activity. To stop it but keep its history, pause it with update_automation instead.",
    method: "DELETE",
    path: "/v1/automations/{automation_id}",
    input: { properties: { automation_id: id("automation") }, required: ["automation_id"] },
    destructive: true,
    run: (deps, caller, input) => deleteAutomation({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, input),
  },
  {
    name: "list_automation_posts",
    inbox: true,
    title: "Posts an automation can answer",
    description:
      "Lists an Instagram account's, Facebook Page's, Threads account's or YouTube channel's posts, newest first, to pick one for an automation: its platform_post_id goes in create_automation or update_automation. Read from the platform itself, so it covers every post on the account, including ones made outside Post Social (outside: true, no post_id) and ones posted a moment ago. 24 at a time: pass next_cursor back as cursor for older posts. source is \"saved\" when the platform couldn't be read just now and the list is the posts on file.",
    method: "GET",
    path: "/v1/accounts/{account_id}/automation-posts",
    input: {
      properties: {
        account_id: id("connected Instagram, Facebook Page, Threads or YouTube account"),
        cursor: { type: "string", maxLength: 4000, description: "next_cursor from the previous page, for older posts." },
      },
      required: ["account_id"],
    },
    readOnly: true,
    run: (deps, caller, input) => automationPosts({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF, setting: deps.setting }, caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "list_conversations",
    inbox: true,
    title: "DMs",
    description:
      "Lists DM conversations on the workspace's Instagram accounts and Facebook Pages, newest first: the person, the last message, unread count, and can_reply (Meta allows replies only within 24 hours of the person's last message; reply_until says until when).",
    method: "GET",
    path: "/v1/conversations",
    input: { properties: { status: { type: "string", enum: ["open", "done", "archived", "all"], default: "open", description: "Which conversations to list. all: every status." }, account_id: id("connected Instagram account or Facebook Page"), ...paging } },
    readOnly: true,
    run: (deps, caller, input) => listConversations({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "get_conversation",
    inbox: true,
    title: "One DM conversation",
    description: "Shows one conversation's messages (oldest first), who sent each (the person, an automation, someone in Post Social, an AI agent, or the account in Instagram's or Facebook's own app), and whether a reply is allowed right now.",
    method: "GET",
    path: "/v1/conversations/{conversation_id}",
    input: { properties: { conversation_id: id("conversation"), limit: { type: "integer", minimum: 1, maximum: 200, default: 50, description: "How many of the most recent messages to return." } }, required: ["conversation_id"] },
    readOnly: true,
    run: (deps, caller, input) => getConversation({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, input),
  },
  {
    name: "send_message",
    inbox: true,
    title: "Reply to a DM",
    description:
      "Sends a DM reply in a conversation. Allowed only within 24 hours of the person's last message (check can_reply first). Only send what the person asked you to send; it goes to a real person.",
    method: "POST",
    path: "/v1/conversations/{conversation_id}/messages",
    input: { properties: { conversation_id: id("conversation"), text: { type: "string", maxLength: 1000, description: "The message to send." } }, required: ["conversation_id", "text"] },
    creates: true,
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => sendMessage({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, input),
  },
  {
    name: "update_conversation",
    inbox: true,
    title: "Mark a conversation done or archive it",
    description: "Marks a conversation done or archived (either leaves the open list until the person writes again), or open again. Archived ones show only with status archived. Nothing is deleted on Instagram or Facebook: Meta doesn't let apps delete DMs.",
    method: "PATCH",
    path: "/v1/conversations/{conversation_id}",
    input: { properties: { conversation_id: id("conversation"), status: { type: "string", enum: ["open", "done", "archived"], description: "The conversation's new status." } }, required: ["conversation_id", "status"] },
    strict: true,
    destructive: true,
    run: (deps, caller, input) => setConversationStatus({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, input),
  },
  {
    name: "list_comments",
    inbox: true,
    title: "Comments on your posts",
    description:
      "Lists comments on the workspace's Instagram, Facebook Page, Threads and LinkedIn Page posts and YouTube videos, newest first, with the post, whether it was replied to, DMed (can_dm: Meta allows one DM per comment, within 7 days) or hidden. filter unreplied shows the ones still waiting. YouTube: every video on the channel counts, the last 30 days of comments are kept, new ones arrive within 15 minutes (within an hour on a channel with no comments in the last week and no automation), and comments YouTube is holding for review are listed as hidden (hide_comment with hidden: false approves one).",
    method: "GET",
    path: "/v1/comments",
    input: {
      properties: {
        filter: { type: "string", enum: ["all", "unreplied", "hidden"], default: "all", description: "unreplied: not replied to, DMed or hidden yet. hidden: only hidden ones." },
        account_id: id("connected account (Instagram, Facebook Page, Threads, LinkedIn Page or YouTube channel)"),
        platform_post_id: { type: "string", description: "Only this post's comments (for YouTube, the video id)." },
        ...paging,
      },
    },
    readOnly: true,
    run: (deps, caller, input) => listComments({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "reply_to_comment",
    inbox: true,
    title: "Reply to a comment",
    description: "Posts a public reply under a comment, as the account. Only post what the person asked for.",
    method: "POST",
    path: "/v1/comments/{comment_id}/replies",
    input: { properties: { comment_id: id("comment"), text: { type: "string", maxLength: 1000, description: "The reply to post." } }, required: ["comment_id", "text"] },
    creates: true,
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => replyToComment({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, input),
  },
  {
    name: "dm_commenter",
    inbox: true,
    title: "DM a commenter",
    description: "Sends the commenter a DM about their comment (Instagram and Facebook Pages only: Threads, LinkedIn and YouTube have no DMs for apps). Meta allows one per comment, within 7 days of it (check can_dm). Only send what the person asked for.",
    method: "POST",
    path: "/v1/comments/{comment_id}/dm",
    input: { properties: { comment_id: id("comment"), text: { type: "string", maxLength: 1000, description: "The message to send." } }, required: ["comment_id", "text"] },
    creates: true,
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => dmCommenter({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, input),
  },
  {
    name: "hide_comment",
    inbox: true,
    title: "Hide or unhide a comment",
    description: "Hides a comment from everyone except its writer (hidden: true), or shows it again (hidden: false). Nothing is deleted. On YouTube, hiding holds the comment for review and showing it approves it. LinkedIn doesn't allow hiding (check can_hide).",
    method: "POST",
    path: "/v1/comments/{comment_id}/hide",
    input: { properties: { comment_id: id("comment"), hidden: { type: "boolean", default: true, description: "true hides the comment; false shows it again." } }, required: ["comment_id"] },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => hideComment({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, input),
  },
  {
    name: "delete_comment",
    inbox: true,
    title: "Delete a comment",
    description:
      "Deletes a comment on an Instagram, Facebook Page or LinkedIn Page post or a YouTube video for good: someone's comment, or one of the account's own replies (listed under each comment as replies). It can't be undone. On YouTube, removing someone's comment also hides the replies under it. Threads doesn't allow this; hide the reply instead.",
    method: "DELETE",
    path: "/v1/comments/{comment_id}",
    input: { properties: { comment_id: id("comment") }, required: ["comment_id"] },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => deleteComment({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, input),
  },
  {
    name: "list_contacts",
    inbox: true,
    title: "Contacts",
    description: "Lists people who commented on or messaged the workspace's Instagram accounts and Facebook Pages, most recent first, with their email (when captured), tags, notes, comment count and whether an automation DMed them. Search by handle, name or email; filter by tag or account.",
    method: "GET",
    path: "/v1/contacts",
    input: { properties: { search: { type: "string", description: "Matches handle, name or email." }, tag: { type: "string", description: "Only contacts with this tag." }, account_id: id("connected Instagram account or Facebook Page"), ...paging } },
    readOnly: true,
    run: (deps, caller, input) => listContacts({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "update_contact",
    inbox: true,
    title: "Edit a contact",
    description: "Sets a contact's email, tags (replaces the list) or notes. Send only the fields to change.",
    method: "PATCH",
    path: "/v1/contacts/{contact_id}",
    input: {
      properties: {
        contact_id: id("contact"),
        email: { type: ["string", "null"], description: "The contact's email, or null to clear it." },
        tags: { type: "array", maxItems: 20, items: { type: "string", maxLength: 40 }, description: "The full list of tags; it replaces the current one." },
        notes: { type: ["string", "null"], maxLength: 2000, description: "Notes on the contact, or null to clear them." },
      },
      required: ["contact_id"],
    },
    strict: true,
    destructive: true,
    run: (deps, caller, input) => updateContact({ sql: deps.sql, inbox: deps.inbox ?? INBOX_OFF }, caller, input),
  },
];

// A YouTube channel after posting: its playlists, and changing or deleting a video that is up.
const youtubeChannel = id("connected YouTube channel");
const youtubeVideoId: JsonSchema = { type: "string", maxLength: 20, description: "The YouTube video's id: the part after watch?v= or /shorts/ in its link, or a post's platform id from get_post." };
const youtubeVideoFields: Record<string, JsonSchema> = {
  title: { type: "string", maxLength: 100, description: "The new title (up to 100 characters, no < or >)." },
  description: { type: "string", maxLength: 5000, description: "The new description (up to 5,000 characters, no < or >)." },
  tags: { type: "array", maxItems: 100, items: { type: "string", maxLength: 100 }, description: "The full list of tags; it replaces the current one (500 characters in all). An empty list clears them." },
  category: { type: "string", enum: Object.keys(YOUTUBE_CATEGORIES), description: "The video's category." },
  privacy_status: { type: "string", enum: ["public", "unlisted", "private"], description: "Who can see the video." },
  made_for_kids: { type: "boolean", description: "Whether the video is made for kids (YouTube turns off comments and some features on those)." },
  playlist_id: { type: "string", maxLength: 64, description: "Adds the video to this playlist (an id from list_youtube_playlists)." },
  publish_at: { type: ["string", "null"], description: "YouTube's own scheduling: the time YouTube makes the video public (ISO 8601 with a time zone, at least 5 minutes from now). Only for a video that is private and has never been public. null calls a planned release off; the video stays private." },
  thumbnail_media_id: { type: "string", format: "uuid", description: "A JPEG or PNG in the media library (up to 10 MB, from list_media) to set as the video's thumbnail. YouTube only allows custom thumbnails on channels that have unlocked them, usually by verifying a phone number." },
  contains_synthetic_media: { type: "boolean", description: "Whether the video has realistic altered or AI-made content, which YouTube asks creators to declare." },
  paid_promotion: { type: "boolean", description: "Whether the video contains a paid promotion (a sponsorship, product placement or endorsement)." },
  embeddable: { type: "boolean", description: "Whether other sites may embed the video." },
  public_stats_viewable: { type: "boolean", description: "Whether the extended stats on the watch page are public." },
  license: { type: "string", enum: ["youtube", "creative_commons"], description: "The video's license." },
  language: { type: "string", maxLength: 20, description: "The language of the title and description, e.g. en, es or pt-BR." },
  audio_language: { type: "string", maxLength: 20, description: "The language spoken in the video, e.g. en or pt-BR." },
  recording_date: { type: "string", description: "The day it was recorded, as YYYY-MM-DD." },
  translations: {
    type: "object",
    description: "The title and description in other languages, keyed by language code: { \"es\": { \"title\": \"…\", \"description\": \"…\" } } adds or replaces Spanish, { \"es\": null } removes it. Languages not named stay as they are. The video's own language has to be set first (language).",
    additionalProperties: {
      type: ["object", "null"],
      properties: { title: { type: "string", maxLength: 100, description: "The title in that language." }, description: { type: "string", maxLength: 5000, description: "The description in that language." } },
      required: ["title"],
    },
  },
};
const libraryImageId = (what: string): JsonSchema => ({ type: "string", format: "uuid", description: `A JPEG or PNG in the media library (from list_media): ${what}` });
const sectionFields: Record<string, JsonSchema> = {
  type: { type: "string", enum: ["recent_uploads", "popular_uploads", "all_playlists", "single_playlist", "multiple_playlists", "live_now", "upcoming_live", "past_live", "subscriptions", "channels"], description: "What the section shows." },
  title: { type: "string", maxLength: 100, description: "The section's heading. Used for multiple_playlists and channels sections." },
  position: { type: "integer", minimum: 1, maximum: 10, description: "Where it sits on the page: 1 is the top. Left out, a new section goes last." },
  playlist_ids: { type: "array", maxItems: 100, items: { type: "string", maxLength: 64 }, description: "The playlists to show (ids from list_youtube_playlists): exactly one for single_playlist, one or more for multiple_playlists. They must be public." },
  channel_ids: { type: "array", maxItems: 100, items: { type: "string", maxLength: 64 }, description: "The channels to feature, for a channels section (ids that start with UC)." },
};
const youtubePlaylistId: JsonSchema = { type: "string", maxLength: 64, description: "The playlist's id, from list_youtube_playlists." };
const youtubeCursor: JsonSchema = { type: "string", maxLength: 200, description: "next_cursor from the previous page." };
const YOUTUBE_NEEDS = "The channel must have allowed managing it: if the answer says to reconnect YouTube, the person does that on the Accounts page.";
const youtubeDeps = (deps: ApiDeps) => ({ sql: deps.sql, setting: deps.setting, r2: deps.r2 });
const youtubeOperations: Operation[] = [
  {
    name: "list_youtube_playlists",
    youtube: true,
    title: "A YouTube channel's playlists",
    description: `Lists a YouTube channel's playlists (id, title, how many videos, who can see it), 50 at a time: pass next_cursor back as cursor for more. A playlist's id goes in create_post's youtube options (playlist_id) or update_youtube_video. ${YOUTUBE_NEEDS}`,
    method: "GET",
    path: "/v1/accounts/{account_id}/youtube/playlists",
    input: { properties: { account_id: youtubeChannel, cursor: { type: "string", maxLength: 200, description: "next_cursor from the previous page." } }, required: ["account_id"] },
    readOnly: true,
    run: (deps, caller, input) => listYouTubePlaylists(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "create_youtube_playlist",
    youtube: true,
    title: "Create a YouTube playlist",
    description: `Creates a playlist on a YouTube channel. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "POST",
    path: "/v1/accounts/{account_id}/youtube/playlists",
    input: {
      properties: {
        account_id: youtubeChannel,
        title: { type: "string", maxLength: 150, description: "The playlist's name." },
        description: { type: "string", maxLength: 5000, description: "What the playlist is about." },
        privacy_status: { type: "string", enum: ["public", "unlisted", "private"], default: "public", description: "Who can see the playlist." },
      },
      required: ["account_id", "title"],
    },
    creates: true,
    strict: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => createYouTubePlaylist(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "list_youtube_videos",
    youtube: true,
    title: "A YouTube channel's videos",
    description: `Lists every video on a YouTube channel, newest first, 50 at a time: public, unlisted and private, posted through Post Social or not, each with its id, title, who can see it, a planned release time, length, and views, likes and comments. Pass next_cursor back as cursor for older ones. A video's id goes to get_youtube_video or update_youtube_video. ${YOUTUBE_NEEDS}`,
    method: "GET",
    path: "/v1/accounts/{account_id}/youtube/videos",
    input: { properties: { account_id: youtubeChannel, cursor: youtubeCursor }, required: ["account_id"] },
    readOnly: true,
    run: (deps, caller, input) => listYouTubeVideos(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "update_youtube_playlist",
    youtube: true,
    title: "Change a YouTube playlist",
    description: `Renames a playlist on the channel, or changes its description or who can see it. Send only what should change. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "PATCH",
    path: "/v1/accounts/{account_id}/youtube/playlists/{playlist_id}",
    input: {
      properties: {
        account_id: youtubeChannel,
        playlist_id: youtubePlaylistId,
        title: { type: "string", maxLength: 150, description: "The playlist's new name." },
        description: { type: "string", maxLength: 5000, description: "What the playlist is about." },
        privacy_status: { type: "string", enum: ["public", "unlisted", "private"], description: "Who can see the playlist." },
      },
      required: ["account_id", "playlist_id"],
    },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => updateYouTubePlaylist(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "delete_youtube_playlist",
    youtube: true,
    title: "Delete a YouTube playlist",
    description: `Deletes a playlist from the channel for good. Its videos stay on the channel. It can't be undone, so only when the person clearly asked for this playlist to be deleted. ${YOUTUBE_NEEDS}`,
    method: "DELETE",
    path: "/v1/accounts/{account_id}/youtube/playlists/{playlist_id}",
    input: { properties: { account_id: youtubeChannel, playlist_id: youtubePlaylistId }, required: ["account_id", "playlist_id"] },
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => deleteYouTubePlaylist(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "list_youtube_playlist_videos",
    youtube: true,
    title: "The videos in a YouTube playlist",
    description: `Lists the videos in one of the channel's playlists, in order, 50 at a time (video id, title, position, who can see it). ${YOUTUBE_NEEDS}`,
    method: "GET",
    path: "/v1/accounts/{account_id}/youtube/playlists/{playlist_id}/videos",
    input: { properties: { account_id: youtubeChannel, playlist_id: youtubePlaylistId, cursor: youtubeCursor }, required: ["account_id", "playlist_id"] },
    readOnly: true,
    run: (deps, caller, input) => listYouTubePlaylistVideos(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "move_in_youtube_playlist",
    youtube: true,
    title: "Move a video within a YouTube playlist",
    description: `Moves a video to a place in a playlist: position 1 is first. To add a video to a playlist, use update_youtube_video with playlist_id. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "PATCH",
    path: "/v1/accounts/{account_id}/youtube/playlists/{playlist_id}/videos/{video_id}",
    input: { properties: { account_id: youtubeChannel, playlist_id: youtubePlaylistId, video_id: youtubeVideoId, position: { type: "integer", minimum: 1, maximum: 5000, description: "Where the video goes: 1 is first." } }, required: ["account_id", "playlist_id", "video_id", "position"] },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => moveInYouTubePlaylist(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "remove_from_youtube_playlist",
    youtube: true,
    title: "Take a video out of a YouTube playlist",
    description: `Takes a video out of one of the channel's playlists. The video itself stays on the channel. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "DELETE",
    path: "/v1/accounts/{account_id}/youtube/playlists/{playlist_id}/videos/{video_id}",
    input: { properties: { account_id: youtubeChannel, playlist_id: youtubePlaylistId, video_id: youtubeVideoId }, required: ["account_id", "playlist_id", "video_id"] },
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => removeFromYouTubePlaylist(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "set_youtube_playlist_cover",
    youtube: true,
    title: "Set a YouTube playlist's cover",
    description: `Gives a playlist its own cover image in place of its first video's thumbnail. A playlist has one cover: setting another replaces it. YouTube only allows this on channels that can use custom thumbnails. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "POST",
    path: "/v1/accounts/{account_id}/youtube/playlists/{playlist_id}/cover",
    input: { properties: { account_id: youtubeChannel, playlist_id: youtubePlaylistId, media_id: libraryImageId("square, up to 50 MB.") }, required: ["account_id", "playlist_id", "media_id"] },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => setYouTubePlaylistCover(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "remove_youtube_playlist_cover",
    youtube: true,
    title: "Remove a YouTube playlist's cover",
    description: `Takes a playlist's own cover image off; YouTube shows its first video's thumbnail again. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "DELETE",
    path: "/v1/accounts/{account_id}/youtube/playlists/{playlist_id}/cover",
    input: { properties: { account_id: youtubeChannel, playlist_id: youtubePlaylistId }, required: ["account_id", "playlist_id"] },
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => removeYouTubePlaylistCover(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "get_youtube_channel",
    youtube: true,
    title: "A YouTube channel's details",
    description: `Shows the channel as YouTube has it: name, handle, description, keywords, country, the trailer shown to people who haven't subscribed, its banner, and how many subscribers and videos it has. ${YOUTUBE_NEEDS}`,
    method: "GET",
    path: "/v1/accounts/{account_id}/youtube/channel",
    input: { properties: { account_id: youtubeChannel }, required: ["account_id"] },
    readOnly: true,
    run: (deps, caller, input) => getYouTubeChannel(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "update_youtube_channel",
    youtube: true,
    title: "Change a YouTube channel's details",
    description: `Changes the channel's description, keywords, country or trailer. Send only what should change; the rest stays as it is. The channel's name and handle can only be changed in YouTube itself. Only make the changes the person asked for: they show publicly. ${YOUTUBE_NEEDS}`,
    method: "PATCH",
    path: "/v1/accounts/{account_id}/youtube/channel",
    input: {
      properties: {
        account_id: youtubeChannel,
        description: { type: "string", maxLength: 1000, description: "What the channel is about (up to 1,000 characters, no < or >)." },
        keywords: { type: "string", maxLength: 500, description: "Words people might search for, separated by spaces; put a phrase in quotes." },
        country: { type: "string", maxLength: 2, description: "The channel's country as a two-letter code, e.g. US." },
        trailer_video_id: { type: "string", maxLength: 20, description: "The video shown to people who haven't subscribed (one of the channel's public videos). An empty string takes the trailer away." },
      },
      required: ["account_id"],
    },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => updateYouTubeChannel(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "set_youtube_banner",
    youtube: true,
    title: "Set a YouTube channel's banner",
    description: `Sets the banner across the top of the channel from an image in the media library. It replaces the current banner. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "POST",
    path: "/v1/accounts/{account_id}/youtube/channel/banner",
    input: { properties: { account_id: youtubeChannel, media_id: libraryImageId("16:9, at least 2048 × 1152 (2560 × 1440 works best), up to 6 MB.") }, required: ["account_id", "media_id"] },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => setYouTubeBanner(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "set_youtube_watermark",
    youtube: true,
    title: "Set the watermark on a YouTube channel's videos",
    description: `Sets the small image shown in the corner of every video on the channel, which viewers can click to subscribe. It replaces the current one. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "POST",
    path: "/v1/accounts/{account_id}/youtube/channel/watermark",
    input: {
      properties: {
        account_id: youtubeChannel,
        media_id: libraryImageId("square, 150 to 1920 pixels a side, up to 1 MB."),
        show: { type: "string", enum: ["whole_video", "from_start", "last_seconds"], default: "whole_video", description: "When it shows: the whole video, from a moment after the start (seconds), or only for the last seconds of the video." },
        seconds: { type: "number", minimum: 1, description: "With from_start: how many seconds in it appears. With last_seconds: how many seconds before the end." },
      },
      required: ["account_id", "media_id"],
    },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => setYouTubeWatermark(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "remove_youtube_watermark",
    youtube: true,
    title: "Remove the watermark from a YouTube channel's videos",
    description: `Takes the watermark off the channel's videos. Only one that was set through Post Social (or another app) can be removed this way; one set in YouTube Studio is removed there. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "DELETE",
    path: "/v1/accounts/{account_id}/youtube/channel/watermark",
    input: { properties: { account_id: youtubeChannel }, required: ["account_id"] },
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => removeYouTubeWatermark(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "list_youtube_channel_sections",
    youtube: true,
    title: "The sections on a YouTube channel's home page",
    description: `Lists the sections on the channel's home page in order: what each shows (recent uploads, a playlist, several playlists and so on), its heading and its playlists. A type of "other" is a section YouTube doesn't name for apps, like Shorts: it can be removed but not changed. A channel can have ten. ${YOUTUBE_NEEDS}`,
    method: "GET",
    path: "/v1/accounts/{account_id}/youtube/channel/sections",
    input: { properties: { account_id: youtubeChannel }, required: ["account_id"] },
    readOnly: true,
    run: (deps, caller, input) => listYouTubeChannelSections(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "create_youtube_channel_section",
    youtube: true,
    title: "Add a section to a YouTube channel's home page",
    description: `Adds a section to the channel's home page and answers with all of the page's sections. A channel can have ten. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "POST",
    path: "/v1/accounts/{account_id}/youtube/channel/sections",
    input: { properties: { account_id: youtubeChannel, ...sectionFields }, required: ["account_id", "type"] },
    creates: true,
    strict: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => createYouTubeChannelSection(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "update_youtube_channel_section",
    youtube: true,
    title: "Change a section on a YouTube channel's home page",
    description: `Changes a section's heading, what it shows, its playlists or its place on the page, and answers with all of the page's sections. Send only what should change. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "PATCH",
    path: "/v1/accounts/{account_id}/youtube/channel/sections/{section_id}",
    input: { properties: { account_id: youtubeChannel, section_id: { type: "string", maxLength: 200, description: "The section's id, from list_youtube_channel_sections." }, ...sectionFields }, required: ["account_id", "section_id"] },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => updateYouTubeChannelSection(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "delete_youtube_channel_section",
    youtube: true,
    title: "Remove a section from a YouTube channel's home page",
    description: `Removes a section from the channel's home page. The videos and playlists it showed are not affected. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "DELETE",
    path: "/v1/accounts/{account_id}/youtube/channel/sections/{section_id}",
    input: { properties: { account_id: youtubeChannel, section_id: { type: "string", maxLength: 200, description: "The section's id, from list_youtube_channel_sections." } }, required: ["account_id", "section_id"] },
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => deleteYouTubeChannelSection(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "list_youtube_captions",
    youtube: true,
    title: "A YouTube video's subtitle tracks",
    description: `Lists a video's subtitle tracks: language, name, and whether the channel added it (standard) or YouTube made it automatically (asr). This read is costly for YouTube, so it counts toward the channel's changes for the day: call it only when subtitles are the task. ${YOUTUBE_NEEDS}`,
    method: "GET",
    path: "/v1/accounts/{account_id}/youtube/videos/{video_id}/captions",
    input: { properties: { account_id: youtubeChannel, video_id: youtubeVideoId }, required: ["account_id", "video_id"] },
    readOnly: true,
    run: (deps, caller, input) => listYouTubeCaptions(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "add_youtube_captions",
    youtube: true,
    title: "Add subtitles to a YouTube video",
    description: `Adds a subtitle track to a video from a subtitle file's text: SubRip (.srt) or WebVTT (.vtt), with times, up to ${CAPTIONS_MAX_CHARS.toLocaleString("en-US")} characters. One track per language and name: to replace one, delete it first. Adding a track is costly for YouTube, so it counts as several of the channel's changes for the day. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "POST",
    path: "/v1/accounts/{account_id}/youtube/videos/{video_id}/captions",
    input: {
      properties: {
        account_id: youtubeChannel,
        video_id: youtubeVideoId,
        language: { type: "string", maxLength: 20, description: "The subtitles' language, e.g. en, es or pt-BR." },
        name: { type: "string", maxLength: 150, description: "A name for the track, shown in YouTube's subtitle menu next to the language. Usually left out." },
        content: { type: "string", maxLength: CAPTIONS_MAX_CHARS, description: "The whole subtitle file as text (.srt or .vtt)." },
      },
      required: ["account_id", "video_id", "language", "content"],
    },
    creates: true,
    strict: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => addYouTubeCaptions(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "delete_youtube_captions",
    youtube: true,
    title: "Delete a subtitle track from a YouTube video",
    description: `Deletes one subtitle track (an id from list_youtube_captions) for good. YouTube's automatic captions can't be deleted this way. Only when the person asked for it. ${YOUTUBE_NEEDS}`,
    method: "DELETE",
    path: "/v1/accounts/{account_id}/youtube/captions/{caption_id}",
    input: { properties: { account_id: youtubeChannel, caption_id: { type: "string", maxLength: 200, description: "The subtitle track's id, from list_youtube_captions." } }, required: ["account_id", "caption_id"] },
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => deleteYouTubeCaptions(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "get_youtube_video",
    youtube: true,
    title: "A YouTube video's details",
    description: `Shows a video on the channel as YouTube has it now: title, description, tags, category, who can see it, a planned release time (publish_at), its other settings, and its views, likes and comment count. studio_url opens it in YouTube Studio, where the person adds what no app can: an end screen, cards and ad breaks. chapters_note says why the description's timestamps won't make chapters, when they won't. Works for any video on the channel, posted through Post Social or not. ${YOUTUBE_NEEDS}`,
    method: "GET",
    path: "/v1/accounts/{account_id}/youtube/videos/{video_id}",
    input: { properties: { account_id: youtubeChannel, video_id: youtubeVideoId }, required: ["account_id", "video_id"] },
    readOnly: true,
    run: (deps, caller, input) => getYouTubeVideo(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "update_youtube_video",
    youtube: true,
    title: "Change a YouTube video",
    description: `Changes a video that is already on YouTube: its title, description, tags, category, who can see it, when YouTube releases it (publish_at), its thumbnail, what it declares (made for kids, altered or AI-made content, paid promotion), embedding, license and languages, its title and description in other languages (translations), and can add it to a playlist. Send only what should change; everything else stays as it is. Chapters are timestamps in the description: at least three, starting at 0:00, each chapter 10 seconds or longer (the answer's chapters_note says when they won't work). If the answer carries playlist_error or thumbnail_error, the other changes were saved but that one wasn't. End screens, cards, ad breaks and comment settings can't be changed by any app: give the person the video's studio_url for those. Only make the changes the person asked for: they show publicly. ${YOUTUBE_NEEDS}`,
    method: "PATCH",
    path: "/v1/accounts/{account_id}/youtube/videos/{video_id}",
    input: { properties: { account_id: youtubeChannel, video_id: youtubeVideoId, ...youtubeVideoFields }, required: ["account_id", "video_id"] },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => updateYouTubeVideo(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "delete_youtube_video",
    youtube: true,
    title: "Delete a YouTube video",
    description: `Deletes a video from YouTube for good, with its views, likes and comments. It can't be undone, so only when the person clearly asked for this video to be deleted. To take it out of view instead, set privacy_status private with update_youtube_video. Post Social keeps its own record of the post. ${YOUTUBE_NEEDS}`,
    method: "DELETE",
    path: "/v1/accounts/{account_id}/youtube/videos/{video_id}",
    input: { properties: { account_id: youtubeChannel, video_id: youtubeVideoId }, required: ["account_id", "video_id"] },
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: (deps, caller, input) => deleteYouTubeVideo(youtubeDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
];

const normalized = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

// Refuses fields an operation does not know, naming them, so a typo (scheduledAt) is an
// error instead of being quietly dropped.
export function rejectUnknownFields(operation: Pick<Operation, "name" | "input">, input: Record<string, unknown>) {
  const known = Object.keys(operation.input.properties);
  const unknown = Object.keys(input).filter((name) => !Object.hasOwn(operation.input.properties, name));
  if (!unknown.length) return;
  const name = unknown[0];
  const close = known.find((k) => normalized(k) === normalized(name));
  const fields = unknown.length > 1 ? `Unknown fields ${unknown.map((n) => `"${n}"`).join(", ")}.` : `Unknown field "${name}".`;
  throw new ApiError(400, `${fields}${close ? ` Did you mean "${close}"?` : ""} ${operation.name} accepts: ${known.join(", ")}.`.slice(0, 500));
}

// Refuses top-level text longer than the operation's declared maxLength, so the limits in
// the API docs are the limits that apply (and long values never reach the services).
export function rejectTooLong(operation: Pick<Operation, "input">, input: Record<string, unknown>) {
  for (const [name, schema] of Object.entries(operation.input.properties)) {
    const max = (schema as { maxLength?: unknown }).maxLength;
    const value = Object.hasOwn(input, name) ? input[name] : undefined;
    if (typeof max === "number" && typeof value === "string" && value.length > max) {
      throw new ApiError(400, `${name} can be at most ${max} characters.`);
    }
  }
}

// How the REST API and the MCP server run an operation.
// The three levels AI apps sort tools into before asking the person (the docs show them).
export type AccessLevel = "read" | "write" | "sensitive write";
export const accessLevel = (operation: Pick<Operation, "readOnly" | "sensitive">): AccessLevel =>
  operation.readOnly ? "read" : operation.sensitive ? "sensitive write" : "write";

export const READ_ONLY_REFUSAL = "This app was connected to Post Social as read only, so it can look but not change anything. To let it post, connect it again and choose Read and post.";

export function runOperation(operation: Operation, deps: ApiDeps, caller: AgentCaller, input: Record<string, unknown>) {
  // A read-only connection runs the tools labelled read and nothing else.
  if (caller.readOnly && !operation.readOnly) throw new ApiError(403, READ_ONLY_REFUSAL, "read_only_connection");
  rejectTooLong(operation, input);
  return operation.run(deps, caller, input);
}

const mediaDeps = (deps: ApiDeps): MediaDeps => ({ sql: deps.sql, r2: deps.r2, newId: deps.newId });

// What list_posts and get_post return for each post's media.
const MEDIA_FIELDS =
  "media (in order: id, media_type, mime_type, name, status, width, height, duration_seconds, url and thumbnail_url; url and thumbnail_url are temporary view links valid 1 hour, null until the item is ready; thumbnail_url is the image itself or a video's poster frame).";

// A plain next step for an AI to relay, based on where the post ended up.
function nextStep(post: { status: string; scheduled_at: string | null }) {
  switch (post.status) {
    case "draft":
      return "Saved as a draft. Call publish_post to send it (or schedule it).";
    case "awaiting_approval":
      return "Waiting for approval in Post Social before it goes out (this account is set to ask first).";
    case "scheduled":
      return `Scheduled for ${post.scheduled_at}.`;
    case "processing":
    case "approved":
      return "Publishing now; some accounts are still sending (a video can take a few minutes). Check get_post again shortly for their live links.";
    case "failed":
    case "partially_published":
      return "Some accounts failed; each one's error_message says why. Fix what it asks, then call retry_post to send it again (it checks the platform first when the post may already be live). If it is live, call mark_post_published instead.";
    default:
      return undefined;
  }
}
const withNextStep = <T extends { status: string; scheduled_at: string | null }>(post: T) => ({ ...post, next_step: nextStep(post) });

// When an AI app checks on a post that is sending right now, wait a little for the accounts
// still in flight (TikTok often lands 20 seconds after Instagram), so the answer carries
// every live link instead of a "still sending" the app won't come back to on its own.
const SETTLE_MS = 25_000;
const SETTLE_EVERY_MS = 2_500;
const sending = (status: string) => status === "queued" || status === "processing";
async function settled<T>(deps: ApiDeps, caller: AgentCaller, read: () => Promise<T>, inFlight: (value: T) => boolean): Promise<T> {
  let value = await read();
  if (caller.entryPoint !== "mcp") return value;
  const pause = deps.pause ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let waited = 0; inFlight(value) && waited < SETTLE_MS; waited += SETTLE_EVERY_MS) {
    await pause(SETTLE_EVERY_MS);
    value = await read();
  }
  return value;
}
const postInFlight = (post: { status: string; destinations: Array<Record<string, unknown>> }) => post.status === "processing" || post.destinations.some((d) => sending(String(d.status)));
// A post just sent for publishing, as it stands once its accounts finish (or the wait ends).
const afterSubmit = async (deps: ApiDeps, caller: AgentCaller, submitted: Awaited<ReturnType<typeof postActions.submit>>) =>
  withNextStep(postInFlight(submitted) ? await settled(deps, caller, () => postActions.get({ sql: deps.sql }, caller, { post_id: submitted.id }), postInFlight) : submitted);

export const operations: Operation[] = [
  {
    name: "get_workspace",
    title: "Who am I",
    description: "Shows which Post Social workspace this key acts for, the key's name, and whether it is a live or test key (test keys cannot publish).",
    method: "GET",
    path: "/v1/me",
    input: { properties: {} },
    readOnly: true,
    run: async (deps, caller) => {
      const [workspace] = await deps.sql<{ id: string; name: string }>(`SELECT id, name FROM public.workspaces WHERE id = $1`, [caller.workspaceId]);
      return { workspace, key: { name: caller.displayName, mode: caller.mode } };
    },
  },
  {
    name: "list_social_accounts",
    title: "List connected accounts",
    description: "Lists the social accounts connected to Post Social, with their ids, health, profile and what each can post (capabilities and limits).",
    method: "GET",
    path: "/v1/accounts",
    input: {
      properties: {
        platform: { type: "string", enum: PLATFORMS, description: "Only this platform." },
        profile_id: { type: "string", description: "Only accounts in this profile (an id from list_profiles), or none for accounts in no profile." },
      },
    },
    readOnly: true,
    run: (deps, caller, input) => listAccounts(deps.sql, caller, { ...input, workspace_id: caller.workspaceId }, deps.webAppUrl),
  },
  {
    name: "request_connect_link",
    title: "Get a link to connect an account",
    description: "Returns a link the person opens to connect a social account in Post Social. Accounts can only be connected by the person, never by an AI.",
    method: "POST",
    path: "/v1/accounts/connect-link",
    input: { properties: { platform: { type: "string", enum: PLATFORMS, description: "The platform to connect." }, profile_id: { ...id("profile"), description: "The profile the new account goes into (from list_profiles). Optional." } }, required: ["platform"] },
    readOnly: true,
    run: async (deps, caller, input) => {
      if (!PLATFORMS.includes(input.platform as never)) throw new ApiError(400, `Choose a platform: ${PLATFORMS.join(", ")}.`);
      const url = new URL("/beta/accounts", deps.webAppUrl);
      url.searchParams.set("connect", String(input.platform));
      if (input.profile_id !== undefined && input.profile_id !== "") {
        const [profile] = await deps.sql<{ id: string }>(`SELECT id FROM public.profiles WHERE id = $1 AND workspace_id = $2`, [requireUuid(input.profile_id, "Profile"), caller.workspaceId]);
        if (!profile) throw new ApiError(404, "That profile was not found.");
        url.searchParams.set("profile", profile.id);
      }
      return { url: url.toString(), message: `Open this link to connect ${DISPLAY_NAMES[input.platform as keyof typeof DISPLAY_NAMES]}. You will sign in to Post Social first.` };
    },
  },
  {
    name: "list_profiles",
    title: "List profiles",
    description: "Lists the profiles accounts are grouped under (a business, organisation or client), with how many connected accounts each has. Filter list_social_accounts by profile_id to see a profile's accounts.",
    method: "GET",
    path: "/v1/profiles",
    input: { properties: {} },
    readOnly: true,
    run: (deps, caller) => listProfiles(deps.sql, caller, { workspace_id: caller.workspaceId }),
  },
  {
    name: "create_profile",
    title: "Create a profile",
    description: "Creates a profile to group accounts under, such as a business, organisation or client.",
    method: "POST",
    path: "/v1/profiles",
    input: {
      properties: {
        name: { type: "string", maxLength: 60, description: "The profile's name, unique in the workspace." },
        description: { type: "string", maxLength: 280, description: "A short note on what the profile is for." },
        color: { type: "string", pattern: "^#[0-9A-Fa-f]{6}$", description: "A colour like #9B6CFF." },
        timezone: { type: "string", description: "An IANA time zone, e.g. America/New_York." },
      },
      required: ["name"],
    },
    creates: true,
    run: (deps, caller, input) => createProfile(deps.sql, caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "update_profile",
    title: "Edit a profile",
    description: "Changes a profile's name, description, colour or time zone. Leave out what stays the same.",
    method: "PATCH",
    path: "/v1/profiles/{profile_id}",
    input: {
      properties: {
        profile_id: id("profile"),
        name: { type: "string", maxLength: 60, description: "A new name, unique in the workspace." },
        description: { type: "string", maxLength: 280, description: "A new note on what the profile is for." },
        color: { type: "string", pattern: "^#[0-9A-Fa-f]{6}$", description: "A colour like #9B6CFF." },
        timezone: { type: "string", description: "An IANA time zone, e.g. America/New_York." },
      },
      required: ["profile_id"],
    },
    destructive: true,
    run: (deps, caller, input) => updateProfile(deps.sql, caller, input),
  },
  {
    name: "delete_profile",
    title: "Delete a profile",
    description: "Deletes a profile. Its accounts stay connected and move to no profile.",
    method: "DELETE",
    path: "/v1/profiles/{profile_id}",
    input: { properties: { profile_id: id("profile") }, required: ["profile_id"] },
    destructive: true,
    run: (deps, caller, input) => deleteProfile(deps.sql, caller, input),
  },
  {
    name: "move_account_to_profile",
    title: "Move an account to a profile",
    description: "Puts a connected account in a profile, or in no profile when profile_id is none.",
    method: "POST",
    path: "/v1/accounts/{account_id}/profile",
    input: { properties: { account_id: id("connected account"), profile_id: { type: "string", description: "The profile id (from list_profiles), or none for no profile." } }, required: ["account_id", "profile_id"] },
    destructive: true,
    run: (deps, caller, input) => moveAccount(deps.sql, caller, input),
  },
  {
    name: "set_tiktok_delivery",
    title: "Choose how AI posts reach a TikTok account",
    description: "Sets how this TikTok account receives AI posts: direct (the default) posts straight away; inbox sends each post to the creator's TikTok inbox to finish and post in TikTok. Posts that leave delivery_mode out follow this; an account set to inbox refuses direct posts. Change it only when the person asks.",
    method: "POST",
    path: "/v1/accounts/{account_id}/tiktok-delivery",
    input: { properties: { account_id: id("connected TikTok account"), delivery: { type: "string", enum: ["direct", "inbox"], description: "direct: posts go straight to TikTok. inbox: each post goes to the creator's TikTok inbox to finish there." } }, required: ["account_id", "delivery"] },
    destructive: true,
    run: (deps, caller, input) => setTiktokDelivery(deps.sql, caller, input),
  },
  {
    name: "disconnect_account",
    title: "Disconnect an account",
    description:
      "Disconnects a social account from Post Social: its access is revoked at the platform where the platform allows it, and posts scheduled to it are cancelled for that account. Only when the person asks. Connecting it again needs the person (request_connect_link).",
    method: "DELETE",
    path: "/v1/accounts/{account_id}",
    input: { properties: { account_id: id("connected account") }, required: ["account_id"] },
    destructive: true,
    sensitive: true,
    run: async (deps, caller, input) => {
      if (caller.mode === "test") throw new ApiError(403, "Test keys cannot disconnect accounts. Use a live key.");
      if (!deps.setting) throw new ApiError(503, "Accounts can't be disconnected here. Use the Accounts page.");
      const accountId = requireUuid(input.account_id, "Account");
      // Only an account in the workspace this key or connection belongs to.
      const [account] = await deps.sql<{ id: string }>(`SELECT id FROM public.connected_accounts WHERE id = $1 AND workspace_id = $2`, [accountId, caller.workspaceId]);
      if (!account) throw new ApiError(404, "That account was not found.");
      const billing = { sql: deps.sql, stripe: deps.stripe ?? null, webAppUrl: deps.webAppUrl };
      return disconnectAccount(
        { sql: deps.sql, setting: deps.setting, allowedReturnOrigins: [], afterAccountsChanged: (workspaceId) => syncAccountQuantity(billing, workspaceId) },
        caller,
        { account_id: accountId },
      );
    },
  },
  {
    name: "list_media",
    title: "List media",
    description: "Lists uploaded and imported media, newest first. Only media with status ready can be posted.",
    method: "GET",
    path: "/v1/media",
    input: { properties: { media_type: { type: "string", enum: ["image", "video"], description: "Only images, or only videos." }, include_hidden: { type: "boolean", default: false, description: "true also lists media removed from the library." }, ...paging } },
    readOnly: true,
    run: (deps, caller, input) => listMedia(deps.sql, caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "get_media",
    title: "Get one media item",
    description: "Gets a media item's details and status. Ready items include a temporary view link (valid 1 hour).",
    method: "GET",
    path: "/v1/media/{media_id}",
    input: { properties: { media_id: id("media") }, required: ["media_id"] },
    readOnly: true,
    run: async (deps, caller, input) => {
      const asset = await mediaActions.get(mediaDeps(deps), caller, input);
      if (asset.status !== "ready") return asset;
      const [row] = await deps.sql<{ storage_key: string }>(`SELECT storage_key FROM public.media_assets WHERE id = $1`, [asset.id]);
      return { ...asset, view_url: await deps.r2.presignGet(row.storage_key, 3600) };
    },
  },
  {
    name: "import_media",
    creates: true,
    title: "Import media from a link",
    description: "Copies an image or video from a public https link into Post Social. It is checked in the background; poll get_media until status is ready (or failed, with a reason). Files can be up to 1 GB on the Free plan and 20 GB with a card on file (only YouTube takes files over 1 GB). A file over 1 GB needs a website that can send it in parts, as most do; if it can't, upload the file with start_media_upload, the CLI or the web app.",
    method: "POST",
    path: "/v1/media/import",
    input: { properties: { url: { type: "string", format: "uri", description: "A public https link to the file." }, name: { type: "string", maxLength: 200, description: "A name for the file in the library. Left out, taken from the link." } }, required: ["url"] },
    openWorld: true,
    run: (deps, caller, input) => mediaActions.import(mediaDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "request_upload_link",
    title: "Get a link for the person to upload a file",
    description: "For a file on the person's computer when this app can't send files itself (a chat app: a file dropped into the chat does not reach Post Social). Returns a link the person opens to drop the file into their Post Social library. Files can be up to 20 GB with a card on file and 1 GB on the Free plan (only YouTube takes files over 1 GB). When they say it is uploaded, find it with list_media (newest first) and wait until its status is ready before attaching it.",
    method: "POST",
    path: "/v1/media/upload-link",
    input: { properties: {} },
    readOnly: true,
    run: async (deps) => {
      const url = new URL("/beta/media", deps.webAppUrl);
      url.searchParams.set("upload", "1");
      return { url: url.toString(), message: "Open this link and drop the file in. You will sign in to Post Social first. Keep the page open until the file shows as ready, then come back and say it's uploaded." };
    },
  },
  {
    name: "start_media_upload",
    creates: true,
    title: "Start uploading a file",
    description: "For tools that can send files (CLI, scripts). Returns upload links: PUT each part's bytes to its url, keep each response's ETag, then call finish_media_upload. Links last 1 hour; for a longer upload, renew_media_upload gives fresh ones. Files can be up to 1 GB on the Free plan and 20 GB with a card on file (only YouTube takes files over 1 GB). single_part: true returns one link for the whole file, up to 1 GB (for tools that send a file in one request, like Apple Shortcuts).",
    method: "POST",
    path: "/v1/media/uploads",
    input: {
      properties: {
        file_name: { type: "string", maxLength: 200, description: "The file's name with its extension, e.g. clip.mp4." },
        mime_type: { type: "string", description: "image/jpeg, image/png, image/webp, video/mp4 or video/quicktime. Left out, taken from the file name." },
        size_bytes: { type: "integer", minimum: 1, description: "Required, except with single_part: then the stored size is checked when the upload finishes." },
        single_part: { type: "boolean", description: "One upload link for the whole file instead of parts." },
      },
      required: ["file_name"],
    },
    run: (deps, caller, input) => mediaActions.create_upload(mediaDeps(deps), caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "renew_media_upload",
    title: "Get fresh links for an unfinished upload",
    description: "For an upload started with start_media_upload that is taking longer than its links last (1 hour), or that a tool has to pick up again. Returns new links for the parts not stored yet, and the parts already stored with their ETags, to pass to finish_media_upload with the rest. An upload left unfinished for a day is removed.",
    method: "POST",
    path: "/v1/media/{media_id}/renew",
    input: { properties: { media_id: id("media") }, required: ["media_id"] },
    run: (deps, caller, input) => mediaActions.renew_upload(mediaDeps(deps), caller, input),
  },
  {
    name: "finish_media_upload",
    title: "Finish an upload",
    description: "Completes an upload started with start_media_upload. The file is then checked in the background; poll get_media until status is ready. parts can be left out when the tool can't read ETags; Post Social then reads them from storage.",
    method: "POST",
    path: "/v1/media/{media_id}/complete",
    input: {
      properties: {
        media_id: id("media"),
        parts: {
          type: "array",
          description: "Each part's number and the ETag its upload returned. Leave out when the tool can't read ETags.",
          items: {
            type: "object",
            required: ["part_number", "etag"],
            properties: { part_number: { type: "integer", description: "The part's number, from start_media_upload." }, etag: { type: "string", description: "The ETag header from that part's upload." } },
          },
        },
      },
      required: ["media_id"],
    },
    run: (deps, caller, input) => mediaActions.complete_upload(mediaDeps(deps), caller, input),
  },
  {
    name: "delete_media",
    title: "Remove media from the library",
    description: "Removes a media item from the library. Files used by a post are kept until that post no longer needs them; unused files are deleted automatically later.",
    method: "DELETE",
    path: "/v1/media/{media_id}",
    input: { properties: { media_id: id("media") }, required: ["media_id"] },
    destructive: true,
    run: (deps, caller, input) => mediaActions.set_hidden(mediaDeps(deps), caller, { media_id: input.media_id, hidden: true }),
  },
  {
    name: "validate_post",
    title: "Check a post before sending",
    description: "Checks a proposed post against every chosen platform's rules (caption length, media shape and length, post types) without saving anything. Returns plain-language problems per account. Each account is named by its profile name (account), its platform and its handle (account_handle, without the @; null for LinkedIn, Facebook Pages and YouTube, which share no handle with Post Social), so two accounts with the same name can be told apart.",
    method: "POST",
    path: "/v1/posts/validate",
    input: { properties: { caption: postBody.caption, media_ids: postBody.media_ids, destinations }, required: ["destinations"] },
    readOnly: true,
    run: (deps, caller, input) => postActions.validate({ sql: deps.sql }, caller, { ...input, post_id: undefined, workspace_id: caller.workspaceId }),
  },
  {
    name: "create_post",
    creates: true,
    title: "Create a post",
    description:
      'Creates a post for one or more accounts. It is sent only when you say when: scheduled_at publishes at that time, publish: "now" publishes right away. Without either (or with draft: true) it is only saved as a draft and nothing is posted; tell the person, and call publish_post when they want it sent. To schedule a series, call it once per post with each time. Unknown fields are refused. The result\'s next_step says what happens. If the post has problems it is saved as a draft and the problems are returned.',
    method: "POST",
    path: "/v1/posts",
    input: { properties: createPostInput, required: ["destinations"] },
    strict: true,
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: async (deps, caller, input) => {
      rejectUnknownFields({ name: "create_post", input: { properties: createPostInput } }, input);
      if (input.publish !== undefined && input.publish !== "now") throw new ApiError(400, 'publish can only be "now". To publish later, use scheduled_at instead.');
      const draft = input.draft === true;
      const now = input.publish === "now";
      const hasTime = input.scheduled_at !== undefined && input.scheduled_at !== null && input.scheduled_at !== "";
      if (now && hasTime) throw new ApiError(400, 'Choose one: publish: "now" to send right away, or scheduled_at to send later.');
      if (now && draft) throw new ApiError(400, 'Choose one: publish: "now" to send right away, or draft: true to only save it.');
      const send = !draft && (now || hasTime);
      if (send && caller.mode === "test") throw new ApiError(403, "Test keys cannot publish or schedule. Pass draft: true, or use a live key.");
      const { publish: _publish, draft: _draft, ...fields } = input;
      const created = await postActions.create({ sql: deps.sql }, caller, { ...fields, workspace_id: caller.workspaceId });
      if (draft) return withNextStep(created);
      if (!send) {
        const problems = created.check.ok ? "" : ` It also has problems to fix first with update_post: ${created.check.problems.join(" ")}`;
        return {
          ...created,
          next_step: `Saved as a draft because no time was given. Nothing was posted. Tell the person; to send it, call publish_post (now, or with scheduled_at). Next time, pass scheduled_at, or publish: "now" when the person wants it out right away.${problems}`,
        };
      }
      if (!created.check.ok) {
        return { ...created, next_step: `Saved as a draft because of these problems: ${created.check.problems.join(" ")} Fix them with update_post, then call publish_post.` };
      }
      return afterSubmit(deps, caller, await postActions.submit({ sql: deps.sql }, caller, { post_id: created.id }));
    },
  },
  {
    name: "list_posts",
    title: "List posts",
    description: `Lists posts, newest first. Each post has published_at (when it first went out on any account; null until then), its destinations (one per account: status, live_url, published_at, error) and ${MEDIA_FIELDS} Each account is named by its profile name (account), its platform and its handle (account_handle, without the @; null for LinkedIn, Facebook Pages and YouTube, which share no handle with Post Social), so two accounts with the same name can be told apart.`,
    method: "GET",
    path: "/v1/posts",
    input: {
      properties: {
        status: { type: "string", enum: ["draft", "awaiting_approval", "approved", "scheduled", "processing", "published", "partially_published", "failed", "cancelled"], description: "Only posts with this status." },
        platform: { type: "string", enum: PLATFORMS, description: "Only posts going to this platform." },
        ...paging,
      },
    },
    readOnly: true,
    run: (deps, caller, input) => listPosts(deps.sql, deps.r2, caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "get_post",
    title: "Get a post",
    description: `Gets one post with its caption, published_at (when it first went out on any account; null until then), each account's status, live_url, published_at and errors, its approval state, media_ids and ${MEDIA_FIELDS} Each account is named by its profile name (account), its platform and its handle (account_handle, without the @; null for LinkedIn, Facebook Pages and YouTube, which share no handle with Post Social), so two accounts with the same name can be told apart. If the post is publishing right now, waits up to about 25 seconds for the accounts still sending, so the live links are usually all there.`,
    method: "GET",
    path: "/v1/posts/{post_id}",
    input: { properties: { post_id: id("post") }, required: ["post_id"] },
    readOnly: true,
    run: async (deps, caller, input) => {
      const post = await settled(deps, caller, () => postActions.get({ sql: deps.sql }, caller, input), postInFlight);
      // postActions.get has checked the caller belongs to the post's workspace.
      const media = await mediaForPosts(deps.sql, deps.r2, post.workspace_id, [post.id]);
      return withNextStep({ ...post, media: media.get(post.id) ?? [] });
    },
  },
  {
    name: "update_post",
    title: "Edit a post",
    description:
      "Edits a draft, a post waiting for approval, or a scheduled post: its caption, time, media or accounts. Only the fields you pass change; media_ids and destinations each replace the whole list (to swap an image, upload the new one and pass its id in media_ids). To change a scheduled post, edit it here instead of creating a new post, which would publish twice. Editing an approved or scheduled post may send it back for approval.",
    method: "PATCH",
    path: "/v1/posts/{post_id}",
    input: { properties: { post_id: id("post"), ...postBody }, required: ["post_id"] },
    destructive: true,
    sensitive: true,
    run: async (deps, caller, input) => withNextStep(await postActions.update({ sql: deps.sql }, caller, input)),
  },
  {
    name: "publish_post",
    title: "Send a draft",
    description: "Publishes a draft now, or schedules it with scheduled_at.",
    method: "POST",
    path: "/v1/posts/{post_id}/publish",
    input: { properties: { post_id: id("post"), scheduled_at: { ...schedule, description: `${schedule.description} Leave out to publish now.` } }, required: ["post_id"] },
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: async (deps, caller, input) => afterSubmit(deps, caller, await postActions.submit({ sql: deps.sql }, caller, input)),
  },
  {
    name: "reschedule_post",
    title: "Move a scheduled post",
    description: "Changes the time of a scheduled post that has not started sending.",
    method: "POST",
    path: "/v1/posts/{post_id}/reschedule",
    input: { properties: { post_id: id("post"), scheduled_at: { ...schedule, description: "The new time, ISO 8601 with a timezone." } }, required: ["post_id", "scheduled_at"] },
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: async (deps, caller, input) => withNextStep(await postActions.reschedule({ sql: deps.sql }, caller, input)),
  },
  {
    name: "cancel_post",
    title: "Cancel a post",
    description: "Cancels a draft, a post waiting for approval, or a scheduled post before it starts sending. Posts already sent cannot be cancelled.",
    method: "POST",
    path: "/v1/posts/{post_id}/cancel",
    input: { properties: { post_id: id("post") }, required: ["post_id"] },
    destructive: true,
    run: (deps, caller, input) => postActions.cancel({ sql: deps.sql }, caller, input),
  },
  {
    name: "retry_post",
    title: "Retry a failed post",
    description:
      "Sends a failed post again, to one failed account (account_id) or every failed account. Accounts that published are left alone. When an account's may_be_live is true, the earlier attempt may have reached the platform, so the retry looks there first and only posts again if the post is missing; start_over: true skips that check (use it only after checking the platform yourself, or it may post twice). Counts toward the monthly post limit.",
    method: "POST",
    path: "/v1/posts/{post_id}/retry",
    input: {
      properties: {
        post_id: id("post"),
        account_id: { ...id("connected account"), description: "The failed account to retry. Leave out to retry every failed account." },
        start_over: { type: "boolean", default: false, description: "Post again without checking the platform first." },
      },
      required: ["post_id"],
    },
    destructive: true,
    openWorld: true,
    sensitive: true,
    run: async (deps, caller, input) => withNextStep(await postActions.retry({ sql: deps.sql }, caller, input)),
  },
  {
    name: "mark_post_published",
    title: "Mark a failed post as published",
    description: "Records that a post shown as failed on an account is live on the platform anyway. Nothing is sent. Pass live_url if you have the post's link.",
    method: "POST",
    path: "/v1/posts/{post_id}/mark-published",
    input: {
      properties: {
        post_id: id("post"),
        account_id: id("connected account the post is live on"),
        live_url: { type: "string", format: "uri", maxLength: 2000, description: "The post's https:// link on the platform." },
      },
      required: ["post_id", "account_id"],
    },
    destructive: true,
    run: async (deps, caller, input) => withNextStep(await postActions.mark_published({ sql: deps.sql }, caller, input)),
  },
  {
    name: "delete_post",
    title: "Delete a draft",
    description: "Permanently deletes a draft or a cancelled post. Sent posts are kept for the record.",
    method: "DELETE",
    path: "/v1/posts/{post_id}",
    input: { properties: { post_id: id("post") }, required: ["post_id"] },
    destructive: true,
    run: (deps, caller, input) => postActions.delete({ sql: deps.sql }, caller, input),
  },
  {
    name: "get_usage",
    title: "Usage and plan limits",
    description:
      "Shows usage for a period: posts published (by account and by who made them), posts created by AI, failed publishes, API calls per connection, a day-by-day series, and how close the workspace is to each plan limit.",
    method: "GET",
    path: "/v1/usage",
    input: { properties: { period: { type: "string", enum: [...PERIODS], default: "this_month", description: "Which period, in UTC." } } },
    readOnly: true,
    run: (deps, caller, input) => usageReport(deps.sql, caller, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "get_billing",
    title: "Billing, X spending and automated DMs",
    description:
      `Shows the workspace's plan, whether it has a working card, connected accounts and this month's estimated bill, X spending this month against its monthly limit, the next invoice, the card on file and past invoices. Also automated DMs (automations): the people comment-to-DM automations messaged this month (a person counts once a month), what that costs, the monthly limit and whether automations are paused for new people; charging false means automated DMs aren't charged for yet.${automationNote() ? ` ${automationNote()}` : ""} Cards are added and changed on the Billing page in Post Social.`,
    method: "GET",
    path: "/v1/billing",
    input: { properties: {} },
    readOnly: true,
    run: (deps, caller) => billingStatus({ sql: deps.sql, stripe: deps.stripe ?? null, webAppUrl: deps.webAppUrl, automationChargesFrom: chargesFromSetting(deps.setting) }, caller, { workspace_id: caller.workspaceId }),
  },
  {
    name: "set_x_monthly_limit",
    title: "Set the monthly X limit",
    description:
      "Sets the most the workspace can spend on X posts in a calendar month, in US dollars ($0 to $10,000; $0 stops X posts). Only owners and admins. Change it only when the person asks.",
    method: "POST",
    path: "/v1/billing/x-limit",
    input: { properties: { monthly_limit: { type: "number", minimum: 0, maximum: 10000, description: "US dollars a month, e.g. 10." } }, required: ["monthly_limit"] },
    strict: true,
    destructive: true,
    sensitive: true,
    run: async (deps, caller, input) => {
      if (caller.mode === "test") throw new ApiError(403, "Test keys cannot change billing settings. Use a live key.");
      if (input.monthly_limit === undefined || input.monthly_limit === null || input.monthly_limit === "") throw new ApiError(400, "Send monthly_limit in US dollars, e.g. 10.");
      const saved = await setXCap({ sql: deps.sql, stripe: null, webAppUrl: deps.webAppUrl }, caller, { workspace_id: caller.workspaceId, monthly_cap: input.monthly_limit });
      return { monthly_limit: saved.monthly_cap };
    },
  },
  {
    name: "set_automation_monthly_limit",
    title: "Set the monthly limit for automated DMs",
    description:
      `Sets the most the workspace can spend in a calendar month on the people its comment-to-DM automations message, in US dollars ($0 to $10,000).${automationNote() ? ` ${automationNote()}` : ""} Once the month reaches the limit, automations stop messaging new people until next month or until the limit is raised; $0 keeps them to the free people. Only owners and admins. Change it only when the person asks.`,
    method: "POST",
    path: "/v1/billing/automation-limit",
    input: { properties: { monthly_limit: { type: "number", minimum: 0, maximum: 10000, description: "US dollars a month, e.g. 10." } }, required: ["monthly_limit"] },
    strict: true,
    destructive: true,
    sensitive: true,
    run: async (deps, caller, input) => {
      if (caller.mode === "test") throw new ApiError(403, "Test keys cannot change billing settings. Use a live key.");
      if (input.monthly_limit === undefined || input.monthly_limit === null || input.monthly_limit === "") throw new ApiError(400, "Send monthly_limit in US dollars, e.g. 10.");
      const saved = await setAutomationCap({ sql: deps.sql, stripe: null, webAppUrl: deps.webAppUrl }, caller, { workspace_id: caller.workspaceId, monthly_cap: input.monthly_limit });
      return { monthly_limit: saved.monthly_cap, people_limit: saved.people_limit };
    },
  },
  {
    name: "list_analytics",
    analytics: true,
    title: "Post stats",
    description:
      "Lists published posts with their stats (views, likes, comments, shares, and saves, reposts or quotes where the platform reports them), plus totals per platform. Includes the same accounts' posts made outside Post Social (outside: true, no post_id), where the platform shares them. Sort by any stat to find what performed best. A YouTube video posted through Post Social also carries more: watch_minutes, avg_view_seconds, avg_view_percent and subscribers_gained over its life (YouTube counts these two to three days late). For each account's followers, reach, audience and best times, use get_analytics_overview.",
    method: "GET",
    path: "/v1/analytics",
    input: {
      properties: {
        platform: { type: "string", enum: PLATFORMS, description: "Only this platform's posts." },
        period: { type: "string", enum: [...ANALYTICS_PERIODS], default: "last_30_days", description: "Posts published in this period." },
        sort: { type: "string", enum: ["published_at", "views", "likes", "comments", "shares", "saves", "reposts", "quotes"], default: "published_at", description: "The stat to sort by, highest first. published_at: newest first." },
        include_outside: { type: "boolean", default: true, description: "false: only posts made through Post Social." },
        ...paging,
      },
    },
    readOnly: true,
    run: (deps, caller, input) => listAnalytics(deps.sql, caller, deps.analyticsPlatforms, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "get_analytics_overview",
    analytics: true,
    title: "Account stats overview",
    description:
      "The Analytics page's overview for a period: totals (posts, views, likes, comments, shares, saves, engagement rate, followers and follower change), a week-by-week series, and each account's followers, growth, engagement, and the platform's own account numbers (insights: views, reach per day, profile views, interactions; for a YouTube channel also watch_minutes, subscribers_gained and subscribers_lost) and audience (age, gender, country, city; for a YouTube channel its viewers, and traffic: where views came from) where the platform shares them. Also the best hours to post (hour_of_week_utc: 0 is Monday 00:00 UTC), which formats and posting cadence do best, and how engagement builds up after posting. Counts posts made outside Post Social too. For the posts themselves, use list_analytics.",
    method: "GET",
    path: "/v1/analytics/overview",
    input: {
      properties: {
        platform: { type: "string", enum: PLATFORMS, description: "Only this platform's accounts." },
        period: { type: "string", enum: Object.keys(DASHBOARD_PERIODS), default: "last_30_days", description: "The period the numbers cover." },
      },
    },
    readOnly: true,
    run: async (deps, caller, input) => {
      const { posts: _posts, ...overview } = await analyticsDashboard(deps.sql, caller, deps.analyticsPlatforms, { ...input, workspace_id: caller.workspaceId });
      return overview;
    },
  },
  {
    name: "get_post_analytics",
    analytics: true,
    title: "One post's stats over time",
    description: "Shows one post's stats on each platform it went to, with a day-by-day history.",
    method: "GET",
    path: "/v1/posts/{post_id}/analytics",
    input: { properties: { post_id: id("post") }, required: ["post_id"] },
    readOnly: true,
    run: (deps, caller, input) => postAnalytics(deps.sql, caller, deps.analyticsPlatforms, input),
  },
  {
    name: "refresh_analytics",
    analytics: true,
    title: "Refresh stats now",
    description: "Fetches fresh stats from the platforms for one post (or all posts from the last 90 days) instead of waiting for the next automatic update. At most every 30 minutes per post and 3 times a day per workspace. X posts aren't refreshed by hand: their stats update on their own (when posted, a day later, then weekly for 30 days).",
    method: "POST",
    path: "/v1/analytics/refresh",
    input: { properties: { post_id: id("post") } },
    run: (deps, caller, input) => refreshAnalytics(deps.sql, caller, deps.analyticsPlatforms, { ...input, workspace_id: caller.workspaceId }),
  },
  {
    name: "list_post_results",
    title: "Publishing results",
    description: "Shows each account's outcome: published (with the live link), failed (with the platform's reason in plain language), or still in progress. One post's results (waiting up to about 25 seconds for accounts still sending), or the most recent overall. Each account is named by its profile name (account), its platform and its handle (account_handle, without the @; null for LinkedIn, Facebook Pages and YouTube, which share no handle with Post Social), so two accounts with the same name can be told apart.",
    method: "GET",
    path: "/v1/results",
    input: { properties: { post_id: id("post"), ...paging } },
    readOnly: true,
    run: (deps, caller, input) => {
      const postId = input.post_id === undefined || input.post_id === "" ? undefined : requireUuid(input.post_id, "Post");
      const read = () => listResults(deps.sql, caller, { ...input, workspace_id: caller.workspaceId, post_id: postId });
      // Waits only for one post's results; the recent-overall list answers right away.
      return postId ? settled(deps, caller, read, (r) => r.results.some((d) => sending(String(d.status)))) : read();
    },
  },
  ...automationOperations,
  ...youtubeOperations,
];

// The operations offered in an environment: stats tools only where stats are switched on,
// automation tools only where automations are, and YouTube's channel tools only where its
// channel permission is asked for.
export function availableOperations(deps: Pick<ApiDeps, "analyticsPlatforms"> & { inbox?: InboxSwitch; youtubeFull?: boolean }) {
  const inboxHere = Boolean(deps.inbox && (deps.inbox.all || deps.inbox.workspaces.length));
  return operations.filter((op) => (!op.analytics || deps.analyticsPlatforms.length > 0) && (!op.inbox || inboxHere) && (!op.youtube || deps.youtubeFull === true));
}
