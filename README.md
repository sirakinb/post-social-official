# Post Social

Schedule, publish and track social posts from one place, in the web app or through your AI
agent. Post Social works with TikTok, Instagram, Facebook Pages, Threads, YouTube, LinkedIn,
Bluesky and X.

- Website: [postsocial.xyz](https://www.postsocial.xyz)
- Documentation: [postsocial.xyz/docs](https://www.postsocial.xyz/docs)
- MCP server: `https://www.postsocial.xyz/mcp` (streamable HTTP, sign-in through OAuth)
- Name in the official MCP registry: `xyz.postsocial/post-social`

## What you can ask for

- "Schedule a Bluesky post for tomorrow at 9am."
- "What do I have scheduled this week?"
- "How did my posts do over the last 30 days?"
- "Move Friday's post to Monday morning."

Your agent writes the post with you, checks it against each platform's rules, and schedules
or publishes it only when you say so.

## What you need

A Post Social account with at least one social account connected. You connect accounts
yourself at [postsocial.xyz](https://www.postsocial.xyz); your agent can't connect one for
you. The first two social accounts are free.

## Connect your AI agent

Post Social is a remote MCP server, so there is nothing to install or run on your computer.
Add the address below to your app, then sign in to Post Social and press Allow when the
sign-in page opens.

```
https://www.postsocial.xyz/mcp
```

Claude Code:

```
claude mcp add --transport http post-social https://www.postsocial.xyz/mcp
```

Codex:

```
codex mcp add post-social --url https://www.postsocial.xyz/mcp
codex mcp login post-social
```

Cursor (`~/.cursor/mcp.json`):

```json
{ "mcpServers": { "post-social": { "url": "https://www.postsocial.xyz/mcp" } } }
```

Gemini CLI:

```
gemini extensions install https://github.com/sirakinb/post-social-plugin
```

Steps for Claude, ChatGPT, Grok and other apps are in the
[connect guide](https://www.postsocial.xyz/docs/connect). The plugins have their own
repositories: [post-social-claude-plugin](https://github.com/sirakinb/post-social-claude-plugin)
for Claude, and [post-social-plugin](https://github.com/sirakinb/post-social-plugin) for Grok
Build, Cursor and Gemini CLI.

## What your agent can do

The server offers 65 tools. Each one is marked read, write or sensitive write, so your app
knows when to ask you first.

| Area | Tools |
|---|---|
| Posts | `validate_post`, `create_post`, `list_posts`, `get_post`, `update_post`, `publish_post`, `reschedule_post`, `cancel_post`, `retry_post`, `mark_post_published`, `delete_post`, `list_post_results` |
| Media | `list_media`, `get_media`, `import_media`, `request_upload_link`, `start_media_upload`, `renew_media_upload`, `finish_media_upload`, `delete_media` |
| Accounts and profiles | `get_workspace`, `list_social_accounts`, `request_connect_link`, `disconnect_account`, `set_tiktok_delivery`, `list_profiles`, `create_profile`, `update_profile`, `delete_profile`, `move_account_to_profile` |
| Stats | `list_analytics`, `get_analytics_overview`, `get_post_analytics`, `refresh_analytics` |
| Comments and messages | `list_comments`, `reply_to_comment`, `dm_commenter`, `hide_comment`, `delete_comment`, `list_conversations`, `get_conversation`, `send_message`, `update_conversation`, `list_contacts`, `export_contact_emails`, `update_contact` |
| Automations | `list_automations`, `get_automation`, `create_automation`, `update_automation`, `delete_automation`, `list_automation_posts` |
| Integrations | `list_integrations`, `create_webhook`, `update_integration`, `delete_integration`, `test_webhook`, `list_integration_deliveries`, `list_beehiiv_automations`, `list_mailchimp_audiences`, `set_mailchimp_audience` |
| Usage and billing | `get_usage`, `get_billing`, `set_x_monthly_limit`, `set_automation_monthly_limit` |

What each tool takes and sends back is in the
[tools reference](https://www.postsocial.xyz/docs/tools).

## REST API

Every tool is also a REST endpoint under `https://www.postsocial.xyz/api/v1`, described by
the OpenAPI document at
[/api/v1/openapi.json](https://www.postsocial.xyz/api/v1/openapi.json). See the
[REST API guide](https://www.postsocial.xyz/docs/api).

## What is in this repository

This is the code behind the Post Social service.

| Folder | What it holds |
|---|---|
| `src/` | The website and web app (Next.js) |
| `backend/` | The API: REST endpoints and the MCP server, both built from `backend/lib/api/operations.ts` |
| `worker/` | The service that publishes scheduled posts |
| `migrations/` | Database changes (Postgres) |
| `infra/aws/` | The AWS setup, as code |
| `cli/` | The `postsocial` command-line tool |
| `integrations/` | Plugin files and listing details for AI apps |
| `docs/` | Notes on how the service is built and run |

Checks to run before a change is proposed:

```
npm install
npm run typecheck
npm run lint
npm test
```

## Privacy and help

- What Post Social stores and for how long: [privacy policy](https://www.postsocial.xyz/privacy)
- Deleting your data: [data deletion](https://www.postsocial.xyz/data-deletion)
- Troubleshooting: [postsocial.xyz/docs/troubleshooting](https://www.postsocial.xyz/docs/troubleshooting)
- Email: support@postsocial.xyz

## License

The command-line tool in `cli/` and the plugin files in `integrations/plugin-repo/` and
`integrations/antigravity/` are MIT; each folder has its own `LICENSE`.

The rest of this repository is © 2026 Pentridge Media LLC, all rights reserved. You are
welcome to read it, but it is not open source and comes with no license to copy, change or
run it. Use of the Post Social service is under the
[terms of service](https://www.postsocial.xyz/terms).
