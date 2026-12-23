import Link from "next/link";
import { PageHeader, Section } from "@/components/docs/parts";
import { SITE } from "@/lib/site";

export const metadata = {
  alternates: { canonical: `${SITE}/docs/concepts` },
  title: "Docs: concepts · Post Social",
  description: "Workspaces, profiles, accounts, post states and API keys in plain language.",
};

// Each status is the one the API reports; calendar labels come from statusOf in calendar-view.tsx.
const STATES: { name: string; calendar: string; meaning: string }[] = [
  { name: "draft", calendar: "Drafts page", meaning: "Saved, but nothing is sent. A post made without a time, or with draft turned on, stays a draft until it is published." },
  { name: "awaiting_approval", calendar: "Waiting", meaning: "Waiting for approval in Post Social before it goes out." },
  { name: "approved", calendar: "Scheduled", meaning: "Cleared to go out. Posts in this state and in processing are being sent now." },
  { name: "scheduled", calendar: "Scheduled", meaning: "Waiting for its time. You can move it or cancel it until it starts sending." },
  { name: "processing", calendar: "Publishing", meaning: "Being sent to the platforms now." },
  { name: "published", calendar: "Live", meaning: "Published on every account it went to. TikTok posts sent to your inbox show as In drafts until you finish them in TikTok." },
  { name: "partially_published", calendar: "Partly live", meaning: "Published on some of its accounts, and failed on others." },
  { name: "failed", calendar: "Failed", meaning: "Published on none of its accounts. Each account's result says why." },
  { name: "cancelled", calendar: "Cancelled", meaning: "Stopped before it started sending." },
];

export default function ConceptsPage() {
  return (
    <div>
      <PageHeader label="Post Social / Docs / Concepts" title="Concepts">
        <p>The few ideas that the rest of the docs rely on. Everything here is checked against how Post Social works today.</p>
      </PageHeader>

      <Section id="workspace" title="Workspace">
        <p>A workspace holds everything that belongs together: your connected accounts, posts, media, API keys and billing. When you sign up, Post Social creates your own workspace for you.</p>
        <p>People in a workspace have a role: owner, admin, member or reviewer. Only the owner and admins can change billing or manage API keys. An app approved by a reviewer can only read.</p>
      </Section>

      <Section id="profile" title="Profile">
        <p>A profile groups accounts under a business, organisation or client, so you can see and ask for one group at a time. Profiles are optional.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>A profile has a name (up to 60 characters, unique in the workspace), and optionally a description (up to 280 characters), a colour and a time zone.</li>
          <li>A workspace can have up to 50 profiles.</li>
          <li>Deleting a profile does not disconnect its accounts. They stay connected and move to no profile.</li>
        </ul>
      </Section>

      <Section id="account" title="Account">
        <p>An account is one connected social account: an Instagram account, a Facebook Page, a YouTube channel, a TikTok account, a LinkedIn profile, a Bluesky account or an X account. Your first 2 accounts are free; see <Link href="/docs/billing" className="text-accent hover:underline">pricing and billing</Link>.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Only a person can connect an account, on the Accounts page. An AI can send you a link to do it, but never signs in for you.</li>
          <li>An account shows as Connected, or as Needs attention when you need to reconnect it.</li>
          <li>Disconnecting an account cancels the posts scheduled for it.</li>
          <li>One post can go to up to 20 accounts at once, with up to 35 media files and a shared caption of up to 10,000 characters. Each platform&apos;s own limits are still checked; see <Link href="/docs/platforms" className="text-accent hover:underline">Platforms</Link>.</li>
        </ul>
      </Section>

      <Section id="post-states" title="Draft, scheduled and published">
        <p>Every post has a status. The three you will see most are draft (saved, not sent), scheduled (waiting for its time) and published (live). Your AI sees the status names below; the calendar in Post Social shows the shorter label next to each. A post made without a time is only a draft, so nothing goes out by accident. A time can be up to a year ahead.</p>
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-ink-subtle"><th className="px-4 py-2 font-medium">Status</th><th className="hidden px-4 py-2 font-medium sm:table-cell">In the calendar</th><th className="px-4 py-2 font-medium">What it means</th></tr></thead>
            <tbody className="divide-y divide-border">
              {STATES.map((state) => (
                <tr key={state.name} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-ink">
                    {state.name}
                    <span className="mt-1 block font-sans text-ink-subtle sm:hidden">{state.calendar}</span>
                  </td>
                  <td className="hidden whitespace-nowrap px-4 py-2 text-ink sm:table-cell">{state.calendar}</td>
                  <td className="px-4 py-2">{state.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>A post is live only when its results show published with a live link, and the calendar shows it as Live. Posts that were already sent cannot be cancelled or deleted; they are kept for the record.</p>
      </Section>

      <Section id="keys" title="Test and live keys">
        <p>An API key lets your own code or an app use Post Social without signing in. Keys start with <code className="font-mono text-ink">ps_live_</code> or <code className="font-mono text-ink">ps_test_</code>.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>A live key can do everything, including publishing and scheduling.</li>
          <li>A test key cannot publish or schedule: posts made with it stay drafts. It also cannot reply to comments, send DMs or change automations.</li>
          <li>A key is shown once, when you create it. Only owners and admins can create or revoke keys, and a workspace can have up to 50 active keys.</li>
          <li>Claude, ChatGPT and most other apps sign in through Post Social and need no key.</li>
        </ul>
      </Section>

      <Section id="approvals" title="Approvals">
        <p>You can have your AI check in with you before anything goes out: it saves the post as a draft, shows it to you and publishes only when you say so. Approving is always a person&apos;s decision; an AI cannot approve a post itself. See <Link href="/docs/safety#approvals" className="text-accent hover:underline">permissions and safety</Link>.</p>
      </Section>
    </div>
  );
}
