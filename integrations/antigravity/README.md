# Post Social

Schedule, publish and track social media posts from Antigravity. This plugin connects your
agent to [Post Social](https://www.postsocial.xyz) and teaches it how to post the way you
ask: on Instagram, Facebook Pages, Threads, YouTube Shorts, TikTok, LinkedIn, Bluesky and X.

## What you can ask for

- "Draft a post about what I shipped today and schedule it for 9am tomorrow."
- "What do I have scheduled this week?"
- "How did my posts do over the last 30 days?"
- "Move Friday's post to Monday morning."

The agent writes the post with you, checks it against each platform's rules, and schedules
or publishes it only when you say so. It can also save drafts, edit or cancel posts that
haven't gone out, show the live link for each post, and summarize your stats.

## What the agent can do through this plugin

The Post Social server gives the agent tools that act on your real accounts, not only read
them. The agent uses them only when you ask. In plain words, the tools can:

- **Publish.** Create, schedule, publish, reschedule and retry posts on your connected
  social accounts. A published post is public.
- **Send.** Reply to comments in public, send direct messages, message someone who
  commented, and set up automations that reply to or message people who comment a keyword.
  These reach real people. They work only where the inbox is switched on for your
  workspace.
- **Delete.** Permanently delete drafts and cancelled posts, comments on your Instagram
  and Facebook Page posts, automations and their activity, profiles, and media in your
  library. Cancel scheduled posts and hide comments.
- **Spend money.** Posts to X are charged per post to the card on your Post Social
  account, up to a monthly limit. The agent can publish X posts and can raise or lower that
  limit. Nothing else costs money through these tools, and the agent can't add or change a
  card.
- **Change access.** Disconnect a social account, which revokes Post Social's access to it
  and cancels the posts scheduled for it. Move accounts between profiles and change how a
  TikTok account receives posts. The agent can't connect an account for you.

The rest of the tools only read: your accounts, posts, media, comments and messages,
stats, usage and billing.

## What you need

A Post Social account with at least one social account connected. You connect accounts
yourself at [postsocial.xyz](https://www.postsocial.xyz); the agent can't connect one for
you. The first two social accounts are free.

## Sign in

The first time the agent uses Post Social, Antigravity asks you to authenticate. A Post
Social page opens in your browser: sign in and press Allow. You can disconnect Antigravity
at any time in Post Social, under AI apps you signed in to.

## What is in this plugin

- A connection to the Post Social server at `https://www.postsocial.xyz/mcp`, with sign-in
  through OAuth. No API key or other setting is needed.
- One skill, `post-social`, with plain instructions for the agent on posting safely.

There are no hooks, rules, subagents, scripts or programs in this plugin. Nothing is
installed on your computer, nothing runs in the background, and the plugin does not change
your settings or approve tool calls for you.

## What it sends and where

The plugin talks only to Post Social. When you ask the agent to post, it sends the caption,
the times, the accounts you chose, and links to any media to the Post Social server. Media
files are stored in Post Social's own storage. Post Social then publishes to the social
accounts you connected. Nothing is sent anywhere else, and the plugin does not read your
prompts, your other conversations or your files.

## Privacy

What Post Social stores and for how long is in the
[privacy policy](https://www.postsocial.xyz/privacy). To delete your data, see
[data deletion](https://www.postsocial.xyz/data-deletion).

## Help

- Documentation: [postsocial.xyz/docs](https://www.postsocial.xyz/docs)
- Troubleshooting: [postsocial.xyz/docs/troubleshooting](https://www.postsocial.xyz/docs/troubleshooting)
- Email: support@postsocial.xyz

## License

MIT. See [LICENSE](LICENSE). The license covers the files in this plugin, not the Post
Social service. Use of the service is under the
[terms of service](https://www.postsocial.xyz/terms).
