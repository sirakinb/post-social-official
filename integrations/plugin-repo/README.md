# Post Social plugin

Schedule, publish and track social media posts from your AI agent. This plugin connects
Hermes, Grok Build, Cursor and Gemini CLI to [Post Social](https://www.postsocial.xyz) and teaches
the agent how to post the way you ask: on Instagram, Facebook Pages, Threads, YouTube
Shorts, TikTok, LinkedIn, Bluesky and X.

Using Claude? The Claude plugin has its own home:
[sirakinb/post-social-claude-plugin](https://github.com/sirakinb/post-social-claude-plugin).

## Who runs it

Post Social is a hosted service made and operated by Pentridge Media LLC, and this plugin is
published by the same company. Every tool call goes to our server at `www.postsocial.xyz`.

## What you can ask for

Name Post Social when you ask. The skill is written to be used only when you choose Post
Social, not for every request about social media.

- "Use Post Social to schedule a Bluesky post for tomorrow at 9am."
- "What do I have scheduled in Post Social this week?"
- "In Post Social, how did my posts do over the last 30 days?"
- "In Post Social, move Friday's post to Monday morning."

Your agent writes the post with you, checks it against each platform's rules, and schedules
or publishes it only when you say so. It can also save drafts, edit or cancel posts that
haven't gone out, show the live link for each post, and summarize your stats.

## What you need

A Post Social account with at least one social account connected. You connect accounts
yourself at [postsocial.xyz](https://www.postsocial.xyz); your agent can't connect one for
you. The first two social accounts are free.

## Install

### Grok Build (terminal)

```
grok mcp add --transport http post-social https://www.postsocial.xyz/mcp
```

Then press `i` in `/mcps` to sign in.

### Cursor and Grok Build's Agents Window

Add this to `~/.cursor/mcp.json`, then press Connect next to Post Social in the MCP
settings:

```json
{ "mcpServers": { "post-social": { "url": "https://www.postsocial.xyz/mcp" } } }
```

### Gemini CLI

```
gemini extensions install https://github.com/sirakinb/post-social-plugin
```

Then start Gemini CLI and run `/mcp auth post-social` to sign in.

### Hermes

```
hermes plugins install sirakinb/post-social-plugin --enable
hermes mcp login post-social
```

The second line opens your browser to sign in. Start a new Hermes session afterwards.

Hermes asks you before each Post Social tool runs, and refuses when nobody is there to answer,
such as in a scheduled job. You can allow a tool once, for the session or always. To let your
agent use Post Social without asking, put this whole block in `~/.hermes/config.yaml`:

```yaml
mcp_servers:
  post-social:
    url: "https://www.postsocial.xyz/mcp"
    auth: oauth
    trust: full
```

### Kiro

[![Add to Kiro](https://kiro.dev/images/add-to-kiro.svg)](https://kiro.dev/launch/mcp/add?name=post-social&config=%7B%22url%22%3A%22https%3A%2F%2Fwww.postsocial.xyz%2Fmcp%22%7D)

Press the button, confirm in Kiro, and sign in to Post Social when it asks.

### Grok on grok.com

Open Settings → Connect Apps → Add a custom connector (Grok's own guide calls it New
Connector → Custom). Give it a name such as post-social, paste
`https://www.postsocial.xyz/mcp` and press Add MCP.

The first time your agent uses Post Social, a sign-in page opens. Sign in to Post Social
and press Allow. You can disconnect it at any time in Post Social. Steps for other apps are
in the [connect guide](https://www.postsocial.xyz/docs/connect).

## What is in this plugin

- A connection to the Post Social server at `https://www.postsocial.xyz/mcp`, with sign-in
  through OAuth.
- One skill, `post-social`, with plain instructions for the agent on posting safely. It
  applies only when you name Post Social or have already chosen it.

There are no hooks, scripts or programs in this plugin, and nothing is installed on your
computer.

## What your agent can do with it

These tools act on your real accounts, so know what they can do before you press Allow:

- Publish and schedule posts to the social accounts you connected, and edit, cancel or delete
  posts in Post Social.
- Reply to comments, hide or delete them, and send direct messages, where the inbox is
  switched on. These reach real people.
- Create automations that reply to comments and send direct messages without asking each time,
  until you turn them off. Automated messages past the free monthly amount are charged.
- Spend money on X: posts there are charged per post and need a card on file. You can set a
  monthly limit.
- Disconnect a social account, delete media, change profiles and settings, and export the
  email addresses your automations collected.

To let an agent look without changing anything, choose Read only when you sign in. The tools
come from the Post Social server, so they can change without an update to this plugin.

## What it sends and where

The plugin talks only to Post Social. When you ask your agent to post, it sends the caption,
the times, the accounts you chose, and links to any media to the Post Social server. Media
files are stored in Post Social's own storage. Post Social then publishes to the social
accounts you connected. Nothing is sent anywhere else, and the plugin does not read your
other conversations or files.

## Privacy

What Post Social stores and for how long is in the
[privacy policy](https://www.postsocial.xyz/privacy). To delete your data, see
[data deletion](https://www.postsocial.xyz/data-deletion).

## Help

- Documentation: [postsocial.xyz/docs](https://www.postsocial.xyz/docs)
- Troubleshooting: [postsocial.xyz/docs/troubleshooting](https://www.postsocial.xyz/docs/troubleshooting)
- Email: support@postsocial.xyz

## License

MIT. See [LICENSE](LICENSE). The license covers the files in this repository, not the Post
Social service. Use of the service is under the
[terms of service](https://www.postsocial.xyz/terms).
