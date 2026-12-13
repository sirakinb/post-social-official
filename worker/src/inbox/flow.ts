// The steps after an automation's first DM (backend/lib/inbox/flow.ts). The first DM carries a
// button; the tap, or any reply, opens Meta's 24-hour window, and each message from the person
// moves their run one step on: the follow check (Instagram), the email question, then the
// reward message with the automation's link buttons. Each step is claimed in the database
// before its message is sent, so an event Meta delivers twice sends once. Email addresses are
// saved on the contact and never logged.
import { FOLLOW_CHECK_PLATFORMS, emailIn, flowPayload, flowText, runFromPayload, type FlowSettings } from "../../../backend/lib/inbox/flow";
import { personalize } from "../../../backend/lib/inbox/match";
import { recordOutgoing, type MessagingEvent } from "./inbox";
import { accountFor, buildMessage, graph, tokenFor, type Account, type InboxDeps, type InboxPlatform } from "./runner";

const MAX_FOLLOW_ASKS = 5; // then the automation stops answering taps: no loop with a person who won't follow
const MAX_EMAIL_ASKS = 3; // the question and two retries
const WAITING_DAYS = 7; // a reply later than this starts nothing

type Stage = "opened" | "follow" | "email" | "done";
type Run = FlowSettings & {
  id: string;
  automation_id: string;
  workspace_id: string;
  commenter_username: string | null;
  stage: Stage | null;
  followed_at: string | null;
  email_at: string | null;
  follow_asks: number;
  email_asks: number;
  dm_buttons: Array<{ label: string; url: string }>;
};

const RUN_SQL = `SELECT r.id, r.automation_id, r.workspace_id, r.commenter_username, r.stage, r.followed_at, r.email_at, r.follow_asks, r.email_asks,
    c.dm_buttons, c.require_follow, c.collect_email, c.opening_button, c.follow_message, c.follow_button, c.email_prompt, c.email_retry_message, c.reward_message
  FROM public.automation_runs r JOIN public.comment_automations c ON c.id = r.automation_id`;

// The first DM of an automation with steps: its text and one button to tap.
export function openingMessage(rule: Partial<FlowSettings>, runId: string, text: string) {
  return { attachment: { type: "template", payload: { template_type: "button", text, buttons: [{ type: "postback", title: flowText(rule, "opening_button"), payload: flowPayload(runId) }] } } };
}

// Whether the person follows the account: true, false, or null when Instagram won't say.
async function follows(deps: InboxDeps, token: string, userId: string, platform: InboxPlatform): Promise<boolean | null> {
  try {
    const profile = await graph(deps, token, `${encodeURIComponent(userId)}?fields=is_user_follow_business`, { platform });
    return typeof profile.is_user_follow_business === "boolean" ? profile.is_user_follow_business : null;
  } catch (error) {
    deps.log?.("inbox follow check failed", { error: (error as Error).message });
    return null;
  }
}

// One message from a person (a button tap or a reply): moves their waiting run on. Returns
// what happened, for the tests and the log. Never throws: a failed step is put back, so the
// person's next tap or reply tries it again.
export async function continueFlow(deps: InboxDeps, entryId: string, event: MessagingEvent, platform: InboxPlatform = "instagram"): Promise<string> {
  const sender = event.sender?.id;
  if (!sender || event.message?.is_echo || platform === "threads") return "not from a person";
  try {
    const account = await accountFor(deps, entryId, platform);
    if (!account || sender === account.webhook_id || sender === account.external_account_id) return "not from a person";
    const tapped = runFromPayload(event.postback?.payload);
    // A tap names its run. A reply belongs to the step the person was last left waiting on.
    const [run] = tapped
      ? await deps.sql<Run>(`${RUN_SQL} WHERE r.id = $1 AND r.connected_account_id = $2 AND c.is_active`, [tapped, account.id])
      : event.postback
        ? []
        : await deps.sql<Run>(
            `${RUN_SQL} WHERE r.connected_account_id = $1 AND coalesce(r.dm_user_id, r.commenter_id) = $2 AND r.stage IN ('opened', 'follow', 'email')
               AND r.stage_at > now() - make_interval(days => $3) AND c.is_active
             ORDER BY r.stage_at DESC LIMIT 1`,
            [account.id, sender, WAITING_DAYS],
          );
    if (!run || !run.stage) return "no run";
    if (run.stage === "done") return "done";
    await deps.sql(`UPDATE public.automation_runs SET dm_user_id = $2, tapped_at = coalesce(tapped_at, now()) WHERE id = $1`, [run.id, sender]);

    // An address in any reply is kept, even one sent before it was asked for.
    const email = run.collect_email && !run.email_at && !event.postback ? emailIn(event.message?.text) : null;
    if (email) {
      await deps.sql(`UPDATE public.contacts SET email = $3 WHERE connected_account_id = $1 AND platform_user_id = $2`, [account.id, sender, email]);
      await deps.sql(`UPDATE public.automation_runs SET email_at = now() WHERE id = $1 AND email_at IS NULL`, [run.id]);
      run.email_at = new Date().toISOString();
      await queueLead(deps, account, sender, run);
    } else if (run.stage === "email" && !run.email_at) {
      // A tap on an older button while we wait for the address changes nothing.
      if (event.postback) return "waiting for email";
      if (run.email_asks >= MAX_EMAIL_ASKS) return "email gave up";
      const [claimed] = await deps.sql<{ id: string }>(`UPDATE public.automation_runs SET email_asks = email_asks + 1, stage_at = now() WHERE id = $1 AND email_asks = $2 RETURNING id`, [run.id, run.email_asks]);
      if (!claimed) return "already handled";
      const retry = personalize(flowText(run, "email_retry_message"), run.commenter_username);
      await send(deps, account, sender, run, { text: retry }, retry);
      return "email retry";
    }
    return await nextStep(deps, account, sender, run);
  } catch (error) {
    deps.log?.("inbox flow failed", { error: (error as Error).message });
    return "failed";
  }
}

// A collected email is a lead: it is queued for each integration the automation sends its
// leads to, and for each webhook set to receive every automation's leads
// (worker/src/leads/deliver.ts delivers it). Once per run and integration. A failure here
// never holds up the person's reward.
async function queueLead(deps: InboxDeps, account: Account, sender: string, run: Run) {
  try {
    await deps.sql(
      `INSERT INTO public.lead_deliveries (workspace_id, integration_id, automation_id, run_id, contact_id, options)
       SELECT i.workspace_id, i.id, $1, $2, ct.id, coalesce(ad.options, '{}'::jsonb)
       FROM public.integrations i
       LEFT JOIN public.automation_destinations ad ON ad.integration_id = i.id AND ad.automation_id = $1
       JOIN public.contacts ct ON ct.connected_account_id = $3 AND ct.platform_user_id = $4 AND ct.email IS NOT NULL
       WHERE i.workspace_id = $5 AND i.is_active
         AND (ad.automation_id IS NOT NULL OR (i.kind = 'webhook' AND i.config->>'all_automations' = 'true'))
       ON CONFLICT (integration_id, run_id) WHERE run_id IS NOT NULL DO NOTHING`,
      [run.automation_id, run.id, account.id, sender, run.workspace_id],
    );
  } catch (error) {
    deps.log?.("inbox lead queue failed", { automation: run.automation_id, error: (error as Error).message });
  }
}

// Sends the next thing this person is owed: the follow ask, the email question or the reward.
async function nextStep(deps: InboxDeps, account: Account, sender: string, run: Run): Promise<string> {
  const from = run.stage as Stage;
  const token = await tokenFor(deps, account);
  const say = (text: string) => personalize(text, run.commenter_username);

  // The follow check comes before the email question, so a run already asked for its email is past it.
  if (run.require_follow && FOLLOW_CHECK_PLATFORMS.includes(account.platform) && !run.followed_at && from !== "email") {
    const following = await follows(deps, token, sender, account.platform);
    if (following) {
      await deps.sql(`UPDATE public.automation_runs SET followed_at = now() WHERE id = $1`, [run.id]);
    } else if (following === false || from !== "follow") {
      // Not following yet. (When Instagram won't say, they are asked once and let through on the next tap.)
      if (run.follow_asks >= MAX_FOLLOW_ASKS) return "follow gave up";
      const [claimed] = await deps.sql<{ id: string }>(
        `UPDATE public.automation_runs SET stage = 'follow', stage_at = now(), follow_asks = follow_asks + 1 WHERE id = $1 AND stage = $2 AND follow_asks = $3 RETURNING id`,
        [run.id, from, run.follow_asks],
      );
      if (!claimed) return "already handled";
      const text = say(flowText(run, "follow_message"));
      const message = { attachment: { type: "template", payload: { template_type: "button", text, buttons: [{ type: "postback", title: flowText(run, "follow_button"), payload: flowPayload(run.id) }] } } };
      return (await send(deps, account, sender, run, message, text, { stage: from, asks: "follow_asks" })) ? "asked to follow" : "failed";
    }
  }

  if (run.collect_email && !run.email_at) {
    const [contact] = await deps.sql<{ email: string | null }>(`SELECT email FROM public.contacts WHERE connected_account_id = $1 AND platform_user_id = $2`, [account.id, sender]);
    if (contact?.email) {
      // They gave it before (another automation, or typed in by hand): not asked twice.
      await deps.sql(`UPDATE public.automation_runs SET email_at = now() WHERE id = $1 AND email_at IS NULL`, [run.id]);
      await queueLead(deps, account, sender, run);
    } else {
      const [claimed] = await deps.sql<{ id: string }>(
        `UPDATE public.automation_runs SET stage = 'email', stage_at = now(), email_asks = 1 WHERE id = $1 AND stage = $2 RETURNING id`,
        [run.id, from],
      );
      if (!claimed) return "already handled";
      const text = say(flowText(run, "email_prompt"));
      return (await send(deps, account, sender, run, { text }, text, { stage: from })) ? "asked for email" : "failed";
    }
  }

  const [claimed] = await deps.sql<{ id: string }>(
    `UPDATE public.automation_runs SET stage = 'done', stage_at = now(), completed_at = now() WHERE id = $1 AND stage = $2 RETURNING id`,
    [run.id, from],
  );
  if (!claimed) return "already handled";
  const text = say(flowText(run, "reward_message"));
  const reward = await buildMessage(deps, { id: run.automation_id, workspace_id: run.workspace_id, dm_buttons: run.dm_buttons ?? [] }, run.id, text);
  return (await send(deps, account, sender, run, reward, text, { stage: from, completed: true })) ? "rewarded" : "failed";
}

// Sends one step's message and shows it in the person's conversation. When the platform
// refuses it, the run goes back to the step it was on, with the reason, so a later tap or
// reply tries again.
async function send(
  deps: InboxDeps,
  account: Account,
  sender: string,
  run: Run,
  message: unknown,
  text: string,
  undo?: { stage: Stage; asks?: "follow_asks"; completed?: boolean },
) {
  try {
    const sent = await graph(deps, await tokenFor(deps, account), "me/messages", { method: "POST", body: { recipient: { id: sender }, message }, platform: account.platform });
    await recordOutgoing(deps, account, sender, run.commenter_username, text, "automation", null, undefined, sent.message_id ?? null);
    return true;
  } catch (error) {
    deps.log?.("inbox flow send failed", { automation: run.automation_id, error: (error as Error).message });
    if (undo) {
      await deps.sql(
        `UPDATE public.automation_runs SET stage = $2, reason = $3${undo.asks ? `, ${undo.asks} = greatest(${undo.asks} - 1, 0)` : ""}${undo.completed ? ", completed_at = NULL" : ""} WHERE id = $1`,
        [run.id, undo.stage, (error as Error).message.slice(0, 300)],
      );
    }
    return false;
  }
}
