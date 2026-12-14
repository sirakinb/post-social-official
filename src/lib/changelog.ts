// What changed in Post Social, newest first. Shown at /changelog.
// To add a release, put a new entry at the top: plain words a customer would
// understand, the time it shipped (with its UTC offset), and one kind.

export type ChangelogKind = "New" | "Improved" | "Fixed";

export type ChangelogEntry = {
  /** When it shipped, ISO 8601 with offset, e.g. "2026-10-13T13:06:00-04:00". */
  at: string;
  kind: ChangelogKind;
  title: string;
  body: string;
};

export const CHANGELOG: ChangelogEntry[] = [
  {
    at: "2026-12-13T20:45:00-05:00",
    kind: "Fixed",
    title: "Facebook Reels: watch time on the first day, and no more \"0 reached\"",
    body: "A Facebook Reel you posted through Post Social showed its plays within the hour but no watch time until about a day later. It now shows as soon as Facebook has it. Also, Facebook stopped reporting reach for Reels this year and answers 0 instead, so Analytics showed \"0 reached\" next to Reels with hundreds of plays. Analytics now leaves reach off where Facebook has no number, rather than showing a 0.",
  },
  {
    at: "2026-12-13T15:36:00-05:00",
    kind: "Fixed",
    title: "Facebook Reels were counted twice in Analytics",
    body: "A Facebook Reel or video you posted through Post Social showed up twice in Analytics, once as your post and once as one of the Page's own, so its views and likes were added to your Facebook totals twice. Each one now appears once, and the extra copies are gone.",
  },
  {
    at: "2026-12-13T15:35:00-05:00",
    kind: "New",
    title: "Automations can start from a DM, a story reply or a story mention",
    body: "An automation no longer needs a comment to start. Pick what sets it off: someone sends you a DM with your keyword (the \"DM me LINK\" call to action), replies to your story, or mentions you in their own story. They get your DM in the same chat, with your link buttons, and the follow check and email question work the same way. DM keywords work on Instagram and Facebook Pages; story replies and mentions on Instagram. Your AI agent can set these up too.",
  },
  {
    at: "2026-12-13T12:05:00-05:00",
    kind: "New",
    title: "Watch time for Facebook Reels and videos",
    body: "Analytics now shows how long people watched each Facebook Reel and video: the total time watched and the average view. It covers every video on your Page, whether you posted it through Post Social, on Facebook or with another tool. Your AI agent gets the same numbers.",
  },
  {
    at: "2026-12-13T10:51:00-05:00",
    kind: "New",
    title: "Watch time for Instagram Reels and every YouTube video",
    body: "Analytics now shows how long people watched each Instagram Reel: the total time watched and the average view. It covers every Reel on your account, whether you posted it through Post Social, in the Instagram app or with another tool. YouTube videos you posted outside Post Social now show their watch time too. Instagram can take up to two days to report a new Reel's numbers. Your AI agent gets the same numbers.",
  },
  {
    at: "2026-12-13T10:50:00-05:00",
    kind: "New",
    title: "Label posts as AI-generated on Instagram, Threads and Facebook Reels",
    body: "The composer has a new box, Label as AI-generated content, for Instagram and Threads posts and for Facebook Reels. Tick it and the platform shows its AI info label on the post, the same as the box TikTok and YouTube already had. It stays off unless you turn it on. Your AI agent can set it too.",
  },
  {
    at: "2026-12-12T22:20:00-05:00",
    kind: "New",
    title: "Download your collected emails as a file",
    body: "Contacts has a new button, Download emails (CSV). It saves a file of every contact with an email, which opens in Excel or Google Sheets and uploads to list tools that take files, Substack included. Each automation's page has the same button for just the emails it collected. Your AI agent can get the same list.",
  },
  {
    at: "2026-12-12T22:19:00-05:00",
    kind: "New",
    title: "Connect Mailchimp to your automations",
    body: "The Integrations page has a Connect Mailchimp button. Sign in at Mailchimp, approve Post Social, and you're back in a few seconds with nothing to copy or paste. Every email an automation collects then joins your Mailchimp audience, and you can pick which audience if you have several. An automation can also add tags to each person, which is how you start a Mailchimp automation, for example the one that emails the gift. An audience that asks people to confirm by email keeps doing that.",
  },
  {
    at: "2026-12-12T22:18:00-05:00",
    kind: "New",
    title: "Integrations: send collected emails to beehiiv",
    body: "Settings has a new Integrations page. Connect beehiiv and every email an automation collects becomes a subscriber of your publication, and can start one of your beehiiv automations, for example the one that emails the gift. In an automation, turn on “Ask for their email” and choose where each email goes. Each lead shows whether it arrived, and one that couldn't be delivered is tried again. Your AI agent can choose where an automation's emails go and read the results; connecting beehiiv stays on the page, so your key never passes through a chat.",
  },
  {
    at: "2026-12-12T22:17:00-05:00",
    kind: "New",
    title: "Automations can check follows and collect emails",
    body: "A comment-to-DM automation can now do more than send one message. Turn on “Only people who follow you” (Instagram) and the first DM carries a button: when they tap it, Post Social checks they follow you, and asks them to if they don't yet. Turn on “Ask for their email” and their reply is saved in Contacts before the links go out. Each automation's page shows how many people tapped, followed, gave an email and got the links. Your AI agent can set all of this up too: “when someone comments GUIDE, make sure they follow me, get their email, then send the link.”",
  },
  {
    at: "2026-12-12T21:04:00-05:00",
    kind: "New",
    title: "Let YouTube release your video at a set time",
    body: "A YouTube post has a new visibility, Scheduled. The video goes up as private and YouTube makes it public at the time you pick. By then it has finished processing, so viewers get full quality from the first minute, and you can add an end screen and cards in YouTube Studio beforehand. You can also declare altered or AI-made content and paid promotion when you post. Your AI agent can do the same.",
  },
  {
    at: "2026-12-12T21:03:00-05:00",
    kind: "New",
    title: "Hand your AI agent a file from your computer",
    body: "A chat app like Claude or ChatGPT can't pass a file you drop into the chat on to Post Social. Now your AI agent can give you a link instead: open it, drop the photo or video into your library, and tell your agent it's uploaded. You can also drag files straight onto the Media page.",
  },
  {
    at: "2026-12-12T21:02:00-05:00",
    kind: "New",
    title: "Long YouTube videos, up to 20 GB",
    body: "A video can now be up to 20 GB once a card is on file, up from 1 GB, so full-length YouTube videos fit. Large uploads carry on where they left off if your connection drops, however long they take. The Free plan stays at 1 GB a file, and the other platforms still take files up to 1 GB.",
  },
  {
    at: "2026-12-12T21:01:00-05:00",
    kind: "New",
    title: "Your whole YouTube channel in Analytics",
    body: "Analytics now covers your whole YouTube channel, not only the videos you posted through Post Social: every video from the last 90 days with its views, likes, comments and shares, your subscriber count, watch time, new subscribers, who watches (age, gender and country) and where views come from. Videos posted through Post Social also show how long people watched. Your channel now appears under its real name. If your YouTube numbers don't show, reconnect YouTube from Accounts.",
  },
  {
    at: "2026-12-12T21:00:00-05:00",
    kind: "New",
    title: "Regular YouTube videos",
    body: "YouTube posts are no longer Shorts only. A wide video, or one longer than 3 minutes, now posts as a regular YouTube video, and you can choose Short or Video yourself. You can also add tags, pick a category, mark a video as made for kids and choose whether subscribers are told. Your AI agent can do the same.",
  },
  {
    at: "2026-12-06T19:00:00-05:00",
    kind: "Fixed",
    title: "Connecting an AI agent before you've opened Post Social",
    body: "If Claude, ChatGPT or another AI agent sent you to Post Social to sign in and you had never opened the app, the screen said there was nothing to connect and left you with no next step. Your workspace is now created right there, so you see the Allow screen on the first try and go straight back to your agent.",
  },
  {
    at: "2026-12-06T12:00:00-05:00",
    kind: "Improved",
    title: "Clearer steps for connecting Grok",
    body: "The Grok steps in the docs and on the Connect your AI page now cover all three ways in: grok.com/connectors for your own account, the extra step a team admin does once on Grok Business and Enterprise, and Grok Build in the terminal.",
  },
  {
    at: "2026-12-06T03:15:00-05:00",
    kind: "Improved",
    title: "The docs list the Inbox and automation tools",
    body: "The tools page in the docs now lists every tool your AI agent has, including the ones for comments, DMs, contacts and comment-to-DM automations, which were missing from it. Each one shows whether it reads, writes or sends something other people will see. The same list is in llms.txt, with a short section on how replies and automations work.",
  },
  {
    at: "2026-12-06T02:30:00-05:00",
    kind: "New",
    title: "Connect an AI agent as read only",
    body: "When Claude, ChatGPT or another AI agent sends you to Post Social to sign in, you can now choose Read only instead of Read and post. A read-only agent can see your accounts, posts, media, stats, comments and DMs, and cannot change anything. The sign-in screen also lists more exactly what an agent can and cannot do. In the docs, every tool is now marked read, write or sensitive write, so you can see which ones send something other people will see.",
  },
  {
    at: "2026-12-05T17:45:00-05:00",
    kind: "New",
    title: "The Post Social blog",
    body: "Post Social now has a blog at postsocial.xyz/blog, for product news and guides on publishing with AI agents. The first post is about our listing in the official MCP Registry: what the listing holds, how to check it is really us, and how to connect Claude, ChatGPT or any AI agent. There is an RSS feed, and every post can be read as Markdown by your agent.",
  },
  {
    at: "2026-12-05T17:30:00-05:00",
    kind: "Improved",
    title: "The pricing page adds up automated DMs",
    body: "The calculator on the pricing page has a second slider for the people your comment-to-DM automations message each month, so the total shows your accounts and your automated DMs together. The home page now explains comment-to-DM too: someone comments your keyword, they get your DM with link buttons, and you can set it up in the app or ask Claude or ChatGPT to do it.",
  },
  {
    at: "2026-12-04T22:45:00-05:00",
    kind: "New",
    title: "Automated DMs: 100 people a month free, then pay per person",
    body: "Comment-to-DM automations are now billed by the people they message. A person counts once a month, however many DMs they get, and only when a DM was actually sent. The first 100 people each month are free, with no card needed. After that it's 2¢ a person up to 1,000 people, then half a cent. The Billing page shows this month's people and cost, and lets you set a monthly limit ($10 to start): at the limit, automations stop messaging new people until next month or until you raise it. Your AI agent can read the numbers and change the limit too.",
  },
  {
    at: "2026-12-04T06:00:00-05:00",
    kind: "Improved",
    title: "Connecting Bluesky is more forgiving",
    body: "When you connect Bluesky you can now type just your name, such as sam, and Post Social reads it as sam.bsky.social. If Bluesky has no account with that handle, or you typed your email by mistake, the message now says so plainly and tells you what to do. You can still leave the box empty and sign in on Bluesky's own page.",
  },
  {
    at: "2026-12-01T18:00:00-05:00",
    kind: "Improved",
    title: "See a full day without leaving the calendar",
    body: "When a day has more posts than fit, clicking +2 more now opens the rest right there in the calendar, and Show less folds the day back. Click any of them to edit, move or cancel it. The post card also sits clear of the chat bubble, so Close is always in reach, and Escape closes it.",
  },
  {
    at: "2026-11-29T18:00:00-05:00",
    kind: "Improved",
    title: "Your AI agent checks before it sends",
    body: "Post Social now tells AI apps such as ChatGPT and Claude which actions send something for good (publishing a post, sending a DM, replying to a comment) or change or remove something (editing, rescheduling, cancelling, deleting). Apps that support it ask you to confirm before doing those. Looking at your posts, accounts and stats needs no confirmation.",
  },
  {
    at: "2026-11-28T13:22:00-05:00",
    kind: "New",
    title: "Continue with Google",
    body: "You can now sign in to Post Social, or start an account, with Google. Choose Continue with Google on the sign-in or sign-up page. We ask Google for your name and email only. If you already have an account with that email, Google signs you in to the same one, and your password keeps working.",
  },
  {
    at: "2026-11-28T11:30:00-05:00",
    kind: "New",
    title: "Official YouTube stats",
    body: "Views, likes and comments on your YouTube videos now come straight from YouTube. Channels connected before today need to sign in once more: Accounts lists them under Turn on the Inbox and official stats, each with a Reconnect button. Until then they keep their public numbers, and posting keeps working either way.",
  },
  {
    at: "2026-11-26T20:00:00-05:00",
    kind: "Improved",
    title: "Post Social moved to new servers",
    body: "Post Social now runs on new servers, with its own sign-in. If you have a Bluesky account connected, you may need to reconnect it from Accounts. Your posts, schedule and other connected accounts carried over as they were.",
  },
  {
    at: "2026-11-23T19:00:00-05:00",
    kind: "Improved",
    title: "Automations work on any post",
    body: "When you set up a comment-to-DM automation, you can now pick any post on your Instagram, Facebook or Threads account, including ones you made outside Post Social, with a picture of each and older posts a click away. The automation pages are cleaner too: numbered steps, and a preview of what your follower sees, from their comment to your DM to your public reply. Your AI agent gets the same full list of posts.",
  },
  {
    at: "2026-11-21T22:30:00-05:00",
    kind: "Improved",
    title: "Your AI agent can do more",
    body: "Your AI agent can now read your whole-account stats (reach, views, audience, best times to post, and posts you made outside Post Social), see your plan, bill and X spending, set your monthly X limit, and disconnect an account when you ask. When you set up a comment-to-DM automation, the post list now includes posts you made outside Post Social too.",
  },
  {
    at: "2026-11-21T20:30:00-05:00",
    kind: "Improved",
    title: "Turn on the new features with one reconnect",
    body: "Instagram, Facebook, Threads and TikTok accounts connected before today need to sign in once more to get the Inbox and official stats. Accounts lists the ones that need it under Turn on the Inbox and official stats, each with a Reconnect button. Posting keeps working either way.",
  },
  {
    at: "2026-11-21T19:30:00-05:00",
    kind: "New",
    title: "Stats for your whole account",
    body: "Analytics now includes posts you made outside Post Social on Instagram, Facebook, Threads, TikTok and Bluesky, marked Posted outside Post Social. Overview shows each account's reach, views and engagement for the period, and Growth shows who your audience is, where the platform shares it. Every TikTok video now has its views, likes, comments and shares straight from TikTok.",
  },
  {
    at: "2026-11-21T17:10:00-05:00",
    kind: "New",
    title: "Official Instagram, Facebook and Threads stats",
    body: "Your Instagram, Facebook and Threads numbers now come straight from each platform, including reach, saves and shares that public pages don't show. Accounts that haven't reconnected yet keep their public numbers until they do.",
  },
  {
    at: "2026-11-21T14:00:00-05:00",
    kind: "New",
    title: "Inbox and comment-to-DM",
    body: "The new Inbox brings your Instagram, Facebook and Threads comments and Instagram and Facebook messages into one place, and you or your AI agent can reply from there. Comment-to-DM sends a direct message with your link when someone comments a keyword you choose, like GUIDE, on your post.",
  },
  {
    at: "2026-11-21T14:00:00-05:00",
    kind: "Fixed",
    title: "Choosing your Facebook Page",
    body: "If you manage more than one Facebook Page, connecting Facebook now asks which Page to add instead of picking one for you.",
  },
  {
    at: "2026-11-15T10:00:00-05:00",
    kind: "Improved",
    title: "Add a card any time, and clearer billing and posting",
    body: "You can add a card on the Billing page whenever you like; adding one costs nothing by itself. It's what lets you post to X (each X post is added to your monthly bill) and connect a 3rd account. Create now tells you an X post needs a card before you send it, connecting a 3rd account tells you the price before you sign in to the platform, and Billing shows when a cancelled plan ends and when a payment needs a new card. Empty pages now say what to do next, and Refresh now explains how X stats update.",
  },
  {
    at: "2026-11-14T14:30:00-05:00",
    kind: "New",
    title: "Official X stats, and new X post prices",
    body: "Your X posts' views, likes, replies, reposts, quotes and bookmarks, and on paid plans your X follower count, now come straight from X. To cover them, X posts without a link are now 5 cents (up from 2), posts with a link stay 25 cents, and posting to X needs a card. Your monthly X limit still applies.",
  },
  {
    at: "2026-10-26T12:00:00-04:00",
    kind: "Improved",
    title: "Easier to connect Grok and Muse",
    body: "Grok can now sign in to Post Social from grok.com/connectors. Muse has a one-click Create a key for Muse button and a clearer setup message. Logs and Drafts now show Muse, Grok, Hermes and OpenClaw by name, and our connection address shows a short explainer if you open it in a browser.",
  },
  {
    at: "2026-10-20T20:30:00-04:00",
    kind: "New",
    title: "Billing",
    body: "Your first 2 accounts are free. After that it's usage based: you pay per connected account, from $5 down to $1 the more you connect. The new Billing page (under Settings) shows your next charge, your rate, your card and your receipts. X posts cost a few cents each, with a monthly limit you set.",
  },
  {
    at: "2026-10-20T20:30:00-04:00",
    kind: "New",
    title: "Anyone can sign up",
    body: "Post Social is open to everyone. Start for free with your email, no invite needed.",
  },
  {
    at: "2026-10-20T02:00:00-04:00",
    kind: "Fixed",
    title: "Scheduled posts show as published",
    body: "Scheduled posts went out on time but kept saying Scheduled afterwards, in the app and through the API. They now change to Published (or Partly published or Failed) once they go out, and earlier scheduled posts have been corrected.",
  },
  {
    at: "2026-10-20T01:00:00-04:00",
    kind: "Fixed",
    title: "TikTok links and stats",
    body: "New TikTok posts could get the wrong link, so View post didn't open them and Analytics thought they'd been deleted. Links are now right and their stats show. The one post this hit has been fixed. On Analytics, the accounts column that shows followers gained or lost is now called Follower change, and it says when counting started if that was under 30 days ago.",
  },
  {
    at: "2026-10-20T00:00:00-04:00",
    kind: "Improved",
    title: "Post from your phone",
    body: "Post Social now works better on a phone. iPhone videos (MOV) are turned into MP4 automatically, so they can go to Facebook Reels, LinkedIn and Bluesky too, and portrait phone videos count as portrait. Photos of any shape and format can go to Instagram: they're fitted to Instagram's 4:5 shape with a soft blurred backdrop. Uploads keep your screen awake and pause instead of starting over if your phone locks or the connection drops. The menu folds away on small screens, and you can add Post Social to your home screen. On Android you can share videos and photos straight into it; on iPhone, a Shortcut does the same.",
  },
  {
    at: "2026-10-17T03:30:00-04:00",
    kind: "Fixed",
    title: "TikTok post stats in Analytics",
    body: "TikTok often makes a post public a little after it's published, and TikTok drafts go public only when you post them from the app. Analytics now keeps checking until TikTok makes the post public, then shows its stats. Earlier TikTok posts that were missing stats are being checked again. Private posts have no public stats.",
  },
  {
    at: "2026-10-17T03:00:00-04:00",
    kind: "Fixed",
    title: "YouTube subscribers and engagement rate in Analytics",
    body: "Analytics now finds your YouTube channel from your published videos, so your subscriber count, growth and engagement rate fill in, and your channel's @handle shows on Accounts and Analytics. No need to reconnect.",
  },
  {
    at: "2026-10-16T15:00:00-04:00",
    kind: "New",
    title: "Analytics",
    body: "A new Analytics page shows how your posts and accounts are doing: engagement and views by week, each account's followers and growth, every post's likes, comments, shares and more (only the numbers each platform reports), the days and times your posts do best, which formats work, and how often to post. Numbers update on their own, and you can refresh them by hand up to 3 times a day.",
  },
  {
    at: "2026-10-15T09:00:00-04:00",
    kind: "Fixed",
    title: "AI apps no longer post right away when no time is given",
    body: 'A post made through the API or an AI app without a time is now saved as a draft instead of going out straight away, and the app is told it is a draft. To post right away, an app now has to ask for it with publish: "now"; scheduled times work as before. Unknown or misspelled fields (like scheduledAt) are now refused with an error instead of being ignored. If a tool or script of yours relied on "no time means post now", add publish: "now". Posting from the Post Social app works as before.',
  },
  {
    at: "2026-10-15T09:00:00-04:00",
    kind: "Improved",
    title: "Posts from the API show when they went out",
    body: "When an AI app or developer tool looks up your posts, each post now shows the time it was published, its live link on each account, and its pictures and videos, all in one place.",
  },
  {
    at: "2026-10-15T01:10:00-04:00",
    kind: "Improved",
    title: "Tell accounts with the same name apart",
    body: "When two of your accounts share a name, like an Instagram and a LinkedIn that both say \"Emmanuel Jones\", Accounts now shows each one's @handle and platform under its name. AI apps and the API also get the platform and @handle for every account a post goes to, so they can say exactly where it went.",
  },
  {
    at: "2026-10-13T23:55:00-04:00",
    kind: "New",
    title: "Light mode",
    body: "The app now has a light mode. Use the sun and moon switch at the top right of any page to change between light and dark; your choice is remembered.",
  },
  {
    at: "2026-10-13T13:06:00-04:00",
    kind: "Improved",
    title: "Every AI-made post names its app",
    body: "Logs now show which AI app made each post, including posts from apps you connected before we started recording app names.",
  },
  {
    at: "2026-10-13T11:07:00-04:00",
    kind: "New",
    title: "AI apps can post straight to TikTok",
    body: "Posts your AI apps make for TikTok now go live directly by default. Each TikTok account has an \"AI posts\" setting in Accounts if you would rather have them land in your TikTok inbox first.",
  },
  {
    at: "2026-10-13T07:17:00-04:00",
    kind: "New",
    title: "TikTok Direct Post",
    body: "TikTok approved Post Social for direct posting, so TikTok posts now publish to your profile instead of waiting in your TikTok drafts.",
  },
  {
    at: "2026-10-13T00:51:00-04:00",
    kind: "New",
    title: "Drafts page",
    body: "A new Drafts page in the sidebar lists every draft, including ones saved by your AI apps. Open one to keep editing in Create, or delete it.",
  },
  {
    at: "2026-10-11T16:42:00-04:00",
    kind: "New",
    title: "Closed beta",
    body: "Invited testers now get a welcome email with everything they need to sign in. Questions go to support@postsocial.xyz.",
  },
  {
    at: "2026-10-10T20:34:00-04:00",
    kind: "Improved",
    title: "Clearer Logs and error messages",
    body: "Logs show which AI app made a post, with its logo, and the filters sit in one tidy toolbar. Errors you can't fix yourself now point you to support. The API & MCP page has setup steps for Codex, Cursor, Grok and more.",
  },
  {
    at: "2026-10-10T12:18:00-04:00",
    kind: "New",
    title: "X (Twitter)",
    body: "Connect your X account and post text, images and videos. Post Social now publishes to eight platforms.",
  },
  {
    at: "2026-10-10T10:06:00-04:00",
    kind: "New",
    title: "Bluesky",
    body: "Connect Bluesky with its official sign-in and post text, images and videos.",
  },
  {
    at: "2026-10-10T06:07:00-04:00",
    kind: "New",
    title: "LinkedIn",
    body: "Connect your LinkedIn profile and post text, images and videos.",
  },
  {
    at: "2026-10-07T09:50:00-04:00",
    kind: "New",
    title: "Video covers",
    body: "Choose a cover for each video, from your media library or a frame of the video, with the right option for each platform.",
  },
  {
    at: "2026-10-06T16:35:00-04:00",
    kind: "Fixed",
    title: "Large TikTok videos upload reliably",
    body: "Big video files are now split the way TikTok expects, so they no longer fail partway through.",
  },
  {
    at: "2026-10-06T01:44:00-04:00",
    kind: "New",
    title: "TikTok photo posts",
    body: "Post photo carousels of 1 to 35 images to TikTok, with plain-language explanations when TikTok limits a post.",
  },
  {
    at: "2026-10-05T14:18:00-04:00",
    kind: "Improved",
    title: "Reliability and privacy",
    body: "Uploads and publishing recover on their own after interruptions, and error reports no longer include personal details.",
  },
  {
    at: "2026-10-05T10:02:00-04:00",
    kind: "New",
    title: "New website and waitlist",
    body: "postsocial.xyz launched with a look at the app and a waitlist for early access.",
  },
  {
    at: "2026-10-05T02:30:00-04:00",
    kind: "New",
    title: "The Post Social web app",
    body: "Home, Create, Calendar, Media library, Activity and Accounts, all in one place to plan and publish your posts.",
  },
  {
    at: "2026-10-04T22:42:00-04:00",
    kind: "New",
    title: "Command line tool, Claude Code plugin and docs",
    body: "Schedule posts from your terminal or from Claude Code, with full docs for the API and MCP server.",
  },
  {
    at: "2026-10-04T20:51:00-04:00",
    kind: "New",
    title: "API and MCP server for AI apps",
    body: "Let ChatGPT, Claude and other AI apps draft and schedule posts for you. They sign in with your approval and never see your social passwords.",
  },
  {
    at: "2026-10-04T18:17:00-04:00",
    kind: "New",
    title: "Scheduling and publishing",
    body: "Connect TikTok, Instagram, Facebook Pages, Threads and YouTube, and schedule posts to all of them at once.",
  },
];
