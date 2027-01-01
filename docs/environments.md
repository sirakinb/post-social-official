# Environments

| | Prod | Dev |
|---|---|---|
| Website | https://www.postsocial.xyz (Vercel Production) | https://dev.postsocial.xyz (Vercel Preview, branch `dev`), and a preview per feature branch |
| API | `https://api.postsocial.xyz` | `https://api-dev.postsocial.xyz` |
| Worker | `postsocial-prod-worker` | `postsocial-dev-worker` |
| Database | Its own private Postgres 15 | Its own private Postgres 15 |

The API, the worker and the database run on AWS (account 039612844713, us-east-1); the website
runs on Vercel. What runs where, and the names of every setting: `infra/README.md`.

What the website needs in Vercel, per environment (names only, never values in git):

| Variable | Preview | Production |
|---|---|---|
| `NEXT_PUBLIC_APP_ENV` | `development` | `production` |
| `SIGN_IN_URL` | `https://api-dev.postsocial.xyz/auth` | `https://api.postsocial.xyz/auth` |
| `API_BASE_URL` | `https://api-dev.postsocial.xyz/api` | `https://api.postsocial.xyz/api` |
| `CONNECTIONS_BASE_URL` | `https://api-dev.postsocial.xyz/connections` | `https://api.postsocial.xyz/connections` |
| `FUNCTIONS_BASE_URL` | `https://api-dev.postsocial.xyz/functions` | `https://api.postsocial.xyz/functions` |
| `INTERNAL_PROXY_SECRET` | the one in AWS dev's API settings | the one in AWS prod's API settings |
| `NEW_SEO_KEY` | not set | the key from New SEO's AI crawlers page |

Previews show an amber badge with the environment and the API they use; production shows none.
On your machine these go in `.env.local`, which is gitignored. Never commit it.

## Deploying to dev

Every push to `dev` that touches the backend deploys AWS dev by itself
(`.github/workflows/deploy-aws-dev.yml`): it builds the two images, applies new migrations,
rolls the API and the worker, and checks they answer. The dev website builds on Vercel. A Vercel
preview never deploys the backend.

Production releases only from `main` (the `Production` environment accepts no other branch), and
`main`, `staging` and `dev` only take pull requests that pass the checks. Releases go out on Aki's
go-ahead.

## Dev to prod

**Releases run on GitHub Actions** (`.github/workflows/release.yml`): every push to `main`
(the "Release to production" PR, merged with the owner's OK) builds the API and worker images,
applies the migrations, rolls both services on AWS prod, deploys the website, then checks each
answers. The merge is the confirmation. It needs one repository secret, `VERCEL_TOKEN`; it signs
in to AWS with GitHub's own identity. A failed step stops the run, and the website never goes out
ahead of the backend. Fix and re-run it from the Actions tab (it's safe to re-run: migrations
already applied are skipped and deploys replace the last one).

Git is the source of truth. Schema changes are SQL files in `migrations/`, applied
in order to dev, then to prod, exactly the same files.

1. **Write the change on a feature branch.**
   `npm run db:new -- <name>` creates `migrations/<version>_<name>.sql`.
2. **Test it on your machine.** `npm run db:local` brings a local Postgres up to date with it,
   and `npm run test:pg` runs the database tests there.
3. **Review.** Push, open a pull request into `dev`, CI runs the same checks. Merging applies the
   migration to AWS dev.
4. **Release.** The "Release to production" PR applies it to prod. Prod has 7 days of automatic
   backups and a nightly dump ("Nightly backups to S3").
5. **The web app.** Previews use AWS dev and build only when someone will look at
   them (`scripts/vercel-ignore.mjs`): `dev` builds after each merge unless nothing the
   website uses changed (worker, migrations, functions, tests, docs), or whenever the merge's
   message contains `[preview]` (the way to pick up a changed Vercel setting); a feature branch
   builds only when its latest commit message contains `[preview]`; `staging` never
   builds. Vercel itself doesn't deploy production on a merge (set in `vercel.json`): the
   release workflow does, after the backend. By hand: `npm run deploy:prod`, which refuses to
   run unless you are on a clean `main` that matches GitHub.

Rules:
- Never edit a migration that has been applied anywhere. Write a new one.
- Never change a schema by hand. If it happens, write a migration that matches, so dev and prod
  stay identical.
- Data never moves between environments. Dev uses its own test data.

### Pages left open across a release

Vercel keeps answering a page with the website version it was opened on (Skew Protection,
Project → Settings → Advanced) for 7 days after that version was deployed. It was 12 hours
until 2026-12-28. After that a button's request fails, and `src/lib/beta/answered.ts` unlocks
the button and shows a short note next to it.

- The API must keep working with website versions up to 7 days old: add the new shape, release,
  and remove the old one a week later.
- A release that fixes a security problem in the website must also cut off older versions: in
  Vercel, open that deployment's menu and set it as the Skew Protection Threshold.

### Undoing a release

A build that doesn't start is undone by AWS itself, and the release stops before the website
changes. These steps are for a release that started fine and turned out to be wrong. Undo only
the part that is wrong. Prod steps wait for Aki's word, like any release.

1. **The website.** In Vercel, open the project's Deployments, find the last good production
   deployment, open its menu and choose Instant Rollback (or `vercel rollback <deployment>`).
   It takes effect in seconds and builds nothing. After a rollback Vercel stops pointing the
   domain at new production deployments, so once the fix is released, promote that deployment by hand
   (Promote to Production) and check the site shows it.
2. **The API and the worker.** Signed in to AWS (`aws login --profile postsocial`), put the
   last good commit's images back, from any checkout:

   ```bash
   AWS_PROFILE=postsocial AWS_REGION=us-east-1 node scripts/aws-deploy.mjs prod <full commit SHA of the last good release>
   ```

   The registry keeps about the last 50 builds (dev's and prod's together, roughly two weeks).
   Its migration step changes nothing: an older build only knows older migrations, and those
   are already applied.
3. **The database.** Migrations are never undone by running them backwards. Write a new
   migration that puts things right and release it. Because of this, a migration must leave the
   previous build working: add first, release, and remove what is no longer used in a later
   release. Only when data itself was lost or damaged, restore a copy from before it happened
   ("Restoring" below) and carry back what is missing.
4. **Then fix `main`.** Revert the pull request and release that. Until `main` holds the fix, the
   next release brings the problem back.

## Looking at the data

The databases on AWS have no public address, so there is no dashboard with a table browser.
To look at tables and rows from your own machine:

```bash
npm run db:view -- prod            # or dev; add --psql to open psql instead of using an app
```

It starts a small task inside our network (`postsocial-<env>-tunnel`), has AWS's session
service carry one local port through it to the database, and prints what to type into a
database app (TablePlus, Postico, DBeaver): `127.0.0.1`, port 54320 for prod or 54321 for
dev, the login `app_viewer`, the database `postsocial`, SSL required. The password goes on
the clipboard, never on the screen; save it in the app the first time. Leave the command's
window open while you look, and press Ctrl+C to close: the task stops, and stops by itself
after four hours if forgotten.

- **What `app_viewer` can do:** read every table in `public`, and the list of people
  (`auth.users`). It can't change anything, and it can't read sessions, password hashes or
  emailed codes (`database/viewer.sql`, run after the migrations on every deploy).
- **What you need once:** your own AWS sign-in (the `postsocial` profile) and AWS's Session
  Manager plugin.
- **Its password** is made up inside AWS (`postsocial/<env>/database-viewer`). To change it:
  change the value there, then run a deploy, which gives the database the new one.

## Nightly backups to S3

The prod database on AWS keeps 7 days of its own automatic backups. On top of that we keep
dumps in our own bucket, which outlive the database and can be loaded into any Postgres.

- **What runs:** the task `postsocial-prod-backup`, inside our network (the database accepts
  no connection from anywhere else). Its first container dumps the whole database with
  `pg_dump` in a read-only session and checks the dump holds real data: a wiped or empty
  database fails the run instead of saving an empty file. Its second container uploads the
  file, and only starts if the first one succeeded. Code: `infra/aws/lib/backup-stack.ts`,
  `database/backup-dump.sh`, `database/backup-upload.sh`.
- **When:** AWS starts it every night at 08:17 UTC (about 3am US Eastern). Not GitHub:
  GitHub runs this repository's schedules only a few times a day.
- **Where it goes:** `s3://postsocial-backups-039612844713` (us-east-1):
  `daily/postsocial-prod-<date>.dump`, kept 30 days, and on the 1st of each month
  `monthly/postsocial-prod-<month>.dump`, kept 12 months. The bucket is private, encrypted and
  versioned; S3 deletes old files by itself. The task's role can add files to those two
  folders and nothing else: it can't read, list or delete them.
- **If a run fails:** AWS sends a message to the topic `postsocial-prod-alerts`. Who gets it
  is a subscription added by hand in the AWS console (SNS), so no address is in this repo.
  The run's output is in the log group `/postsocial/prod/api`, streams starting
  `backup-dump` and `backup-upload`.
- **By hand:** Actions tab, "Back up prod database", Run workflow; tick "monthly" to also
  save a monthly copy. It signs in as `postsocial-github-backup` (trusts only `main`), which
  can start that one task and watch it. Or, signed in to AWS:
  `node scripts/aws-backup.mjs prod`.
- **History:** until 2026-11-27 this job dumped the old backend's prod database from a GitHub
  runner. The file `daily/postsocial-prod-2026-11-26.dump` was the last of those (PEN-168).

### Restoring

Restoring never changes the live database: both ways make a new one beside it.

- **To a moment in the last 7 days** (AWS's own backups; use this first). It makes a new
  database as prod was at that moment, to within about five minutes of now:

  ```bash
  aws rds restore-db-instance-to-point-in-time --profile postsocial \
    --source-db-instance-identifier postsocial-prod --target-db-instance-identifier postsocial-restore \
    --restore-time <2026-01-31T14:00:00Z> --db-instance-class db.t4g.micro \
    --db-subnet-group-name <prod's> --vpc-security-group-ids <prod's> --db-parameter-group-name <prod's> \
    --no-publicly-accessible
  ```

  `aws rds describe-db-instances --db-instance-identifier postsocial-prod` shows the three
  names marked "prod's". The logins and passwords are the same as prod's. Copy back what is
  missing, or, if prod itself is gone, point the services at the new address (`DATABASE_HOST`
  in `infra/aws/lib/services-stack.ts`; leave the data stack, which owns the database, alone).
- **From a nightly file** (older than 7 days, or if the AWS database and its backups are gone):
  the steps below.

**Tested on 2026-12-28, both ways.** The point-in-time copy was ready 8 minutes after asking,
with all 64 tables, the same access rules, functions and indexes as prod, and the same row
counts apart from what had been added since. That night's file loaded into an empty database in
43 seconds with no errors and the same structure. The temporary copy was then deleted. Test
again after a big change to the database setup, or every six months.

To restore a file, sign in to AWS as an admin (`aws login --profile postsocial`), download a file and
load it into an empty Postgres 15 database. The access rules name our logins and roles, so on
a brand-new server create those first (the `CREATE ROLE` lines at the top of
`database/bootstrap.sql`); a server restored from prod already has them:

```bash
aws s3 ls s3://postsocial-backups-039612844713/daily/ --profile postsocial
aws s3 cp s3://postsocial-backups-039612844713/daily/postsocial-prod-<date>.dump . --profile postsocial
pg_restore --no-owner --no-privileges --dbname "<target database address>" postsocial-prod-<date>.dump
```

The dump holds every schema (`public`, `auth`, `app_meta`). Add `--schema=public` to restore
only the app's tables. It holds people's data: delete local copies when done.

## How much traffic it takes

`node scripts/aws-load-test.mjs` calls AWS dev with more and more callers at once (dev only; it
saves nothing). On 2026-12-28, with dev's one API container (a quarter of a processor) and its
smallest-size database:

| Callers at once | Service alone | Service and one database trip |
|---|---|---|
| 10 | 509 a second, 95% within 33 ms | 405 a second, 95% within 46 ms |
| 50 | 1,044 a second, 95% within 90 ms | 638 a second, 95% within 102 ms |
| 100 | 1,134 a second, 95% within 112 ms | 644 a second, 95% within 199 ms |

Nothing failed. Prod runs two API containers and had at most about 7,100 requests in a whole day
that month. This measures the service and its database connections, not heavy pages, uploads or
publishing, and one person or key is held to 120 calls a minute anyway (`backend/lib/rate-limit.ts`).

## Node API service

The API is one Node service (`backend/server.ts`, `backend/service.ts`). It mounts the four
handlers in `backend/functions/` (`api`, `connections`, `media`, `posts`); each one's settings
are read in its `deps.ts`.

| Path on the service | What it is |
|---|---|
| `/api/...` | REST API, MCP server, OAuth for AI apps, Stripe webhook, tracked links |
| `/connections/...` | Connecting accounts, platform callbacks, Meta's calls |
| `/media`, `/posts` | Media and post actions (also at `/functions/media` and `/functions/posts`, the paths the web app uses) |
| `/healthz` | The service is up. The load balancer's check; it doesn't touch the database |
| `/readyz` | The service can reach the database. Checked after a deploy |

**Database.** The service and the worker talk to Postgres directly (`backend/lib/database.ts`).
`database/bootstrap.sql` creates the `auth` schema and the roles our migrations name, and
`backend/migrate.ts` applies `migrations/` in order.

| Setting | Login | Used by |
|---|---|---|
| `DATABASE_URL` | `app_admin`: every session runs as `project_admin`, which owns the tables | The API's own checks and the worker |
| `DATABASE_USER_URL` | `app_user`: every session runs as `authenticated`, so the access policies apply, and it can't become `project_admin` | Queries for one signed-in person (`userSql`) |
| `DATABASE_OWNER_URL` | The database's owner | Setup and migrations only (`migrate.mjs`), never the running service |
| (none: used by hand) | `app_viewer`: can only read, and not the sign-in tables | A person looking at the data ("Looking at the data" above) |
| `DATABASE_CA_FILE` | | AWS's certificate bundle for RDS; the images set it. Connections are always encrypted and checked, except to a database on the same machine |

On AWS there is no connection string. The containers get the address in parts
(`DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`) and only the password from Secrets
Manager: `DATABASE_PASSWORD` for `app_admin`, and for the migration task
`DATABASE_OWNER_USERNAME` and `DATABASE_OWNER_PASSWORD`. Every other setting arrives as one
JSON object in `SETTINGS_JSON` (the secret `postsocial/<env>/api` or `/worker`), which the
service spreads into its environment at start; anything set on the container itself wins.

**Deploying to AWS dev.** `.github/workflows/deploy-aws-dev.yml` runs on every push to `dev`
that touches the backend, once the repository variable `AWS_DEV_DEPLOY` is `on`. It builds
the two images, runs the migration task inside the network, rolls the API and the worker
(`scripts/aws-deploy.mjs`), and checks `https://api-dev.postsocial.xyz` answers. A build
that doesn't come up healthy is rolled back by AWS and fails the run. Setting an environment
up the first time: `infra/aws/README.md`.

**Prod runs on AWS (since 2026-11-26, about 8 pm US Eastern).** www.postsocial.xyz signs
people in, reads and writes through `https://api.postsocial.xyz` (two API containers, one
worker, its own Postgres). What prod's website has in Vercel (Production): `SIGN_IN_URL`,
`API_BASE_URL`, `CONNECTIONS_BASE_URL`, `FUNCTIONS_BASE_URL` on that address, and the
`INTERNAL_PROXY_SECRET` it already had. AWS prod's settings add
`CONNECTIONS_PUBLIC_URL=https://www.postsocial.xyz`, so platforms come back to our domain
(Bluesky accounts reconnect once). Stripe's webhook and Meta's three webhooks (Instagram,
Pages, Threads) call `https://www.postsocial.xyz/stripe/webhook` and `/meta/webhooks`. A
release needs the repository variable `AWS_PROD_DEPLOY=on`.

**Dev runs on AWS too (since 2026-11-26).** dev.postsocial.xyz and every feature-branch preview
sign people in, read and publish through `api-dev.postsocial.xyz`, and there is one dev worker.
Never start a second worker on an environment: two on the same accounts would both renew the
same platform tokens. The branch `dev` also has `ADMIN_EMAILS` in Vercel (it only shows our
admins the link to billing across all customers; the same list in AWS dev's API settings is what
lets them open it). AWS dev's settings also hold `CONNECTIONS_PUBLIC_URL`
(`https://dev.postsocial.xyz`), so platforms send people back to our own domain, and TikTok's
test app (the live app can't take a dev address without a review). On a feature-branch preview,
email sign-in works; connecting accounts and Continue with Google end on dev.postsocial.xyz or
are refused, because platforms only know that address.

**Sign-in.** The service runs sign-in itself (Better Auth, `backend/lib/auth`), with the
`AUTH_SECRET` it is given on AWS:

- People stay in `auth.users` with the ids they always had. Beside them are `auth.accounts`
  (a password's hash, or a Google link), `auth.sessions` and `auth.verifications` (emailed
  codes, stored hashed). `database/bootstrap.sql` creates them.
- Passwords are bcrypt hashes. `database/migrate-auth.sql` carried the records from before the
  move to AWS over; the migration task still runs it on every deploy, and it changes nothing
  when there is nothing to carry.
- An email is confirmed, and a password reset, with a 6-digit code sent through Resend
  (`backend/lib/auth/emails.ts`): good for 10 minutes and 5 tries. Sessions last 30 days,
  extended while in use.
- The routes live under `/auth` and answer only our website's server (the shared
  `INTERNAL_PROXY_SECRET`), which checks the attempt limits before each call. A browser
  never talks to them. Only the routes listed in `backend/lib/auth/auth.ts` exist.
- **Continue with Google.** On whenever the API has
  `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (the same "Post Social Web" client YouTube
  uses) and `CONNECTIONS_PUBLIC_URL`. Google sends people back to the website's
  `/beta/auth/google`, which must be an authorized redirect URI on that client for each
  site address (`https://www.postsocial.xyz/beta/auth/google`,
  `https://dev.postsocial.xyz/beta/auth/google`). That page finishes only a trip its own
  browser started (the `ps_google_trips` cookie, the last three) and hands Google's
  one-time code to the API. A try that fails goes back to the sign-in page with the place
  the person was headed kept, and its reason is recorded without personal details: a
  `google sign-in failed: reason=…` line in the website's logs and the PostHog event
  `google_sign_in_failed`. It asks for name and email only and keeps none of Google's tokens. A Google email
  joins an existing account only when Google and our own records both say it's confirmed;
  a new email gets an account only while sign-up is open (`PUBLIC_SIGNUP=on`). To hide the
  button without a deploy of code, set `GOOGLE_SIGN_IN=off` in the environment's web
  settings and rebuild.
- The website finds sign-in at `SIGN_IN_URL` (`src/lib/sign-in/`) and must point at the same API
  everywhere, because the session is only good there: `API_BASE_URL`, `CONNECTIONS_BASE_URL`,
  `FUNCTIONS_BASE_URL` (for posts and media) and `INTERNAL_PROXY_SECRET`. The browser holds one
  cookie, `ps_session`, which page scripts can't read.
- **Page reads.** The app's pages get what they show from our API (`backend/lib/api/pages.ts`:
  one action per page, each checking the person belongs to the workspace).

Without `AUTH_SECRET`, nobody can sign in through the service (API keys and AI app sign-ins
still work; they live in our database).

**On your machine** (needs Docker):

```bash
npm run db:local      # a Postgres 15 set up like the AWS one, with every migration
npm run test:pg       # the backend's database tests on it (all of backend/tests)
npm run api:build     # backend/dist: server.mjs, migrate.mjs and the SQL they read
docker build -t postsocial-api backend
```

`scripts/local-database.sh reset` starts the local database again from nothing; `stop` removes it.

## What's-new emails

A short email from Aki when something major ships: a few changelog entries, one line each,
and a button to the changelog (`backend/lib/update-emails.ts`). Same sender, look, footer
and unsubscribe as the nudge emails, and the worker sends both (off unless `NUDGE_EMAILS`
is `on`).

- **To send one:** add an entry to `UPDATE_EMAILS` with a new `id`, the `sendAt` time and
  the items (each title must be a changelog entry's title), and release it. The pull
  request is where Aki reads the wording; the release is his go-ahead. Nothing sends
  before `sendAt`.
- **Who gets it:** each workspace's owner who signed up before `sendAt`, has a confirmed
  email and hasn't unsubscribed. Once per person (`public.email_updates`), copied blind to
  Aki like every email.
- **Old ones never go out:** an email only sends in the week after its `sendAt`. Never
  reuse or change the `id` of one that has been sent.
- **Pacing.** Resend allows 10 requests a second for the whole team, on every plan, and
  sign-in codes share it. The worker's sender (`resendSender` in `backend/lib/nudges.ts`)
  sends one email at a time, four a second, and tries again when Resend says it is going too
  fast. When an email isn't sent, the worker's log says why ("email not sent", with the
  status and Resend's name for it, such as `rate_limit_exceeded` or `daily_quota_exceeded`),
  never the address. The free Resend plan stops at 100 emails a day, sign-in codes included.

## Accounts

People sign up themselves at `/beta/signup`, with an email or Google, while `PUBLIC_SIGNUP=on`
is set for the website. A test account on dev is made the same way, on dev.postsocial.xyz.

## TikTok sign-in and photo posts

- **Sign-in address.** TikTok sends people back to our own page,
  `https://www.postsocial.xyz/oauth/tiktok/callback` (`src/app/oauth/tiktok/callback/route.ts`,
  approved 2026-11-20), which hands the sign-in to `/beta/connect/finish` like YouTube's. Prod's
  `TIKTOK_REDIRECT_URI` holds that address.
- **Photo posts.** TikTok fetches photos itself, only from a verified domain and without
  following redirects, so it reads them from `https://www.postsocial.xyz/tiktok-media/...`
  (the website passes a signed storage link through). `postsocial.xyz` is verified in
  TikTok's portal for both the live app and the sandbox (TXT records on the root domain;
  `www` is a CNAME and can't hold one). Dev uses the same website address.

## Old addresses still to remove

The backends before AWS are gone from this repo. PEN-168 switches them off: before that, take any
`insforge.app` or `convex.site` address out of the platform dashboards (TikTok, LinkedIn, X, Meta,
Google). The Convex deployment `vibrant-donkey-218` runs only a small forwarder, whose code left
the repo with PEN-167.

## LinkedIn sign-in

- **Secrets.** `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`, on the `connections`
  function (sign-in, disconnect) and the worker (posting), in each environment.
- **Redirect URLs** (LinkedIn app, Auth tab): `{CONNECTIONS_BASE_URL}/oauth/linkedin/callback`
  for dev and prod, on our own domain ("Platform addresses on our own domain").
- **Permissions.** `openid`, `profile` and `w_member_social`: posting to the member's own
  profile. Company Pages need the separately reviewed Community Management API
  (`w_organization_social`). Without a refresh token, access lasts 60 days and the account
  is flagged to reconnect when it runs out.

## Bluesky sign-in

Bluesky has no developer app to register. Our app is described by a page we serve, and
that page's address is our client id:
`{CONNECTIONS_PUBLIC_URL}/oauth/bluesky/client-metadata.json`, i.e.
`https://www.postsocial.xyz/oauth/bluesky/client-metadata.json` on prod and
`https://dev.postsocial.xyz/oauth/bluesky/client-metadata.json` on dev (with our public key
at `/oauth/bluesky/jwks.json`). Where `CONNECTIONS_PUBLIC_URL` isn't set, the code falls back
to `CONNECTIONS_BASE_URL` (`backend/lib/connections/addresses.ts`). Bluesky only renews
tokens under the client id they were issued to, so changing the client id makes every
Bluesky account reconnect once; this happened to accounts connected before the move to AWS
(2026-11-26). It uses the official atproto OAuth (pushed requests, PKCE, DPoP-bound tokens,
`private_key_jwt`), so nobody types a password into Post Social.

- **Secret.** `BLUESKY_CLIENT_JWK`: an ES256 private key as a JWK with a `kid`, one per
  environment, in the API's and the worker's settings (`postsocial/<env>/api` and
  `postsocial/<env>/worker`). Replacing it signs every Bluesky account out (their tokens are
  tied to our key), so people reconnect.
- **Permissions.** `atproto transition:generic`: post and upload media for the account.
  Access lasts minutes and is renewed when used; each refresh token works once, so the
  worker holds the credential's lease while renewing.
- **Accounts.** Connecting asks for the handle, which finds the account's own server;
  left empty, sign-in starts at bsky.social.

## X sign-in

- **App** (console.x.com, the project's app → User authentication settings): app
  permissions **Read and write**, type **Web App, Automated App or Bot** (a confidential
  client), callback URLs `{CONNECTIONS_BASE_URL}/oauth/x/callback` for dev and prod
  (on our own domain: "Platform addresses on our own domain"), website
  `https://www.postsocial.xyz`.
- **Secrets.** The OAuth 2.0 `X_CLIENT_ID` and `X_CLIENT_SECRET` (not the API key and
  secret), on the `connections` function and the worker, in each environment.
- **Permissions.** `tweet.read tweet.write users.read media.write offline.access`. Access
  lasts two hours and is renewed when used; each refresh token works once (lease, as for
  Bluesky).
- **Cost.** X bills the app's prepaid credits per request: about $0.015 per post and $0.20
  for a post with a link, $0.01 for the profile read at each connection, $0.005 per image
  description. No stats are read (reads are billed too). Set a spending cap in the
  console. When credits run out, posts fail with a plain "X credits ran out" message.

## Platform addresses on our own domain

Platforms can call us on the website's domain instead of the backend's, so the backend can
move hosts without anything changing in a platform's dashboard. The website forwards these
paths (`next.config.ts`, from `CONNECTIONS_BASE_URL` and `API_BASE_URL` in the web
environment, read at build time):

| Path on the website | Goes to | Used by |
|---|---|---|
| `/oauth/{instagram,facebook,threads,linkedin,x,bluesky}/callback` | `connections` function | Sign-in callbacks |
| `/oauth/youtube/callback`, `/oauth/tiktok/callback` | pages on the website (no forwarding) | Google and TikTok sign-in |
| `/oauth/bluesky/client-metadata.json`, `/oauth/bluesky/jwks.json` | `connections` function | Bluesky's client id and our public key |
| `/meta/data-deletion`, `/meta/data-deletion/status`, `/meta/deauthorize`, `/meta/webhooks` | `connections` function | Meta (Facebook, Instagram, Threads) |
| `/stripe/webhook` | `api` function | Stripe |

Forwarding alone changes nothing: platforms keep using the backend's address until the
`CONNECTIONS_PUBLIC_URL` secret is set (the website's address with no path:
`https://www.postsocial.xyz` on prod, `https://dev.postsocial.xyz` on dev). Once set, the
`connections` function and the worker give platforms our domain for sign-in callbacks, the
Bluesky client id and Meta's deletion status link.

Switching an environment, dev first:

1. Deploy the website with the forwarding rules.
2. In each platform's dashboard, **add** the new address next to the old one:
   - **Meta** (Facebook, Instagram and Threads apps): the three redirect addresses
     `/oauth/facebook/callback`, `/oauth/instagram/callback`, `/oauth/threads/callback`; the
     data deletion address `/meta/data-deletion`; the deauthorize address `/meta/deauthorize`.
     A webhook subscription holds one address, so `/meta/webhooks` replaces the old one (same
     verify token, `META_WEBHOOK_VERIFY_TOKEN`).
   - **LinkedIn:** `/oauth/linkedin/callback`. **X:** `/oauth/x/callback`.
   - **Google (YouTube):** nothing; it is already on our domain.
   - **TikTok:** nothing to add; set `TIKTOK_REDIRECT_URI` to
     `https://www.postsocial.xyz/oauth/tiktok/callback` once TikTok has approved it.
   - **Bluesky:** nothing to register. Its client id is the metadata address, so changing it
     makes us a new app to Bluesky: every Bluesky account has to reconnect once.
3. Set `CONNECTIONS_PUBLIC_URL` on that environment, then redeploy the `connections` function
   and the worker together (Bluesky tokens only renew under the client id they were issued to).
4. Connect one account per platform to check.
5. **Stripe**, separately: edit the existing webhook endpoint in Stripe's dashboard and change
   its address to `/stripe/webhook` on our domain. Editing an endpoint keeps its signing
   secret, so `STRIPE_WEBHOOK_SECRET` stays as it is. (Creating a new endpoint instead would
   come with a new signing secret.) To go back, edit the address back.

To go back, delete `CONNECTIONS_PUBLIC_URL` and redeploy; the old addresses are still
registered. Remove them from the dashboards only after the backend has moved. When the backend
moves, change `CONNECTIONS_BASE_URL` and `API_BASE_URL` in the web environment and redeploy the
website; nothing changes for the platforms.

## Media storage, functions and the worker

| | Dev | Prod |
|---|---|---|
| R2 bucket | `postsocial-media-dev` (private) | `postsocial-media-prod` (private) |
| Uploads allowed from | `http://localhost:3333`, `https://post-social-*-app-build-26.vercel.app` | `https://www.postsocial.xyz`, `https://postsocial.xyz` |
| Worker | `postsocial-dev-worker`, 1 GB | `postsocial-prod-worker`, 1 GB |

- Media files live in Cloudflare R2 and are never public: browsers upload with short-lived
  signed part links, and readers get short-lived signed links.
- The R2 key is a Cloudflare token limited to one bucket. It is stored only in the services'
  settings (`R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`), plus
  `WEB_APP_ORIGINS` for the browser origins allowed to call the API.
- The worker (`worker/`) processes media jobs and runs the retention and orphan sweeps. It deploys
  with the API. Its logs are in CloudWatch (`/postsocial/<env>/worker`); failed jobs also keep
  their error in `media_jobs.last_error`.

## REST API and MCP server

The `api` handler serves the REST API (`/v1/...`, description at `/v1/openapi.json`), the
MCP server (`/mcp`) and key management for the web app (`/keys`).

The website gives it public addresses through rewrites in `next.config.ts`:
`https://www.postsocial.xyz/api/v1/...` and `https://www.postsocial.xyz/mcp`. They need
`API_BASE_URL` in the web environment (the table at the top).

Rewrites are read at build time, so redeploy the site after changing it.

People create keys at `/beta/keys`. Test keys (`ps_test_...`) can't publish or schedule,
message anyone or change automations. Keys act only within their own workspace and appear by name in the
audit log. Not yet built: per-key rate limits (Phase 7) and revoking a person's keys when
they leave a workspace (Phase 5C).

## Sign-in for AI apps (OAuth)

ChatGPT, the Claude app, Claude Code, Cursor and other MCP apps can connect by signing in
instead of using a key: add `https://www.postsocial.xyz/mcp` as a connector (use `www`; the
bare domain redirects). The app discovers sign-in from the MCP server's 401 reply, registers
itself, and sends the person to `/oauth/authorize` (the consent page at `/beta/authorize`).
The issuer is the site in `WEB_APP_HOME` (dev: `http://localhost:3333`), so on dev test with
the local site. Discovery, registration, token and revocation addresses are rewrites to the
`api` function, like `/mcp`. Codes last 10 minutes, access tokens 1 hour, refresh tokens 60
days and rotate on every use. The worker's hourly sign-in sweep removes expired codes and
tokens and app registrations that were never approved within 30 days. People disconnect
apps under API keys, Connected apps.

One request is answered without sign-in: `tools/list` on its own, sent with no
`Authorization` header at all. Directories that list MCP servers (mcptry and others) ask for
it that way to show and rate the tools, and it says nothing `/api/v1/openapi.json` doesn't
already say in public. Connecting (`initialize`) and everything else still get the 401, which
is what makes AI apps offer sign-in, and so does any request with a key or token that is
wrong or expired.

## CLI, Claude Code plugin and docs

- `cli/` is the `postsocial` npm package (one bundled file, no dependencies). Build with
  `cli/build.sh`; try it against dev with `node cli/dist/postsocial.mjs --base-url
  http://localhost:3333 <command>`. Its commands come from the server's OpenAPI document.
  **Not published yet:** publishing needs the owner's npm account (`npm login`, then
  `cd cli && npm publish` after a build). It is MIT (`cli/LICENSE`).
- The Claude plugin (MCP server + `post-social` skill, and a marketplace file) lives in its
  own public repo, https://github.com/sirakinb/post-social-claude-plugin, not in this one.
  Claude's plugin directory reads that repo, and it can't be swapped for another after
  submitting. `claude plugin validate . --profile directory` in that repo checks it. People
  install it with `/plugin marketplace add sirakinb/post-social-claude-plugin`, then
  `/plugin install post-social@post-social`. When agent tools change here, update the skill
  there and raise `version` in its `.claude-plugin/plugin.json`.
- `integrations/openai/` is the package for the ChatGPT and Codex plugin directory
  (`npm run plugin:openai` builds the ZIP).
- `integrations/antigravity/` is the plugin for Google's Antigravity Marketplace (a
  manifest, the server address, the `post-social` skill, a README and the logo). It is sent
  as that folder through the partner form linked from antigravity.google/docs/build-plugins.
  `agy plugin validate --strict integrations/antigravity` checks it where the Antigravity
  CLI is installed; `src/lib/antigravity-plugin.test.ts` checks the same rules without it.
  The skill is a copy of the Claude plugin's: change both together, and raise `version`.
- `integrations/plugin-repo/` is the source of a second public repo,
  `sirakinb/post-social-plugin`, for every marketplace that reads a Git repo other than
  Claude's: today Grok Build and Cursor (one manifest, `.cursor-plugin/plugin.json`, plus
  `mcp.json` and the `post-social` skill), the Gemini CLI extension gallery
  (`gemini-extension.json`, which names the server itself and loads the same skill) and the
  Hermes Marketplace (`plugin.json`, with the same `mcp.json` and skill). The
  public repo is only ever written by `npm run plugin:repo -- /path/to/post-social-plugin`,
  which copies the folder and the logo in and stops; review the diff there, commit and push. It refuses to write into the Claude
  plugin's repo. `src/lib/plugin-repo.test.ts` holds the folder to the marketplace's
  checklist and to the tool names in `operations.ts`. Submit at
  cursor.com/marketplace/publish (reviewed by hand). Once listed, a change to the plugin
  is not a new application: push it, then ask Cursor to re-index the repo
  (marketplace-publishing@cursor.com; their Publisher Terms, section 2.1). The Gemini CLI
  gallery (geminicli.com/extensions) takes no application: its crawler lists any public repo
  with `gemini-extension.json` at the root and the GitHub topic `gemini-cli-extension`, and
  re-reads it daily, so a push is all an update needs. Keep its `version` level with the
  other manifest (a test holds them). `gemini extensions validate <checkout>` checks it
  where a current Gemini CLI is installed. The Hermes Marketplace pins one commit of the
  public repo in `plugin-catalog/post-social.yaml` of `NousResearch/hermes-agent`, so a push
  changes nothing there: open a new pull request with the new commit and version. Never
  force-push the public repo, because a pinned commit that disappears is delisted.
  `hermes plugins validate <checkout>` checks it.
- `server.json` at the repo root is our listing on the official MCP Registry
  (https://registry.modelcontextprotocol.io), which other directories copy from. Its name,
  `xyz.postsocial/post-social`, is ours because of a TXT record on `postsocial.xyz`
  (`v=MCPv1; k=ecdsap384; ...`, in Cloudflare); the matching private key is on Aki's Mac at
  `~/.mcp-registry/key.pem` and nowhere else. A published version can't be edited, so to
  change the listing raise `SERVER_VERSION` in `backend/lib/api/mcp.ts` and `version` in
  `server.json` together (a test holds them level), merge, then publish from Aki's Mac after
  the release is live:
  `mcp-publisher validate`, then
  `MCP_PRIVATE_KEY="$(openssl ec -in ~/.mcp-registry/key.pem -noout -text | sed -n '/priv:/,/pub:/p' | sed '1d;$d' | tr -d ' :\n')" mcp-publisher login dns --algorithm ecdsap384 --domain postsocial.xyz`,
  then `mcp-publisher publish`. The tool is `brew install mcp-publisher`.
- `/docs` (setup for Claude, ChatGPT, Claude Code, Cursor, the CLI and REST) and
  `/llms.txt` are generated from the operations list, like the API itself.

### Adding a listing in another directory

1. Read the directory's live submission page first; these programs change often.
2. If it reads a Git repo, add its manifest file to `integrations/plugin-repo/` next to the
   others (most formats sit side by side at a repo root), add its checks to
   `src/lib/plugin-repo.test.ts`, and make sure `scripts/plugin-repo-sync.sh` copies it. If
   it takes an upload, give it its own folder under `integrations/` with a build script and
   a test, like `integrations/openai/`.
3. Keep one skill. When agent tools change, update
   `integrations/plugin-repo/skills/post-social/SKILL.md` (the test fails on a tool name that
   no longer exists; another holds the copy in `integrations/antigravity/` to the same
   text), run `npm run plugin:repo`, and copy the same skill into the Claude plugin's repo
   by hand. ClawHub's copy (`integrations/clawhub/post-social/`) carries the same text after
   its own connect steps, held to it by `src/lib/clawhub-skill.test.ts`; publish it with the
   command in `integrations/listings/submissions.md`.
4. Raise `version` in the manifest for any change people will receive.
5. Nothing is submitted, published or pushed without Aki's go.


## Known limits (security review, 2026-10-05)

- **Dev allows a wildcard origin** for Vercel previews (`WEB_APP_ORIGINS` on dev). A
  stranger could register a matching Vercel name; it only affects dev, which holds test
  data. Prod lists exact addresses only; never add a pattern there.
