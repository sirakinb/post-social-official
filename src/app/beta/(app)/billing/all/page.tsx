import Link from "next/link";
import { notFound } from "next/navigation";
import { callServerResult, loadViewer } from "@/lib/beta/workspace";
import type { BillingOverview, Split } from "../../../../../../backend/lib/billing-overview";

export const metadata = { title: "Billing, all customers · Post Social" };

// Billing across every workspace, for Post Social's own admins. The server decides who may
// read it (its ADMIN_EMAILS setting); anyone else gets "not found", here and there.

type Workspace = BillingOverview["workspaces"][number];
type Source = "accounts" | "x" | "dms";
const SOURCES: Array<{ id: Source; label: string }> = [
  { id: "accounts", label: "Connected accounts" },
  { id: "x", label: "X posts" },
  { id: "dms", label: "Automated DMs" },
];
const PLANS: Record<string, string> = { free: "Free", paid: "Paid", tester: "Tester" };
const CARDS: Record<Workspace["card"], string> = { working: "Card on file", failing: "Card failing", none: "No card", not_billed: "Not billed" };

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const count = (n: number) => n.toLocaleString("en-US");
const monthName = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const share = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-ps-line bg-ps-surface p-4">
      <p className="text-xs font-medium text-ps-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-[-0.03em] text-ps-text">{value}</p>
      {note && <p className="mt-1 text-xs text-ps-subtle">{note}</p>}
    </div>
  );
}

const th = "px-4 py-2 font-medium";
const td = "px-4 py-3 align-top";
const amount = "font-mono tabular-nums";

export default async function AllBillingPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await loadViewer("/beta/billing/all");
  const { data: overview } = await callServerResult<BillingOverview>("billing_overview", {});
  if (!overview) notFound();
  const everyone = (await searchParams).show === "everyone";
  const totals = everyone ? overview.totals.all : overview.totals.outside;
  const paidShown = overview.stripe === "ok";
  // Shares come from what was paid once there is any; until then, from what this month expects.
  const shareOf: Split = totals.paid_all_time.total > 0 ? totals.paid_all_time : totals.expected;
  const shareLabel = totals.paid_all_time.total > 0 ? "Share of all paid" : "Share of expected";
  const rows = overview.workspaces
    .filter((w) => everyone || !w.internal)
    .sort((a, b) => (b.paid?.all_time.total ?? 0) - (a.paid?.all_time.total ?? 0) || b.expected.total - a.expected.total || a.created.localeCompare(b.created));
  const months = overview.by_month.map((m) => ({ month: m.month, ...(everyone ? m.all : m.outside) })).filter((m) => m.total > 0);

  return (
    <div className="flex w-full max-w-[1100px] flex-col gap-6 px-4 sm:px-8 pb-14 pt-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-lg font-medium">Billing, all customers</h1>
          <p className="mt-1 text-ps-muted">
            {monthName(overview.month)} so far. Only you can see this page. <Link href="/beta/billing" className="text-ps-plum-soft hover:text-ps-text">Your own billing</Link>
          </p>
        </div>
        <nav aria-label="Who to include" className="flex gap-1 rounded-lg border border-ps-line bg-ps-surface p-1 text-sm">
          {[
            { href: "/beta/billing/all", label: "Customers", on: !everyone },
            { href: "/beta/billing/all?show=everyone", label: "With our own", on: everyone },
          ].map((tab) => (
            <Link key={tab.label} href={tab.href} aria-current={tab.on ? "page" : undefined} className={`rounded-md px-3 py-1 ${tab.on ? "bg-ps-segment text-ps-text" : "text-ps-muted hover:text-ps-text"}`}>
              {tab.label}
            </Link>
          ))}
        </nav>
      </div>

      {overview.stripe !== "ok" && (
        <p role="status" className="rounded-xl border border-ps-line bg-ps-surface px-4 py-3 text-sm text-ps-muted">
          {overview.stripe === "off" ? "Stripe isn't set up here, so payments aren't shown." : "Stripe didn't answer, so payments aren't shown. Refresh to try again."}
        </p>
      )}

      <section aria-label="Totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Expected this month" value={money(totals.expected.total)} note="Accounts for the full month, usage so far" />
        <Stat label="Paid this month" value={paidShown ? money(totals.paid_this_month.total) : "–"} note={totals.unpaid > 0 ? `${money(totals.unpaid)} unpaid` : undefined} />
        <Stat label="Paid all time" value={paidShown ? money(totals.paid_all_time.total) : "–"} note={overview.payments_complete ? undefined : "Newest 2,000 invoices only"} />
        <Stat label="With a card" value={`${count(totals.with_card)} of ${count(totals.workspaces)}`} note={totals.need_attention ? `${count(totals.need_attention)} to look at` : "Nothing to look at"} />
      </section>

      <section aria-label="Where revenue comes from">
        <h2 className="text-sm font-semibold text-ps-text">Where revenue comes from</h2>
        <div className="mt-3 overflow-x-auto rounded-xl border border-ps-line bg-ps-surface">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs text-ps-subtle">
                <th className={th}>Source</th>
                <th className={`${th} text-right`}>Expected this month</th>
                <th className={`${th} text-right`}>Paid this month</th>
                <th className={`${th} text-right`}>Paid all time</th>
                <th className={`${th} w-[28%]`}>{shareLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ps-fg/[0.06]">
              {SOURCES.map((source) => {
                const percent = share(shareOf[source.id], shareOf.total);
                return (
                  <tr key={source.id}>
                    <td className={`${td} text-ps-text`}>{source.label}</td>
                    <td className={`${td} ${amount} text-right text-ps-text`}>{money(totals.expected[source.id])}</td>
                    <td className={`${td} ${amount} text-right text-ps-text`}>{paidShown ? money(totals.paid_this_month[source.id]) : "–"}</td>
                    <td className={`${td} ${amount} text-right text-ps-text`}>{paidShown ? money(totals.paid_all_time[source.id]) : "–"}</td>
                    <td className={td}>
                      <div className="flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ps-fg/[0.06]" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={`${source.label}: ${shareLabel.toLowerCase()}`}>
                          <div className="h-full bg-ps-plum" style={{ width: `${percent}%` }} />
                        </div>
                        <span className={`${amount} w-10 text-right text-xs text-ps-muted`}>{percent}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-ps-subtle">
          X posts this month cost us about {money(totals.x_cost)} and bill {money(totals.x_charged)}. The cost is an estimate from X&apos;s rates; the X console has the real figure.
          {!overview.automations_charging && " Automated DMs aren't charged for yet."}
        </p>
      </section>

      <section aria-label="Paid by month">
        <h2 className="text-sm font-semibold text-ps-text">Paid by month</h2>
        {!months.length ? (
          <p className="mt-3 rounded-xl border border-ps-line bg-ps-surface p-6 text-center text-sm text-ps-muted">{paidShown ? "No payments yet." : "Payments aren't shown."}</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl border border-ps-line bg-ps-surface">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-xs text-ps-subtle">
                  <th className={th}>Month</th>
                  {SOURCES.map((source) => <th key={source.id} className={`${th} text-right`}>{source.label}</th>)}
                  <th className={`${th} text-right`}>Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ps-fg/[0.06]">
                {months.map((m) => (
                  <tr key={m.month}>
                    <td className={`${td} text-ps-text`}>{monthName(m.month)}</td>
                    {SOURCES.map((source) => <td key={source.id} className={`${td} ${amount} text-right text-ps-muted`}>{money(m[source.id])}</td>)}
                    <td className={`${td} ${amount} text-right text-ps-text`}>{money(m.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {everyone && overview.removed_workspaces.customers > 0 && (
          <p className="mt-2 text-xs text-ps-subtle">
            Includes {money(overview.removed_workspaces.paid_all_time.total)} from {count(overview.removed_workspaces.customers)} Stripe {overview.removed_workspaces.customers === 1 ? "customer" : "customers"} whose workspace no longer exists.
          </p>
        )}
        {overview.other_payments.invoices > 0 && (
          <p className="mt-2 text-xs text-ps-subtle">
            Leaves out {money(overview.other_payments.paid)} from {count(overview.other_payments.invoices)} {overview.other_payments.invoices === 1 ? "payment" : "payments"} in the same Stripe account that {overview.other_payments.invoices === 1 ? "isn't" : "aren't"} for Post Social.
          </p>
        )}
      </section>

      <section aria-label="Workspaces">
        <h2 className="text-sm font-semibold text-ps-text">{everyone ? "Every workspace" : "Customers"}</h2>
        {!rows.length ? (
          <p className="mt-3 rounded-xl border border-ps-line bg-ps-surface p-6 text-center text-sm text-ps-muted">No customers yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl border border-ps-line bg-ps-surface">
            <table className="w-full min-w-[1000px] text-sm">
              <thead>
                <tr className="text-left text-xs text-ps-subtle">
                  <th className={th}>Workspace</th>
                  <th className={th}>Plan</th>
                  <th className={`${th} text-right`}>Accounts</th>
                  <th className={`${th} text-right`}>Posts</th>
                  <th className={`${th} text-right`}>X posts</th>
                  <th className={`${th} text-right`}>Automated DMs</th>
                  <th className={`${th} text-right`}>Expected</th>
                  <th className={`${th} text-right`}>Paid this month</th>
                  <th className={`${th} text-right`}>Paid all time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ps-fg/[0.06]">
                {rows.map((w) => (
                  <tr key={w.id}>
                    <td className={td}>
                      <p className="text-ps-text">
                        {w.name}
                        {w.internal && <span className="ml-2 text-xs text-ps-subtle">Ours</span>}
                      </p>
                      {w.owner_email && <p className="mt-0.5 text-xs text-ps-subtle">{w.owner_email}</p>}
                      {w.heard_from && <p className="mt-0.5 text-xs text-ps-subtle">Heard from: {w.heard_from}</p>}
                      {w.attention.map((note) => <p key={note} className="mt-0.5 text-xs text-ps-attention">{note}</p>)}
                    </td>
                    <td className={td}>
                      <p className="text-ps-text">{PLANS[w.plan] ?? w.plan}</p>
                      <p className={`mt-0.5 text-xs ${w.card === "failing" ? "text-ps-attention" : "text-ps-subtle"}`}>{CARDS[w.card]}</p>
                    </td>
                    <td className={`${td} text-right`}>
                      <p className={`${amount} text-ps-text`}>{count(w.accounts.connected)}</p>
                      <p className={`${amount} mt-0.5 text-xs text-ps-subtle`}>{money(w.accounts.monthly)} a month</p>
                    </td>
                    <td className={`${td} ${amount} text-right text-ps-text`}>{count(w.posts)}</td>
                    <td className={`${td} text-right`}>
                      <p className={`${amount} text-ps-text`}>{count(w.x.posts)}</p>
                      <p className={`${amount} mt-0.5 text-xs text-ps-subtle`}>{w.x.limit ? `${money(w.x.charged)} of ${money(w.x.limit)}` : money(w.x.charged)}</p>
                    </td>
                    <td className={`${td} text-right`}>
                      <p className={`${amount} text-ps-text`}>{count(w.dms.sent)}</p>
                      <p className={`${amount} mt-0.5 text-xs text-ps-subtle`}>
                        {w.dms.people_limit !== null ? `${count(w.dms.people)} of ${count(w.dms.people_limit)} people` : `${count(w.dms.people)} ${w.dms.people === 1 ? "person" : "people"}`} · {money(w.dms.charged)}
                      </p>
                    </td>
                    <td className={`${td} ${amount} text-right text-ps-text`}>{money(w.expected.total)}</td>
                    <td className={`${td} ${amount} text-right text-ps-text`}>{w.paid ? money(w.paid.this_month.total) : "–"}</td>
                    <td className={`${td} text-right`}>
                      <p className={`${amount} text-ps-text`}>{w.paid ? money(w.paid.all_time.total) : "–"}</p>
                      {w.paid && w.paid.invoices > 0 && <p className="mt-0.5 text-xs text-ps-subtle">{count(w.paid.invoices)} {w.paid.invoices === 1 ? "payment" : "payments"}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-ps-subtle">
          &quot;Heard from&quot; is the person&apos;s own answer when they signed up. Posts, X posts and automated DMs are this month so far (UTC). Posts are everything published, on every platform. Automated DMs are the DMs sent, with the people who got one below (each counted once a month, which is what is billed). Expected is what the month is on course to bill. Paid is what Stripe collected for Post Social.
        </p>
      </section>
    </div>
  );
}
