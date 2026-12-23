# Directory submissions: Raycast, Glama, ClawHub, mcpservers.org and Perplexity

What was sent on 2026-12-23, kept so nobody submits twice and the answers can be reused. Nothing here is a secret: logins, claim tokens and test passwords are never written in this repo.

Facts were checked that day against the live server, the privacy, limits, billing and safety pages, and the code. The live server lists 63 tools without sign-in: 28 read, 18 write, 17 sensitive write.

| Place | Linear | Status on 2026-12-23 |
|---|---|---|
| Raycast | PEN-136 | Pull request open: https://github.com/raycast/extensions/pull/35799 |
| Glama | PEN-137 | Claimed and healthy. Sign-in from Glama needs PEN-141 |
| ClawHub | PEN-138 | Live: https://clawhub.ai/sirakinb/skills/post-social |
| mcpservers.org | PEN-139 | Submitted, free plan, review within 2 weeks |
| Perplexity | PEN-140 | Submitted by Aki. They email only if it goes live |

## 1. Raycast (PEN-136)

One entry in the MCP registry extension of `raycast/extensions`: `src/registries/builtin/entries.ts`, a README row and a changelog line. Open it from a fork under Aki's own account with "Allow edits from maintainers" on. Raycast closed Zernio's first try because an organization's fork does not allow that.

**Title:** [Model Context Protocol Registry] Add Post Social

**Body:**

```
## Description

Adds Post Social to the official entries of the Model Context Protocol Registry extension. Data only: one entry in `entries.ts`, its README row and a changelog line. No extension code changes.

Post Social schedules, publishes and tracks social posts from an AI assistant on Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X.

- Endpoint: `https://www.postsocial.xyz/mcp` (Streamable HTTP), set as `remoteUrl`, with the `mcp-remote` fallback in `configuration` like the other hosted entries.
- Auth: OAuth 2.1 (dynamic client registration and PKCE). People can choose read-only access when they sign in.
- Icon (remote, nothing added to `assets/`): https://www.postsocial.xyz/post-social-icon-1024.png
- Docs: https://www.postsocial.xyz/docs/connect
- Official MCP Registry: `xyz.postsocial/post-social`

Disclosure: submitted by the maker of Post Social.

## Screencast

Not included: data-only change.

## Checklist

- [x] I read the extension guidelines
- [x] I read the documentation about publishing
- [ ] I ran `npm run build` and tested this distribution build in Raycast (not run: no extension code changed)
- [x] I checked that files in the `assets` folder are used by the extension itself
- [x] I checked that assets used in the `README` are located outside the metadata folder if they were not generated with our metadata tool
```

Not tested: a real sign-in from Raycast, which is not installed on Aki's Mac. Raycast registers itself and uses PKCE, and our server accepts both https and app-link return addresses.

## 2. Glama (PEN-137)

Listing: https://glama.ai/mcp/connectors/xyz.postsocial/post-social

- Claimed under the Pentridge work login by a TXT record at `_glama-claim.postsocial.xyz` (Cloudflare). Keep the record for good: Glama checks it every day and drops the claim about seven days after it disappears. The file route does not work, because postsocial.xyz redirects to www.
- Health checks run about once an hour with a test profile (Admin, then Test Profile). They list the tools and never run one.
- The test profile belongs to a Post Social account used only for this: no social accounts, no card. It uses a test API key, which cannot publish or message anyone.
- Glama signs people in with two client files: https://glama.ai/api/app/mcp/oauth/client-metadata.json for the app and https://glama.ai/mcp/inspector/oauth/client-metadata.json for the MCP Inspector. Our server allows those two exact addresses (`METADATA_IDS` in `backend/lib/oauth/server.ts`, PEN-141).
- Keep the test profile on the test key. Glama builds the public tool list from this check, and a Read only sign-in would cut the listing from 63 tools to 28. Changing the authentication type in the form drops the saved key at once.

## 3. ClawHub (PEN-138)

Skill: `integrations/clawhub/post-social/SKILL.md`. It is the shared skill plus connect steps and a plain list of what the tools can do. ClawHub's security check compares what a skill says with what it does.

```
npx -y clawhub@latest login --no-browser
npx -y clawhub@latest skill publish integrations/clawhub/post-social --slug post-social --name "Post Social" --categories communication,automation --topics "social media,scheduling,instagram,tiktok,analytics" --changelog "First release"
```

**Licence (accepted by Aki, 2026-12-23):** ClawHub publishes every skill under MIT-0. Anyone can reuse the text, even commercially, without naming us. Our other installable parts are MIT, which keeps the credit. It covers this one text file, not the app or the brand.

To publish a change, edit the skill, run the tests, then run the same command with a new changelog line. ClawHub raises the version itself and scans it again.

## 4. mcpservers.org (PEN-139)

Form: https://mcpservers.org/submit

| Field | Answer |
|---|---|
| Server Name | Post Social |
| Category | Marketing |
| Short Description | Schedule, publish and track social posts from your AI agent on Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X. Hosted server with OAuth sign-in and a read-only option. |
| Repository, Website or Documentation | https://www.postsocial.xyz/docs/connect |
| Official MCP Registry Name | xyz.postsocial/post-social |
| This server supports remote connections | Ticked. It then asks for the address (https://www.postsocial.xyz/mcp) and the sign-in type (OAuth) |
| Contact Email | Aki's work email |
| Plan | Free (review within 2 weeks) |

## 5. Perplexity (PEN-140)

Form: https://pplx.ai/connector-form-submission (a Google Form, 8 pages, read on 2026-12-23). Use the Pentridge Google account. Perplexity sends no progress updates; it emails only if the connector goes live.

### Company

| Question | Answer |
|---|---|
| Company name | Post Social |
| Legal entity name | Pentridge Media LLC |
| Company website | https://www.postsocial.xyz |
| Company stage | Private, 1–50 employees |
| Headquarters country | United States |
| Submitter name, role, work email | **Aki** |
| Authorized to submit | **Aki** |

**Company and product description**

```
Post Social is a social media scheduler for people who work through an AI assistant. A person connects their social accounts once, then asks their assistant to plan, schedule, publish and track posts on Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X. It is used by creators, founders and small teams. Post Social is a product of Pentridge Media LLC.
```

### Customer value

| Question | Answer |
|---|---|
| Primary user segments | Consumer; Small business or team; Developer |
| Approximate active user base (optional) | Fewer than 100,000 |
| Geographic availability | Hosted in the United States, service in English. We set no regional restriction; each social platform's own availability applies. |

**Top user workflows**

```
1. Schedule a post to several accounts. Goal: get one message out everywhere at the right time. Data and action: reads the person's connected accounts and their limits, checks the post against each platform's rules, then creates a scheduled post. Outcome: one scheduled post per request, with a status for each account.
2. Confirm what went out and how it did. Goal: know that a post is live and whether it worked. Data: publishing results, live links, views, likes, comments and follower counts. Outcome: a summary with links, by post or by account.
3. Answer comments and messages. Goal: keep up with an audience. Data and action: reads comments and direct messages on the person's Instagram accounts and Facebook Pages, and sends the replies the person approves. Outcome: replies sent, conversations marked done.
```

**Example queries**

```
What do I have scheduled this week, and on which accounts?
Schedule this for Bluesky and Threads on Friday at 10am Eastern: We just shipped something new.
Which of my posts did best in the last 30 days, and on which account?
Save a LinkedIn draft about our launch and show it to me before anything goes out.
Show me new comments on my Instagram posts and draft replies for me to approve.
```

**Required customer account or plan**

```
A Post Social account with at least one connected social account. The Free plan covers 2 connected accounts with no card. More accounts need a card on file. Posting to X needs a card and is charged per post, up to a monthly limit the person sets. The person connects each social account themselves on that platform's own sign-in page. No administrator approval is needed on the Post Social side.
```

### Remote MCP server

| Question | Answer |
|---|---|
| Production MCP endpoint | https://www.postsocial.xyz/mcp |
| MCP implementation documentation link | https://www.postsocial.xyz/docs/tools |
| Authentication method | OAuth 2.1 |
| OAuth client registration method | Dynamic Client Registration (DCR) |
| Service status page (optional) | Leave blank: we don't have one yet |
| Supported transport | Streamable HTTP |
| MCP protocol version | 2025-11-25 (also accepts 2025-06-18, 2025-03-26 and 2024-11-05) |
| Endpoint model | Universal endpoint |

**Rate limits, timeouts, and retry guidance**

```
600 requests a minute per network address and 120 a minute per connected app. Daily limit per workspace: 5,000 calls on Free, 50,000 on Paid, reset at midnight UTC. Over a request limit the server answers 429 with a Retry-After header in seconds: wait that long, then retry. We publish no fixed timeout. Slow work runs in the background: poll get_media until media is ready, and list_post_results until a post shows a live link. Do not repeat create_post after an unclear result without checking list_posts first. Details: https://www.postsocial.xyz/docs/limits
```

**Versioning and deprecation policy**

```
The endpoint address is stable and negotiates the MCP protocol version when a client connects. Tools are listed live by the server, and changes are posted at https://www.postsocial.xyz/changelog. We have no published deprecation period. We can agree a notice period and a contact with Perplexity.
```

### Authentication

| Question | Answer |
|---|---|
| Authentication documentation link | https://www.postsocial.xyz/docs/connect |
| Callback URL needs allowlisting | No |
| Authorization requirements | Per-user authorization |

**Required scopes and rationale**

```
posts: read and act. Needed to create, schedule, change and publish posts, and to send replies the person asks for.
posts.read: read only. Enough for looking up accounts, scheduled posts, results, stats, comments and messages. The server offers only the read tools and refuses the rest.
The person can also choose Read only on our sign-in screen, whatever scope was requested.
```

**Token refresh, revocation, and expiry behavior**

```
Access tokens last 1 hour. Refresh tokens last 60 days and are replaced on every use, so store the new one each time. The revocation endpoint is https://www.postsocial.xyz/oauth/revoke. The person can disconnect the app in Post Social at any time, and it can then no longer use Post Social. Public clients with PKCE (S256); there is no client secret.
```

**Production approval requirements**

```
None. Any client can register and connect in production once a person signs in and allows it.
```

### Tools and data

**Key tools and capabilities**

```
63 tools: 28 read, 18 write, 17 sensitive write. Each carries read-only and destructive hints, and the full list with levels is at https://www.postsocial.xyz/docs/tools. The most important:
- list_social_accounts (posts.read, reads): connected accounts and their limits.
- validate_post (posts.read, reads): checks a post against each platform's rules.
- create_post (posts, changes external systems): schedules or publishes a public post, or saves a draft when no time is given.
- list_posts and list_post_results (posts.read, reads): what is scheduled, what went out, live links.
- reschedule_post and cancel_post (posts, writes): change scheduled posts.
- get_analytics_overview and get_post_analytics (posts.read, reads): results by account and by post.
- list_comments and list_conversations (posts.read, reads): comments and direct messages.
- reply_to_comment and send_message (posts, changes external systems): sends a reply to a real person.
```

**Data categories accessed:** Communications; Files or documents; User profiles; Analytics; Financial (plan, usage and spending totals only, never card details).

**Data storage, logging, retention, and deletion**

```
Account data, posts, messages, comments and contacts are kept until the person deletes them or closes the workspace. Comments on LinkedIn Pages are kept at most 48 hours. Server logs are kept 30 days. Encrypted database backups are kept up to 12 months, so deleted data can remain in a backup for that long. Social platform tokens are encrypted, and are never sent to a connected app. Actions taken by a connected app are recorded with its name. Data is never sold, used for advertising or used to train AI models. People can delete a workspace themselves or write to support@postsocial.xyz. Details: https://www.postsocial.xyz/privacy and https://www.postsocial.xyz/data-deletion
```

**Hosting regions and data-residency options**

```
Database, backend, logs and backups run on AWS in the United States (us-east-1). Media is stored in Cloudflare R2 and the website runs on Vercel. We do not offer a choice of data region.
```

| Question | Answer |
|---|---|
| Privacy policy | https://www.postsocial.xyz/privacy |
| Security or trust center (optional) | Leave blank: we don't have one |
| Relevant security certifications (optional) | None |

### Validation and operations

**Sandbox or test environment (optional)**

```
We have no public sandbox. We can provide a separate workspace on production with throwaway social accounts.
```

**Synthetic data and test roles available**

```
After review we will prepare a workspace with throwaway social accounts, one draft, one scheduled post and a few published posts. Two kinds of access can be tested. Read and post: scheduling a post succeeds and it appears in list_posts. Read only: only the read tools are offered, and a call to create_post is refused.
```

**Secure test-access method**

```
The technical owner named below will provide the test login through a secure channel Perplexity chooses. The account signs in with email and password, with no code by email or SMS.
```

**Known limitations or differences from production**

```
Testing runs on production, so a post sent from the test workspace really is published to its throwaway accounts. X posting is left out because it needs a card. Comment and message tools need an Instagram account or Facebook Page. Stats depend on what each platform reports and can lag.
```

**Answer-quality evaluation materials available (optional):** Nothing available currently.

| Question | Answer |
|---|---|
| Technical owner, OAuth owner, business owner (name and email) | **Aki** |
| Security or incident contact | support@postsocial.xyz |
| Production support contact or portal | support@postsocial.xyz |

**Support and incident-response commitments (6 hours is Aki's commitment, 2026-12-23)**

```
Support is by email at support@postsocial.xyz. We respond within 6 hours. Production is monitored with automatic alarms. We do not publish separate severity levels. We will tell Perplexity's named contact about incidents or planned maintenance that affect the connector.
```

### Catalog listing

The form skipped this page (7 of 8) on 2026-12-23: it went from page 6 to page 8, which asks only for the logo and the headline. The answers are kept in case Perplexity asks.

| Question | Answer |
|---|---|
| Connector display name | Post Social |
| Brand asset folder | https://www.postsocial.xyz/post-social-icon.svg |
| User-facing setup documentation | https://www.postsocial.xyz/docs/connect |
| Terms of service | https://www.postsocial.xyz/terms |
| Support URL | https://www.postsocial.xyz/docs/troubleshooting |
| Connector logo (SVG) | Upload `public/post-social-icon.svg` |
| Connector card headline (80 characters at most) | Schedule, publish and track your social posts across eight platforms. |
| The three confirmations | **Aki** |

**Catalog description**

```
Plan, schedule and publish social posts from Perplexity, then see how they did. Works with Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X. Check a post against each platform's rules, save drafts, move scheduled posts, and get the live link once a post is out. Requires a Post Social account with at least one connected social account. Posts to X are charged per post.
```

**Additional context (optional)**

```
Post Social is already listed in the ChatGPT and Codex plugin directory, the Claude connectors directory (Community) and the official MCP Registry as xyz.postsocial/post-social.
```
