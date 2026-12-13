// What's-new emails: a short email from Aki when something major ships, listing a few
// changelog entries with a button to the changelog.
//
//   - Each email is written here, in UPDATE_EMAILS, and goes out because it was released:
//     the wording is reviewed in its pull request, and nothing sends before `sendAt`.
//   - It goes once per person, to each workspace's owner who signed up before `sendAt`, has
//     a confirmed email and hasn't unsubscribed (the same unsubscribe as the other emails).
//   - It only sends in the week after `sendAt`, so an old one can never go out later (to
//     someone who was missed, or after a table was restored).
//
// The worker runs the sweep with the nudge emails (worker/src/index.ts; off unless
// NUDGE_EMAILS is "on"). Same sender, look and footer as backend/lib/nudges.ts.
import type { Sql } from "./access";
import { cardHtml, firstName, unsubscribeUrl, type Content, type Email } from "./nudges";

export type UpdateEmail = {
  // Lowercase letters, digits and dashes. Never reuse or change one that has been sent.
  id: string;
  // When it may start going out, ISO 8601 with an offset.
  sendAt: string;
  subject: string;
  // The line an inbox shows after the subject.
  preheader: string;
  headline: string;
  intro: string;
  // Each `title` is a changelog entry's title (src/lib/changelog.ts), with one plain line.
  items: Array<{ title: string; line: string }>;
};

export const UPDATE_EMAILS: UpdateEmail[] = [
  {
    id: "2026-11-28",
    sendAt: "2026-11-28T16:15:00-05:00",
    subject: "New in Post Social: Continue with Google and official YouTube stats",
    preheader: "Plus a move to new servers.",
    headline: "New in Post Social",
    intro: "Here's what shipped this week:",
    items: [
      { title: "Continue with Google", line: "Sign in or start an account with Google. We ask for your name and email only." },
      { title: "Official YouTube stats", line: "Views, likes and comments now come straight from YouTube. Channels connected earlier reconnect once from Accounts." },
      { title: "Post Social moved to new servers", line: "If you have a Bluesky account connected, you may need to reconnect it. Everything else carried over." },
    ],
  },
  {
    id: "2026-12-14",
    sendAt: "2026-12-14T10:00:00-05:00",
    subject: "New in Post Social: collect emails from your comments",
    preheader: "Follow checks, beehiiv and Mailchimp, and a file of every email you collect.",
    headline: "New in Post Social",
    intro: "Here's what shipped these past two weeks:",
    items: [
      { title: "Automations can check follows and collect emails", line: "A comment-to-DM automation can now check that someone follows you and ask for their email before it sends your link. Your first 100 people each month are still free." },
      { title: "Integrations: send collected emails to beehiiv or any tool", line: "Connect beehiiv under Settings, Integrations, and each email you collect becomes a subscriber." },
      { title: "Connect Mailchimp to your automations", line: "Sign in at Mailchimp once and collected emails join your audience, with tags if you want them." },
      { title: "Download your collected emails as a file", line: "One button on Contacts saves every email as a CSV, for a spreadsheet or a tool like Substack." },
      { title: "Long YouTube videos, up to 20 GB", line: "Full-length videos now fit once a card is on file. The Free plan stays at 1 GB a file." },
    ],
  },
];

// How long after `sendAt` an email may still go out.
export const SEND_WINDOW_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

export function updateEmailProblem(update: UpdateEmail): string | null {
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(update.id)) return "id must be lowercase letters, digits and dashes";
  if (Number.isNaN(Date.parse(update.sendAt)) || !/([+-]\d\d:\d\d|Z)$/.test(update.sendAt)) return "sendAt must be a time with an offset";
  if (!update.subject.trim() || !update.headline.trim() || !update.intro.trim() || !update.preheader.trim()) return "subject, preheader, headline and intro are needed";
  if (!update.items.length || update.items.some((item) => !item.title.trim() || !item.line.trim())) return "at least one item, each with a title and a line";
  return null;
}

// The emails that may go out now: past their send time, and not more than a week past it.
export function updatesToSend(now: number, updates: UpdateEmail[] = UPDATE_EMAILS): UpdateEmail[] {
  return updates.filter((update) => {
    const from = Date.parse(update.sendAt);
    return !updateEmailProblem(update) && now >= from && now < from + SEND_WINDOW_DAYS * DAY;
  });
}

export type Recipient = { user_id: string; email: string; name: string | null; workspace_id: string };

export function composeUpdateEmail(update: UpdateEmail, to: Recipient, appUrl: string, unsubscribe: string): Email {
  const hi = `Hi ${firstName(to.name)},`;
  const changelog = `${appUrl}/changelog`;
  const after = ["Questions or ideas? Just reply to this email. I read every reply."];
  const content: Content = {
    subject: update.subject,
    preheader: update.preheader,
    label: "What's new",
    headline: update.headline,
    intro: [hi, update.intro],
    items: update.items,
    button: { text: "Read the changelog", url: changelog },
    after,
  };
  const text = [
    hi,
    update.intro,
    update.items.map((item) => `- ${item.title}. ${item.line}`).join("\n"),
    `Read the changelog: ${changelog}`,
    ...after,
    "Aki\nPost Social",
    "--",
    `You're getting this because you signed up for Post Social. Unsubscribe: ${unsubscribe}`,
  ].join("\n\n");
  return { to: to.email, subject: update.subject, text, html: cardHtml(content, appUrl, unsubscribe), unsubscribeUrl: unsubscribe, user_id: to.user_id, kind: update.id, type: "update" };
}

// Each workspace's owner (the person who created it), once per person, with a confirmed
// email, signed up before the email's send time, not unsubscribed, and not sent it yet.
export async function findRecipients(sql: Sql, update: UpdateEmail, limit = 50): Promise<Recipient[]> {
  return sql<Recipient>(
    `SELECT DISTINCT ON (m.user_id) m.user_id, u.email, a.display_name AS name, w.id AS workspace_id
       FROM public.workspaces w
       JOIN public.workspace_members m ON m.workspace_id = w.id AND m.role = 'owner' AND m.user_id = w.created_by
       JOIN auth.users u ON u.id = m.user_id AND u.email_verified
       LEFT JOIN public.actors a ON a.workspace_id = w.id AND a.user_id = m.user_id AND a.kind = 'user'
      WHERE w.created_at < $2::timestamptz
        AND NOT EXISTS (SELECT 1 FROM public.email_updates s WHERE s.user_id = m.user_id AND s.update_id = $1)
        AND NOT EXISTS (SELECT 1 FROM public.email_preferences p WHERE p.user_id = m.user_id AND p.nudges_off_at IS NOT NULL)
      ORDER BY m.user_id, w.created_at
      LIMIT $3`,
    [update.id, new Date(Date.parse(update.sendAt)).toISOString(), limit],
  );
}

export type UpdateDeps = {
  sql: Sql;
  // The id Resend gave the email ("" if it gave none), or null when the send failed.
  send: (email: Email) => Promise<string | null>;
  appUrl: string;
  secret: string;
  now?: () => number;
  updates?: UpdateEmail[];
  log?: (message: string, details?: Record<string, unknown>) => void;
};

// Claims each email in email_updates before sending it, so a restart or a second worker never
// sends it twice; a failed send gives the claim back for the next sweep.
export async function runUpdateSweep(deps: UpdateDeps): Promise<number> {
  let sent = 0;
  for (const update of updatesToSend((deps.now ?? Date.now)(), deps.updates)) {
    for (const to of await findRecipients(deps.sql, update)) {
      const claimed = await deps
        .sql<{ user_id: string }>(`INSERT INTO public.email_updates (user_id, update_id, workspace_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING user_id`, [to.user_id, update.id, to.workspace_id])
        .catch(() => {
          deps.log?.("update email not claimed", { update: update.id });
          return [];
        });
      if (!claimed.length) continue;
      const email = composeUpdateEmail(update, to, deps.appUrl, await unsubscribeUrl(deps.appUrl, deps.secret, to.user_id));
      const id = await deps.send(email).catch(() => null);
      if (id !== null) {
        sent++;
        if (id) await deps.sql(`UPDATE public.email_updates SET resend_id = $3 WHERE user_id = $1 AND update_id = $2`, [to.user_id, update.id, id]).catch(() => undefined);
      } else {
        await deps.sql(`DELETE FROM public.email_updates WHERE user_id = $1 AND update_id = $2`, [to.user_id, update.id]);
        deps.log?.("update email failed", { update: update.id });
      }
    }
  }
  return sent;
}
