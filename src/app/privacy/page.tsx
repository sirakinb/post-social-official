import Link from "next/link";
import { Brand } from "@/components/brand";

export const metadata = {
  title: "Privacy Policy — Post Social",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 md:px-8">
          <Brand size="sm" />
          <Link
            href="/"
            className="text-sm font-medium text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-md px-2 py-1"
          >
            Back to home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-12 md:py-16">
        <article className="rounded-2xl border border-border bg-surface p-8 md:p-12">
          <h1 className="font-display text-3xl font-semibold text-ink">
            Privacy Policy
          </h1>
          <p className="mt-2 text-sm text-ink-subtle">Effective July 21, 2026 · Updated December 11, 2026</p>

          <div className="mt-8 space-y-6 text-ink-muted">
            <p className="text-sm leading-relaxed">
              Post Social is a product of Pentridge Media LLC (Pentridge
              Media), which operates the service.
            </p>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                What we collect
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                We collect the information you provide (name, email, workspace
                details) and the data required to publish on your behalf,
                including OAuth tokens, account handles, profile avatars, post
                content, media files, and publishing logs. If you join the
                waitlist, we keep the email address you give us to invite you.
                After you sign up we may send up to five short emails to help
                you get started; each one has a link to stop them.
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                How connected-platform data is handled
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                TikTok, Instagram, Facebook, Threads, and YouTube provide only
                the data and permissions you approve on their consent screens. Post Social
                does not receive your social-network password. Access and
                refresh tokens are encrypted and kept on the server; they are
                never returned to the browser. We share post data with a
                connected platform only when needed to perform the publishing
                action you requested or approved.
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                Platform data categories
              </h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
                <li>
                  <strong className="text-ink">Identity:</strong> platform user
                  ID, display name, handle, avatar URL.
                </li>
                <li>
                  <strong className="text-ink">Tokens:</strong> OAuth access
                  and refresh tokens, encrypted server-side.
                </li>
                <li>
                  <strong className="text-ink">Content:</strong> captions,
                  media files, scheduled times, and publishing settings.
                </li>
                <li>
                  <strong className="text-ink">Results:</strong> status
                  updates, live post URLs, and sanitized error details.
                </li>
                <li>
                  <strong className="text-ink">Developer access:</strong> API
                  key hashes and prefixes, webhook URLs, encrypted webhook
                  signing secrets, delivery attempts, and request identifiers.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                Inbox: messages, comments and contacts
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                If you use the Inbox or comment automations with Instagram,
                Facebook or Threads, Post Social receives and stores the
                following for the accounts you connected. Much of it is
                information about other people: the ones who message you or
                comment on your posts.
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
                <li>
                  <strong className="text-ink">Messages:</strong> direct
                  messages people send to your Instagram account or Facebook
                  Page and the replies sent from Post Social, with links to any
                  attachments.
                </li>
                <li>
                  <strong className="text-ink">Comments:</strong> comments
                  and replies on your posts, with the commenter&apos;s username.
                </li>
                <li>
                  <strong className="text-ink">Contacts:</strong> for each
                  person who messaged you or commented: their platform user ID,
                  username and name, when we first and last saw them, and any
                  email address, tags or notes you add yourself.
                </li>
                <li>
                  <strong className="text-ink">Automations:</strong> the
                  rules you set up, which comments they answered, the messages
                  they sent and whether the link buttons in them were clicked.
                </li>
              </ul>
              <p className="mt-2 text-sm leading-relaxed">
                We use this only to show it to members of your workspace and
                to send the replies that you, your automations or an AI app you
                connected send for you. It is never sold, used for advertising
                or used to train AI models. Comments on LinkedIn Pages are
                handled as described under LinkedIn data below.
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                LinkedIn data
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                When you connect LinkedIn, you sign in on LinkedIn&apos;s own page and
                choose which of your accounts to add: your profile, and any Company
                Pages you can post for. Post Social uses LinkedIn&apos;s APIs only to do
                what you ask:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
                <li>
                  <strong className="text-ink">Posting:</strong> publishes the posts
                  you compose to your profile or Page.
                </li>
                <li>
                  <strong className="text-ink">Stats:</strong> reads the views,
                  reach, reactions, comments and reposts of posts you published
                  through Post Social, and your profile&apos;s or Page&apos;s follower
                  count, to show them on your Analytics page.
                </li>
                <li>
                  <strong className="text-ink">Page comments:</strong> shows comments
                  on your Page&apos;s posts in your Post Social inbox so you can reply
                  to or delete them as the Page.
                </li>
              </ul>
              <p className="mt-2 text-sm leading-relaxed">
                We store your LinkedIn member ID, name and photo, your Pages&apos; IDs,
                names and logos (refreshed regularly), your encrypted access tokens,
                and the stats above. We keep comments other LinkedIn members leave on
                your Page&apos;s posts for no more than 48 hours, and we never store a
                commenter&apos;s name, photo or other profile details: the inbox shows
                them as a LinkedIn member. LinkedIn data is shown only to members of
                your workspace, is never sold, used for advertising, used to train AI
                models, or shared with other third parties. Your LinkedIn tokens are
                deleted as soon as you disconnect LinkedIn, and everything else when you
                delete your workspace.
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                Google user data and YouTube API Services
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                Post Social uses YouTube API Services to publish videos to your
                YouTube channel, to show you how your channel and its videos
                are doing, and, where you allow it, to manage comments,
                playlists and videos for you. When you connect YouTube, we
                request these Google permissions:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
                <li>
                  <strong className="text-ink">youtube.upload:</strong> uploads
                  videos to your own channel when you publish or schedule them
                  in Post Social. A video that an AI app or an API key you
                  connected prepares for YouTube is not uploaded until you
                  have looked at it in Post Social and approved it.
                </li>
                <li>
                  <strong className="text-ink">youtube.readonly:</strong> reads
                  your channel&apos;s name, handle and subscriber count, the
                  videos on your channel from the last 90 days with their view,
                  like, comment and share counts (whether you posted them
                  through Post Social or in YouTube), and YouTube Analytics
                  reports for your channel: views, watch time, subscribers
                  gained and lost, your viewers&apos; age group, gender and
                  country as totals and percentages, and where views came
                  from. We show these on your Analytics page. We do not read
                  your watch history or your subscriptions, and YouTube
                  Analytics never tells us who an individual viewer is.
                </li>
                <li>
                  <strong className="text-ink">youtube.force-ssl:</strong>{" "}
                  requested only where YouTube&apos;s channel tools are switched
                  on for your workspace. It lets us read the comments on your
                  channel&apos;s videos and the list of your playlists. When
                  you ask for it yourself in the Post Social web app, it also
                  lets us post your reply to a comment, hide a comment, show
                  it again or remove it, create or change a playlist, add or
                  remove subtitles, and change or delete one of your videos.
                  You make each of these changes yourself, one at a time.
                  Post Social sends no automatic replies on YouTube, and an
                  AI app or API key you connected cannot change, reply to or
                  delete anything on your channel.
                </li>
              </ul>
              <p className="mt-2 text-sm leading-relaxed">
                The Google user data we store are your OAuth access and refresh
                tokens, encrypted at rest (AES-256-GCM) on the server and never
                exposed to the browser; your channel&apos;s name and handle;
                the video ID, title and public watch link of your videos, with
                their counts; and your channel&apos;s daily numbers, its
                subscriber count for each day and viewer breakdowns. They are
                shown only to members of your workspace.
                The counts of a video you posted through Post Social are
                refreshed for 90 days after it is published and kept with the
                record of that post. Your channel&apos;s video list, daily
                numbers and viewer breakdowns are refreshed about twice a day,
                and whatever has not been refreshed for 30 days is deleted. Where
                YouTube comments are switched on, we also store comments on
                your channel&apos;s videos (the text, the commenter&apos;s
                channel name and ID, and the video ID) for no more than 30
                days.
                Your channel&apos;s comments, video list, daily numbers,
                subscriber counts and viewer breakdowns are deleted when you
                disconnect YouTube.
                Everything is deleted when you delete your workspace, and the
                tokens are deleted as soon as you disconnect YouTube. Google
                user data is shared only with YouTube itself to perform the
                action you requested; it is never sold, used for advertising,
                used to train AI models, or shared with other third parties.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                If you sign in to Post Social with Google (Continue with
                Google), we receive your name, email address and profile photo
                from Google, and use them only to create your account and sign
                you in. We do not keep the tokens Google issues for sign-in.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                Post Social&apos;s use and transfer of information received from
                Google APIs adheres to the{" "}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  className="text-accent hover:text-accent-hover underline"
                >
                  Google API Services User Data Policy
                </a>
                , including the Limited Use requirements.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                By using the YouTube connection you also agree to the{" "}
                <a
                  href="https://www.youtube.com/t/terms"
                  className="text-accent hover:text-accent-hover underline"
                >
                  YouTube Terms of Service
                </a>
                . Google&apos;s handling of your data is described in the{" "}
                <a
                  href="https://policies.google.com/privacy"
                  className="text-accent hover:text-accent-hover underline"
                >
                  Google Privacy Policy
                </a>
                . You can disconnect YouTube in Post Social at any time — we
                revoke our access with Google and delete the stored tokens — or
                revoke Post Social&apos;s access yourself from your{" "}
                <a
                  href="https://myaccount.google.com/permissions"
                  className="text-accent hover:text-accent-hover underline"
                >
                  Google security settings
                </a>
                .
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                Service providers and security
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                We use service providers only to operate Post Social: Amazon
                Web Services (AWS), in the United States, for the database,
                sign-in, backend, the background service that publishes posts,
                server logs and backups; Cloudflare R2 for media storage; Vercel
                for hosting the website; Stripe for payments (Stripe collects
                and stores your card details; we receive only billing status
                and invoice records); Resend for sending email; ScrapeCreators
                to read public view and follower counts for posts and accounts
                you connect; PostHog for product analytics and error
                reports; DataFast for website visitor analytics; Rewardful for affiliate tracking; and Crisp for the support chat. InsForge,
                our previous backend provider, holds a copy of the database from
                before we moved to AWS in November 2026, until we finish closing
                that service. We limit stored permissions to the product features in
                use, encrypt platform credentials at rest, and keep a
                time-stamped security and publishing record. No internet
                service can guarantee absolute security.
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                Product analytics and error reports
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                We use PostHog to understand how the website and app are used and
                to find bugs: pages visited, buttons used, errors, and session
                recordings of how pages are used. Recordings never include what
                you type, and inside the signed-in app they hide your text,
                images and videos, so they show where you click, not your posts.
                When you are signed in, this activity is linked to your account
                ID, never your email. Error reports from our servers contain the
                error and technical context, with tokens and keys removed. We do
                not use this data for advertising.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                On our public website (not inside the signed-in app), DataFast
                counts visits and where visitors came from, using two cookies
                (datafast_visitor_id and datafast_session_id); when you add a card,
                those two IDs are passed to Stripe so DataFast can tell which
                channel led to a payment. When search engines, AI assistants or
                other automated crawlers request our public pages, our server
                sends DataFast the page address, the crawler&apos;s user agent and
                its IP address; ordinary visits by people are not sent this way.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                On our public website and the billing page, Rewardful, which runs
                our affiliate program, sets a referral cookie when a visitor
                arrives through an affiliate&apos;s link. When you add a card, the
                referral ID is passed to Stripe and Rewardful so the affiliate can
                be credited for the payment.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                The support chat on our website and in the app is run by Crisp.
                If you use it, Crisp stores the messages you send and any details
                you choose to give (such as your email address) so we can reply,
                and sets cookies so your conversation stays open between visits.
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                How we use data
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                We use your data only to operate the service: authenticating
                you, publishing posts, showing your stats and inbox, sending
                the replies you write or automate, refreshing tokens, showing
                status, and maintaining an audit trail. If you configure a
                webhook, we send the selected publishing event and its safe
                result details to the URL you provide. We do not sell personal
                data.
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                AI apps and API keys you connect
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                You can connect an AI app, such as ChatGPT or Claude, or
                create an API key, so an AI agent can work in your workspace
                for you. This happens only when you set it up: you sign in to
                Post Social and choose Allow, or create the key yourself.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                A connected app can read and act on your workspace: your
                connected accounts&apos; names and handles, posts, media, results
                and stats, your usage and billing status, and, where you use
                the Inbox, messages, comments and contacts. Whatever the app
                asks for is sent to it, and from then on that copy is handled
                under the app provider&apos;s own terms and privacy policy, not
                this one. A connected app never receives your password or the
                access tokens of your social accounts.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                YouTube is handled differently, to follow the YouTube API
                Services policies. A connected app or API key can prepare a
                video post for your YouTube channel, but nothing is uploaded
                until you approve that post yourself in Post Social. It can
                read your channel&apos;s videos, playlists, subtitles and
                comments so it can help you, but it cannot reply to, hide or
                delete a comment, or change or delete a video, playlist or
                anything else on your channel: you do those yourself in the
                web app.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                We keep a record of each app or key (its name, when you
                allowed it and a one-way hash of its token), and everything it
                does is labelled with its name in your activity. You can
                disconnect an app or revoke a key at any time under Connect
                your AI, and it can then no longer use Post Social.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                Post Social itself does not send your data to AI model
                providers, and does not use it to train AI models.
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                Data retention and deletion
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                We keep account data and posts until you delete them or close
                your workspace. You can disconnect individual accounts or delete
                your workspace to remove associated data. When a workspace is
                deleted, we attempt to revoke connected-platform access before
                removing locally stored encrypted credentials. Already-published
                content remains on the social platform and must be deleted
                there directly.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                Inbox messages, comments and contacts are kept for as long as
                your workspace exists, so your conversation history stays
                available. They are deleted when you delete your workspace, or
                when you remove Post Social on Facebook or Instagram and ask
                for your data to be deleted there. Disconnecting an account in
                Post Social stops new messages and comments arriving but keeps
                the history already in your inbox; to have it removed sooner,
                email{" "}
                <a
                  href="mailto:support@postsocial.xyz"
                  className="text-accent hover:text-accent-hover underline"
                >
                  support@postsocial.xyz
                </a>
                . Comments on LinkedIn Pages are kept for no more than 48 hours.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                Server logs are kept for 30 days. Encrypted backups of the
                database are kept for up to 12 months, so deleted data can
                remain in a backup for that long before it is erased.
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                Deletion-request receipts contain a one-way hash and a
                confirmation status and are retained for no more than 30 days.
                Expired OAuth state and rate-limit records are routinely purged.
                See the{" "}
                <Link
                  href="/data-deletion"
                  className="text-accent hover:text-accent-hover underline"
                >
                  data deletion
                </Link>{" "}
                page for details.
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                Your choices
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                You may disconnect a social account, disconnect an AI app or
                revoke an API key at any time, delete an
                unpublished post and its unused media, delete a workspace, or
                delete your Post Social sign-in identity after all workspaces
                are removed. Disconnecting Post Social does not delete content
                already published on a third-party platform.
              </p>
            </section>

            <section>
              <h2 className="font-display text-xl font-semibold text-ink">
                Contact
              </h2>
              <p className="mt-2 text-sm leading-relaxed">
                For privacy questions, contact{" "}
                <a
                  href="mailto:support@postsocial.xyz"
                  className="text-accent hover:text-accent-hover underline"
                >
                  support@postsocial.xyz
                </a>
                .
              </p>
            </section>
          </div>
        </article>
      </main>
    </div>
  );
}
