# Meta Muse connector submission (PEN-55)

Answers for the form at https://platform.muse.ai/submission, checked against Meta's live pages on 2026-12-06. Nothing here is a secret: logins, the reviewer password and business documents are typed by Aki in the portal and never written down in this repo.

Sources read on 2026-12-06: the connector guidelines (platform.muse.ai/docs), the Muse Connector Policies and Muse Connector Terms (both effective 2026-12-01), all three steps of the submission form, and the file Meta's portal uses for its sign-in test (platform.muse.ai/oauth/client-metadata.json).

## Where it stands (2026-12-06)

Submitted. Aki pressed "Submit for review" on 2026-12-06 under the Pentridge Media work login, and the portal answered "Thank you for your submission! We'll review Post Social and get in touch." Meta gives no timeline. The status page is linked on the Linear issue PEN-55.

The form did not ask for reviewer test accounts, business verification or the data questions. Meta's guidelines still ask for them, so expect Meta to request them during review. The answers further down are kept ready for that.

While the connector is in review or listed, changing what it does needs a new review.

## Step 1: Overview (fields seen on the live form)

| Field | Answer |
|---|---|
| Connector name | Post Social |
| Company or developer | Pentridge Media LLC |
| Product website | https://www.postsocial.xyz |
| Example prompts | See below |
| Connector icon | `public/post-social-icon.svg`, resized to 512. The form refuses an SVG that is not 512×512 ("SVG icons must use 512×512 dimensions or viewBox"), so the uploaded file sets width, height and viewBox to 512 and wraps the drawing in `scale(0.5)`. A larger square PNG is scaled down by the form. |
| Payments | My connector does not accept payments |
| Your name | Aki types it, exactly as on his government ID |
| Work email | Aki types it (the Pentridge Media address) |
| Support email or URL | support@postsocial.xyz |
| Your privacy policy | https://www.postsocial.xyz/privacy |
| Your terms of service | https://www.postsocial.xyz/terms |
| Anything else? (optional) | See below |

### Example prompts

```
Which social accounts do I have connected, and what can each one post?
Schedule this for my Bluesky and Threads accounts on Friday at 10am Eastern: We just shipped something new. Details soon.
Save a draft for LinkedIn about our launch and show it to me before anything goes out.
Move tomorrow's scheduled post to Monday at 9am.
Which of my posts did best in the last 30 days, and on which account?
Show me the new comments on my Instagram posts and draft replies for me to approve.
```

### Anything else? (optional)

```
Post Social is a social media scheduler for people who work through an AI agent. One connection lets Muse plan, schedule, publish and track posts on the accounts a person has connected: Instagram, Facebook Pages, Threads, YouTube Shorts, TikTok, LinkedIn, Bluesky and X.

Who it is for: creators, founders and small teams who post to several platforms.

What Muse can finish without sending the person to a website: check a post against each platform's rules, save a draft, schedule it or publish it, move or cancel it, confirm it went out with the live link, and report how posts and accounts performed. Where a person uses the Inbox, Muse can read comments and DMs and send the replies the person approves.

Why it beats the browser: one request reaches up to eight platforms through their official APIs, scheduled posts go out later without a browser open, media is checked and converted before anything is sent, and every result comes back with a confirmed status and link.

Restrictions: a Post Social account is needed (free for the first 2 connected accounts; then $5 per account per month, less at volume). Posting to X needs a card on file and is charged per post. Social accounts are connected by the person on each platform's own sign-in page, never by Muse. The service is in English and hosted in the United States. It is not for people under 18.

Permissions: people can connect Muse as Read only (OAuth scope posts.read) or Read and post. Every tool is documented as read, write or sensitive write at https://www.postsocial.xyz/docs/tools. The connector takes no payments; two tools change a monthly spending limit the person already set in Post Social and are marked sensitive.
```

## Step 2: Technical specs (fields seen on the live form)

The step has four fields. It asks for no client ID or secret, has no sign-in test and asks for no reviewer logins.

| Field | Answer |
|---|---|
| Connection type | Existing MCP (the other choice is Raw API) |
| Hosted MCP endpoint | https://www.postsocial.xyz/mcp |
| API or MCP documentation | https://www.postsocial.xyz/docs/tools |
| Access requirements | See below |

### Access requirements

```
Account: a Post Social account is needed. People sign in on our own page through OAuth 2.1 with PKCE (public client, no client secret). Muse can register its own client or use its client file. Setup: https://www.postsocial.xyz/docs/connect

Permissions: the person chooses Read only (scope posts.read) or Read and post (scope posts) when connecting. Read only allows the 22 read tools and refuses the rest. All 53 tools are marked read, write or sensitive write in the documentation.

Social accounts: the person connects each one in Post Social, on that platform's own sign-in page. The connector cannot connect an account for them. Supported: Instagram, Facebook Pages, Threads, YouTube Shorts, TikTok, LinkedIn, Bluesky and X. Comment, DM and automation tools work with Instagram accounts and Facebook Pages.

Plan: the first 2 connected accounts are free with no card. After that, $5 per account per month, less at volume. Posting to X needs a card on file and is charged per post, up to a monthly limit the person sets. Automated DMs are free for the first 100 people a month, then charged per person, up to a monthly limit the person sets. The connector takes no payments. Pricing: https://www.postsocial.xyz/docs/billing

Rate limits: 600 requests a minute per network address, 120 a minute per connected app, 5,000 API calls a day on the free plan and 50,000 on the paid plan. Over a limit, the server answers 429 with Retry-After. Details: https://www.postsocial.xyz/docs/limits

Tokens: access tokens last 1 hour. Refresh tokens last 60 days and are replaced on every use. The person can disconnect Muse in Post Social at any time, which ends its tokens at once.

Region and age: the service is in English and hosted in the United States. It is not for people under 18.
```

## Step 3: Review (seen on the live form)

A summary of steps 1 and 2 with an Edit button for each, then three boxes and the "Submit for review" button. The summary does not show the "Anything else?" text. Aki ticks the boxes himself:

- I confirm I'm authorized to submit this connector and its brand assets.
- I understand that submission doesn't guarantee approval and promotion is based on usage and editorial discretion.
- I agree to the Muse Connector Terms.

## If Meta asks for more: sign-in details

Not asked on the form. Kept for Meta's follow-up questions.

| Question | Answer |
|---|---|
| Connector type | Remote MCP server (streamable HTTP, JSON-RPC over POST) |
| Authentication | OAuth 2.1, authorization code with PKCE (S256), public client, no client secret |
| Client setup | Let Muse register its own client, or use Muse's client file. We support both dynamic client registration and client ID metadata documents, and accept files hosted on muse.ai, meta.ai and meta.com. No client ID has to be issued by hand. |
| Authorization endpoint | https://www.postsocial.xyz/oauth/authorize |
| Token endpoint | https://www.postsocial.xyz/oauth/token |
| Registration endpoint | https://www.postsocial.xyz/oauth/register |
| Revocation endpoint | https://www.postsocial.xyz/oauth/revoke |
| Discovery | https://www.postsocial.xyz/.well-known/oauth-protected-resource/mcp and https://www.postsocial.xyz/.well-known/oauth-authorization-server |
| Scopes | `posts` (read and post) and `posts.read` (read only). The person can also pick Read only on our sign-in screen. |
| Token lifetime | Access token 1 hour. Refresh token 60 days, replaced on every use. |
| API key alternative | Supported (`Authorization: Bearer ps_live_...`), created by the person in Post Social. OAuth is preferred. |
| Documentation | Setup: https://www.postsocial.xyz/docs/connect. Tools, inputs and levels: https://www.postsocial.xyz/docs/tools. Errors: https://www.postsocial.xyz/docs/troubleshooting. Rate limits: https://www.postsocial.xyz/docs/limits. Permissions: https://www.postsocial.xyz/docs/safety. Machine-readable: https://www.postsocial.xyz/llms.txt and https://www.postsocial.xyz/api/v1/openapi.json |
| Security contact | Aki decides. Suggested: support@postsocial.xyz until a security address exists. |

### Server check against Meta's requirements (run 2026-12-06, public endpoints only)

| Check | Result |
|---|---|
| MCP endpoint answers POST, refuses GET with 405 | Pass |
| No sign-in: 401 with a `WWW-Authenticate` header that points to the discovery file | Pass |
| Both discovery files answer 200 with JSON | Pass |
| PKCE S256 required, public clients, refresh and revoke supported | Pass |
| Accepts the file Meta's portal test uses as a client ID (platform.muse.ai/oauth/client-metadata.json, redirect to platform.muse.ai/oauth/credential-test/callback) | Pass in code, with a test. Not tried live: the form has no sign-in test, so Meta runs it during review. |
| Tool list readable without sign-in, 53 tools, each with read-only, destructive and open-world hints | Pass |
| Privacy policy and terms on public pages, no sign-in, not blocked by region | Pass |
| Docs state read, write and sensitive write per tool | Pass (live since 2026-12-06) |
| Read-only way to connect (guidelines 3.1) | Pass (live since 2026-12-06) |
| Sign-in for a reviewer without email or SMS codes | Pass: an existing account signs in with email and password. The emailed code is asked once, at sign-up. |
| Security contact page or `security.txt` | Missing. Not required by the guidelines, and the form does not ask for a contact. |
| A client secret | Not supported, and the form does not ask for one. We only issue public clients with PKCE. |

## Data processing questionnaire (guidelines 5.3)

Answers match https://www.postsocial.xyz/privacy as updated 2026-11-29.

**What data does the connector access, and why?**
Only the person's own Post Social workspace, and only what a tool call asks for: connected accounts' names, handles and avatars; posts, captions, schedules and publishing results; media files; view, like, comment and follower counts; plan, usage and billing totals. Where the person uses the Inbox: comments on their posts and DMs to their Instagram account or Facebook Page, with the other person's username. It is needed to schedule, publish and report on posts and to send replies the person approves. Muse never receives the person's Post Social password or the access tokens of their social accounts.

**What does Post Social receive from Muse?**
The tool calls and their inputs (captions, times, media links, reply text) and an OAuth token that identifies the connection. We do not receive the person's Muse conversation or Meta account details.

**How is it protected?**
TLS in transit. The database is encrypted at rest on AWS (United States) and accepts no connection from outside our private network. Social platform tokens are encrypted again with AES-256-GCM. OAuth tokens and API keys are stored as one-way hashes. Each workspace's data is separated by access rules in the database. Access tokens last 1 hour; refresh tokens are replaced on each use and the connection is ended if an old one is reused. Every action is recorded with the name of the app that did it.

**Who is it shared with?**
The social platform a post or reply is sent to, at the person's request. Service providers that run Post Social: Amazon Web Services (database, backend, logs, backups), Cloudflare R2 (media), Vercel (website), Stripe (payments), Resend (email), PostHog (product analytics, with text and media hidden), Crisp (support chat), ScrapeCreators (public counts). Data is never sold, used for advertising or used to train AI models.

**How long is it kept?**
Until the person deletes it or closes their workspace. Comments on LinkedIn Pages are kept at most 48 hours. Server logs are kept 30 days.

**How is it deleted?**
The person can disconnect Muse at any time in Post Social (Connect your AI), which ends its tokens at once. Disconnecting a social account deletes its tokens and revokes access at the platform. Deleting the workspace removes its data. Requests also go to support@postsocial.xyz or https://www.postsocial.xyz/data-deletion.

**Sensitive data?**
None is asked for. Post captions and messages are whatever the person writes. No payment card data passes through the connector.

## Tool classification (guidelines 3.2 and 5.6)

22 read, 16 write, 15 sensitive write. A tool that can do both takes the higher level. The same labels are on https://www.postsocial.xyz/docs/tools and in https://www.postsocial.xyz/llms.txt, for all 53 tools.

| Tool | What it does | Level | Why sensitive |
|---|---|---|---|
| `get_workspace` | Who am I | Read |  |
| `list_social_accounts` | List connected accounts | Read |  |
| `request_connect_link` | Get a link to connect an account | Read |  |
| `list_profiles` | List profiles | Read |  |
| `create_profile` | Create a profile | Write |  |
| `update_profile` | Edit a profile | Write |  |
| `delete_profile` | Delete a profile | Write |  |
| `move_account_to_profile` | Move an account to a profile | Write |  |
| `set_tiktok_delivery` | Choose how AI posts reach a TikTok account | Write |  |
| `disconnect_account` | Disconnect an account | Sensitive write | Revokes Post Social's access to a social account and cancels its scheduled posts |
| `list_media` | List media | Read |  |
| `get_media` | Get one media item | Read |  |
| `import_media` | Import media from a link | Write |  |
| `start_media_upload` | Start uploading a file | Write |  |
| `finish_media_upload` | Finish an upload | Write |  |
| `delete_media` | Remove media from the library | Write |  |
| `validate_post` | Check a post before sending | Read |  |
| `create_post` | Create a post | Sensitive write | Publishes or schedules a public post (a draft only when no time is given) |
| `list_posts` | List posts | Read |  |
| `get_post` | Get a post | Read |  |
| `update_post` | Edit a post | Sensitive write | Changes what a scheduled post will say or where it goes |
| `publish_post` | Send a draft | Sensitive write | Sends a draft to the social platforms |
| `reschedule_post` | Move a scheduled post | Sensitive write | Changes when a scheduled post goes public |
| `cancel_post` | Cancel a post | Write |  |
| `retry_post` | Retry a failed post | Sensitive write | Sends a failed post again |
| `mark_post_published` | Mark a failed post as published | Write |  |
| `delete_post` | Delete a draft | Write |  |
| `get_usage` | Usage and plan limits | Read |  |
| `get_billing` | Billing, X spending and automated DMs | Read |  |
| `set_x_monthly_limit` | Set the monthly X limit | Sensitive write | Changes the most the person can be charged for X posts in a month |
| `set_automation_monthly_limit` | Set the monthly limit for automated DMs | Sensitive write | Changes the most the person can be charged for automated DMs in a month |
| `list_analytics` | Post stats | Read |  |
| `get_analytics_overview` | Account stats overview | Read |  |
| `get_post_analytics` | One post's stats over time | Read |  |
| `refresh_analytics` | Refresh stats now | Write |  |
| `list_post_results` | Publishing results | Read |  |
| `list_automations` | Comment-to-DM automations | Read |  |
| `get_automation` | One automation and its activity | Read |  |
| `create_automation` | Set up comment-to-DM | Sensitive write | Starts automatic DMs to people who comment a keyword |
| `update_automation` | Change or pause an automation | Sensitive write | Changes or restarts automatic DMs |
| `delete_automation` | Delete an automation | Write |  |
| `list_automation_posts` | Posts an automation can answer | Read |  |
| `list_conversations` | DMs | Read |  |
| `get_conversation` | One DM conversation | Read |  |
| `send_message` | Reply to a DM | Sensitive write | Sends a DM to another person |
| `update_conversation` | Mark a conversation done or archive it | Write |  |
| `list_comments` | Comments on your posts | Read |  |
| `reply_to_comment` | Reply to a comment | Sensitive write | Posts a public reply |
| `dm_commenter` | DM a commenter | Sensitive write | Sends a DM to a person who commented |
| `hide_comment` | Hide or unhide a comment | Sensitive write | Hides or shows another person's comment |
| `delete_comment` | Delete a comment | Sensitive write | Deletes a comment on the platform, which can't be undone |
| `list_contacts` | Contacts | Read |  |
| `update_contact` | Edit a contact | Write |  |

The comment, DM, contact and automation tools appear only for workspaces that use the Inbox. The stats tools appear where stats are switched on (they are in production).

Status handling: a post is `draft`, `awaiting_approval`, `approved`, `scheduled`, `processing`, `published`, `partially_published`, `failed` or `cancelled`. `create_post` and `publish_post` return the post with its status; a post counts as live only when `list_post_results` shows `published` with a live link. `retry_post` sends again only the destinations that failed, so nothing is posted twice. Writes over REST accept an `Idempotency-Key` header.

## Reviewer test accounts (guidelines 5.5)

The form does not ask for these, so they are needed only when Meta asks during review. Aki creates them and gives Meta the logins himself, never through this repo. Meta's rule: no SMS or email codes, no magic links, no developer help, and the accounts must keep working for as long as the connector is listed.

- Two Post Social accounts with email and password (not Continue with Google), each with its email confirmed once at sign-up. After that, sign-in is email and password only.
- Each in its own workspace, with throwaway social accounts connected: Bluesky and Threads at least, plus an Instagram account or Facebook Page so the comment and DM tools can be tried. Posts from sensitive tools go out for real, so these must not be real brand accounts.
- At least one scheduled post, a few published posts with stats, and one draft.
- Leave X out, or say in the notes that X needs a card and is charged per post.
- Sign-in instructions for the form: "Open the connector's sign-in link, enter the email and password, choose Read and post (or Read only), and press Allow Muse."
- No checkout exists, so there is nothing to test without real charges. The two limit tools only change a cap.

## What Aki types himself

- The portal login, his legal name and his work email.
- Business verification for Pentridge Media LLC, when Meta asks (the guidelines ask for business details and evidence; third-party reports say it runs through Persona). The form itself does not ask.
- The reviewer accounts' emails and passwords, when Meta asks for them, and only in a field or channel Meta provides.
- The three boxes on step 3, which include accepting the Muse Connector Terms, and the "Submit for review" button.

## What changed since the Nov 29 sheet

| Sheet said | Live pages say (2026-12-06) |
|---|---|
| Report incidents within 48 hours | "Promptly notify Meta of any security incident." No hour count. |
| OAuth with PKCE or an API key | "OAuth client credentials or an API key." PKCE is not named on Meta's pages; Meta's own test client is a public client, which implies it. |
| Review in weeks to months, 2,000+ in the queue | Meta gives no timeline and says it cannot answer status questions. The 2,000 figure is from September, by way of a competitor's blog. That competitor (PostFast) submitted on Sept 19 and was still in review on Nov 2. |
| No social scheduler listed | Still what the third-party list says as of Nov 2. Meta publishes no public list, so I could not confirm it. |
| Not in the sheet | Offer a read-only connection. Access can be removed after 28 days without use. Changing what the connector does needs a new review. Meta may audit once a year. Either side can end it with 30 days' notice. |

## Open decisions

The points Aki still has to decide before submitting are on the Linear issue PEN-55.
