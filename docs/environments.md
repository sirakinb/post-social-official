# Environments

| | Prod | Dev |
|---|---|---|
| InsForge | project `post-social` | branch `dev` (schema-only) of `post-social` |
| API base | `https://syydd6ck.us-east.insforge.app` | `https://syydd6ck-zqc.us-east.insforge.app` |
| Dashboard | https://insforge.dev/dashboard/project/33078020-21bd-4dcc-b3b5-c8033c84a097 | branch of the same project |
| Vercel | Production | Preview |

Vercel environment variables (set in the Vercel project, not in git):

| Variable | Preview | Production |
|---|---|---|
| `NEXT_PUBLIC_APP_ENV` | `development` | `production` |
| `NEXT_PUBLIC_INSFORGE_URL` | dev API base | prod API base |
| `NEXT_PUBLIC_INSFORGE_ANON_KEY` | dev anon key | prod anon key |

Previews show an amber badge with the environment and the InsForge host; production shows
none. The old Convex variables (`NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL`,
`CONVEX_SITE_URL`) are no longer read and can be deleted from Vercel.

This folder is linked to **dev** by default. Keys live in `.insforge/project.json` and
`.env.local`, both gitignored. Never commit them.

## Talking to an environment

Always go through the wrapper. It switches the link to prod only for one command,
then switches back to dev.

```bash
scripts/insforge-env.sh dev  db migrations list
scripts/insforge-env.sh prod db migrations list   # asks you to type "prod"
```

On prod, read-only commands (lists, logs, diagnostics, `secrets get`) run from any
branch. Anything that changes prod, such as deploying a function, only runs from a
`main` that matches GitHub. The CLI version is pinned in the script so dev and prod are
changed by the same tool.

Do not use `INSFORGE_PROJECT_ID` to pick an environment: the CLI ignores it for
database commands and silently hits whichever environment is linked.

## Deploying to dev

Dev deploys run from GitHub: Actions → **Deploy to dev** → Run workflow (branch `dev`), then pick
what to deploy (`api`, all functions, migrations, or everything) and optionally a
commit SHA from `dev` (empty: the tip of `dev`). It refuses commits that aren't on `dev`, runs one
at a time (dev is shared), uses only the dev branch's own key (`Development` environment secret
`INSFORGE_DEV_API_KEY`, which the prod backend refuses) with the scripts in their dev-key mode
(`INSFORGE_DEV_DIRECT=1`, which refuses prod), checks the dev API answers, and records the commit
in the run summary. The same commands still work by hand from a Mac (`npm run functions:deploy --
dev <name>`, `npm run db:dev`). A Vercel preview never deploys the backend.

Since 2026-11-26 the dev website (dev.postsocial.xyz) runs on AWS dev, which deploys by itself
on every push to `dev` (see "Node API service"). InsForge dev stays as it was that day: its
functions and migrations are kept level with `dev` for the database tests and for
feature-branch previews, and its worker is stopped. `npm run worker:deploy -- dev` refuses
to run: a second worker would renew the same platform tokens as the one on AWS.

Production releases only from `main` (the `Production` environment accepts no other branch), and
`main`, `staging` and `dev` only take pull requests that pass the checks. Releases go out on Aki's
go-ahead.

## Dev to prod

**Releases run on GitHub Actions** (`.github/workflows/release.yml`): every push to `main`
(the "Release to production" PR, merged with the owner's OK) backs up prod, applies the
migrations already verified on dev, deploys the four functions, the worker and the website,
then checks each answers. Nobody types `prod`; the merge is the confirmation. It needs two
repository secrets, `INSFORGE_USER_API_KEY` (InsForge dashboard → Profile → API Keys) and
`VERCEL_TOKEN`. A failed step stops the run; fix and re-run it from the Actions tab (it's
safe to re-run: migrations already applied are skipped and deploys replace the last one).
The commands below still work from a Mac for a manual release, and still ask for `prod`.

Git is the source of truth. Schema changes are SQL files in `migrations/`, applied
in order to dev, then to prod, exactly the same files.

1. **Write the change on a feature branch.**
   `npm run db:new -- <name>` creates `migrations/<version>_<name>.sql`.
2. **Apply to dev and test.** `npm run db:dev` applies pending migrations to dev, and
   `npm run config:dev` applies `insforge.toml` (sign-up, password policy, redirects).
   `npm run test:db` runs the database tests against dev: they create throwaway users
   and workspaces, check access rules, and delete everything afterwards. They refuse to
   run unless the folder is linked to dev.
3. **Review.** Push, open a pull request, CI runs checks.
   Fix findings, then merge to `main` with the owner's OK.
4. **Promote.** On `main`, in sync with GitHub: `npm run db:promote`. It refuses to
   run from any other branch, refuses if any migration in git was never applied to
   dev, lists what prod is missing, and asks you to type `prod` before applying it.
   Before applying anything it takes a named backup of prod
   (`before-promote-<date>-<commit>`) and waits for it; if the backup fails, nothing is
   applied. InsForge keeps only the latest nightly backup, so this restore point is what
   protects us from a bad migration. `npm run db:backup:prod` takes one by hand (also
   only from a synced `main`).
   InsForge allows 5 manual backups, so promote first deletes the oldest `before-promote-`
   backup when all 5 are taken. Backups made by hand, nightly ones and the Nov 16, 2026
   incident restore point (`KEEP_BACKUPS` in `scripts/lib/backup-rotation.ts`) are never
   deleted.
   It then shows any differences between `insforge.toml` and prod's settings and asks
   again before applying them.
5. **Deploy the web app.** Previews point at dev and build only when someone will look at
   them (`scripts/vercel-ignore.mjs`): `dev` builds after each merge unless nothing the
   website uses changed (worker, migrations, functions, tests, docs), or whenever the merge's
   message contains `[preview]` (the way to pick up a changed Vercel setting); a feature branch
   builds only when its latest commit message contains `[preview]`; `staging` never
   builds. Vercel itself doesn't deploy production on a merge (set in `vercel.json`): the
   release workflow does, after the backend, so the site never goes out ahead of it. By
   hand: `npm run deploy:prod`, which refuses to run unless you are on a clean `main` that
   matches GitHub.
6. **Redeploy code.** Functions and the worker are deployed to each environment
   separately; deploy prod after the migration lands.

Rules:
- Never edit a migration that has been applied anywhere. Write a new one.
- Never change prod schema by hand (dashboard or `db query`). If it happens, write a
  migration that matches, so dev and prod stay identical.
- Data never moves between environments. Dev uses its own test data.

We do not use `branch merge` to promote. A merge leaves the branch dormant, and the
only way to reuse it is `branch reset`, which rewinds dev to the day it was created
and drops every migration since. Replaying git migrations keeps dev long-lived.
If dev ever drifts, reset it and run `npm run db:dev` to replay all migrations.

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

The databases on AWS have no public address, so there is no dashboard with a table browser
the way InsForge had one. To look at tables and rows from your own machine:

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
- **History:** until 2026-11-27 this job dumped InsForge's prod database from a GitHub
  runner. The file `daily/postsocial-prod-2026-11-26.dump` is that last InsForge dump.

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

## Node API service (for the move to AWS)

Being built alongside InsForge; nothing in production uses it yet. The same four handlers that
run as InsForge functions (`api`, `connections`, `media`, `posts`) also run as one Node
service, built from the same code, so the two can't drift apart: each function's settings are
read in its `deps.ts`, used by both the function's `index.ts` and `backend/service.ts`.

| Path on the service | What it is |
|---|---|
| `/api/...` | REST API, MCP server, OAuth for AI apps, Stripe webhook, tracked links |
| `/connections/...` | Connecting accounts, platform callbacks, Meta's calls |
| `/media`, `/posts` | Media and post actions (also at `/functions/media` and `/functions/posts`, the paths the web app uses today) |
| `/healthz` | The service is up. The load balancer's check; it doesn't touch the database |
| `/readyz` | The service can reach the database. Checked after a deploy |

So on AWS the web environment's `API_BASE_URL` becomes `https://api.postsocial.xyz/api` and
`CONNECTIONS_BASE_URL` becomes `https://api.postsocial.xyz/connections`.

**Database.** The service and the worker talk to Postgres directly (`backend/lib/database.ts`)
and get back exactly what InsForge's SQL endpoint returned, so no query changed. The worker
switches by itself: with `DATABASE_URL` set it uses Postgres, without it InsForge.
`database/bootstrap.sql` creates what InsForge used to provide (the `auth` schema and the
roles our migrations name), and `backend/migrate.ts` applies `migrations/` in order.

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
up the first time, and copying its settings (`scripts/aws-copy-settings.mjs`) and its data
(`scripts/aws-copy-database.mjs`) from InsForge: `infra/aws/README.md`.

**Prod runs on AWS (since 2026-11-26, about 8 pm US Eastern).** www.postsocial.xyz signs
people in, reads and writes through `https://api.postsocial.xyz` (two API containers, one
worker, its own Postgres). What prod's website has in Vercel (Production): `SIGN_IN_URL`,
`API_BASE_URL`, `CONNECTIONS_BASE_URL`, `FUNCTIONS_BASE_URL` on that address, and the
`INTERNAL_PROXY_SECRET` it already had. AWS prod's settings add
`CONNECTIONS_PUBLIC_URL=https://www.postsocial.xyz`, so platforms come back to our domain
(Bluesky accounts reconnect once). Stripe's webhook and Meta's three webhooks (Instagram,
Pages, Threads) call `https://www.postsocial.xyz/stripe/webhook` and `/meta/webhooks`. A
release rolls AWS and skips InsForge (repository variables `AWS_PROD_DEPLOY=on`,
`PROD_BACKEND=aws`, see `.github/workflows/release.yml`). InsForge prod's database and
functions are kept untouched as the way back until about 2026-12-10; its worker was deleted,
because a compute service that is only stopped starts again when anything requests its
address. To go back: the four Vercel settings to InsForge's function addresses (remove
`SIGN_IN_URL` and `FUNCTIONS_BASE_URL`) and a website deploy, `PROD_BACKEND` unset, AWS prod's
worker to 0, `INSFORGE_ROLLBACK=prod npm run worker:deploy -- prod`, and Stripe's and Meta's
addresses back; anything saved on AWS since the cutover would need carrying back by hand.

**Dev runs on AWS (since 2026-11-26).** dev.postsocial.xyz signs people in, reads and
publishes through `api-dev.postsocial.xyz`, and dev's worker is the AWS one. The last copy
from InsForge dev was taken that day; from then on AWS dev's database is the real one, and
`scripts/aws-copy-database.mjs` refuses to copy over it. The InsForge dev worker is stopped
and must stay stopped: two workers on the same accounts would both renew the same platform
tokens. What the dev website has in Vercel (Preview, branch `dev`): `SIGN_IN_URL`,
`API_BASE_URL`, `CONNECTIONS_BASE_URL`, `FUNCTIONS_BASE_URL`, AWS dev's
`INTERNAL_PROXY_SECRET` and, since 2026-12-12, `ADMIN_EMAILS` (it only shows our admins the
link to billing across all customers; the same list in AWS dev's API settings is what lets
them open it). AWS dev's settings also hold `CONNECTIONS_PUBLIC_URL`
(`https://dev.postsocial.xyz`), so platforms send people back to our own domain, and TikTok's
test app (the live app can't take a dev address without a review). To go back: remove those
five Vercel settings, rebuild dev, stop the AWS worker (`workerTasks: 0`) and start the
InsForge one; what was done on AWS dev in between stays there. Feature-branch previews
still use InsForge dev (the settings Vercel gives every preview).

**Sign-in.** On AWS the service runs sign-in itself (Better Auth, `backend/lib/auth`), switched
on by the `AUTH_SECRET` it is given there:

- People stay in `auth.users` with the ids they always had. Beside them are `auth.accounts`
  (a password's hash, or a Google link), `auth.sessions` and `auth.verifications` (emailed
  codes, stored hashed). `database/bootstrap.sql` creates them.
- Passwords are the bcrypt hashes InsForge made, checked as they are, so nobody resets
  anything. `database/migrate-auth.sql` carries InsForge's records over; the migration task
  runs it on every deploy and after every data copy, and it changes nothing when there is
  nothing to carry.
- An email is confirmed, and a password reset, with a 6-digit code sent through Resend
  (`backend/lib/auth/emails.ts`): good for 10 minutes and 5 tries. Sessions last 30 days,
  extended while in use.
- The routes live under `/auth` and answer only our website's server (the shared
  `INTERNAL_PROXY_SECRET`), which checks the attempt limits before each call. A browser
  never talks to them. Only the routes listed in `backend/lib/auth/auth.ts` exist.
- **Continue with Google.** On whenever an environment uses our own sign-in and the API has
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
- The website signs people in with InsForge until an environment is switched over. The
  switch is `SIGN_IN_URL` in that environment's web settings (Vercel), set to the API's
  sign-in address, e.g. `https://api-dev.postsocial.xyz/auth`. With it set, the sign-in
  pages, the session check on every `/beta` page and every call the pages make to the API
  use our own sign-in (`src/lib/sign-in/`); the forms, limits and messages don't change.
  The browser then holds one cookie, `ps_session`, which page scripts can't read.
- The same environment must point at our API everywhere, because that session is only good
  there: `API_BASE_URL` (`…/api`), `CONNECTIONS_BASE_URL` (`…/connections`),
  `FUNCTIONS_BASE_URL` (`…/functions`, for posts and media), and the same
  `INTERNAL_PROXY_SECRET` the API has. Until the pages' own data reads go through the API
  too, an environment can't be switched: they still read through InsForge.
- **Page reads.** The app's pages have always read what they show straight from the
  database, with the person's InsForge session. `PAGE_READS=api` in an environment's web
  settings makes the pages that have been moved ask our API instead
  (`backend/lib/api/pages.ts`: one action per page, each checking the person belongs to the
  workspace). It works on InsForge and on AWS alike, so it is tried on dev, then prod,
  before sign-in moves. Setting `SIGN_IN_URL` implies it. Every read has been moved:
  the person's workspaces, the app frame (plan, posts this month, getting-started steps),
  the Accounts page, the composer, the Inbox's account list, the calendar, drafts, the
  media library, the activity log and the API page. The direct reads stay in the code only
  for environments where the setting is still off.

Without `AUTH_SECRET`, the service checks tokens with InsForge while `INSFORGE_BASE_URL` is
set, as the functions do. With neither, nobody can sign in through it (API keys and AI app
sign-ins still work; they live in our database).

**On your machine** (needs Docker):

```bash
npm run db:local      # a Postgres 15 set up like the AWS one, with every migration
npm run test:pg       # the backend's database tests on it (all of backend/tests but the two media storage ones)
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

Public sign-up is off. Accounts are created with a script; the password is typed in when
it runs and never stored:

```bash
npm run account:create -- dev owner --email you@example.com --name "Your Name" --workspace "Workspace Name"
npm run account:create -- dev reviewer --email reviewer@example.com --name "Reviewer" --workspace-slug workspace-name
```

Run it in a Terminal window: it needs typed input, which the `!` prefix in Claude Code
cannot give. Use `prod` instead of `dev` for prod (asks you to type `prod`). The web app runs at
`/beta` (sign-in at `/beta/login`); the old `/app` and `/login` addresses redirect there.

## TikTok sign-in and photo posts

- **Sign-in address.** TikTok's live app has only approved the old Convex callback
  (`https://vibrant-donkey-218.convex.site/api/oauth/tiktok/callback`). Until it approves
  prod's own address, prod sets `TIKTOK_REDIRECT_URI` to that Convex address and Convex
  (`TIKTOK_FORWARD_URL`) forwards every TikTok sign-in it didn't start to
  `https://syydd6ck.function2.insforge.app/connections/oauth/tiktok/callback`. Once TikTok
  approves prod's address, delete `TIKTOK_REDIRECT_URI` on prod. **Update (2026-11-11):**
  the address submitted to TikTok is our own page, `https://www.postsocial.xyz/oauth/tiktok/callback`
  (`src/app/oauth/tiktok/callback/route.ts`), which hands the sign-in to `/beta/connect/finish`
  like YouTube's. Once TikTok approves it, set prod `TIKTOK_REDIRECT_URI` to that address
  (instead of deleting it), so TikTok never has to approve a backend address. This is the last thing
  the Convex deployment does: its code has left this repo, but keep the deployment running
  until `TIKTOK_REDIRECT_URI` is gone from prod, or TikTok sign-in breaks.
- **Photo posts.** TikTok fetches photos itself, only from a verified domain and without
  following redirects, so it reads them from `https://www.postsocial.xyz/tiktok-media/...`
  (the website passes a signed storage link through). `postsocial.xyz` is verified in
  TikTok's portal for both the live app and the sandbox (TXT records on the root domain;
  `www` is a CNAME and can't hold one). Dev uses the same website address.

## Switching off the old Convex deployment

The old app's code is gone from this repo. The deployment (`vibrant-donkey-218`) now runs only
the forwarder in `ops/convex-forwarder` (TikTok sign-in and Meta's deletion callbacks go on to
InsForge; see its README), and keeps running until it is paused in Convex's dashboard. Before pausing it, make sure no platform still
sends people to a `convex.site` address:

- **TikTok:** prod's own callback (`https://syydd6ck.function2.insforge.app/connections/oauth/tiktok/callback`)
  is approved in the TikTok portal, and `TIKTOK_REDIRECT_URI` is deleted from prod secrets.
- **Meta (Instagram, Facebook, Threads):** the redirect URIs, the data deletion callback and
  the deauthorize callback point at `https://syydd6ck.function2.insforge.app/connections/...`
  (`/meta/data-deletion`, `/meta/deauthorize`), not at `convex.site`.
- **Google (YouTube):** the redirect URI is `https://www.postsocial.xyz/oauth/youtube/callback`.
- **Vercel:** delete `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL` and `CONVEX_SITE_URL`.

## LinkedIn sign-in

- **Secrets.** `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`, on the `connections`
  function (sign-in, disconnect) and the worker (posting), in each environment.
- **Redirect URLs** (LinkedIn app, Auth tab): `{CONNECTIONS_BASE_URL}/oauth/linkedin/callback`
  for dev and prod, i.e. `https://syydd6ck-zqc.function2.insforge.app/connections/oauth/linkedin/callback`
  and `https://syydd6ck.function2.insforge.app/connections/oauth/linkedin/callback`.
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
  (`https://syydd6ck-zqc.function2.insforge.app/connections/oauth/x/callback` and
  `https://syydd6ck.function2.insforge.app/connections/oauth/x/callback`), website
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
| Worker | On AWS (`postsocial-dev-worker`, 1 GB). The InsForge one was deleted | On AWS (`postsocial-prod-worker`, 1 GB). The InsForge one was deleted |

- Media files live in Cloudflare R2 and are never public: browsers upload with short-lived
  signed part links, and readers get short-lived signed links.
- The R2 key is a Cloudflare token limited to one bucket. It is stored only as InsForge
  secrets (`R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`), plus
  `WEB_APP_ORIGINS` for the browser origins allowed to call functions.
- Functions are bundled and deployed with `npm run functions:deploy -- <dev|prod> <name>`
  (for example `media`). Branches do not carry function code, so deploy to each environment.
- The worker (`worker/`) processes media jobs and runs the retention and orphan sweeps.
  On prod, deploy with `npm run worker:deploy -- prod`; it reads its settings from prod's
  secrets and must stay `--always-on` (it gets no web traffic to wake it). Dev's worker runs
  on AWS and deploys with the API on every push to `dev`.
  InsForge Compute has no log viewer yet; failed jobs keep their error in
  `media_jobs.last_error`.

Before media goes to prod: create `postsocial-media-prod` with CORS for the prod web
origin, a bucket-scoped token stored as prod secrets, set prod `WEB_APP_ORIGINS`, then
deploy the `media` function and the worker to prod after `db:promote`.

## REST API and MCP server

The `api` function serves the REST API (`/v1/...`, description at `/v1/openapi.json`), the
MCP server (`/mcp`) and key management for the web app (`/keys`). Deploy it like the
other functions: `npm run functions:deploy -- <dev|prod> api`. It uses the existing
secrets (database, R2, `WEB_APP_HOME`, `WEB_APP_ORIGINS`).

The website gives it public addresses through rewrites in `next.config.ts`:
`https://www.postsocial.xyz/api/v1/...` and `https://www.postsocial.xyz/mcp`. They need
`API_BASE_URL` in the web environment (the function URL plus `/api`):

| | Prod (Vercel Production) | Dev (Vercel Preview, `.env.local`) |
|---|---|---|
| `API_BASE_URL` | `https://syydd6ck.function2.insforge.app/api` | `https://syydd6ck-zqc.function2.insforge.app/api` |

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

- **InsForge sign-in has no throttling of its own.** Our website limits sign-in and
  password-reset attempts (per visitor, per email and address), but the InsForge auth API
  is public and anyone can call it directly; 26 rapid wrong-password attempts on dev all
  answered normally. Until InsForge adds limits, rely on the password policy (12+
  characters with a number) and closed sign-up. Must be solved before public sign-up.
- **Dev allows a wildcard origin** for Vercel previews (`WEB_APP_ORIGINS` on dev). A
  stranger could register a matching Vercel name; it only affects dev, which holds test
  data. Prod lists exact addresses only; never add a pattern there.
