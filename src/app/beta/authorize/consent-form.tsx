"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { decide, type AuthorizeParams } from "./actions";

const CAN_DO = [
  "See your connected accounts, media, posts and stats",
  "Upload media and write drafts",
  "Publish and schedule posts when you ask it to",
  "Edit, cancel or delete posts, media and profiles",
  "Disconnect a social account",
  "Read and reply to comments and DMs, and set up comment-to-DM automations",
  "Change your monthly limits for X posts and automated DMs",
];
const CANNOT_DO = ["Connect a social account (only you can, by signing in on the platform)", "Approve posts that are waiting for you", "Create API keys, add a card or invite people"];
const CAN_READ = ["See your connected accounts, media, posts and stats", "Read comments, DMs and automations", "See your plan, usage and billing totals"];
const CANNOT_CHANGE = ["Publish, schedule, edit or delete anything", "Reply to comments or send DMs", "Change accounts, limits or settings"];

function AccessList(props: { title: string; items: string[] }) {
  return (
    <div>
      <p className="text-xs font-semibold text-ink">{props.title}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-muted">{props.items.map((t) => <li key={t}>{t}</li>)}</ul>
    </div>
  );
}

// `readOnlyAsked`: the app asked for read access alone, so there is nothing wider to choose.
// `readOnlyOffered`: the API this page talks to knows the choice. One that doesn't (an older
// API during a release) would ignore it and give full access, so the choice is hidden there.
export function ConsentForm(props: { params: AuthorizeParams; clientName: string; readOnlyAsked: boolean; readOnlyOffered: boolean; workspaces: Array<{ id: string; name: string; role: string }> }) {
  const [workspaceId, setWorkspaceId] = useState(props.workspaces[0]?.id ?? "");
  const [access, setAccess] = useState<"full" | "read">(props.readOnlyAsked ? "read" : "full");
  const readOnly = access === "read";
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chosen = props.workspaces.find((w) => w.id === workspaceId);

  async function answer(approve: boolean) {
    setBusy(approve ? "approve" : "deny");
    setError(null);
    const result = await decide(props.params, workspaceId, approve, readOnly);
    if (!result.ok) {
      setBusy(null);
      return setError(result.error);
    }
    // Back to the app (which may use its own link scheme, e.g. cursor://).
    window.location.assign(result.data.redirect);
  }

  return (
    <div className="mt-5">
      {props.readOnlyOffered && !props.readOnlyAsked && (
        <label className="block text-sm">
          <span className="text-xs font-medium text-ink">Access</span>
          <select className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink" value={access} onChange={(e) => setAccess(e.target.value === "read" ? "read" : "full")}>
            <option value="full">Read and post</option>
            <option value="read">Read only</option>
          </select>
        </label>
      )}
      <div className="mt-4 grid gap-4 text-sm">
        <AccessList title={`${props.clientName} will be able to`} items={readOnly ? CAN_READ : CAN_DO} />
        <AccessList title="It won't be able to" items={readOnly ? CANNOT_CHANGE : CANNOT_DO} />
      </div>
      <p className="mt-4 text-xs text-ink-subtle">Everything it does is labelled “{props.clientName}” in your activity. Disconnect it any time on the Connect your AI page.</p>
      {props.workspaces.length > 1 && (
        <label className="mt-4 block text-sm">
          <span className="text-xs font-medium text-ink">Workspace</span>
          <select className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink" value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)}>
            {props.workspaces.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </label>
      )}
      {chosen?.role === "reviewer" && !readOnly && <p className="mt-3 text-xs text-warning">You are a reviewer in this workspace, so {props.clientName} will only be able to read.</p>}
      {error && <p role="alert" className="mt-4 rounded-lg border border-error/20 bg-error-bg p-3 text-sm text-error">{error}</p>}
      <div className="mt-6 flex gap-3">
        <Button variant="primary" disabled={busy !== null || !workspaceId} onClick={() => answer(true)}>{busy === "approve" ? "Connecting…" : `Allow ${props.clientName}`}</Button>
        <Button variant="secondary" disabled={busy !== null} onClick={() => answer(false)}>{busy === "deny" ? "Cancelling…" : "Cancel"}</Button>
      </div>
    </div>
  );
}
