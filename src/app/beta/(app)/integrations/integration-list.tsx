"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LocalTime } from "@/components/beta/local-time";
import { Card, Status } from "@/components/beta/ui";
import { deleteIntegration, mailchimpAudiences, setIntegrationActive, setMailchimpAudience, testIntegration } from "./actions";
import type { IntegrationRow, MailchimpAudience } from "./types";

const KIND: Record<IntegrationRow["kind"], string> = { beehiiv: "beehiiv", webhook: "Webhook", mailchimp: "Mailchimp" };
const where = (i: IntegrationRow) => (i.kind === "beehiiv" ? (i.config.publication_name ?? i.config.publication_id) : i.kind === "mailchimp" ? (i.config.audience_name ?? i.config.audience_id) : i.config.url);
const count = (n: number) => n.toLocaleString("en-US");
const quiet = "h-8 rounded-lg border border-ps-line-strong px-2.5 text-xs hover:border-ps-fg/30 disabled:opacity-60";

// One connected tool: where its leads go, how many arrived, and its last problem.
function Row({ integration: i, canEdit }: { integration: IntegrationRow; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  // Mailchimp: the account's audiences, read when the person asks to change where emails go.
  const [audiences, setAudiences] = useState<MailchimpAudience[] | null>(null);

  async function loadAudiences() {
    setBusy(true);
    setNote(null);
    const result = await mailchimpAudiences(i.id);
    setBusy(false);
    if (!result.ok) return setNote({ tone: "bad", text: result.error });
    setAudiences(result.data.audiences);
  }

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, done?: string) {
    setBusy(true);
    setNote(null);
    const result = await action();
    setBusy(false);
    if (!result.ok) return setNote({ tone: "bad", text: result.error ?? "Something went wrong." });
    if (done) setNote({ tone: "ok", text: done });
    router.refresh();
  }

  return (
    <li className="flex flex-col gap-3 border-b border-ps-line px-5 py-4 last:border-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="m-0 flex flex-wrap items-center gap-2 text-[13px] font-medium">
            {i.name} {i.is_active ? <Status tone="live" label="On" /> : <Status tone="quiet" label="Paused" />}
          </p>
          <p className="m-0 mt-1 break-all text-xs text-ps-muted">
            {KIND[i.kind]} · {where(i)}
          </p>
          <p className="m-0 mt-1 text-xs text-ps-subtle">
            {count(i.leads_sent)} {i.leads_sent === 1 ? "lead" : "leads"} sent
            {i.leads_failed ? ` · ${count(i.leads_failed)} didn’t arrive` : ""} · used by {count(i.automations)} {i.automations === 1 ? "automation" : "automations"}
            {i.last_delivery_at && <> · last sent <LocalTime iso={i.last_delivery_at} /></>}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {i.kind === "webhook" && (
              <button type="button" disabled={busy || !i.is_active} onClick={() => run(() => testIntegration(i.id), "Test sent. It arrives within a few seconds.")} className={quiet}>Send a test</button>
            )}
            {i.kind === "mailchimp" && !audiences && <button type="button" disabled={busy} onClick={loadAudiences} className={quiet}>Change audience</button>}
            <button type="button" disabled={busy} onClick={() => run(() => setIntegrationActive(i.id, !i.is_active))} className={quiet}>{i.is_active ? "Pause" : "Turn on"}</button>
            {confirm ? (
              <button type="button" disabled={busy} onClick={() => run(() => deleteIntegration(i.id))} className="h-8 rounded-lg border border-ps-failed/40 px-2.5 text-xs text-ps-failed-text disabled:opacity-60">Disconnect it</button>
            ) : (
              <button type="button" onClick={() => setConfirm(true)} className="h-8 rounded-lg px-2 text-xs text-ps-failed-text hover:underline">Disconnect</button>
            )}
          </div>
        )}
      </div>
      {audiences && (
        <label className="flex flex-col gap-1.5 sm:max-w-[360px]">
          <span className="text-xs text-ps-muted">Audience collected emails join</span>
          <select
            disabled={busy}
            value={i.config.audience_id ?? ""}
            onChange={(e) => run(() => setMailchimpAudience(i.id, e.target.value), "Audience changed.").then(() => setAudiences(null))}
            className="h-9 w-full rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px] text-ps-text"
          >
            {audiences.map((a) => <option key={a.id} value={a.id}>{a.name} ({count(a.members)}){a.double_optin ? " · confirms by email" : ""}</option>)}
          </select>
        </label>
      )}
      {i.last_error && <p role="status" className="m-0 text-xs text-ps-failed-text">Last problem: {i.last_error}</p>}
      {note && <p role={note.tone === "bad" ? "alert" : "status"} className={note.tone === "bad" ? "m-0 text-xs text-ps-failed-text" : "m-0 text-xs text-ps-muted"}>{note.text}</p>}
    </li>
  );
}

export function IntegrationList(props: { integrations: IntegrationRow[]; canEdit: boolean }) {
  if (!props.integrations.length) {
    return (
      <Card className="mt-6 p-6">
        <p className="m-0 text-[13px] font-medium">Nothing connected yet</p>
        <p className="m-0 mt-1 text-ps-muted">{props.canEdit ? "Connect beehiiv, or add a webhook to reach any other tool." : "Someone who can edit this workspace can connect a tool here."}</p>
      </Card>
    );
  }
  return (
    <Card className="mt-6">
      <ul className="m-0 list-none p-0">
        {props.integrations.map((i) => <Row key={i.id} integration={i} canEdit={props.canEdit} />)}
      </ul>
    </Card>
  );
}
