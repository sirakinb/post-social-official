"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { answered } from "@/lib/beta/answered";
import { Card } from "@/components/beta/ui";
import { beehiivPublications, connectBeehiiv, mailchimpStart } from "./actions";
import { IntegrationMark } from "./mark";
import type { IntegrationRow } from "./types";

const field = "h-9 w-full rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px] text-ps-text placeholder:text-ps-subtle";
const primary = "h-9 self-start rounded-lg bg-ps-plum px-3.5 text-[13px] font-medium text-ps-ground hover:bg-ps-plum-hover disabled:opacity-60";

function Panel(props: { kind: IntegrationRow["kind"]; title: string; note: string; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col">
      <div className="flex items-center gap-3 border-b border-ps-fg/[0.06] px-5 py-3.5">
        <IntegrationMark kind={props.kind} size={32} />
        <div className="min-w-0">
          <h2 className="m-0 text-[13px] font-medium">{props.title}</h2>
          <p className="m-0 mt-1 text-xs text-ps-subtle">{props.note}</p>
        </div>
      </div>
      <div className="flex flex-col gap-3 p-5">{props.children}</div>
    </Card>
  );
}

// beehiiv: paste the key, pick the publication, connect. The key is sent to the server once
// and sealed there; the page never shows it again.
export function ConnectBeehiiv({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [publications, setPublications] = useState<Array<{ id: string; name: string }> | null>(null);
  const [publicationId, setPublicationId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function find(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const result = await answered(() => beehiivPublications(workspaceId, key));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    if (!result.data.publications.length) return setError("That key can’t see any publication. Check which publications it covers in beehiiv.");
    setPublications(result.data.publications);
    setPublicationId(result.data.publications[0].id);
  }

  async function connect() {
    setBusy(true);
    setError(null);
    const result = await answered(() => connectBeehiiv(workspaceId, key, publicationId));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setKey("");
    setPublications(null);
    router.refresh();
  }

  return (
    <Panel kind="beehiiv" title="Connect beehiiv" note="Each collected email becomes a subscriber of your publication.">
      <form onSubmit={find} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-ps-muted">beehiiv API key</span>
          <input type="password" autoComplete="off" required value={key} onChange={(e) => (setKey(e.target.value), setPublications(null))} placeholder="Paste the key" className={field} />
          <span className="text-xs text-ps-subtle">In beehiiv: Settings, then API, then Create new API key. You can limit the key to one publication.</span>
        </label>
        {!publications && <button type="submit" disabled={busy || !key.trim()} className={primary}>{busy ? "Checking…" : "Find my publications"}</button>}
      </form>
      {publications && (
        <>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-ps-muted">Publication</span>
            <select value={publicationId} onChange={(e) => setPublicationId(e.target.value)} className={field}>
              {publications.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy || !publicationId} onClick={connect} className={primary}>{busy ? "Connecting…" : "Connect beehiiv"}</button>
        </>
      )}
      {error && <p role="alert" className="m-0 text-xs text-ps-failed-text">{error}</p>}
    </Panel>
  );
}

// Mailchimp: one button. The person signs in at Mailchimp and approves Post Social, then
// comes back here connected. There is no key to copy.
export function ConnectMailchimp({ workspaceId }: { workspaceId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setBusy(true);
    setError(null);
    const result = await answered(() => mailchimpStart(workspaceId));
    if (!result.ok) {
      setBusy(false);
      return setError(result.error);
    }
    window.location.assign(result.data.url);
  }

  return (
    <Panel kind="mailchimp" title="Connect Mailchimp" note="Each collected email joins your Mailchimp audience.">
      <p className="m-0 text-xs text-ps-subtle">You’ll sign in at Mailchimp and approve Post Social, then come straight back. Nothing to copy or paste.</p>
      <button type="button" disabled={busy} onClick={connect} className={primary}>{busy ? "Opening Mailchimp…" : "Connect Mailchimp"}</button>
      {error && <p role="alert" className="m-0 text-xs text-ps-failed-text">{error}</p>}
    </Panel>
  );
}
