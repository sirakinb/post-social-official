// Billing across every workspace, for Post Social's owner only: who pays what, where the
// money comes from (connected accounts, X posts, automated DMs), who is near a limit or has a
// failing card, and what X posts cost us next to what we billed for them. Customers never
// see this: it is refused to everyone whose sign-in email isn't in the API's ADMIN_EMAILS
// setting, and to every API key and AI app (it reads across workspaces, and a key belongs to
// one). With the setting missing it is refused to everyone.
import { ApiError, isAgentCaller, type Caller, type Sql } from "./access";
import { peopleWithin } from "./automation-billing";
import type { Stripe } from "./billing";
import { AUTOMATION_PRICES, X_PRICES, automationCents, automationCharging, monthlyBill, xCost } from "./pricing";
import { heardFrom } from "./signup-sources";
import { PAID_STATUSES } from "./x-billing";

export type OverviewDeps = { sql: Sql; stripe: Stripe | null; admins: string[]; automationChargesFrom?: string | null };

// The ADMIN_EMAILS setting as a list: lower case, no blanks.
export const adminList = (value: string | null | undefined) => (value ?? "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);

// Mail providers anyone can sign up with: sharing one of these with an admin says nothing.
const PUBLIC_MAIL = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com"]);
const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1);

// Our own and test workspaces: a member is an admin, or has an address at an admin's own
// company domain (test logins like name+test@ourdomain). Left out of the customer totals.
export function isInternal(memberEmails: string[], admins: string[]) {
  const ownDomains = new Set(admins.map(domainOf).filter((domain) => domain && !PUBLIC_MAIL.has(domain)));
  return memberEmails.some((raw) => {
    const email = raw.trim().toLowerCase();
    return admins.includes(email) || ownDomains.has(domainOf(email));
  });
}

// The same answer to a customer, a key and a missing setting, so nothing can be learned
// from asking.
const refused = () => new ApiError(404, "That page was not found.", "not_admin");

async function requireAdmin(deps: OverviewDeps, caller: Caller) {
  if (isAgentCaller(caller) || !deps.admins.length) throw refused();
  const [row] = await deps.sql<{ email: string | null; email_verified: boolean | null }>(`SELECT email, email_verified FROM auth.users WHERE id = $1`, [caller.userId]);
  // An address someone signed up with but never confirmed proves nothing.
  if (!row?.email || row.email_verified !== true || !deps.admins.includes(row.email.trim().toLowerCase())) throw refused();
}

// Money by where it comes from, in dollars.
export type Split = { accounts: number; x: number; dms: number; total: number };
type CentSplit = { accounts: number; x: number; dms: number };
const noCents = (): CentSplit => ({ accounts: 0, x: 0, dms: 0 });
const add = (into: CentSplit, more: CentSplit) => {
  into.accounts += more.accounts;
  into.x += more.x;
  into.dms += more.dms;
};
const dollars = (cents: number) => Math.round(cents) / 100;
const split = (cents: CentSplit): Split => ({ accounts: dollars(cents.accounts), x: dollars(cents.x), dms: dollars(cents.dms), total: dollars(cents.accounts + cents.x + cents.dms) });

// A paid invoice's money by source: the X and automated DM lines we added to it (recorded
// when they were added), and the rest is connected accounts.
export function splitInvoice(paidCents: number, lines: { x?: number; dms?: number } | undefined): CentSplit {
  const paid = Math.max(0, paidCents);
  const x = Math.min(paid, Math.max(0, lines?.x ?? 0));
  const dms = Math.min(paid - x, Math.max(0, lines?.dms ?? 0));
  return { accounts: paid - x - dms, x, dms };
}

type StripeInvoice = {
  id: string;
  customer: string | null;
  amount_paid?: number;
  amount_remaining?: number;
  created: number;
  status_transitions?: { paid_at?: number | null } | null;
  // What the invoice was made from. A subscription's invoice carries that subscription's metadata.
  parent?: { subscription_details?: { metadata?: Record<string, string> | null } | null } | null;
};

// The Stripe account bills other things besides Post Social, so only these invoices count: a
// customer one of our workspaces has, or an invoice from a Post Social subscription (checkout
// puts the workspace in the subscription's metadata, and Stripe copies it onto each invoice),
// which is what still names a customer whose workspace has since been removed.
export function isOurInvoice(invoice: StripeInvoice, ourCustomers: ReadonlySet<string>) {
  if (!invoice.customer) return false;
  return ourCustomers.has(invoice.customer) || Boolean(invoice.parent?.subscription_details?.metadata?.workspace_id);
}

const PAGE = 100;
const MAX_PAGES = 20;

// Every invoice with one status, newest first. `complete` is false when there were more
// than we read (2,000), so the page can say its totals are short.
async function invoicesWith(stripe: Stripe, status: "paid" | "open") {
  const found: StripeInvoice[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = await stripe.request<{ data: StripeInvoice[]; has_more: boolean }>("GET", "/v1/invoices", { status, limit: PAGE, starting_after: after });
    found.push(...batch.data);
    if (!batch.has_more || !batch.data.length) return { invoices: found, complete: true };
    after = batch.data[batch.data.length - 1].id;
  }
  return { invoices: found, complete: false };
}

type Row = {
  id: string;
  name: string;
  created: string;
  plan_id: string;
  stripe_customer_id: string | null;
  subscription_status: string | null;
  billed_quantity: number | null;
  x_cap_cents: number;
  dm_cap_cents: number;
  connected: number;
  owner_email: string | null;
  member_emails: string[] | null;
  heard_source: string | null;
  heard_detail: string | null;
  posts: number;
  x_posts: number;
  x_link_posts: number;
  x_cents: number;
  dms_sent: number;
  dm_people: number;
  dm_billable_people: number;
};

const percentOf = (used: number, limit: number | null) => (limit === null || limit <= 0 ? null : Math.round((used / limit) * 100));
const monthOf = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 7);

export async function billingOverview(deps: OverviewDeps, caller: Caller, now = new Date()) {
  await requireAdmin(deps, caller);
  const rows = await deps.sql<Row>(
    `WITH this_month AS (
       SELECT date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS starts, date_trunc('month', now() AT TIME ZONE 'UTC')::date AS day)
     SELECT w.id, w.name, to_char(w.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS created,
            coalesce(p.plan_id, 'tester') AS plan_id,
            b.stripe_customer_id, b.subscription_status, b.billed_quantity,
            coalesce(b.x_monthly_cap_cents, $1)::int AS x_cap_cents,
            coalesce(b.automation_monthly_cap_cents, $2)::int AS dm_cap_cents,
            (SELECT count(*)::int FROM public.connected_accounts a WHERE a.workspace_id = w.id AND a.health <> 'disconnected') AS connected,
            (SELECT u.email FROM public.workspace_members m JOIN auth.users u ON u.id = m.user_id
             WHERE m.workspace_id = w.id ORDER BY (m.role = 'owner') DESC, m.created_at LIMIT 1) AS owner_email,
            (SELECT array_agg(u.email) FROM public.workspace_members m JOIN auth.users u ON u.id = m.user_id WHERE m.workspace_id = w.id) AS member_emails,
            h.source AS heard_source, h.detail AS heard_detail,
            (SELECT coalesce(sum(e.quantity), 0)::int FROM public.usage_events e
             WHERE e.workspace_id = w.id AND e.event_type = 'post_published' AND e.occurred_at >= (SELECT starts FROM this_month)) AS posts,
            (SELECT count(*)::int FROM public.automation_runs r
             WHERE r.workspace_id = w.id AND r.status = 'sent' AND r.dm_text IS NOT NULL AND r.created_at >= (SELECT starts FROM this_month)) AS dms_sent,
            x.posts AS x_posts, x.link_posts AS x_link_posts, x.cents AS x_cents,
            d.people AS dm_people, d.billable_people AS dm_billable_people
     FROM public.workspaces w
     LEFT JOIN public.workspace_plans p ON p.workspace_id = w.id
     LEFT JOIN public.workspace_billing b ON b.workspace_id = w.id
     -- How the person who made the workspace says they heard about Post Social.
     LEFT JOIN public.signup_sources h ON h.user_id = w.created_by AND h.workspace_id = w.id
     LEFT JOIN LATERAL (
       SELECT count(*)::int AS posts, count(*) FILTER (WHERE c.with_link)::int AS link_posts, coalesce(sum(c.cents), 0)::int AS cents
       FROM public.x_charges c WHERE c.workspace_id = w.id AND c.created_at >= (SELECT starts FROM this_month)) x ON true
     LEFT JOIN LATERAL (
       SELECT count(*)::int AS people, count(*) FILTER (WHERE a.billable)::int AS billable_people
       FROM public.automation_people a WHERE a.workspace_id = w.id AND a.month = (SELECT day FROM this_month)) d ON true
     ORDER BY w.created_at`,
    [X_PRICES.defaultMonthlyCap * 100, AUTOMATION_PRICES.defaultMonthlyCap * 100],
  );
  const lineRows = await deps.sql<{ stripe_invoice_id: string; kind: "x" | "dms"; cents: number }>(
    `SELECT stripe_invoice_id, 'x' AS kind, sum(cents)::int AS cents FROM public.x_invoice_lines GROUP BY 1
     UNION ALL
     SELECT stripe_invoice_id, 'dms' AS kind, sum(cents)::int AS cents FROM public.automation_invoice_lines GROUP BY 1`,
    [],
  );
  const lines = new Map<string, { x?: number; dms?: number }>();
  for (const line of lineRows) lines.set(line.stripe_invoice_id, { ...lines.get(line.stripe_invoice_id), [line.kind]: line.cents });

  // What Stripe collected. Best effort: without it the page still shows this month's usage.
  let stripeState: "ok" | "off" | "unavailable" = deps.stripe ? "ok" : "off";
  let paidInvoices: StripeInvoice[] = [];
  let openInvoices: StripeInvoice[] = [];
  let complete = true;
  if (deps.stripe) {
    try {
      const [paid, open] = await Promise.all([invoicesWith(deps.stripe, "paid"), invoicesWith(deps.stripe, "open")]);
      paidInvoices = paid.invoices;
      openInvoices = open.invoices;
      complete = paid.complete && open.complete;
    } catch {
      stripeState = "unavailable";
    }
  }
  const thisMonth = now.toISOString().slice(0, 7);
  type Payments = { all: CentSplit; month: CentSplit; invoices: number; last: number | null; unpaid: number };
  const payments = new Map<string, Payments>();
  const paymentsOf = (customer: string) => {
    let entry = payments.get(customer);
    if (!entry) payments.set(customer, (entry = { all: noCents(), month: noCents(), invoices: 0, last: null, unpaid: 0 }));
    return entry;
  };
  const charging = automationCharging(deps.automationChargesFrom, now);
  // Stripe customers of workspaces that aren't ours: the only money counted as customers'.
  const outsideCustomers = new Set<string>();

  const workspaces = rows.map((row) => {
    const internal = isInternal(row.member_emails ?? [], deps.admins);
    if (!internal && row.stripe_customer_id) outsideCustomers.add(row.stripe_customer_id);
    const comped = row.plan_id !== "free" && row.plan_id !== "paid";
    const billable = row.plan_id === "paid" && PAID_STATUSES.has(row.subscription_status ?? "");
    const failing = row.plan_id === "paid" && (row.subscription_status === "past_due" || row.subscription_status === "unpaid");
    // What the month is on course to bill: the accounts held all month, and usage so far.
    const accounts = billable ? Math.round(monthlyBill(row.connected).total * 100) : 0;
    const xLimit = comped ? null : billable ? row.x_cap_cents / 100 : 0;
    const dmLimited = !comped && charging;
    const peopleLimit = dmLimited ? (billable ? peopleWithin(row.dm_cap_cents / 100) : AUTOMATION_PRICES.freePeople) : null;
    const dmCents = dmLimited ? automationCents(row.dm_billable_people) : 0;
    const expected = { accounts, x: comped ? 0 : row.x_cents, dms: dmCents };
    const xPercent = percentOf(row.x_cents / 100, xLimit);
    const dmPercent = percentOf(row.dm_billable_people, peopleLimit);
    return {
      id: row.id,
      name: row.name,
      created: row.created,
      owner_email: row.owner_email,
      // Their answer to "How did you hear about Post Social?", in words. Null: not answered, or skipped.
      heard_from: heardFrom(row.heard_source, row.heard_detail),
      internal,
      plan: row.plan_id,
      comped,
      // "working": a card Stripe can charge. "failing": Stripe is retrying it, or gave up.
      card: comped ? ("not_billed" as const) : failing ? ("failing" as const) : billable ? ("working" as const) : ("none" as const),
      subscription_status: row.subscription_status,
      customer: row.stripe_customer_id,
      accounts: { connected: row.connected, billed: row.billed_quantity, monthly: dollars(accounts) },
      // Posts published this month, on every platform (the Usage page's count).
      posts: row.posts,
      x: { posts: row.x_posts, link_posts: row.x_link_posts, charged: dollars(expected.x), limit: xLimit, percent: xPercent, cost: xCost(row.x_posts, row.x_link_posts) },
      // sent: DMs that went out this month (of automations that still exist). people: who got one, each once.
      dms: { sent: row.dms_sent, people: row.dm_people, billable_people: row.dm_billable_people, charged: dollars(dmCents), limit: dmLimited && billable ? row.dm_cap_cents / 100 : null, people_limit: peopleLimit, percent: dmPercent },
      expected_cents: expected,
      attention: [
        ...(failing ? ["Card failing"] : []),
        ...(xPercent !== null && xPercent >= 100 ? ["X limit reached"] : xPercent !== null && xPercent >= 80 ? ["X near its limit"] : []),
        ...(dmPercent !== null && dmPercent >= 100 ? [billable ? "Automated DMs paused at the limit" : "Automated DMs paused: needs a card"] : dmPercent !== null && dmPercent >= 80 ? ["Automated DMs near the limit"] : []),
      ],
    };
  });

  // Paid invoices by customer and by month. A Stripe customer we no longer have a workspace
  // for (deleted) can't be told apart from our own tests, so its money counts toward
  // "all" only and is reported on its own line. Invoices that aren't Post Social's are left
  // out, and counted so the page can say so.
  const known = new Set(rows.map((row) => row.stripe_customer_id).filter((id): id is string => Boolean(id)));
  const other = { invoices: 0, cents: 0 };
  const months = new Map<string, { outside: CentSplit; all: CentSplit }>();
  for (const invoice of paidInvoices) {
    if (!isOurInvoice(invoice, known)) {
      other.invoices += 1;
      other.cents += Math.max(0, invoice.amount_paid ?? 0);
      continue;
    }
    if (!invoice.customer) continue;
    const cents = splitInvoice(invoice.amount_paid ?? 0, lines.get(invoice.id));
    const paidAt = invoice.status_transitions?.paid_at ?? invoice.created;
    const entry = paymentsOf(invoice.customer);
    add(entry.all, cents);
    entry.invoices += 1;
    entry.last = Math.max(entry.last ?? 0, paidAt);
    const month = monthOf(paidAt);
    if (month === thisMonth) add(entry.month, cents);
    let bucket = months.get(month);
    if (!bucket) months.set(month, (bucket = { outside: noCents(), all: noCents() }));
    add(bucket.all, cents);
    if (outsideCustomers.has(invoice.customer)) add(bucket.outside, cents);
  }
  for (const invoice of openInvoices) if (invoice.customer && isOurInvoice(invoice, known)) paymentsOf(invoice.customer).unpaid += Math.max(0, invoice.amount_remaining ?? 0);

  const totals = { outside: emptyTotals(), all: emptyTotals() };
  const list = workspaces.map(({ expected_cents, customer, ...workspace }) => {
    const paid = customer ? payments.get(customer) : undefined;
    const attention = [...workspace.attention, ...(paid?.unpaid ? ["Unpaid invoice"] : [])];
    for (const group of workspace.internal ? [totals.all] : [totals.outside, totals.all]) {
      group.workspaces += 1;
      if (workspace.card === "working") group.with_card += 1;
      if (attention.length) group.need_attention += 1;
      add(group.expected, expected_cents);
      if (paid) {
        add(group.paid_this_month, paid.month);
        add(group.paid_all_time, paid.all);
        group.unpaid += paid.unpaid;
      }
      group.x_cost += workspace.x.cost;
      group.x_charged += workspace.x.charged;
      group.posts += workspace.posts;
      group.dms_sent += workspace.dms.sent;
    }
    return {
      ...workspace,
      attention,
      expected: split(expected_cents),
      paid: stripeState === "ok" ? { this_month: split(paid?.month ?? noCents()), all_time: split(paid?.all ?? noCents()), invoices: paid?.invoices ?? 0, last_paid: paid?.last ? new Date(paid.last * 1000).toISOString() : null, unpaid: dollars(paid?.unpaid ?? 0) } : null,
    };
  });
  // Money from customers whose workspace is gone.
  const gone = { customers: 0, cents: noCents() };
  for (const [customer, paid] of payments) {
    if (known.has(customer)) continue;
    gone.customers += 1;
    add(gone.cents, paid.all);
    add(totals.all.paid_this_month, paid.month);
    add(totals.all.paid_all_time, paid.all);
  }
  const finish = (group: ReturnType<typeof emptyTotals>) => ({
    workspaces: group.workspaces,
    with_card: group.with_card,
    need_attention: group.need_attention,
    expected: split(group.expected),
    paid_this_month: split(group.paid_this_month),
    paid_all_time: split(group.paid_all_time),
    unpaid: dollars(group.unpaid),
    // X posts this month: our estimated cost next to what they bill.
    x_cost: Math.round(group.x_cost * 100) / 100,
    x_charged: Math.round(group.x_charged * 100) / 100,
    // This month, across the group: posts published on every platform, and automated DMs sent.
    posts: group.posts,
    dms_sent: group.dms_sent,
  });
  return {
    month: thisMonth,
    generated_at: now.toISOString(),
    // "off": no Stripe here. "unavailable": Stripe didn't answer, so nothing paid is shown.
    stripe: stripeState,
    payments_complete: complete,
    automations_charging: charging,
    totals: { outside: finish(totals.outside), all: finish(totals.all) },
    by_month: [...months.entries()].sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 12).map(([month, bucket]) => ({ month, outside: split(bucket.outside), all: split(bucket.all) })),
    removed_workspaces: { customers: gone.customers, paid_all_time: split(gone.cents) },
    // Paid invoices in the same Stripe account that aren't Post Social's: not counted anywhere above.
    other_payments: { invoices: other.invoices, paid: dollars(other.cents) },
    workspaces: list,
  };
}

function emptyTotals() {
  return { workspaces: 0, with_card: 0, need_attention: 0, expected: noCents(), paid_this_month: noCents(), paid_all_time: noCents(), unpaid: 0, x_cost: 0, x_charged: 0, posts: 0, dms_sent: 0 };
}

export type BillingOverview = Awaited<ReturnType<typeof billingOverview>>;
