import type { BlogPost } from "@/lib/blog";

export const december20Updates: BlogPost = {
  slug: "december-20-2026-product-updates",
  title: "This week in Post Social: X imports and six free profile tools",
  description: "See posts you wrote directly on X, compare results with the previous period and try six free tools for bios and LinkedIn headlines.",
  category: "Product updates",
  publishedAt: "2026-12-20T04:25:00-05:00",
  answer:
    "If you scheduled four posts through Post Social and wrote a fifth directly on X, your report used to stop at four. This week we closed that gap for workspaces with a card on file. We also added period comparisons, six free writing tools and our first skill for AI agents.",
  sections: [
    {
      id: "x-imports",
      heading: "Which posts from X now appear in Analytics?",
      blocks: [
        { p: "The first time we read your X account, we bring in the last 90 days of original posts. After that, we pick up new posts and refresh their numbers after 1, 7 and 30 days. You’ll see views, likes, replies, reposts, quotes and bookmarks. Your replies and reposts of other people’s posts stay out of the report." },
        { p: "Imports require a card on file and cost nothing extra. For X accounts without a card on file and for LinkedIn profiles, Analytics now labels the count so you know it covers only posts published through Post Social." },
        // Screenshot: Show a post written directly on X beside a scheduled post in Analytics.
      ],
    },
    {
      id: "periods",
      heading: "How did the last 30 days compare with the previous 30?",
      blocks: [
        { p: "Pick 7, 15, 30 or 90 days in Analytics. Each headline number shows how it changed from the same number of days immediately before. If you connected an account too recently to compare, we name it and leave it out of the comparison. Your AI agent gets the same breakdown." },
        { p: "Hover over a bar or a point on the follower line for exact numbers. On shorter reports, you’ll also see a note when newer posts are still collecting views and likes." },
        // Screenshot: Select 30 days and show the comparison under each total, with one chart tooltip open.
      ],
    },
    {
      id: "engagement",
      heading: "What happens to engagement rates as your audience grows?",
      blocks: [
        { p: "Say a post got 50 engagements when you had 1,000 followers. Its engagement rate was 5%. If your audience doubles next month, that post still shows 5%." },
        { p: "Across accounts, we now add up engagements and divide by the combined follower counts at the time of each post. That keeps one popular post on a tiny account from skewing the whole report." },
        // Screenshot: Show the engagement rate and its explanation above a report covering two accounts.
      ],
    },
    {
      id: "posting-times",
      heading: "When is a good time to post?",
      blocks: [
        { p: "One hit on Tuesday at 9 a.m. used to light up the whole square. Now a time slot stays pale until you’ve posted in that slot at least three times. Posts also stay in the same local time slot when the clocks change." },
        { p: "The “How often to post” table uses complete weeks and needs at least two weeks at a given pace before it can recommend that pace." },
        // Screenshot: Highlight a pale slot with one post beside a stronger slot with several posts.
      ],
    },
    {
      id: "account-updates",
      heading: "When did your accounts last update?",
      blocks: [
        { p: "The Accounts table now flags accounts that need reconnecting and shows when we last checked your follower count. We also retry missing days from the past week for Instagram, Facebook and Threads, refresh older posts weekly and remove confirmed deletions from your totals." },
        // Screenshot: Show the last update and reconnect notice beside an account handle.
      ],
    },
    {
      id: "profile-tools",
      heading: "How can you write a bio that fits each platform?",
      blocks: [
        { p: "Answer four questions and choose from several bios for Instagram, TikTok, X, Threads or Bluesky, or write a headline for LinkedIn. Each suggestion fits the platform’s limit and comes with a character count and a copy button." },
        { p: "No sign-up required. What you type stays in your browser." },
        // Screenshot: Show two LinkedIn headline suggestions with character counts and copy buttons.
        { p: "[Try the six free tools](/tools)" },
      ],
    },
    {
      id: "micro-drama",
      heading: "How do you make a 90-second drama with your AI agent?",
      blocks: [
        { p: "Our first skill gives Claude Code or Codex a production plan for a short vertical series. Paste in the prompt and your agent walks you through the story, cast, voices and cliffhanger for each episode. It asks before spending money or publishing." },
        { p: "The prompt is free. Making the episodes requires paid video and voice tools." },
        // Screenshot: Show the skill’s copy button alongside the first episode outline in an agent conversation.
        { p: "[Get the micro drama skill](/skills/ai-micro-drama)" },
      ],
    },
    {
      id: "rakazo",
      heading: "What can a Rakazo bot do with Post Social?",
      blocks: [
        { p: "Your Rakazo bot can schedule posts, publish them and report on the results. The setup guide now starts with an index of supported apps so you can jump straight to yours." },
        // Screenshot: Show the Rakazo setup instructions and the app index in Connect an AI.
        { p: "[Connect Rakazo](/docs/connect#rakazo)" },
      ],
    },
    {
      id: "automations",
      heading: "How can a comment trigger a direct message?",
      blocks: [
        { p: "Want to send a guide to everyone who comments “guide” on a post? The new Automations guide walks you through choosing a trigger, checking whether someone follows you and asking for an email address. It also covers sending collected addresses to beehiiv or Mailchimp and downloading them as a file." },
        // Screenshot: Show a comment keyword, the reply it triggers and the optional email question.
        { p: "[Read the Automations guide](/docs/automations)" },
      ],
    },
    {
      id: "test-keys",
      heading: "What can a test API key do in the Inbox?",
      blocks: [
        { p: "Test API keys can still read the Inbox. They now block replies, direct messages, hiding or deleting comments, and changes to automations. Live keys and connected AI apps work as before." },
        // Code placeholder: Show a successful Inbox read and the refusal returned when the same test key tries to send a DM.
        { p: "[Read the API safety guide](/docs/safety)" },
      ],
    },
    {
      id: "referrals",
      heading: "What if a referral adds a card later?",
      blocks: [
        { p: "If someone signs up through your affiliate link on their phone and adds a card on their laptop weeks later, you still get credit. We now save the referral with the workspace at sign-up, so it survives a change of device or a cleared cookie." },
        // Screenshot: Show a sample referral in the affiliate dashboard after the customer adds a card.
      ],
    },
  ],
  faq: [
    { q: "Can I compare a full quarter of results?", a: "Choose 90 days in Analytics to compare the most recent 90 days with the 90 days before them. These are rolling dates, so they may differ from a calendar quarter." },
    { q: "Do I need a Post Social account to try the new tools?", a: "You can use all six profile tools and copy the micro drama prompt without signing up. You’ll need a connected account to publish through Post Social." },
    { q: "Where can I find the full list of fixes?", a: "The [changelog](/changelog) lists individual updates by date, including this week’s fixes for missing account activity and local times in the Inbox and post editor." },
  ],
};
