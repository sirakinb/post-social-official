import Link from "next/link";
import { PageHeader, Section } from "@/components/docs/parts";
import { AUTOMATION_PRICES } from "@/lib/pricing";
import { SITE } from "@/lib/site";

export const metadata = {
  alternates: { canonical: `${SITE}/docs/automations` },
  title: "Docs: automations · Post Social",
  description: "Send a DM to people who comment a keyword, DM you one, reply to your story or mention you in theirs. Check they follow you, collect their email, and send it to beehiiv or Mailchimp.",
};

const link = "text-accent hover:underline";

// The four states a person can be in, as the automation's Activity list names them.
const STAGES: { name: string; meaning: string }[] = [
  { name: "Waiting for their tap", meaning: "The first DM went out. Nothing more happens until they tap its button or type a reply." },
  { name: "Asked to follow", meaning: "They tapped, but don't follow the account yet. They are checked again each time they tap." },
  { name: "Asked for their email", meaning: "The email question went out and the automation is waiting for their reply." },
  { name: "Got the links", meaning: "They passed every step and the last message, with your link buttons, was sent." },
];

// The columns of the downloaded file, in order.
const COLUMNS: { name: string; meaning: string }[] = [
  { name: "email", meaning: "The address they typed." },
  { name: "handle", meaning: "Their username on the platform." },
  { name: "name", meaning: "Their display name, when the platform gives one." },
  { name: "platform", meaning: "instagram, facebook or threads." },
  { name: "account", meaning: "Which of your accounts they wrote to." },
  { name: "tags", meaning: "The tags you gave the contact." },
  { name: "first_seen", meaning: "When they first commented or messaged." },
];

export default function AutomationsPage() {
  return (
    <div>
      <PageHeader label="Post Social / Docs / Automations" title="Automations">
        <p>
          When someone comments a keyword on your post, Post Social sends them a DM with your link. An automation can also start when someone sends you a DM with a keyword, replies to your story or mentions you in
          their story. It can first check that they follow you and ask for their email, then send that email to your newsletter tool. Everything here is checked against how Post Social works today.
        </p>
      </PageHeader>

      <Section id="where" title="Where it works">
        <ul className="list-disc space-y-1 pl-5">
          <li><span className="text-ink">Instagram.</span> Starts from a comment, a DM, a story reply or a story mention. DMs, the follow check and the email question.</li>
          <li><span className="text-ink">Facebook Pages.</span> Starts from a comment or a DM. DMs and the email question. Facebook doesn&apos;t tell apps who follows a Page, so there is no follow check.</li>
          <li><span className="text-ink">Threads.</span> Starts from a comment only. Threads has no DMs for apps, so the automation replies under the comment instead.</li>
        </ul>
        <p>Automations live under Inbox, then Automations. Reviewers can look but not change them.</p>
      </Section>

      <Section id="starts" title="What starts an automation">
        <p>On an Instagram account or a Facebook Page the form begins with &ldquo;Starts when someone&rdquo;. Choose one:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><span className="text-ink">Comments on a post.</span> On one post, or every post on the account. Keywords are optional.</li>
          <li>
            <span className="text-ink">Sends you a DM with a keyword</span> (Instagram and Facebook Pages). The &ldquo;DM me LINK&rdquo; call to action. It needs at least one keyword, and only a typed message counts: a tapped
            button, a photo, a voice note or a shared post starts nothing.
          </li>
          <li><span className="text-ink">Replies to your story</span> (Instagram). Keywords are optional: leave them empty to answer every story reply.</li>
          <li><span className="text-ink">Mentions you in their story</span> (Instagram). A mention has no words in it, so there are no keywords: everyone who mentions you gets your DM.</li>
        </ul>
        <p>For the last three there is no post to choose and no reply under a comment. Your DM is sent in the same chat as their message.</p>
      </Section>

      <Section id="set-up" title="Set one up">
        <ol className="list-decimal space-y-1 pl-5">
          <li><span className="text-ink">Choose the account and what starts it.</span> For comments, also choose one post or every post on the account.</li>
          <li>
            <span className="text-ink">Add keywords.</span> Separate them with commas, or leave the box empty to answer every comment or every story reply (a DM automation needs at least one). By default a keyword counts as a whole word: GUIDE fires on &ldquo;send the guide!&rdquo; but not
            &ldquo;guidebook&rdquo;. You can also match it anywhere, or only when the whole comment or message is the keyword, and list words that make the automation ignore one.
          </li>
          <li><span className="text-ink">Write the DM.</span> Put {"{username}"} where their name should go, and add up to 3 link buttons.</li>
          <li><span className="text-ink">For comments, optionally reply under their comment too,</span> for example &ldquo;Sent you a DM.&rdquo;</li>
          <li>
            <span className="text-ink">Decide what happens if they do it again:</span> DM them once only, or every time. An automation that starts from a message and answers every time stops at 5 DMs to one person in an
            hour.
          </li>
        </ol>
      </Section>

      <Section id="steps" title="Steps before they get the link">
        <p>Under &ldquo;Before they get the links&rdquo; you can turn on one or both steps. With either on, the first DM carries a button instead of your links, and your links go out in the last message once the steps are passed.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <span className="text-ink">Only people who follow you</span> (Instagram). When they tap the button, Post Social checks that they follow the account. Someone who doesn&apos;t is asked to follow and checked again on their next
            tap, up to 5 times.
          </li>
          <li>
            <span className="text-ink">Ask for their email.</span> They reply with their address and it is saved on their contact. Someone whose reply isn&apos;t an email address is asked to send it again, twice at most. Say in the question
            what you&apos;ll send them.
          </li>
        </ul>
        <p>You can change the button&apos;s wording, the follow message, the email question and the last message. A typed reply counts the same as a tap.</p>
        <p>
          The button is there because of the platforms&apos; rules: an app may send one DM for a comment, within 7 days of it, and can only keep the conversation going for 24 hours after the person taps or replies. When
          the automation starts from their DM, story reply or mention, their own message opens that 24-hour window. A typed reply that comes more than 7 days after the automation last wrote to them no longer counts as
          an answer to its step.
        </p>
      </Section>

      <Section id="emails" title="Where collected emails go">
        <p>Every email is saved in Contacts, under Inbox. You can also send each one to the tools you keep your list in. Connect them once under Settings, then Integrations:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <span className="text-ink">beehiiv.</span> Paste an API key (in beehiiv: Settings, then API, then Create new API key) and choose the publication. Each email becomes a subscriber. An automation can also start one of your
            beehiiv automations, for example the one that emails the gift; that beehiiv automation needs an &ldquo;Add by API&rdquo; trigger.
          </li>
          <li>
            <span className="text-ink">Mailchimp.</span> Press Connect Mailchimp, sign in at Mailchimp and approve Post Social. There is nothing to copy or paste. Each email joins your audience, with tags if you add them, and you can change which audience if you have several. A
            tag can start one of your Mailchimp automations. If the audience asks new people to confirm by email, Mailchimp sends them that confirmation first.
          </li>
        </ul>
        <p>Then open the automation, turn on &ldquo;Ask for their email&rdquo; and tick where its emails go. One automation can send to several tools.</p>
        <p>Your key and sign-in are stored encrypted and never shown again. You can pause or disconnect a tool on the Integrations page at any time; emails keep being saved in Contacts.</p>
      </Section>

      <Section id="activity" title="See how each person got on">
        <p>An automation with steps counts how many people tapped, followed, gave an email and got the links. Its Activity list shows each person, what they wrote (a story mention has no words) and where they are:</p>
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-ink-subtle"><th className="px-4 py-2 font-medium">Activity says</th><th className="px-4 py-2 font-medium">What it means</th></tr></thead>
            <tbody className="divide-y divide-border">
              {STAGES.map((stage) => (
                <tr key={stage.name} className="align-top">
                  <td className="px-4 py-2 text-ink sm:whitespace-nowrap">{stage.name}</td>
                  <td className="px-4 py-2">{stage.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Next to a collected email you see whether it reached each tool: &ldquo;Sent to&rdquo;, &ldquo;On its way to&rdquo; or &ldquo;Didn&apos;t reach&rdquo;, with the reason. An email that doesn&apos;t arrive is tried again
          several times over the next hours before it is marked as not arrived. The Integrations page shows each tool&apos;s last problem.
        </p>
      </Section>

      <Section id="download" title="Download your emails">
        <p>
          Contacts has a button, Download emails (CSV). It saves a file of every contact with an email, up to 50,000 rows, which opens in Excel or Google Sheets and uploads to list tools that take files, such as Substack. Each
          automation&apos;s page has the same button for only the emails it collected.
        </p>
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-ink-subtle"><th className="px-4 py-2 font-medium">Column</th><th className="px-4 py-2 font-medium">What it holds</th></tr></thead>
            <tbody className="divide-y divide-border">
              {COLUMNS.map((column) => (
                <tr key={column.name} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-ink">{column.name}</td>
                  <td className="px-4 py-2">{column.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="agent" title="Ask your AI agent">
        <p>Your AI agent can set up and change automations, choose where their emails go, read the results and get the list of emails. For example:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>&ldquo;On my latest Instagram post, DM anyone who comments GUIDE. Check they follow me, ask for their email, then send this link.&rdquo;</li>
          <li>&ldquo;When someone DMs me the word LINK on Instagram, send them this link.&rdquo;</li>
          <li>&ldquo;Send the emails from my GUIDE automation to my beehiiv publication.&rdquo;</li>
          <li>&ldquo;How many people gave their email this week, and did they all reach Mailchimp?&rdquo;</li>
        </ul>
        <p>
          Connecting beehiiv or Mailchimp stays on the Integrations page, so a key never passes through a chat. Every action an agent can take is listed under <Link href="/docs/tools" className={link}>Tools</Link>.
        </p>
      </Section>

      <Section id="cost" title="What it costs">
        <p>
          Automations are billed by the people they message. The first {AUTOMATION_PRICES.freePeople} people each month are free, with no card needed. The steps, the integrations and the download cost nothing extra. See{" "}
          <Link href="/docs/billing#automations" className={link}>automated DMs in pricing and billing</Link>.
        </p>
      </Section>
    </div>
  );
}
