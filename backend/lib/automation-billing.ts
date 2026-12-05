// What automated DMs (comment-to-DM) cost: each person an automation DMs counts once a
// calendar month (UTC), the first 100 are free, and the rest are charged per person against a
// monthly limit the workspace sets (prices: AUTOMATION_PRICES in ./pricing; tables and the
// counting function: migrations/20261205120000_automation-charges.sql). The worker counts a
// person before it sends their DM; the Billing page and invoices read the same rows.
import type { Sql } from "./access";
import { AUTOMATION_PRICES, AUTOMATION_TENTHS, automationCents, automationCharging } from "./pricing";
import { PAID_STATUSES } from "./x-billing";

// The setting that says when charging starts on this environment (see automationChargesFrom).
export const AUTOMATION_CHARGES_FROM = "AUTOMATION_CHARGES_FROM";

// Reads that setting from whatever holds the settings here; unset or unreadable is "not set".
export function chargesFromSetting(read: ((name: string) => string | undefined) | undefined): string | null {
  try {
    return read?.(AUTOMATION_CHARGES_FROM)?.trim() || null;
  } catch {
    return null;
  }
}

// counted: already counted this month, so this DM costs nothing more. new: counted now.
// needs_card / over_cap: not counted, and the DM must not go.
export type Reservation = "counted" | "new" | "needs_card" | "over_cap";

const freePeople = `${AUTOMATION_PRICES.freePeople.toLocaleString("en-US")} free people`;

// Why an automation didn't DM someone, in the automation's activity list.
export const AUTOMATION_NEEDS_CARD_REASON = `Not sent: this month's ${freePeople} are used up. Add a card on the Billing page to keep sending.`;
export const AUTOMATION_OVER_CAP_REASON = "Not sent: this workspace reached its monthly limit for automated DMs. Raise the limit on the Billing page, or sending starts again next month.";

// The same two reasons for the whole workspace, on the Automations page and for AI agents.
export const AUTOMATION_PAUSED: Record<"needs_card" | "over_cap", string> = {
  needs_card: `This month's ${freePeople} are used up, so automations aren't messaging new people. Add a card on the Billing page to keep going.`,
  over_cap: "This workspace reached its monthly limit for automated DMs, so automations aren't messaging new people. Raise the limit on the Billing page, or they start again next month.",
};

type Person = { workspaceId: string; accountId: string; personId: string };

// Counts a person toward this month before their DM is sent. Safe to repeat: a person is
// counted once a month per account.
export async function reserveAutomationPerson(sql: Sql, person: Person, chargesFrom: string | null, now = new Date()): Promise<Reservation> {
  const [row] = await sql<{ reserve_automation_person: Reservation }>(
    `SELECT public.reserve_automation_person($1, $2, $3, $4, $5, $6, $7, $8)`,
    [person.workspaceId, person.accountId, person.personId, automationCharging(chargesFrom, now), AUTOMATION_PRICES.freePeople, AUTOMATION_PRICES.bandPeople, AUTOMATION_TENTHS.perPerson, AUTOMATION_TENTHS.perPersonAfter],
  );
  return row?.reserve_automation_person ?? "new";
}

// The DM didn't go out after all: the person just counted isn't charged for. Only for a
// reservation that answered "new" (the row is minutes old at most, whatever the month).
export async function releaseAutomationPerson(sql: Sql, person: Person) {
  await sql(
    `DELETE FROM public.automation_people
     WHERE workspace_id = $1 AND connected_account_id = $2 AND person_id = $3 AND created_at >= now() - interval '15 minutes'`,
    [person.workspaceId, person.accountId, person.personId],
  );
}

// This month so far: everyone automations DMed, how many of them are charged for (none
// before charging starts or on a plan that isn't billed), and what that costs.
export async function automationThisMonth(sql: Sql, workspaceId: string) {
  const [row] = await sql<{ people: number; billable: number }>(
    `SELECT count(*)::int AS people, count(*) FILTER (WHERE billable)::int AS billable FROM public.automation_people
     WHERE workspace_id = $1 AND month = date_trunc('month', now() AT TIME ZONE 'UTC')::date`,
    [workspaceId],
  );
  const billable = row?.billable ?? 0;
  return { people: row?.people ?? 0, billable_people: billable, spent: automationCents(billable) / 100 };
}

// How many charged-for people a monthly limit (in dollars) allows: what the Billing page
// shows next to the limit. Always at least the free people.
export function peopleWithin(capDollars: number) {
  const capTenths = Math.round(Math.max(0, capDollars) * 1000);
  const { freePeople, bandPeople } = AUTOMATION_PRICES;
  const inBand = Math.min(bandPeople - freePeople, Math.floor(capTenths / AUTOMATION_TENTHS.perPerson));
  const bandCost = (bandPeople - freePeople) * AUTOMATION_TENTHS.perPerson;
  const after = capTenths > bandCost ? Math.floor((capTenths - bandCost) / AUTOMATION_TENTHS.perPersonAfter) : 0;
  return freePeople + inBand + after;
}

// Whether automations have stopped messaging new people this month, and why: the free people
// are used up without a working card, or the monthly limit is reached. Null while they're
// sending (and always before charging starts, or on a plan that isn't billed).
export async function automationPause(sql: Sql, workspaceId: string, chargesFrom: string | null, now = new Date()): Promise<{ reason: "needs_card" | "over_cap"; message: string } | null> {
  if (!automationCharging(chargesFrom, now)) return null;
  const [row] = await sql<{ plan: string; status: string | null; cap_cents: number; used: number }>(
    `SELECT coalesce((SELECT plan_id FROM public.workspace_plans WHERE workspace_id = $1), 'tester') AS plan,
            (SELECT subscription_status FROM public.workspace_billing WHERE workspace_id = $1) AS status,
            coalesce((SELECT automation_monthly_cap_cents FROM public.workspace_billing WHERE workspace_id = $1), ${AUTOMATION_PRICES.defaultMonthlyCap * 100}) AS cap_cents,
            (SELECT count(*)::int FROM public.automation_people
             WHERE workspace_id = $1 AND month = date_trunc('month', now() AT TIME ZONE 'UTC')::date AND billable) AS used`,
    [workspaceId],
  );
  if (!row || (row.plan !== "free" && row.plan !== "paid")) return null;
  const hasCard = row.plan === "paid" && PAID_STATUSES.has(row.status ?? "");
  const reason = !hasCard ? (row.used >= AUTOMATION_PRICES.freePeople ? "needs_card" : null) : row.used >= peopleWithin(row.cap_cents / 100) ? "over_cap" : null;
  return reason ? { reason, message: AUTOMATION_PAUSED[reason] } : null;
}
