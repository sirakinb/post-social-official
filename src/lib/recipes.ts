// The recipes at /docs/guides: plain-English requests a person copies into ChatGPT or Claude,
// which then does the work with Post Social's tools. The page only copies text; it never posts.
//
// One list feeds the page, its search and filters, the Markdown version and the tests. The
// words in [brackets] are the blanks a reader fills in, and `example` holds one made-up value
// for each (shown as a hint and in "See example", never copied). Which tools each recipe leans
// on is kept apart in recipe-checks.ts, for the tests only.

export const RECIPE_LEVELS = ["Beginner", "Intermediate", "Advanced"] as const;
export type RecipeLevel = (typeof RECIPE_LEVELS)[number];

export type Recipe = {
  slug: string; // the anchor: /docs/guides#slug. Never change one that is live.
  title: string;
  level: RecipeLevel;
  goal: string;
  platforms: string[];
  /** What sending the prompt does, shown before copying: "Read only", "Publishes now", ... */
  action: string;
  needs: string;
  prompt: string;
  expect: string;
  example: Record<string, string>;
};

export const ALL_PLATFORMS = "All platforms";

export const RECIPES: Recipe[] = [
  {
    slug: "caption-options",
    title: "Write three captions for one photo",
    level: "Beginner",
    goal: "Create",
    platforms: ["Instagram", "Facebook"],
    action: "Preview only",
    needs: "Describe the photo and who you want to reach. No account needed.",
    prompt: "Write three short captions for a photo of [what’s in the photo]. I’m writing for [readers]. Try a question, a tip and a behind-the-scenes detail. Stick to what I’ve told you. Show me the captions here. Don’t save or post them.",
    expect: "You’ll get three options in the chat. You choose which one to use.",
    example: {
      "what’s in the photo": "our baker brushing butter on warm rolls",
      "readers": "neighbors looking for breakfast",
    },
  },
  {
    slug: "calendar",
    title: "What’s going out this week?",
    level: "Beginner",
    goal: "Schedule",
    platforms: ["All platforms"],
    action: "Read only",
    needs: "The city whose local time you want to use.",
    prompt: "What’s scheduled in Post Social for the next seven days in [city] time? Show me empty days and posts set for the same time.",
    expect: "You’ll see a week of posts in your local time. Nothing changes.",
    example: {
      "city": "Philadelphia",
    },
  },
  {
    slug: "unanswered",
    title: "Find comments I missed",
    level: "Beginner",
    goal: "Inbox",
    platforms: ["Instagram", "Facebook", "Threads"],
    action: "Read only",
    needs: "An account where Post Social can read comments.",
    prompt: "Show me up to ten comments I haven’t answered on [account] in Post Social. Put questions first. Summarize each one and link to the post if you can. Don’t reply or message anyone.",
    expect: "You’ll see which comments need a reply.",
    example: {
      "account": "Instagram @maplestreetcoffee",
    },
  },
  {
    slug: "top-posts",
    title: "Which posts got the most views?",
    level: "Beginner",
    goal: "Analyze",
    platforms: ["All platforms"],
    action: "Read only",
    needs: "An account with posts from the past month.",
    prompt: "In Post Social, show me the three most viewed posts on [account] from the last 30 days. Include links, dates and views. Tell me if any numbers are missing. What should I try next?",
    expect: "You’ll get a short list of popular posts and one idea for your next post.",
    example: {
      "account": "YouTube @maplestreetcoffee",
    },
  },
  {
    slug: "first-draft",
    title: "Save a LinkedIn post for later",
    level: "Beginner",
    goal: "Create",
    platforms: ["LinkedIn"],
    action: "Saves a draft",
    needs: "Your LinkedIn account name, a topic and who you want to reach.",
    prompt: "Write a short LinkedIn post about [topic] for [readers]. Save it as a draft for [account] in Post Social. Show me the draft. Don’t publish it.",
    expect: "You can read and edit the post before anyone else sees it.",
    example: {
      "topic": "how we choose our coffee beans",
      "readers": "local coffee lovers",
      "account": "Maple Street Coffee",
    },
  },
  {
    slug: "connected-accounts",
    title: "Which accounts have I connected?",
    level: "Beginner",
    goal: "Get started",
    platforms: ["All platforms"],
    action: "Read only",
    needs: "Connect Post Social to your AI assistant, such as ChatGPT or Claude.",
    prompt: "List my Post Social accounts.",
    expect: "You’ll see which social accounts you can use. If the list is empty, connect your first social account in Post Social.",
    example: {},
  },
  {
    slug: "upload-video",
    title: "Upload a video from my phone",
    level: "Beginner",
    goal: "Media",
    platforms: ["All platforms"],
    action: "Upload link",
    needs: "A video saved on your phone.",
    prompt: "Give me a link to upload a video to Post Social. Once I tell you I’ve uploaded it, check that it’s ready to use. Don’t post it.",
    expect: "Open the link on your phone, choose your video, then tell your assistant “I uploaded it.” It will check the file.",
    example: {},
  },
  {
    slug: "find-media",
    title: "Find a video I uploaded",
    level: "Beginner",
    goal: "Media",
    platforms: ["All platforms"],
    action: "Read only",
    needs: "A video you’ve already added to Post Social.",
    prompt: "Show my five newest videos in Post Social. Tell me each file’s name, how long it is and whether it’s ready to post.",
    expect: "You can use the file name to tell your assistant which video you want.",
    example: {},
  },
  {
    slug: "check-post",
    title: "Check my Instagram Reel before I post it",
    level: "Beginner",
    goal: "Media",
    platforms: ["Instagram"],
    action: "Read only",
    needs: "A video in Post Social, your Instagram username and a caption.",
    prompt: "Check in Post Social whether I can post [video file name] as a Reel on [Instagram account] with the caption “[caption]”. Tell me what I need to fix. Don’t post anything.",
    expect: "You’ll see any problems the check finds with your video or caption. Instagram still makes the final decision.",
    example: {
      "video file name": "bread.mp4",
      "Instagram account": "@maplestreetbakery",
      "caption": "Fresh rolls are out of the oven.",
    },
  },
  {
    slug: "publish-text",
    title: "Post a short update now",
    level: "Beginner",
    goal: "Publish",
    platforms: ["Threads", "Bluesky"],
    action: "Publishes now",
    needs: "Your finished message and the name of one connected Threads or Bluesky account. Sending this request can make the post public immediately.",
    prompt: "Use Post Social to publish “[message]” now on [platform and account] only. Check first and stop if it’s already there. Give me the link or tell me what’s happening.",
    expect: "You’ll see a link if it’s live. Otherwise you’ll see whether it needs approval, is still being posted or failed.",
    example: {
      "message": "The patio is open until 8 tonight.",
      "platform and account": "Threads @maplestreetcoffee",
    },
  },
  {
    slug: "schedule-photo",
    title: "Schedule a photo for tomorrow",
    level: "Beginner",
    goal: "Schedule",
    platforms: ["Instagram", "Facebook"],
    action: "Schedules",
    needs: "A photo in Post Social, your account name, a caption and a time. Include your city so the hour is clear.",
    prompt: "Use Post Social to schedule [photo file name] for tomorrow at [time and city] on [Instagram account or Facebook Page] with the caption “[caption]”. Tell me the account, date and time you scheduled.",
    expect: "You’ll see when the photo will go out or what you still need to approve.",
    example: {
      "photo file name": "patio.jpg",
      "time and city": "9 AM in Philadelphia",
      "Instagram account or Facebook Page": "Instagram @maplestreetcoffee",
      "caption": "Breakfast outside today?",
    },
  },
  {
    slug: "did-it-post",
    title: "Did my last post go live?",
    level: "Beginner",
    goal: "Troubleshoot",
    platforms: ["All platforms"],
    action: "Read only",
    needs: "The name of your social account.",
    prompt: "Did my latest post on [account] go live? Check Post Social. Give me the link or tell me what’s still happening. Don’t try posting again.",
    expect: "You’ll see whether it’s live or needs another step. For example, TikTok may have sent the video to your inbox for you to finish posting.",
    example: {
      "account": "Instagram @maplestreetcoffee",
    },
  },
  {
    slug: "one-video-three-platforms",
    title: "Prepare one video for TikTok, YouTube Shorts and Threads",
    level: "Intermediate",
    goal: "Publish",
    platforms: ["TikTok", "YouTube", "Threads"],
    action: "Saves drafts",
    needs: "A vertical video in Post Social and the name of the Post Social profile that groups your three accounts.",
    prompt: "Use [video file name] about [topic] in my Post Social profile [profile name]. Write a TikTok caption, a YouTube Shorts title and description, and a Threads post with a question. Remove any request to comment on Instagram. Ask me who can see the videos if you’re unsure. Check each post, save all three drafts and show me. Don’t publish.",
    expect: "You’ll see three versions of the same video ready to review. You can still change who sees each post.",
    example: {
      "video file name": "espresso.mp4",
      "topic": "making espresso at home",
      "profile name": "Maple Street Coffee",
    },
  },
  {
    slug: "trial-reel",
    title: "Test a Reel with people who don’t follow me",
    level: "Intermediate",
    goal: "Publish",
    platforms: ["Instagram"],
    action: "Publishes now",
    needs: "An Instagram professional account with Trial Reels, plus a video and cover image in Post Social. A Trial Reel goes to people who don’t follow you first.",
    prompt: "Use Post Social to publish [video file name] now as an Instagram Trial Reel on [Instagram account]. Keep automatic sharing off. Use [cover file name] and the exact caption “[caption]”. Check for a duplicate first. Stop if it already exists. If Instagram refuses the trial, stop and tell me. Never switch to a regular Reel. Show the trial setting, status and link when available.",
    expect: "If it goes live, you decide later in Instagram whether to share the Reel with your followers.",
    example: {
      "video file name": "espresso.mp4",
      "Instagram account": "@maplestreetcoffee",
      "cover file name": "cup.jpg",
      "caption": "Why does my espresso taste sour?",
    },
  },
  {
    slug: "carousel",
    title: "Put several photos in one swipeable post",
    level: "Intermediate",
    goal: "Create",
    platforms: ["Instagram", "Threads"],
    action: "Saves a draft",
    needs: "Two to ten images in Post Social. List their file names in the order you want people to see them.",
    prompt: "In Post Social, make one draft for [Instagram or Threads account] with these images in order — [file names]. Start the caption with “[first line]”. Stop if a file is missing. Check the post and show me the order. Don’t publish.",
    expect: "You’ll see one saved post called a carousel. The first image is the one people see before they swipe.",
    example: {
      "Instagram or Threads account": "Instagram @maplestreetcoffee",
      "file names": "beans.jpg, grinder.jpg, cup.jpg",
      "first line": "Three steps to better coffee.",
    },
  },
  {
    slug: "short-text",
    title: "Rewrite an announcement for X, Bluesky and Threads",
    level: "Intermediate",
    goal: "Create",
    platforms: ["X", "Bluesky", "Threads"],
    action: "Preview only",
    needs: "Your announcement, a link to include and connected accounts on all three platforms.",
    prompt: "Rewrite [announcement] for X, Bluesky and Threads. Keep [link] unchanged. Lead with the news on X, a detail on Bluesky and a question on Threads. Check lengths and any extra cost for posting on X in Post Social. Show me the three options here. Don’t post or schedule anything.",
    expect: "You’ll see three versions in chat, along with any length or cost warnings.",
    example: {
      "announcement": "our Saturday coffee class starts at 10 AM",
      "link": "https://example.com/class",
    },
  },
  {
    slug: "schedule-week",
    title: "Plan five posts for next week",
    level: "Intermediate",
    goal: "Schedule",
    platforms: ["All platforms"],
    action: "Review first",
    needs: "Five finished captions, any matching file names, one account and the week you want.",
    prompt: "Check the Post Social calendar for [account] for the week starting [Monday’s date]. Plan one post each weekday at [time and city] in this order — [five captions and any file names]. Tell me about any conflicts. Show me the calendar and wait for my approval. Then schedule only what I approve and confirm each date.",
    expect: "You’ll review five time slots. After you approve, you’ll see which posts are scheduled and which need attention.",
    example: {
      "account": "Threads @maplestreetcoffee",
      "Monday’s date": "March 1, 2027",
      "time and city": "8 AM in Philadelphia",
      "five captions and any file names": "Meet our roaster / How we grind / What’s in a flat white? / Try oat milk / Friday tasting",
    },
  },
  {
    slug: "move-post",
    title: "Change when a post goes out",
    level: "Intermediate",
    goal: "Schedule",
    platforms: ["All platforms"],
    action: "Review first",
    needs: "The account, the first few words of the post and the new date and time.",
    prompt: "Find my scheduled post on [account] starting “[first few words]” in Post Social. If there’s more than one match, ask me which one. Show me the old time, [new date, time and city] and any conflicts. Wait for my approval. Then move that same post, keep everything else and check the calendar.",
    expect: "You’ll see the same post at its new time. Check which accounts will be affected before you approve.",
    example: {
      "account": "Threads @maplestreetcoffee",
      "first few words": "Meet our roaster",
      "new date, time and city": "March 2, 2027 at noon in Philadelphia",
    },
  },
  {
    slug: "swap-cover",
    title: "Change the cover of a scheduled Reel",
    level: "Intermediate",
    goal: "Media",
    platforms: ["Instagram"],
    action: "Review first",
    needs: "A Reel scheduled for one Instagram account and the new cover image in Post Social.",
    prompt: "Find the scheduled Reel on [Instagram account] starting “[first words of caption]” in Post Social. Ask if there’s more than one match. Show me the video, cover and time. Wait for my approval. Then change only the cover to [new cover file name]. Check that it’s the same Reel with the same time, caption and trial settings.",
    expect: "The picture people see before playing the video changes. The video stays the same.",
    example: {
      "Instagram account": "@maplestreetcoffee",
      "first words of caption": "Why does my espresso",
      "new cover file name": "new-cup.jpg",
    },
  },
  {
    slug: "youtube-video",
    title: "Save a full-length YouTube video as a draft",
    level: "Intermediate",
    goal: "Publish",
    platforms: ["YouTube"],
    action: "Saves a draft",
    needs: "A video, a cover image called a thumbnail, your channel name and a short description of the video.",
    prompt: "Prepare [video file name] as a regular YouTube video on [channel] in Post Social. Use [cover file name] as the thumbnail. Write a title and description based on [what the video covers]. Ask whether it’s made for children and who can watch it. Check the settings and save a draft only. Show me the draft.",
    expect: "You’ll see the video title, cover, description and audience choices before anything goes live.",
    example: {
      "video file name": "coffee-class.mp4",
      "channel": "Maple Street Coffee",
      "cover file name": "class.jpg",
      "what the video covers": "how to brew coffee with a French press",
    },
  },
  {
    slug: "comment-to-dm",
    title: "Send a guide when someone comments GUIDE",
    level: "Intermediate",
    goal: "Automate",
    platforms: ["Instagram", "Facebook"],
    action: "Review first",
    needs: "A link to a published Instagram or Facebook Page post and a guide anyone with the link can open.",
    prompt: "In Post Social, find [link to the post] on [account]. Check whether another automatic reply could answer instead of this one. Show me this plan before turning it on. When someone comments just GUIDE, send them a private message saying “Here’s the guide you asked for” with an “Open guide” button linking to [guide link]. Then reply publicly “Check your DMs”. Wait for my approval. Turn it on only for this post, once per person, and check the settings.",
    expect: "People who comment GUIDE get the link in a direct message (DM). Everyone can see “Check your DMs” under their comment.",
    example: {
      "link to the post": "https://www.instagram.com/reel/EXAMPLE/",
      "account": "Instagram @maplestreetcoffee",
      "guide link": "https://example.com/guide",
    },
  },
  {
    slug: "dm-keyword",
    title: "Send the menu when someone messages MENU",
    level: "Intermediate",
    goal: "Automate",
    platforms: ["Instagram", "Facebook"],
    action: "Review first",
    needs: "An Instagram account or Facebook Page and a link to your menu.",
    prompt: "Show me how Post Social would reply when someone sends [account] a private message saying just MENU. Use “Here’s our current menu” with a button linking to [menu link]. Check for other MENU replies. Wait for my approval. Then turn it on for private messages only, once per person. Check the word and link.",
    expect: "People who message MENU get a private reply. Public comments won’t start it.",
    example: {
      "account": "Instagram @maplestreetcoffee",
      "menu link": "https://example.com/menu",
    },
  },
  {
    slug: "reply-drafts",
    title: "Draft replies to customer questions",
    level: "Intermediate",
    goal: "Inbox",
    platforms: ["Instagram", "Facebook"],
    action: "Preview only",
    needs: "Your Instagram or Facebook Page inbox and details you’re happy to share with customers.",
    prompt: "Read the ten newest conversations for [account] in Post Social. Show me which ones I can still reply to. Draft answers using [facts about my business]. Tell me which questions need my help. Leave out personal details. Don’t send replies or mark anything done.",
    expect: "You’ll get suggested answers to review and a list of questions that still need you. Conversations your assistant opens will show as read in your Post Social inbox.",
    example: {
      "account": "Instagram @maplestreetcoffee",
      "facts about my business": "we’re open 7 AM to 4 PM daily and take walk-ins",
    },
  },
  {
    slug: "saves-shares",
    title: "Which Reels did people save or share?",
    level: "Intermediate",
    goal: "Analyze",
    platforms: ["Instagram"],
    action: "Read only",
    needs: "An Instagram account with recent Reels.",
    prompt: "Use Post Social to compare Reels on [Instagram account] from the last 30 days. Show views, saves and shares. For each 1,000 views, how many saves and how many shares did each Reel get? Show the two rankings separately. Point out small samples or missing numbers. Suggest one topic to revisit.",
    expect: "You can compare a video with 500 views to one with 5,000 and see which people saved or shared more often.",
    example: {
      "Instagram account": "@maplestreetcoffee",
    },
  },
  {
    slug: "trial-reel-to-leads",
    title: "Post a test Reel and send a guide to people who comment",
    level: "Advanced",
    goal: "Automate",
    platforms: ["Instagram"],
    action: "Review first",
    needs: "An Instagram account with Trial Reels, a video, a cover, a caption asking for a specific word, a guide link and a reason to ask for email. Instagram shows the Reel to people who don’t follow you first.",
    prompt: "Use Post Social to prepare an Instagram Trial Reel for [Instagram account]. Keep automatic sharing off. Use [video file name], [cover file name] and this exact caption “[caption]”.\n\n1. Check for duplicate posts, other automatic replies and whether the caption asks people to comment [word]. Show me the Reel and all messages. Wait for my approval.\n2. Publish once. Check that the trial is live before turning on replies for this Reel alone.\n3. When someone comments just [word], send a private “Get the guide” button. Then reply publicly “Check your DMs”. Do this once per person.\n4. When they tap, check that they follow me. Then ask privately for their email and explain it’s for [reason]. After they provide it, save it in Contacts only and send [guide link] in a private message.\n5. Show me the live link and confirm replies are on for this Reel only. If anything fails, stop and tell me what worked. Never apply this to all posts.",
    expect: "You approve the Reel and messages together. Once it’s live, ask a friend to comment the word and check that the guide arrives.",
    example: {
      "Instagram account": "@maplestreetcoffee",
      "video file name": "espresso.mp4",
      "cover file name": "cup.jpg",
      "caption": "Comment GUIDE for my free espresso checklist.",
      "word": "GUIDE",
      "reason": "sending a copy of the checklist if requested",
      "guide link": "https://example.com/espresso",
    },
  },
  {
    slug: "guide-drop-off",
    title: "How many people actually got the guide?",
    level: "Advanced",
    goal: "Analyze",
    platforms: ["Instagram"],
    action: "Read only",
    needs: "The link to a Reel where you check followers and ask for an email before sending the guide.",
    prompt: "In Post Social, check the automatic replies for [Reel link] on [account]. How many comments matched? How many messages went out? How many people tapped or replied, passed the follow check, shared an email, got the guide and clicked the link? Count each person only once for link clicks. Show errors and skips separately. Where did we lose the most people? Only compare steps counted the same way. Suggest one change or tell me if there’s too little information. Show totals only. Don’t change anything.",
    expect: "You’ll see how far people got. Someone can receive the guide without opening the link. Someone who already followed you can pass the follow check.",
    example: {
      "Reel link": "https://www.instagram.com/reel/EXAMPLE/",
      "account": "Instagram @maplestreetcoffee",
    },
  },
  {
    slug: "compare-trials",
    title: "Which of my three video openings worked best?",
    level: "Advanced",
    goal: "Analyze",
    platforms: ["Instagram"],
    action: "Read only",
    needs: "Three Instagram Trial Reels posted through Post Social. Identify each by the opening words of its caption and describe how the video starts.",
    prompt: "In Post Social, find these three Trial Reels on [Instagram account] — [captions and video openings]. Ask if a match is unclear. Check that automatic sharing was off. Show how long each Reel has been live, its length, views, average watch time, saves and shares where available. Compare the same number of days after posting if possible. Otherwise explain the time differences. Which opening looks best for [what I want]? Explain any doubts. Don’t post anything.",
    expect: "You’ll see which opening to try again and whether one video had more time to collect views.",
    example: {
      "Instagram account": "@maplestreetcoffee",
      "captions and video openings": "“Too bitter?” shows a taste test / “One mistake” shows the grinder / “Try this” shows the result",
      "what I want": "more shares",
    },
  },
  {
    slug: "four-winners",
    title: "Schedule my four best videos on three other platforms",
    level: "Advanced",
    goal: "Schedule",
    platforms: ["Instagram", "TikTok", "YouTube", "Threads"],
    action: "Review first",
    needs: "Your Post Social profile, Trial Reels you posted through Post Social, their original videos and accounts for TikTok, YouTube Shorts and Threads. Decide what makes a video a winner for you.",
    prompt: "Use Post Social to find Instagram Trial Reels with automatic sharing off for [profile name] from [dates]. Pick up to four with more than [minimum views] views. Rank them by [views, saves or shares].\n\n1. Use the original videos. Skip any account where that video is already posted or scheduled.\n2. Adapt each caption for TikTok, YouTube Shorts and Threads. Add Shorts titles. Remove offers that only work on Instagram. Ask me about missing audience choices.\n3. Show me a two-day plan starting [date] with two videos a day at [times and city]. Wait for my approval.\n4. Check and schedule only the posts I approve. Confirm each account and time. Leave Instagram alone.",
    expect: "You’ll review up to 12 posts. If a video is already on TikTok, you can still schedule it for YouTube and Threads.",
    example: {
      "profile name": "Maple Street Coffee",
      "dates": "February 1–28, 2027",
      "minimum views": "1,000",
      "views, saves or shares": "shares",
      "date": "March 3, 2027",
      "times and city": "10 AM and 5 PM in Philadelphia",
    },
  },
  {
    slug: "one-launch",
    title: "Write five launch posts from one product description",
    level: "Advanced",
    goal: "Create",
    platforms: ["LinkedIn", "X", "YouTube", "Instagram", "Threads"],
    action: "Saves drafts",
    needs: "A product description, a public link, a video and your Post Social profile name.",
    prompt: "Use [product details] and [link] to draft five posts for [profile name] in Post Social. Write a founder’s story for LinkedIn, short news for X, a question for Threads, a Reel caption and a YouTube Shorts title and description. Use [video file name] for Instagram and YouTube. Keep facts and dates consistent. Ask about missing settings. Check and save drafts only. Tell me about any X charges, missing files or approvals I need.",
    expect: "You’ll get five drafts to review or an explanation for any you couldn’t save. Nothing goes live.",
    example: {
      "product details": "our first decaf blend goes on sale March 8",
      "link": "https://example.com/decaf",
      "profile name": "Maple Street Coffee",
      "video file name": "decaf.mp4",
    },
  },
  {
    slug: "client-check",
    title: "Check a client’s calendar for mistakes",
    level: "Advanced",
    goal: "Schedule",
    platforms: ["All platforms"],
    action: "Read only",
    needs: "The name of the client’s Post Social profile and the dates to review.",
    prompt: "Check drafts and scheduled posts for [client profile] in Post Social from [start date] to [end date] in [city] time. Look for posts going to the wrong account, two posts at the same time, repeated photos or videos and missing approvals. Tell me which posts to check and why. Keep other clients’ content private. Don’t make changes.",
    expect: "You’ll get a checklist of possible mistakes. A repeated photo might be intentional.",
    example: {
      "client profile": "Maple Street Coffee",
      "start date": "March 1, 2027",
      "end date": "March 7, 2027",
      "city": "Philadelphia",
    },
  },
  {
    slug: "partial-publish",
    title: "Fix a post that went live on only some accounts",
    level: "Advanced",
    goal: "Troubleshoot",
    platforms: ["All platforms"],
    action: "Review first",
    needs: "A few words from the post, one of the accounts and the date you tried to publish.",
    prompt: "Find the Post Social post starting “[first few words]” for [account] on [date]. Ask me to choose if there’s more than one match. Show which accounts posted it, which are still waiting and what went wrong. Check if a failed post is already live or ask me to check. Show me the fix. Wait for my approval. Then retry only the accounts that definitely failed, using the original post. Don’t post a second copy. Check the results again.",
    expect: "You’ll see the result for each account. A successful post stays where it is, and a post still going through gets time to finish.",
    example: {
      "first few words": "The patio is open",
      "account": "Threads @maplestreetcoffee",
      "date": "March 1, 2027",
    },
  },
  {
    slug: "story-replies",
    title: "Send a private link when someone replies to my Story",
    level: "Advanced",
    goal: "Automate",
    platforms: ["Instagram"],
    action: "Review first",
    needs: "An Instagram account, a word just for Story replies and a link. The same word can work across several Stories.",
    prompt: "Check the automatic Story replies for [Instagram account] in Post Social. Show me what happens if someone replies with just [word]. I want to send “[message]” privately with a button linking to [link], once per person. Tell me if another automatic reply could answer instead. Wait for my approval. Then turn this on and check it. Leave mentions, comments and other private messages alone.",
    expect: "Anyone who replies to one of your Stories with that word can receive the link. Choose a word you don’t use for other offers.",
    example: {
      "Instagram account": "@maplestreetcoffee",
      "word": "CLASS",
      "message": "Here are this month’s class dates.",
      "link": "https://example.com/classes",
    },
  },
  {
    slug: "threads-reply",
    title: "Reply publicly when someone comments a word on Threads",
    level: "Advanced",
    goal: "Automate",
    platforms: ["Threads"],
    action: "Review first",
    needs: "A link to one Threads post and a reply you’re happy for everyone to read.",
    prompt: "Find [post link] on [Threads account] in Post Social. Show me a public reply saying “[reply and link]” when a comment contains the whole word [word]. Check for other automatic replies that could answer instead. Wait for my approval. Then turn this on for this post only, once per person. Check the settings. Don’t send private messages or ask for personal details.",
    expect: "The reply and link will be visible to everyone who can see the post.",
    example: {
      "post link": "https://www.threads.net/@maplestreetcoffee/post/EXAMPLE",
      "Threads account": "@maplestreetcoffee",
      "reply and link": "Here’s our menu https://example.com/menu",
      "word": "MENU",
    },
  },
  {
    slug: "check-subscribers",
    title: "Did the email addresses reach my newsletter service?",
    level: "Advanced",
    goal: "Troubleshoot",
    platforms: ["Instagram", "Facebook"],
    action: "Read only",
    needs: "The name of your automatic reply in Post Social and the beehiiv or Mailchimp list you connected to it.",
    prompt: "In Post Social, check [automatic reply name] on [account] and the connected list [newsletter service and list name]. How many recent email addresses were sent to the right list, how many are waiting and how many failed? Give the dates and explain errors. Don’t show names or addresses. Don’t add or resend anyone.",
    expect: "You’ll see whether the addresses reached the service. People may still need to confirm they want the newsletter.",
    example: {
      "automatic reply name": "Coffee club signups",
      "account": "Instagram @maplestreetcoffee",
      "newsletter service and list name": "Mailchimp Coffee Club",
    },
  },
  {
    slug: "questions-to-posts",
    title: "Turn customer questions into three new posts",
    level: "Advanced",
    goal: "Inbox",
    platforms: ["Instagram", "Facebook", "Threads"],
    action: "Preview only",
    needs: "An account with recent comments and facts you want to share.",
    prompt: "Read up to 100 recent comments on [account] in Post Social. Ignore spam, repeated giveaway words and our own replies. Group similar questions and count them. Using [facts about my business], suggest three posts. Give each an opening line, something I could show on camera and a closing line. Leave out personal details. Don’t save or send anything.",
    expect: "You’ll see which questions come up most and three ways to answer them, or a note if there aren’t enough questions yet.",
    example: {
      "account": "Instagram @maplestreetcoffee",
      "facts about my business": "we sell whole beans and grind them for free",
    },
  },
  {
    slug: "weekly-brief",
    title: "Write a weekly report for a client",
    level: "Advanced",
    goal: "Analyze",
    platforms: ["All platforms"],
    action: "Read only",
    needs: "One client’s Post Social profile, two full weeks of posts and the result they care about.",
    prompt: "In Post Social, compare posts from [client profile] for [dates and city] with the week before. For each platform, show how many posts went out and the views, comments, shares and saves available. Point out missing numbers. Compare posts that have been live for about the same time. For [what the client wants], explain one win, one weak spot and one thing to try next. Keep other clients and personal details private. Show me the report here only.",
    expect: "You’ll get a report to review before you share it. Repeat the request next week with new dates.",
    example: {
      "client profile": "Maple Street Coffee",
      "dates and city": "March 1–7, 2027 in Philadelphia",
      "what the client wants": "more people sharing our posts",
    },
  },
];

export const RECIPE_BY_SLUG: ReadonlyMap<string, Recipe> = new Map(RECIPES.map((recipe) => [recipe.slug, recipe]));

// The page's sections, in order. Each is a heading with this id; the last holds no recipes.
export const WALKTHROUGH_ID = "walkthrough";
export const RECIPE_SECTIONS: { id: string; title: string; level?: RecipeLevel }[] = [
  ...RECIPE_LEVELS.map((level) => ({ id: level.toLowerCase(), title: level, level })),
  { id: WALKTHROUGH_ID, title: "Reel walkthrough" },
];

const sorted = (values: string[]) => [...new Set(values)].sort();
/** The platforms and goals a reader can filter by, read from the recipes. */
export const RECIPE_PLATFORMS = sorted(RECIPES.flatMap((recipe) => recipe.platforms)).filter((platform) => platform !== ALL_PLATFORMS);
export const RECIPE_GOALS = sorted(RECIPES.map((recipe) => recipe.goal));

/** True when sending the prompt puts something on a calendar or in public, so the label stands out. */
export const goesLive = (action: string) => /Publishes|Schedules/.test(action);

const BLANK = /\[([^\]]+)\]/g;

/** The blanks in a prompt, each once, in the order they appear. */
export function recipeFields(recipe: Recipe): string[] {
  return [...new Set(Array.from(recipe.prompt.matchAll(BLANK), (match) => match[1]))];
}

/** The prompt with the given details in place of their blanks. A blank with no detail keeps its brackets. */
export function fillPrompt(recipe: Recipe, details: Record<string, string> = {}): string {
  return recipe.prompt.replace(BLANK, (blank, field: string) => details[field] || blank);
}

export type PromptPart = { text: string } | { field: string };

/** The prompt cut into plain text and blanks, for drawing each blank as something to press. */
export function promptParts(recipe: Recipe): PromptPart[] {
  return recipe.prompt.split(/\[([^\]]+)\]/).map((piece, index) => (index % 2 ? { field: piece } : { text: piece })).filter((part) => "field" in part || part.text);
}

// Words people search with that a recipe's own text doesn't use.
const ALSO_KNOWN_AS: Record<string, string> = {
  "caption-options": "writing captions photo pictures",
  calendar: "calendar weekly scheduled upcoming",
  "trial-reel": "test trial reels non followers trial reel Instagram",
  "comment-to-dm": "instagram comment to dm automation freebie lead capture",
  "one-video-three-platforms": "cross post crossposting repurpose",
  "trial-reel-to-leads": "lead capture leads comment to dm gated follow email funnel trial reels newsletter",
  "guide-drop-off": "funnel conversions leads",
  "compare-trials": "a/b test trial reels views hooks",
  "four-winners": "cross post crossposting repurpose",
  "check-subscribers": "newsletter leads email",
};

const plain = (text: string) => text.toLowerCase().replace(/[-_.,'’/]+/g, " ").trim();

const SEARCH_TEXT = new Map(
  RECIPES.map((recipe) => [recipe.slug, plain([recipe.title, recipe.slug, recipe.level, recipe.goal, recipe.action, recipe.platforms.join(" "), recipe.prompt, recipe.needs, recipe.expect, ALSO_KNOWN_AS[recipe.slug] ?? ""].join(" "))]),
);

export type RecipeFilters = { query?: string; level?: string; platform?: string; goal?: string; saved?: ReadonlySet<string> };

/**
 * The recipes that match, in page order. Every word of the search has to appear somewhere in
 * the recipe. A recipe for all platforms stays in when one platform is chosen. `saved`, when
 * given, keeps only those slugs.
 */
export function findRecipes({ query = "", level = "", platform = "", goal = "", saved }: RecipeFilters = {}): Recipe[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return RECIPES.filter((recipe) => {
    if (saved && !saved.has(recipe.slug)) return false;
    if (level && recipe.level !== level) return false;
    if (goal && recipe.goal !== goal) return false;
    if (platform && !recipe.platforms.includes(platform) && !recipe.platforms.includes(ALL_PLATFORMS)) return false;
    const text = SEARCH_TEXT.get(recipe.slug) ?? "";
    return words.every((word) => text.includes(word));
  });
}
