"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { answered, MAYBE_DONE, STALE_TYPED } from "@/lib/beta/answered";
import { Card } from "@/components/beta/ui";
import { cn } from "@/lib/utils";
import { createAutomation, updateAutomation, type automationPosts, type AutomationInput } from "./actions";
import { PostPicker } from "./post-picker";
import { AutomationPreview } from "./preview";
import { accountLabel, REPLY_ONLY_PLATFORMS } from "../account-label";
import { FLOW_DEFAULTS, FOLLOW_CHECK_PLATFORMS } from "../../../../../../backend/lib/inbox/flow";
import { triggersFor, type Trigger } from "../../../../../../backend/lib/inbox/match";
import { TRIGGER_UI, triggerOf } from "./triggers";
import type { AccountOption, AutomationRow } from "./types";
import { beehiivAutomations } from "../../integrations/actions";
import type { BeehiivAutomation, IntegrationRow } from "../../integrations/types";

const field = "h-9 w-full rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px] text-ps-text placeholder:text-ps-subtle";
const MATCH_HELP: Record<AutomationInput["match_mode"], string> = {
  word: "The keyword as a whole word: GUIDE fires on “send the guide!”, not “guidebook”.",
  contains: "The keyword anywhere, even inside another word.",
  exact: "Only when the whole comment or message is the keyword.",
};
const splitWords = (text: string) => text.split(",").map((w) => w.trim()).filter(Boolean);

function Field(props: { label: string; hint?: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs text-ps-muted">
        {props.label} {props.optional && <span className="text-ps-subtle">(optional)</span>}
      </span>
      {props.children}
      {props.hint && <span className="text-xs text-ps-subtle">{props.hint}</span>}
    </label>
  );
}

// A numbered part of the form: what triggers it, what gets sent, what else happens.
function Section(props: { step: number; title: string; note?: string; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col">
      <div className="flex items-baseline gap-3 border-b border-ps-fg/[0.06] px-5 py-3.5">
        <span className="font-mono text-[10.5px] tracking-[0.14em] text-ps-subtle">{String(props.step).padStart(2, "0")}</span>
        <h2 className="m-0 text-[13px] font-medium">{props.title}</h2>
        {props.note && <span className="ml-auto text-xs text-ps-subtle">{props.note}</span>}
      </div>
      <div className="flex flex-col gap-4 p-5">{props.children}</div>
    </Card>
  );
}

export function AutomationForm(props: { workspaceId: string; accounts: AccountOption[]; automation?: AutomationRow; backHref: string; loadPosts?: typeof automationPosts; integrations?: IntegrationRow[] }) {
  const router = useRouter();
  const a = props.automation;
  const [accountId, setAccountId] = useState(a?.connected_account_id ?? props.accounts[0]?.id ?? "");
  const account = a?.account ?? props.accounts.find((x) => x.id === accountId);
  const platform = account?.platform ?? "instagram";
  // Threads has no DMs for apps: there the automation only replies publicly.
  const publicOnly = REPLY_ONLY_PLATFORMS.includes(platform);
  const [name, setName] = useState(a?.name ?? "");
  // What starts it: a comment, or (where the platform has DMs) a DM with a keyword, a story
  // reply or a story mention. From a message there is no post to pick and no public reply.
  const triggers = triggersFor(platform);
  const [chosenTrigger, setChosenTrigger] = useState<Trigger>(a ? triggerOf(a) : "comment");
  const trigger = triggers.includes(chosenTrigger) ? chosenTrigger : "comment";
  const fromMessage = trigger !== "comment";
  const hasKeywords = trigger !== "story_mention";
  const ui = TRIGGER_UI[trigger];
  const [postId, setPostId] = useState<string>(a?.platform_post_id ?? "");
  const [onePost, setOnePost] = useState(Boolean(a?.platform_post_id));
  const [keywords, setKeywords] = useState((a?.keywords ?? []).join(", ").toUpperCase());
  const [matchMode, setMatchMode] = useState<AutomationInput["match_mode"]>(a?.match_mode ?? "word");
  const [exclude, setExclude] = useState((a?.exclude_keywords ?? []).join(", "));
  const [dm, setDm] = useState(a?.dm_message ?? "");
  const [buttons, setButtons] = useState<Array<{ label: string; url: string }>>(a?.dm_buttons.length ? a.dm_buttons : [{ label: "", url: "" }]);
  const [reply, setReply] = useState(a?.comment_reply ?? "");
  const [repeat, setRepeat] = useState<AutomationInput["repeat_mode"]>(a?.repeat_mode ?? "once");
  // Steps after the first DM: a follow check (Instagram) and an email question, then the links.
  const canCheckFollow = FOLLOW_CHECK_PLATFORMS.includes(platform);
  const [wantsFollow, setWantsFollow] = useState(a?.require_follow ?? false);
  const [collectEmail, setCollectEmail] = useState(a?.collect_email ?? false);
  const [openingButton, setOpeningButton] = useState(a?.opening_button ?? "");
  const [followMessage, setFollowMessage] = useState(a?.follow_message ?? "");
  const [emailPrompt, setEmailPrompt] = useState(a?.email_prompt ?? "");
  const [rewardMessage, setRewardMessage] = useState(a?.reward_message ?? "");
  // Where each collected email goes (Integrations): the chosen tools, and for beehiiv the
  // beehiiv automation a new subscriber is put into.
  const integrations = props.integrations ?? [];
  // Per chosen tool: beehiiv's automation id, or Mailchimp's tags as typed (comma separated).
  const [sendTo, setSendTo] = useState<Record<string, string>>(() => Object.fromEntries((a?.lead_destinations ?? []).map((d) => [d.integration_id, d.kind === "mailchimp" ? (d.mailchimp_tags ?? []).join(", ") : (d.beehiiv_automation_ids[0] ?? "")])));
  const kindOf = (integrationId: string) => integrations.find((i) => i.id === integrationId)?.kind ?? a?.lead_destinations?.find((d) => d.integration_id === integrationId)?.kind;
  const [beehiivLists, setBeehiivLists] = useState<Record<string, BeehiivAutomation[] | "loading" | "failed">>({});
  async function loadBeehiiv(integrationId: string) {
    if (beehiivLists[integrationId]) return;
    setBeehiivLists((lists) => ({ ...lists, [integrationId]: "loading" }));
    const result = await answered(() => beehiivAutomations(integrationId));
    setBeehiivLists((lists) => ({ ...lists, [integrationId]: result.ok ? result.data.automations : "failed" }));
  }
  function toggleDestination(i: IntegrationRow, on: boolean) {
    setSendTo((chosen) => {
      const next = { ...chosen };
      if (on) next[i.id] = chosen[i.id] ?? "";
      else delete next[i.id];
      return next;
    });
    if (on && i.kind === "beehiiv") void loadBeehiiv(i.id);
  }
  const requireFollow = wantsFollow && canCheckFollow;
  const steps = !publicOnly && (requireFollow || collectEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usedButtons = buttons.filter((b) => b.label.trim() || b.url.trim());

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!fromMessage && onePost && !postId) return setError("Pick the post, or choose Every post.");
    if (trigger === "dm" && !splitWords(keywords).length) return setError("Add a keyword. A DM with it starts this automation.");
    setBusy(true);
    setError(null);
    const input: AutomationInput = {
      name,
      trigger,
      platform_post_id: !fromMessage && onePost && postId ? postId : null,
      keywords: hasKeywords ? splitWords(keywords) : [],
      match_mode: matchMode,
      exclude_keywords: hasKeywords ? splitWords(exclude) : [],
      dm_message: dm,
      dm_buttons: usedButtons,
      comment_reply: fromMessage ? null : reply.trim() || null,
      repeat_mode: repeat,
      is_active: a?.is_active ?? true,
      require_follow: requireFollow,
      collect_email: !publicOnly && collectEmail,
      opening_button: openingButton.trim() || null,
      follow_message: followMessage.trim() || null,
      email_prompt: emailPrompt.trim() || null,
      reward_message: rewardMessage.trim() || null,
      lead_destinations: !publicOnly && collectEmail
        ? Object.entries(sendTo).map(([integration_id, extra]) => ({
            integration_id,
            ...(kindOf(integration_id) === "mailchimp" ? (splitWords(extra).length ? { mailchimp_tags: splitWords(extra) } : {}) : extra ? { beehiiv_automation_ids: [extra] } : {}),
          }))
        : [],
    };
    const result = a
      ? await answered(() => updateAutomation(a.id, input), { stale: STALE_TYPED })
      : await answered(() => createAutomation(props.workspaceId, { ...input, account_id: accountId }), { lost: MAYBE_DONE, stale: STALE_TYPED });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    router.push(props.backHref.replace("/automations", `/automations/${result.data.automation.id}`));
    router.refresh();
  }

  return (
    <form onSubmit={save} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex flex-col gap-4">
        <Section step={1} title={ui.title}>
          <div className={cn("grid gap-4", !a && "sm:grid-cols-2")}>
            <Field label="Name" hint="Only you see this.">
              <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Free guide" className={field} />
            </Field>
            {!a && (
              <Field label="Account">
                <select value={accountId} onChange={(e) => (setAccountId(e.target.value), setPostId(""))} className={field}>
                  {props.accounts.map((acc) => <option key={acc.id} value={acc.id}>{accountLabel(acc)}</option>)}
                </select>
              </Field>
            )}
          </div>
          {triggers.length > 1 && (
            <Field label="Starts when someone">
              <select value={trigger} onChange={(e) => (setChosenTrigger(e.target.value as Trigger), setError(null))} className={field}>
                {triggers.map((t) => <option key={t} value={t}>{TRIGGER_UI[t].option}</option>)}
              </select>
            </Field>
          )}
          {!fromMessage && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-ps-muted">On</span>
              <PostPicker key={accountId} workspaceId={props.workspaceId} accountId={accountId} platform={platform} onePost={onePost} onOnePost={setOnePost} value={postId} onChange={(id) => (setPostId(id), setError(null))} loadPosts={props.loadPosts} />
            </div>
          )}
          {hasKeywords ? (
            <>
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
                <Field label="Keywords" hint={ui.keywordsHint}>
                  <input value={keywords} onChange={(e) => (setKeywords(e.target.value), setError(null))} placeholder="GUIDE, LINK" className={cn(field, "font-mono uppercase placeholder:normal-case")} />
                </Field>
                <Field label="Match" hint={MATCH_HELP[matchMode]}>
                  <select value={matchMode} onChange={(e) => setMatchMode(e.target.value as AutomationInput["match_mode"])} className={field}>
                    <option value="word">Whole word</option>
                    <option value="contains">Anywhere</option>
                    <option value="exact">{ui.exact}</option>
                  </select>
                </Field>
              </div>
              <Field label={ui.ignore} optional hint="Separate with commas.">
                <input value={exclude} onChange={(e) => setExclude(e.target.value)} placeholder="unsubscribe" className={field} />
              </Field>
            </>
          ) : (
            <p className="m-0 text-xs text-ps-subtle">Everyone who mentions you in their story gets your DM. A mention has no words in it, so there are no keywords.</p>
          )}
        </Section>

        {!publicOnly && (
          <Section step={2} title="Send them this DM" note={fromMessage ? "Sent in the same chat" : "One DM per comment"}>
            <Field label="Message" hint={`{username} becomes ${platform === "facebook" ? "their name" : "their @handle"}.`}>
              <textarea required maxLength={640} rows={4} value={dm} onChange={(e) => setDm(e.target.value)} placeholder="Hey {username}! Here's the free guide." className={cn(field, "h-auto resize-y py-2")} />
              <span className="self-end font-mono text-[10.5px] text-ps-subtle">{dm.length} / 640</span>
            </Field>
            <div className="flex flex-col gap-2">
              <span className="text-xs text-ps-muted">Link buttons <span className="text-ps-subtle">({steps ? "sent with the last message, after the steps below" : "up to 3, clicks are counted"})</span></span>
              {buttons.map((b, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)_auto]">
                  <input maxLength={20} value={b.label} onChange={(e) => setButtons(buttons.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="Get the guide" aria-label={`Button ${i + 1} label`} className={field} />
                  <input value={b.url} onChange={(e) => setButtons(buttons.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} placeholder="https://…" aria-label={`Button ${i + 1} link`} className={field} />
                  <button type="button" onClick={() => setButtons(buttons.length > 1 ? buttons.filter((_, j) => j !== i) : [{ label: "", url: "" }])} className="h-9 rounded-lg px-2 text-xs text-ps-subtle hover:text-ps-text">Remove</button>
                </div>
              ))}
              {buttons.length < 3 && (
                <button type="button" onClick={() => setButtons([...buttons, { label: "", url: "" }])} className="self-start text-xs text-ps-plum hover:underline">Add a button</button>
              )}
            </div>
          </Section>
        )}

        {!publicOnly && (
          <Section step={3} title="Before they get the links" note="Optional">
            <div className="flex flex-col gap-2.5">
              {canCheckFollow && (
                <label className="flex items-start gap-2.5 text-[13px]">
                  <input type="checkbox" role="switch" checked={wantsFollow} onChange={(e) => setWantsFollow(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#9B6CFF]" />
                  <span>Only people who follow you <span className="block text-xs text-ps-subtle">Someone who doesn’t follow yet is asked to, then checked again when they tap.</span></span>
                </label>
              )}
              <label className="flex items-start gap-2.5 text-[13px]">
                <input type="checkbox" role="switch" checked={collectEmail} onChange={(e) => setCollectEmail(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#9B6CFF]" />
                <span>Ask for their email <span className="block text-xs text-ps-subtle">Their reply is saved in Contacts. Say what you’ll send them.</span></span>
              </label>
            </div>
            {steps && (
              <>
                <Field label="Button on the first DM" hint="They tap it to carry on. A typed reply counts too.">
                  <input maxLength={20} value={openingButton} onChange={(e) => setOpeningButton(e.target.value)} placeholder={FLOW_DEFAULTS.opening_button} className={field} />
                </Field>
                {requireFollow && (
                  <Field label="If they don’t follow yet">
                    <textarea maxLength={640} rows={2} value={followMessage} onChange={(e) => setFollowMessage(e.target.value)} placeholder={FLOW_DEFAULTS.follow_message} className={cn(field, "h-auto resize-y py-2")} />
                  </Field>
                )}
                {collectEmail && (
                  <Field label="Email question">
                    <textarea maxLength={640} rows={2} value={emailPrompt} onChange={(e) => setEmailPrompt(e.target.value)} placeholder={FLOW_DEFAULTS.email_prompt} className={cn(field, "h-auto resize-y py-2")} />
                  </Field>
                )}
                {collectEmail && (
                  <div className="flex flex-col gap-2">
                    <span className="text-xs text-ps-muted">Send each email to <span className="text-ps-subtle">(always saved in Contacts too)</span></span>
                    {integrations.length === 0 && (
                      <span className="text-xs text-ps-subtle">
                        Nothing connected yet. <a href="/beta/integrations" className="text-ps-plum hover:underline">Connect beehiiv or Mailchimp</a> to send emails to your list.
                      </span>
                    )}
                    {integrations.map((i) => {
                      const on = i.id in sendTo;
                      const list = beehiivLists[i.id];
                      return (
                        <div key={i.id} className="flex flex-col gap-2">
                          <label className="flex items-center gap-2.5 text-[13px]">
                            <input type="checkbox" checked={on} onChange={(e) => toggleDestination(i, e.target.checked)} className="h-4 w-4 accent-[#9B6CFF]" />
                            <span>{i.name}{!i.is_active && <span className="text-ps-subtle"> (paused)</span>}</span>
                          </label>
                          {on && i.kind === "beehiiv" && (
                            <label className="ml-[26px] flex flex-col gap-1.5">
                              <span className="text-xs text-ps-muted">Then start this beehiiv automation <span className="text-ps-subtle">(optional, e.g. the one that emails the gift)</span></span>
                              <select value={sendTo[i.id]} onFocus={() => void loadBeehiiv(i.id)} onChange={(e) => setSendTo({ ...sendTo, [i.id]: e.target.value })} className={field}>
                                <option value="">None</option>
                                {sendTo[i.id] && !Array.isArray(list) && <option value={sendTo[i.id]}>Current choice</option>}
                                {Array.isArray(list) && list.map((b) => <option key={b.id} value={b.id} disabled={!b.api_trigger}>{b.name}{b.api_trigger ? "" : " (needs an “Add by API” trigger)"}</option>)}
                              </select>
                              {list === "failed" && <span className="text-xs text-ps-failed-text">beehiiv’s automations couldn’t be loaded. Try again in a minute.</span>}
                            </label>
                          )}
                          {on && i.kind === "mailchimp" && (
                            <label className="ml-[26px] flex flex-col gap-1.5">
                              <span className="text-xs text-ps-muted">Tags to add <span className="text-ps-subtle">(optional, separate with commas)</span></span>
                              <input value={sendTo[i.id]} onChange={(e) => setSendTo({ ...sendTo, [i.id]: e.target.value })} placeholder="guide" className={field} />
                              <span className="text-xs text-ps-subtle">A tag can start one of your Mailchimp automations, e.g. the one that emails the gift.</span>
                            </label>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                <Field label="Last message" hint="Sent with your link buttons once the steps are passed.">
                  <textarea maxLength={640} rows={2} value={rewardMessage} onChange={(e) => setRewardMessage(e.target.value)} placeholder={FLOW_DEFAULTS.reward_message} className={cn(field, "h-auto resize-y py-2")} />
                </Field>
              </>
            )}
          </Section>
        )}

        <Section step={publicOnly ? 2 : 4} title={fromMessage ? "If it happens again" : publicOnly ? "Reply under their comment" : "And reply under their comment"} note={publicOnly || fromMessage ? undefined : "Optional"}>
          {!fromMessage && (
            <Field label="Public reply" hint={publicOnly ? "Threads has no DMs for apps, so the automation replies under their comment." : "Posted under their comment after the DM goes out."}>
              <input required={publicOnly} maxLength={300} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={publicOnly ? "Here it is, {username}: https://…" : "Sent you a DM."} className={field} />
            </Field>
          )}
          <Field label={ui.again}>
            <select value={repeat} onChange={(e) => setRepeat(e.target.value as AutomationInput["repeat_mode"])} className={field}>
              <option value="once">{publicOnly ? "Don't reply to them again" : "Don't DM them again"}</option>
              <option value="every_comment">{publicOnly ? "Reply every time" : "DM them every time"}</option>
            </select>
          </Field>
        </Section>

        {error && <p role="alert" className="m-0 text-xs text-ps-failed-text">{error}</p>}
        <div className="flex items-center gap-2">
          <button type="submit" disabled={busy || !name.trim() || !(publicOnly ? reply.trim() : dm.trim()) || !accountId} className="h-9 rounded-lg bg-ps-plum px-4 text-[13px] font-medium text-ps-ground hover:bg-ps-plum-hover disabled:opacity-60">
            {busy ? "Saving…" : a ? "Save changes" : "Turn on automation"}
          </button>
          <button type="button" onClick={() => router.push(props.backHref)} className="h-9 rounded-lg px-3 text-xs text-ps-subtle hover:text-ps-text">Cancel</button>
        </div>
      </div>
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <Card>
          <div className="border-b border-ps-fg/[0.06] px-5 py-3.5">
            <h2 className="m-0 text-[13px] font-medium">What they see</h2>
          </div>
          <div className="p-5">
            <AutomationPreview platform={platform} account={account ? accountLabel(account) : "Your account"} trigger={trigger} keyword={hasKeywords ? (splitWords(keywords)[0]?.toUpperCase() ?? "") : ""} dm={dm} buttons={usedButtons} reply={fromMessage ? "" : reply} publicOnly={publicOnly}
              steps={steps ? { requireFollow, collectEmail, openingButton: openingButton.trim() || FLOW_DEFAULTS.opening_button, followMessage: followMessage.trim() || FLOW_DEFAULTS.follow_message, followButton: a?.follow_button ?? FLOW_DEFAULTS.follow_button, emailPrompt: emailPrompt.trim() || FLOW_DEFAULTS.email_prompt, rewardMessage: rewardMessage.trim() || FLOW_DEFAULTS.reward_message } : undefined}
            />
          </div>
        </Card>
      </aside>
    </form>
  );
}
