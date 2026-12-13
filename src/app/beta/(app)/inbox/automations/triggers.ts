import type { Trigger } from "../../../../../../backend/lib/inbox/match";

// The words for each way an automation can start (backend/lib/inbox/match.ts): on the form,
// in its preview, and on the list and activity pages.
export const TRIGGER_UI: Record<
  Trigger,
  {
    option: string; // "Starts when someone …"
    title: string; // the form's first section
    on: string; // the list's "On" column (a comment automation shows its post there)
    any: string; // no keywords
    keywordsHint: string;
    exact: string; // the "exact" match option
    ignore: string; // the excluded-words field
    again: string; // the repeat choice
    matched: string; // the first number on the automation's page
    column: string; // the activity table's column for what they wrote
    waiting: string; // the activity table when it is empty
    previewTitle: string;
    previewWho: string;
  }
> = {
  comment: {
    option: "comments on a post",
    title: "When someone comments",
    on: "",
    any: "Any comment",
    keywordsHint: "Separate with commas. Leave empty to answer every comment.",
    exact: "Exact comment",
    ignore: "Ignore comments with",
    again: "If someone comments again",
    matched: "Comments matched",
    column: "Comment",
    waiting: "Comments that match show up here within seconds.",
    previewTitle: "They comment",
    previewWho: "Someone on your post",
  },
  dm: {
    option: "sends you a DM with a keyword",
    title: "When someone sends you a DM",
    on: "DMs",
    any: "Any DM",
    keywordsHint: "Separate with commas. A DM with one of these starts it.",
    exact: "Exact message",
    ignore: "Ignore DMs with",
    again: "If they send it again",
    matched: "DMs matched",
    column: "Their DM",
    waiting: "DMs that match show up here within seconds.",
    previewTitle: "They DM you",
    previewWho: "Someone in your DMs",
  },
  story_reply: {
    option: "replies to your story",
    title: "When someone replies to your story",
    on: "Story replies",
    any: "Any story reply",
    keywordsHint: "Separate with commas. Leave empty to answer every story reply.",
    exact: "Exact reply",
    ignore: "Ignore replies with",
    again: "If they reply to a story again",
    matched: "Story replies matched",
    column: "Their reply",
    waiting: "Story replies that match show up here within seconds.",
    previewTitle: "They reply to your story",
    previewWho: "Someone watching your story",
  },
  story_mention: {
    option: "mentions you in their story",
    title: "When someone mentions you in their story",
    on: "Story mentions",
    any: "Every mention",
    keywordsHint: "",
    exact: "",
    ignore: "",
    again: "If they mention you again",
    matched: "Story mentions",
    column: "Mention",
    waiting: "Story mentions show up here within seconds.",
    previewTitle: "They mention you in their story",
    previewWho: "Someone’s own story",
  },
};

// Rows saved before triggers existed, or read while the website is ahead of the API, are comments.
export const triggerOf = (automation: { trigger?: Trigger | null }): Trigger => automation.trigger ?? "comment";
