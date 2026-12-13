---
name: get-started
description: Use Post Social to schedule, publish and check posts on the person's connected social accounts, and to see how their posts are doing.
---

# Get started with Post Social

Post Social schedules and publishes posts to the social accounts a person has connected (Instagram, Facebook Pages, Threads, YouTube Shorts, TikTok, LinkedIn, Bluesky and X), and shows how those posts perform.

## First call

Call list_social_accounts. It returns each account's id and its limits (caption length, video length, what it accepts). If the list is empty, call request_connect_link and give the person the link: people connect their own accounts in Post Social.

## Posting

1. Media must be in Post Social and ready before it can be attached. Use import_media with a public link, then get_media until its status is ready. Text-only posts work on Bluesky, X, Threads, LinkedIn and Facebook Pages.
2. Check the post with validate_post and fix anything it reports.
3. Send it with create_post:
   - scheduled_at (ISO 8601 with a time zone) to publish at a time. One call per post when scheduling a series.
   - publish: "now" only when the person asked for it to go out right away.
   - Neither, or draft: true, only saves a draft. Say so: nothing was posted.
4. A post is live only when list_post_results shows a live link. Share that link; never say a post is live before then.

## Changing plans

- Edit a scheduled post with update_post or reschedule_post instead of creating a second post.
- cancel_post stops a scheduled post. Sent posts can't be unsent from Post Social; they are deleted on the platform itself.

## Good to know

- TikTok posts go out with the audience the person chose (privacy_level), never assumed, or to their TikTok inbox when the account is set to inbox first.
- Some accounts are set to wait for the person's approval, and a post to YouTube always does (YouTube asks that of every app). The post waits for them on Post Social's Calendar; you can't approve it. Tell them it is waiting, and put YouTube in a post of its own when the other accounts should go out right away.
- For results, use get_analytics_overview for a period and get_post_analytics for one post.
