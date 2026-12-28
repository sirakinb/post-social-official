"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { answered, MAYBE_DONE, wasUnanswered } from "@/lib/beta/answered";
import { ActorMark } from "@/components/beta/marks";
import { ago, subscribe } from "@/lib/beta/ago";
import { appAccess } from "@/lib/beta/app-access";
import { cn } from "@/lib/utils";
import { createKey, revokeGrant, revokeKey } from "../keys/actions";

export type AiApp = { id: string; name: string; label: string; mine: boolean; readOnly: boolean; lastUsedAt: string | null; createdAt: string };
export type ApiKey = { id: string; name: string; prefix: string; mode: "live" | "test"; lastUsedAt: string | null; createdAt: string };

const btn = "inline-flex h-[30px] items-center rounded-lg border border-ps-fg/[0.12] px-3 text-xs hover:border-ps-fg/25 disabled:opacity-50";

// The Connect your AI page (/beta/api): how to connect an AI, the AIs already signed in, and API keys.
export function ApiView(props: { workspaceId: string; role: string; apps: AiApp[]; keys: ApiKey[]; mcpUrl: string; serverName: string }) {
  const router = useRouter();
  const now = useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 60_000) * 60_000, () => 0);
  const canManageKeys = props.role === "owner" || props.role === "admin";
  const [message, setMessage] = useState<{ kind: "error" | "notice"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [openApp, setOpenApp] = useState<string | null>(null);
  const [client, setClient] = useState<"claude" | "chatgpt" | "code" | "codex" | "cursor" | "grok" | "muse" | "hermes" | "openclaw" | "cli">("claude");
  const [keyForm, setKeyForm] = useState(false);
  const [newKey, setNewKey] = useState<{ name: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function run(id: string, action: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(id);
    setMessage(null);
    const r = await answered(action);
    setBusy(null);
    setConfirming(null);
    setMessage(r.ok ? { kind: "notice", text: done } : { kind: "error", text: r.error ?? "That didn't work. Try again." });
    if (!wasUnanswered(r)) router.refresh();
  }

  async function onCreateKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy("key");
    const r = await answered(() => createKey(props.workspaceId, String(form.get("name") ?? ""), form.get("mode") === "test" ? "test" : "live"), { lost: MAYBE_DONE });
    setBusy(null);
    if (!r.ok) return setMessage({ kind: "error", text: r.error });
    setKeyForm(false);
    setNewKey({ name: r.data.name, key: r.data.key });
    setCopied(false);
    router.refresh();
  }

  // Muse connects with a key; one button makes it, named so Logs can tell it apart.
  async function onCreateMuseKey() {
    setBusy("key");
    setMessage(null);
    const r = await answered(() => createKey(props.workspaceId, "Muse", "live"), { lost: MAYBE_DONE });
    setBusy(null);
    if (!r.ok) return setMessage({ kind: "error", text: r.error });
    setNewKey({ name: r.data.name, key: r.data.key });
    setCopied(false);
    router.refresh();
  }

  // One tab per AI app. Most sign in with OAuth (no key); Muse takes an API key from below.
  const snippets = {
    claude: { label: "Claude", link: { href: "https://claude.ai/customize/connectors", label: "Open Claude's connectors" }, help: "Post Social is in Claude's directory. Open Customize → Connectors, search for Post Social and choose Connect to Claude (or Add). Claude sends you here to approve it. On a Team or Enterprise plan, an owner adds it first. Not there? Choose Add → Add custom connector and paste this address. A connector added in Claude also works in Claude Code when Claude Code is signed in with the same Claude plan.", code: props.mcpUrl },
    chatgpt: { label: "ChatGPT", link: { href: "https://chatgpt.com/plugins", label: "Open ChatGPT's plugins" }, help: "Post Social is in ChatGPT's plugin directory. Open Plugins, search for Post Social, install it, and choose Connect if ChatGPT asks. ChatGPT sends you here to approve it. In a work or school workspace, an admin may have to allow it first. Not there? On the same page press +, choose Add custom MCP server and paste this address.", code: props.mcpUrl },
    code: { label: "Claude Code", help: "Only needed if Claude Code isn't signed in with your Claude plan (for example with an API key). Run this, then type /mcp and choose Authenticate.", code: `claude mcp add --transport http ${props.serverName} ${props.mcpUrl}` },
    codex: { label: "Codex", help: "In the Codex CLI, enter /plugins and install Post Social. In the ChatGPT desktop app, install it under Plugins. For the IDE extension, or to add it without the directory, run both lines; the second opens your browser to approve.", code: `codex mcp add ${props.serverName} --url ${props.mcpUrl}\ncodex mcp login ${props.serverName}` },
    cursor: { label: "Cursor", help: "Add this to ~/.cursor/mcp.json (or .cursor/mcp.json in a project), then press Connect next to Post Social in Cursor's MCP settings.", code: JSON.stringify({ mcpServers: { [props.serverName]: { url: props.mcpUrl } } }, null, 2) },
    grok: { label: "Grok", help: "On grok.com, open Settings → Connect Apps → Add a custom connector (Grok's own guide calls it New Connector → Custom), paste the address, press Add MCP, then sign in in the pop-up window. On a Grok Business or Enterprise team, an admin adds it first in console.x.ai → Grok Business → Connectors → Add Connector → Other. For Grok Build in the terminal, run this and press i in /mcps to sign in.", code: `grok mcp add --transport http ${props.serverName} ${props.mcpUrl}` },
    muse: {
      label: "Muse",
      help: "Muse connects with an API key. Create a key for Muse, send Muse this message, and paste the key into Muse's secure form when it asks (never into the chat).",
      code: `Connect a custom MCP server called Post Social at ${props.mcpUrl}. It's a remote MCP server (streamable HTTP, JSON-RPC over POST) that takes a bearer token in the Authorization header. Don't open the address in a browser: it only answers MCP requests. Use "Muse" as the clientInfo name when you initialize. Ask me for the token in your secure credential form, then list the tools to check it works and save it as a skill.`,
    },
    hermes: { label: "Hermes", help: "Add this to ~/.hermes/config.yaml, then run /reload-mcp. Hermes prints a link to approve Post Social the first time.", code: `mcp_servers:\n  ${props.serverName}:\n    url: "${props.mcpUrl}"\n    auth: oauth` },
    openclaw: { label: "OpenClaw", help: "Run both lines; the second opens your browser to approve.", code: `openclaw mcp add ${props.serverName} --url ${props.mcpUrl} --transport streamable-http --auth oauth\nopenclaw mcp login ${props.serverName}` },
    cli: { label: "CLI", help: "No AI app needed. Run these in a terminal: the first opens your browser to sign in, the second lists your accounts. Everything your AI agent can do is a command here too, and results come back as JSON.", code: "npx postsocial login\nnpx postsocial list-social-accounts --pretty" },
  } as const;
  // The app's own directory, where it lists Post Social.
  const chosen = snippets[client];
  const listing = "link" in chosen ? chosen.link : null;

  return (
    <div className="flex w-full max-w-[1100px] flex-col gap-7 px-4 sm:px-8 pb-14 pt-5">
      <div>
        <h1 className="m-0 text-lg font-medium">Connect your AI</h1>
        <p className="mt-1 text-ps-muted">Connect Claude, ChatGPT, Codex, Grok and other AI apps, a terminal or your own code, and see who has access.</p>
      </div>

      {message && <p role={message.kind === "error" ? "alert" : "status"} className={cn("m-0 rounded-[10px] border px-3.5 py-2.5", message.kind === "error" ? "border-ps-failed/30 bg-ps-failed/[0.08] text-ps-failed-text" : "border-ps-line bg-ps-surface text-ps-muted")}>{message.text}</p>}

      <section aria-labelledby="ai-h">
        <h2 id="ai-h" className="m-0 mb-2.5 text-sm font-medium">AI apps you signed in to</h2>
        <div className="rounded-xl border border-ps-line bg-ps-surface">
          {props.apps.length === 0 && <p className="m-0 px-4 py-6 text-center text-ps-muted">No AI apps yet. Connect one with the <a href="#connect-ai" className="text-ps-plum-soft hover:text-ps-text">setup steps below</a> and it will show up here.</p>}
          {props.apps.map((a) => (
            <div key={a.id} className="border-b border-ps-fg/[0.05] last:border-b-0">
              <button type="button" aria-expanded={openApp === a.id} onClick={() => setOpenApp(openApp === a.id ? null : a.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <ActorMark kind="oauth_grant" name={a.name} size={28} />
                <span className="flex-1">{a.name}<span className="mt-0.5 block text-xs text-ps-subtle">{a.readOnly && "Read only · "}Connected {ago(a.createdAt, now)} · last used {ago(a.lastUsedAt, now)}</span></span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6E6784" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className={cn("transition-transform", openApp === a.id && "rotate-90")}><path d="m9 6 6 6-6 6" /></svg>
              </button>
              {openApp === a.id && (
                <div className="flex flex-wrap gap-6 px-4 pb-4 pl-[60px]">
                  <ul className="m-0 flex-[1_1_260px] list-none space-y-1.5 p-0 text-ps-muted">
                    {appAccess(a.readOnly).can.map((t) => <li key={t}>✓ {t}</li>)}
                    {appAccess(a.readOnly).cannot.map((t) => <li key={t} className="text-ps-subtle">✕ {t}</li>)}
                  </ul>
                  {(a.mine || canManageKeys) && (
                    confirming === a.id ? (
                      <button type="button" data-attr="disconnect-ai-app" disabled={busy !== null} onClick={() => run(a.id, () => revokeGrant(a.id), `Disconnected ${a.name}. It can't use Post Social anymore.`)} className={cn(btn, "self-start border-ps-failed/40 text-ps-failed-text")}>Confirm disconnect</button>
                    ) : (
                      <button type="button" onClick={() => setConfirming(a.id)} className={cn(btn, "self-start text-ps-failed-text")}>Disconnect {a.name}</button>
                    )
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr))]">
        <section id="connect-ai" aria-labelledby="connect-h">
          <h2 id="connect-h" className="m-0 mb-2.5 text-sm font-medium">Connect an AI</h2>
          <div className="overflow-hidden rounded-xl border border-ps-line bg-ps-surface">
            <div role="tablist" aria-label="AI app" className="flex flex-wrap gap-0.5 border-b border-ps-fg/[0.06] px-2 pt-1.5">
              {(Object.keys(snippets) as Array<keyof typeof snippets>).map((id) => (
                <button key={id} type="button" role="tab" aria-selected={client === id} onClick={() => setClient(id)} className={cn("h-[34px] px-3 text-xs", client === id ? "text-ps-text shadow-[inset_0_-2px_0_rgb(var(--ps-plum))]" : "text-ps-muted hover:text-ps-text")}>{snippets[id].label}</button>
              ))}
            </div>
            <div className="flex flex-col gap-2.5 p-4">
              <p className="m-0 leading-relaxed text-ps-muted">{snippets[client].help}</p>
              {listing && <a href={listing.href} target="_blank" rel="noreferrer" data-attr="open-ai-directory" className={cn(btn, "inline-flex items-center self-start")}>{listing.label}</a>}
              <div className="relative">
                <pre className="m-0 whitespace-pre-wrap break-all rounded-lg border border-ps-fg/[0.08] bg-ps-ground py-3 pl-3.5 pr-11 font-mono text-xs leading-relaxed">{snippets[client].code}</pre>
                <button type="button" aria-label="Copy" onClick={() => navigator.clipboard.writeText(snippets[client].code)} className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md border border-ps-fg/10 bg-ps-surface text-ps-muted hover:text-ps-text">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
                </button>
              </div>
              {client === "muse" && canManageKeys && (
                newKey?.name === "Muse"
                  ? <p className="m-0 text-xs text-ps-attention-text">Your Muse key is under API keys on this page. Copy it now; you won&apos;t see it again.</p>
                  : <button type="button" data-attr="create-muse-key" disabled={busy === "key"} onClick={onCreateMuseKey} className={cn(btn, "self-start")}>Create a key for Muse</button>
              )}
              <span className="text-xs text-ps-subtle">Everything your AI does shows in Logs with its name. {client === "cli" ? <a href="/docs/cli" className="text-ps-plum-soft hover:text-ps-text">Every command</a> : <a href="/docs" className="text-ps-plum-soft hover:text-ps-text">Full setup guide</a>}</span>
            </div>
          </div>
        </section>
        <section id="keys" aria-labelledby="keys-h">
          <div className="mb-2.5 flex items-baseline justify-between">
            <h2 id="keys-h" className="m-0 text-sm font-medium">API keys</h2>
            {canManageKeys && !keyForm && <button type="button" data-attr="create-api-key" onClick={() => setKeyForm(true)} className="h-[30px] rounded-lg bg-ps-plum px-3 text-xs font-medium text-ps-ground hover:bg-ps-plum-hover">Create key</button>}
          </div>
          <div className="rounded-xl border border-ps-line bg-ps-surface">
            {newKey && (
              <div className="border-b border-ps-fg/[0.06] p-4">
                <p className="m-0 rounded-lg border border-ps-attention/30 bg-ps-attention/[0.07] px-3 py-2 text-xs text-ps-attention-text">Copy your key for “{newKey.name}” now. You won&apos;t see it again.</p>
                <div className="mt-2.5 flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-lg border border-ps-line bg-ps-ground px-3 py-2 font-mono text-xs">{newKey.key}</code>
                  <button type="button" onClick={() => navigator.clipboard.writeText(newKey.key).then(() => setCopied(true))} className={btn}>{copied ? "Copied" : "Copy"}</button>
                </div>
                <button type="button" onClick={() => setNewKey(null)} className="mt-2.5 text-xs text-ps-subtle hover:text-ps-text">I&apos;ve saved it</button>
              </div>
            )}
            {keyForm && (
              <form onSubmit={onCreateKey} className="flex flex-wrap items-end gap-3 border-b border-ps-fg/[0.06] p-4">
                <label className="flex min-w-[180px] flex-1 flex-col gap-1.5">
                  <span className="text-xs text-ps-muted">Name</span>
                  <input name="name" required maxLength={80} placeholder="e.g. Content scripts" className="h-9 rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px]" />
                </label>
                <fieldset className="m-0 border-0 p-0">
                  <legend className="mb-1.5 text-xs text-ps-muted">Mode</legend>
                  <span className="flex gap-3">
                    <label className="flex items-center gap-1.5"><input type="radio" name="mode" value="live" defaultChecked className="accent-[#9B6CFF]" /> Live</label>
                    <label className="flex items-center gap-1.5"><input type="radio" name="mode" value="test" className="accent-[#9B6CFF]" /> Test</label>
                  </span>
                </fieldset>
                <button type="submit" disabled={busy === "key"} className="h-9 rounded-lg bg-ps-plum px-3.5 font-medium text-ps-ground disabled:opacity-60">{busy === "key" ? "Creating…" : "Create"}</button>
                <button type="button" onClick={() => setKeyForm(false)} className="h-9 px-2 text-ps-subtle hover:text-ps-text">Cancel</button>
              </form>
            )}
            {props.keys.length === 0 && !keyForm && <p className="m-0 px-4 py-5 text-center text-ps-muted">No keys. Most people don&apos;t need one: signing in from Claude or ChatGPT is easier.</p>}
            {props.keys.map((k) => (
              <div key={k.id} className="flex items-center gap-3 border-b border-ps-fg/[0.05] px-4 py-3">
                <ActorMark kind="api_key" name={k.name} size={26} />
                <span className="min-w-0 flex-1">{k.name}<span className="mt-0.5 block font-mono text-[11px] text-ps-subtle">{k.prefix}…</span></span>
                <span className={cn("rounded-full px-2 py-0.5 text-[11px]", k.mode === "live" ? "bg-ps-live/[0.12] text-ps-live-text" : "bg-ps-fg/[0.06] text-ps-muted")}>{k.mode === "live" ? "Live" : "Test"}</span>
                <span className="w-24 text-right text-xs text-ps-subtle">{k.lastUsedAt ? `Used ${ago(k.lastUsedAt, now)}` : "Never used"}</span>
                {canManageKeys &&
                  (confirming === k.id ? (
                    <button type="button" data-attr="revoke-api-key" disabled={busy !== null} onClick={() => run(k.id, () => revokeKey(k.id), `Revoked “${k.name}”. It stops working right away.`)} className={cn(btn, "border-ps-failed/40 text-ps-failed-text")}>Confirm</button>
                  ) : (
                    <button type="button" onClick={() => setConfirming(k.id)} className="h-[30px] px-1.5 text-xs text-ps-subtle hover:text-ps-text">Revoke</button>
                  ))}
              </div>
            ))}
            <p className="m-0 px-4 py-3 text-xs text-ps-subtle">Test keys can&apos;t publish, message anyone or change automations. A key is shown once.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
