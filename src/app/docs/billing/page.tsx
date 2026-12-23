import Link from "next/link";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, MONTHLY_CREDIT, PRICE_BANDS, X_PRICES, automationStartDay, monthlyBill, xPriceText } from "@/lib/pricing";
import { SITE } from "@/lib/site";

export const metadata = {
  alternates: { canonical: `${SITE}/docs/billing` },
  title: "Docs: pricing and billing · Post Social",
  description: "How Post Social bills: your first 2 accounts are free, then usage-based pricing per connected account, with X posts at cost plus a little and a monthly cap.",
};

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const cents = (n: number) => `${Math.round(n * 100)}¢`;
const band = (b: (typeof PRICE_BANDS)[number]) => (b.to === Infinity ? `${b.from}+` : `${b.from}–${b.to}`);

// The first accounts are free, so the first paid step starts after them (the $10 credit below is how that works on the invoice).
const PRICE_ROWS = [
  { accounts: `1–${FREE_ACCOUNTS}`, price: "Free" },
  ...PRICE_BANDS.map((b, i) => ({ accounts: i === 0 ? `${FREE_ACCOUNTS + 1}–${b.to}` : band(b), price: money(b.perAccount) })),
];

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 id={id} className="mt-12 scroll-mt-24 text-xl font-semibold text-ink">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-muted">{children}</div>
    </section>
  );
}

// One worked example: the bill for `accounts`, line by line.
function Example({ accounts }: { accounts: number }) {
  const bill = monthlyBill(accounts);
  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <p className="text-sm font-semibold text-ink">{accounts} accounts all month</p>
      <ul className="mt-2 space-y-1 font-mono text-xs text-ink-muted">
        {bill.bands.filter((b) => b.units).map((b) => (
          <li key={b.from} className="flex justify-between gap-4"><span>{b.units} × {money(b.perAccount)}</span><span>{money(b.amount)}</span></li>
        ))}
        <li className="flex justify-between gap-4"><span>Monthly credit</span><span>−{money(bill.credit)}</span></li>
        <li className="flex justify-between gap-4 border-t border-border pt-1 text-ink"><span>Total</span><span>{money(bill.total)}</span></li>
      </ul>
    </div>
  );
}

export default function BillingDocsPage() {
  return (
    <div>
        <p className="utility-label text-accent">Post Social / Docs / Billing</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em] text-ink">Pricing and billing</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
          Your first {FREE_ACCOUNTS}{" "}accounts are free, with no card needed. After that it&apos;s usage based: you pay per connected account, only while it&apos;s connected. X posts are a few cents
          each, need a card, and are added to your monthly bill from the first one.
        </p>

        <Section id="accounts" title="Connected accounts">
          <p>
            You pay for each social account you connect (an Instagram account, a Facebook Page, a YouTube channel, and so on). The price per account drops as you grow, and each step only applies to
            the accounts in it:
          </p>
          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-ink-subtle"><th className="px-4 py-2 font-medium">Accounts</th><th className="px-4 py-2 text-right font-medium">Per account, per month</th></tr></thead>
              <tbody className="divide-y divide-border">
                {PRICE_ROWS.map((row) => (
                  <tr key={row.accounts}><td className="px-4 py-2 font-mono text-ink">{row.accounts}</td><td className="px-4 py-2 text-right text-ink">{row.price}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Every workspace gets a {money(MONTHLY_CREDIT)} credit each month, which covers your first {FREE_ACCOUNTS} accounts. So with {FREE_ACCOUNTS} or fewer you pay nothing for accounts. You need a
            card to connect a {FREE_ACCOUNTS + 1}rd, or to post to X; adding one doesn&apos;t cost anything by itself.
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <Example accounts={5} />
            <Example accounts={12} />
            <Example accounts={150} />
          </div>
        </Section>

        <Section id="usage" title="Only pay for what you use">
          <p>
            Your {FREE_ACCOUNTS + 1}rd account is charged when you add it. The day you add a card becomes your billing date. Each account you connect after that is charged right away for the days left in your
            billing month, then it&apos;s part of your monthly charge. Disconnect one and your next charge goes down. Nothing to switch on: connecting and disconnecting in Post Social is enough.
          </p>
          <p>
            Example: you have 4 accounts ({money(monthlyBill(4).total)} a month) and connect a 5th halfway through your billing month. You&apos;re charged about{" "}
            {money((monthlyBill(5).total - monthlyBill(4).total) / 2)} that day, then {money(monthlyBill(5).total)} a month from your next billing date.
          </p>
        </Section>

        <Section id="x" title="X posts">
          <p>
            X posts are billed by use: {xPriceText()} in the text. Reading posts and stats costs you nothing.
          </p>
          <p>
            Posting to X needs a card: add one on the Billing page, and every X post is added to your monthly bill, even if you only have 1 account. You set a monthly X
            limit there ({money(X_PRICES.defaultMonthlyCap)}{" "}to start), and the page warns you once you&apos;ve used 80%. At the limit, new X posts fail with a note saying so until next month (or until you
            raise it), and you can retry them; your other platforms keep posting. X follower counts in Analytics also need a card, and so do the X posts you made outside Post Social: with a card they are brought in at no charge, the last 90 days first, then each new post, with their numbers refreshed 1, 7 and 30 days after posting.
          </p>
          <p>Tip: leave links out of X posts (put them in a reply or your bio) and each post costs {cents(X_PRICES.post)} instead of {cents(X_PRICES.postWithLink)}.</p>
        </Section>

        {automationStartDay() && (
          <Section id="automations" title="Automated DMs">
            <p>
              Automations are billed by the people they message. A person counts once a calendar month, however many DMs they get. The first{" "}
              {AUTOMATION_PRICES.freePeople} people each month are free, with no card needed. After that it&apos;s {cents(AUTOMATION_PRICES.perPerson)} a person up to{" "}
              {AUTOMATION_PRICES.bandPeople.toLocaleString("en-US")} people, then half a cent a person. Automated DMs have been billed this way since {automationStartDay()}.
            </p>
            <p>
              Only people an automation sent a DM to count. Comments and messages that got no DM, DMs that failed, and replies you type yourself in the Inbox don&apos;t.
            </p>
            <p>
              Past the free {AUTOMATION_PRICES.freePeople} you need a card. You set a monthly limit on the Billing page ({money(AUTOMATION_PRICES.defaultMonthlyCap)}{" "}to start), and the page warns you
              once you&apos;ve used 80%. At the limit, automations stop messaging new people until next month (or until you raise it); people already counted that month still get their DMs. Each
              comment or message that was skipped shows in the automation&apos;s activity with the reason.
            </p>
          </Section>
        )}

        <Section id="invoices" title="Cards, invoices and cancelling">
          <p>
            Add a card on the <Link href="/beta/billing" className="text-accent hover:underline">Billing page</Link>. Payments are handled by Stripe; Post Social never sees your card. Update (next
            to your card) and Cancel paid plan open Stripe&apos;s page, where you change your card, download invoices and receipts, or cancel.
          </p>
          <p>
            Each invoice lists your accounts by price step, the {money(MONTHLY_CREDIT)}{" "}credit, any changes during the month, and last month&apos;s X posts. If a payment fails, Stripe tries again for a
            few days and your posts keep going in the meantime. Cancel any time: you keep the rest of the month you paid for, then the workspace goes back to Free and any X posts since your last bill are
            charged one last time. Nothing is deleted, but posting pauses until you&apos;re down to {FREE_ACCOUNTS} connected accounts or add a card again, and X posts need a card again.
          </p>
          <p>Only the workspace owner and admins can change billing. Questions or more than 2,000 accounts: <a href="mailto:support@postsocial.xyz" className="text-accent hover:underline">support@postsocial.xyz</a>.</p>
        </Section>

        <p className="mt-12 text-xs text-ink-subtle"><Link href="/docs" className="hover:underline">Back to the docs</Link> · <Link href="/pricing" className="hover:underline">Pricing calculator</Link></p>
    </div>
  );
}
