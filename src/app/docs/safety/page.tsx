import Link from "next/link";
import { PageHeader, Section } from "@/components/docs/parts";

export const metadata = {
  title: "Docs: permissions and safety · Post Social",
  description: "What an AI can do on its own and how to disconnect it.",
};

export default function SafetyPage() {
  return (
    <div>
      <PageHeader label="Post Social / Docs / Connect your AI" title="Permissions and safety">
        <p>How you stay in charge of what your AI does.</p>
      </PageHeader>

      <Section id="what-an-ai-cannot-do" title="What an AI cannot do">
        <ul className="list-disc space-y-1 pl-5">
          <li>It cannot connect a social account. Only you can, by signing in on the platform&apos;s own page. An AI can send you the link.</li>
          <li>It cannot create API keys, add a card or invite people.</li>
          <li>It does not publish a post unless it is told when: right now, or at a given time. Otherwise the post is saved as a draft.</li>
          <li>A test key cannot publish or schedule at all.</li>
        </ul>
      </Section>

      <Section id="read-only" title="Connecting an AI as read only">
        <p>When an AI app sends you to Post Social to sign in, the screen has an Access choice:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><span className="text-ink">Read and post.</span> The app can look things up, write drafts, and publish or schedule when you ask it to.</li>
          <li><span className="text-ink">Read only.</span> The app can see your accounts, posts, media, stats, comments and DMs, and cannot change anything: no posts, no replies, no settings. It is only offered the tools marked read on the <Link href="/docs/tools" className="text-accent hover:underline">tools page</Link>, and Post Social refuses anything else.</li>
        </ul>
        <p>To change an app from one to the other, connect it again from the app and pick the other choice. Apps can also ask for read only themselves with the scope <code className="font-mono text-ink">posts.read</code>.</p>
      </Section>

      <Section id="disconnect" title="Disconnecting">
        <ul className="list-disc space-y-1 pl-5">
          <li><span className="text-ink">An AI app.</span> Open Connect your AI in Post Social, find the app under AI apps you signed in to, and choose Disconnect. It can no longer use Post Social.</li>
          <li><span className="text-ink">An API key.</span> Revoke it under API keys on the same page.</li>
          <li><span className="text-ink">A social account.</span> On the Accounts page choose Disconnect, then Confirm disconnect. Posts scheduled for that account are cancelled.</li>
        </ul>
        <p>Everything an AI does is labelled with its name in your activity. See <Link href="/docs/concepts" className="text-accent hover:underline">Concepts</Link> for how keys and accounts fit together.</p>
      </Section>

      <Section id="approvals" title="Checking with you before it goes out">
        <p>You can have your AI check in with you before anything is published or scheduled. Ask it to save the post as a draft and show it to you first:</p>
        <blockquote className="rounded-lg border border-border bg-canvas-ivory px-4 py-3 text-sm leading-relaxed text-ink">Write the post as a draft and show it to me. Don&apos;t publish or schedule anything until I say so.</blockquote>
        <ul className="list-disc space-y-1 pl-5">
          <li>A draft is saved but nothing is sent. Your AI can show you the caption and the accounts, and you can ask for changes.</li>
          <li>When you say go, your AI publishes the draft, either right away or at a time you give.</li>
          <li>Approving is always a person&apos;s decision: an AI cannot approve a post on its own behalf.</li>
          <li>YouTube always works this way, whatever you tell your AI agent. A post it makes for a YouTube channel waits under “Waiting for your approval” on the <Link href="/beta/calendar" className="text-accent hover:underline">Calendar</Link>, and goes out only after you check it there and press Approve. YouTube asks this of every app that posts for you.</li>
        </ul>
      </Section>
    </div>
  );
}
