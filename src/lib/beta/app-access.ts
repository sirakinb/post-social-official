// What a connected AI app can and can't do, for the approval screen and the Connect your AI
// page, so both always say the same thing.
const FULL = {
  can: [
    "See your connected accounts, media, posts and stats",
    "Upload media and write drafts",
    "Publish and schedule posts when you ask it to",
    "Edit, cancel or delete posts, media and profiles",
    "Disconnect a social account",
    "Read and reply to comments and DMs, and set up comment-to-DM automations",
    "Change your monthly limits for X posts and automated DMs",
  ],
  cannot: ["Connect a social account (only you can, by signing in on the platform)", "Approve posts that are waiting for you", "Create API keys, add a card or invite people"],
};

const READ_ONLY = {
  can: ["See your connected accounts, media, posts and stats", "Read comments, DMs and automations", "See your plan, usage and billing totals"],
  cannot: ["Publish, schedule, edit or delete anything", "Reply to comments or send DMs", "Change accounts, limits or settings"],
};

export const appAccess = (readOnly: boolean) => (readOnly ? READ_ONLY : FULL);
