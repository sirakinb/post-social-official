"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/beta/ui";
import { beehiivPublications, connectBeehiiv, createWebhook, mailchimpStart } from "./actions";

const field = "h-9 w-full rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px] text-ps-text placeholder:text-ps-subtle";
const primary = "h-9 self-start rounded-lg bg-ps-plum px-3.5 text-[13px] font-medium text-ps-ground hover:bg-ps-plum-hover disabled:opacity-60";

function Panel(props: { title: string; note: string; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col">
      <div className="border-b border-ps-fg/[0.06] px-5 py-3.5">
        <h2 className="m-0 text-[13px] font-medium">{props.title}</h2>
        <p className="m-0 mt-1 text-xs text-ps-subtle">{props.note}</p>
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
    const result = await beehiivPublications(workspaceId, key);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    if (!result.data.publications.length) return setError("That key can’t see any publication. Check which publications it covers in beehiiv.");
    setPublications(result.data.publications);
    setPublicationId(result.data.publications[0].id);
  }

  async function connect() {
    setBusy(true);
    setError(null);
    const result = await connectBeehiiv(workspaceId, key, publicationId);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setKey("");
    setPublications(null);
    router.refresh();
  }

  return (
    <Panel title="Connect beehiiv" note="Each collected email becomes a subscriber of your publication.">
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
    const result = await mailchimpStart(workspaceId);
    if (!result.ok) {
      setBusy(false);
      return setError(result.error);
    }
    window.location.assign(result.data.url);
  }

  return (
    <Panel title="Connect Mailchimp" note="Each collected email joins your Mailchimp audience.">
      <p className="m-0 text-xs text-ps-subtle">You’ll sign in at Mailchimp and approve Post Social, then come straight back. Nothing to copy or paste.</p>
      <button type="button" disabled={busy} onClick={connect} className={primary}>{busy ? "Opening Mailchimp…" : "Connect Mailchimp"}</button>
      {error && <p role="alert" className="m-0 text-xs text-ps-failed-text">{error}</p>}
    </Panel>
  );
}

// A webhook: an https address that receives each lead. Its signing secret is shown once.
export function AddWebhook({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const result = await createWebhook(workspaceId, url, name);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setSecret(result.data.signing_secret);
    setUrl("");
    setName("");
    router.refresh();
  }

  return (
    <Panel title="Add a webhook" note="Send each lead to Zapier, Make or your own code.">
      <form onSubmit={add} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-ps-muted">Web address</span>
          <input type="url" required maxLength={2000} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.zapier.com/…" className={field} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-ps-muted">Name <span className="text-ps-subtle">(optional)</span></span>
          <input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Zapier: new leads" className={field} />
        </label>
        <button type="submit" disabled={busy || !url.trim()} className={primary}>{busy ? "Adding…" : "Add webhook"}</button>
      </form>
      {secret && (
        <div role="status" className="flex flex-col gap-1.5 rounded-lg border border-ps-line-strong p-3">
          <span className="text-xs text-ps-muted">Signing secret. Copy it now: it isn’t shown again.</span>
          <code className="break-all font-mono text-xs text-ps-text">{secret}</code>
          <span className="text-xs text-ps-subtle">Each delivery carries X-PostSocial-Signature, so your code can check it came from Post Social. Zapier and Make don’t need it.</span>
        </div>
      )}
      {error && <p role="alert" className="m-0 text-xs text-ps-failed-text">{error}</p>}
    </Panel>
  );
}
