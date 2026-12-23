import Link from "next/link";
import { Card, Code, PageHeader, Section } from "@/components/docs/parts";
import { MCP_URL } from "@/lib/api-docs";
import { CONNECT_APPS, CONNECT_APP_NAMES, CONNECT_GROUPS } from "@/lib/connect-apps";
import { SITE } from "@/lib/site";

// The plugin that Gemini CLI and Rakazo install (source: integrations/plugin-repo).
const PLUGIN_REPO = "https://github.com/sirakinb/post-social-plugin";

export const metadata = {
  alternates: { canonical: `${SITE}/docs/connect` },
  title: "Docs: connect your AI · Post Social",
  description: `Connect ${CONNECT_APP_NAMES.join(", ")} or your own code to Post Social to publish and schedule social posts.`,
};

// The steps follow the setup tabs on Connect your AI in the app (src/app/beta/(app)/api/api-view.tsx).
// Every card is also an entry in CONNECT_APPS (src/lib/connect-apps.ts), which builds the index at the top.
export default function ConnectPage() {
  return (
    <div>
      <PageHeader label="Post Social / Docs / Connect your AI" title="Connect an AI">
        <p>Claude and ChatGPT list Post Social, so there you search for it and sign in. Every other app uses one address: <code className="font-mono text-ink">{MCP_URL}</code>. Most apps send you to Post Social to sign in and approve them, so there is no key to copy. The same steps are on the Connect your AI page in Post Social. For things to ask once it is set up, see the guides for <Link href="/connect/claude-instagram" className="text-accent hover:underline">Claude and Instagram</Link>, <Link href="/connect/chatgpt-instagram" className="text-accent hover:underline">ChatGPT and Instagram</Link>, <Link href="/connect/claude-tiktok" className="text-accent hover:underline">Claude and TikTok</Link> and <Link href="/connect/chatgpt-tiktok" className="text-accent hover:underline">ChatGPT and TikTok</Link>.</p>
      </PageHeader>

      <nav aria-label="Apps on this page" className="mt-8 rounded-xl border border-border bg-surface p-5">
        <dl className="grid grid-cols-1 gap-x-8 text-sm leading-relaxed sm:grid-cols-[max-content_1fr] sm:gap-y-2">
          {CONNECT_GROUPS.map((group, g) => (
            <div key={group} className="contents">
              <dt className={g > 0 ? "mt-2 text-ink-muted sm:mt-0" : "text-ink-muted"}>{group}</dt>
              <dd className="text-ink">
                {CONNECT_APPS.filter((app) => app.group === group).map((app, i) => (
                  <span key={app.id}>
                    {i > 0 && ", "}
                    <a href={`#${app.id}`} className="text-accent hover:underline">{app.name}</a>
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </nav>

      <div className="mt-4 grid grid-cols-1 gap-4">
        <Card id="claude" title="Claude (claude.ai and the desktop app)">
          <p>Open <a href="https://claude.ai/customize/connectors" className="text-accent hover:underline">claude.ai/customize/connectors</a>, or Customize → Connectors in the desktop app. Choose Discover if you see it, search for Post Social, and choose Connect to Claude (or Add). Claude opens Post Social; sign in and press Allow.</p>
          <p>On a Team or Enterprise plan, an owner adds it once first under Organization settings → Connectors. Then each person connects their own account.</p>
          <p>If you can&apos;t find it there, add it by hand: on the same page choose Add → Add custom connector and paste the address above.</p>
          <p>A connector added in Claude also works in Claude Code when Claude Code is signed in with the same Claude plan.</p>
        </Card>
        <Card id="chatgpt" title="ChatGPT">
          <p>Choose Plugins in the sidebar, or open <a href="https://chatgpt.com/plugins" className="text-accent hover:underline">chatgpt.com/plugins</a>. Search for Post Social, install it, and choose Connect if ChatGPT asks. Sign in to Post Social and press Allow. Then start a new chat and ask for what you want, or type @ to pick Post Social.</p>
          <p>In a Business, Enterprise or Edu workspace, an admin may have to allow it first.</p>
          <p>If you can&apos;t find it there, add it by hand where your plan allows it: on the same page press +, choose Add custom MCP server, paste the address above and choose Create as a plugin.</p>
        </Card>
        <Card id="grok" title="Grok">
          <p>On grok.com, open Settings → Connect Apps → Add a custom connector (Grok&apos;s own guide calls it New Connector → Custom). Give it a name such as post-social, paste the address above and press Add MCP. Grok opens Post Social in a pop-up window; sign in and press Allow. Grok then lists Post Social&apos;s tools and uses them when you ask.</p>
          <p>On a Grok Business or Enterprise team, an admin adds it once first: console.x.ai → Grok Business → Connectors → Add Connector → Other, with the same address. After that each person connects it at grok.com/connectors.</p>
          <p>For Grok Build in the terminal, run this and press <code className="font-mono text-ink">i</code> in <code className="font-mono text-ink">/mcps</code> to sign in. Grok Build&apos;s Agents Window reads the same file as Cursor, so the <a href="#cursor" className="text-accent hover:underline">Cursor steps</a> work there too:</p>
          <Code>{`grok mcp add --transport http post-social ${MCP_URL}`}</Code>
        </Card>
        <Card id="muse" title="Meta Muse">
          <p>Muse connects with an API key. On the Connect your AI page in Post Social, open the Muse tab and choose Create a key for Muse. Then send Muse this message and paste the key into Muse&apos;s secure form when it asks (never into the chat):</p>
          <Code>{`Connect a custom MCP server called Post Social at ${MCP_URL}. It's a remote MCP server (streamable HTTP, JSON-RPC over POST) that takes a bearer token in the Authorization header. Don't open the address in a browser: it only answers MCP requests. Use "Muse" as the clientInfo name when you initialize. Ask me for the token in your secure credential form, then list the tools to check it works and save it as a skill.`}</Code>
        </Card>
        <Card id="claude-code" title="Claude Code">
          <p>Only needed if Claude Code isn&apos;t signed in with your Claude plan (for example, with an API key). Add the server, then run <code className="font-mono text-ink">/mcp</code> in Claude Code and choose Authenticate:</p>
          <Code>{`claude mcp add --transport http post-social ${MCP_URL}`}</Code>
          <p>Prefer a key (for scripts and CI)? Create one under API keys on the Connect your AI page in Post Social and add it as a header:</p>
          <Code>{`claude mcp add --transport http post-social ${MCP_URL} --header "Authorization: Bearer ps_live_..."`}</Code>
        </Card>
        <Card id="codex" title="Codex">
          <p>Codex and ChatGPT share one plugin directory. In the ChatGPT desktop app, install Post Social under Plugins and it works in both. In the Codex CLI, run <code className="font-mono text-ink">codex</code>, enter <code className="font-mono text-ink">/plugins</code>, install Post Social and start a new session.</p>
          <p>The IDE extension doesn&apos;t take plugins. For that, or to add Post Social without the directory, run both lines; the second opens your browser to approve:</p>
          <Code>{`codex mcp add post-social --url ${MCP_URL}\ncodex mcp login post-social`}</Code>
        </Card>
        <Card id="cursor" title="Cursor">
          <p>Add this to <code className="font-mono text-ink">~/.cursor/mcp.json</code> (or <code className="font-mono text-ink">.cursor/mcp.json</code> in a project), then press Connect next to Post Social in Cursor&apos;s MCP settings:</p>
          <Code>{JSON.stringify({ mcpServers: { "post-social": { url: MCP_URL } } }, null, 2)}</Code>
        </Card>
        <Card id="antigravity" title="Google Antigravity">
          <p>Run this in a terminal. Then, in the Antigravity app, open Customizations → Installed and press Authenticate next to Post Social under MCP Servers (in the Antigravity CLI, run <code className="font-mono text-ink">/mcp</code>, choose Post Social, then Authenticate). Sign in to Post Social, press Allow, and paste the code your browser shows back into Antigravity:</p>
          <Code>{`agy mcp add post-social ${MCP_URL}`}</Code>
        </Card>
        <Card id="gemini-cli" title="Gemini CLI">
          <p>Run this in a terminal. Then start Gemini CLI and run <code className="font-mono text-ink">/mcp auth post-social</code>. Your browser opens Post Social; sign in and press Allow:</p>
          <Code>{`gemini mcp add --transport http post-social ${MCP_URL}`}</Code>
          <p>Or install the Post Social extension, which adds the same server and a skill that shows Gemini how to post safely. Sign in the same way:</p>
          <Code>{`gemini extensions install ${PLUGIN_REPO}`}</Code>
        </Card>
        <Card id="hermes" title="Hermes">
          <p>Add this to <code className="font-mono text-ink">~/.hermes/config.yaml</code>, then run <code className="font-mono text-ink">/reload-mcp</code>. Hermes prints a link to approve Post Social the first time:</p>
          <Code>{`mcp_servers:\n  post-social:\n    url: "${MCP_URL}"\n    auth: oauth`}</Code>
        </Card>
        <Card id="openclaw" title="OpenClaw">
          <p>Run both lines; the second opens your browser to approve:</p>
          <Code>{`openclaw mcp add post-social --url ${MCP_URL} --transport streamable-http --auth oauth\nopenclaw mcp login post-social`}</Code>
        </Card>
        <Card id="rakazo" title="Rakazo">
          <p>Rakazo is an open-source app for AI bots that each have their own computer and can run tasks on a schedule. With Post Social connected, a bot can schedule next week&apos;s posts every Monday, or tell you each morning how yesterday&apos;s posts did.</p>
          <p>In Rakazo, choose Connect apps at the bottom of the sidebar to open Integrations. Choose + → From GitHub, paste this address and choose Preview. Then choose Connect, and Add skills to give your bots the skill that shows them how to post safely:</p>
          <Code>{PLUGIN_REPO}</Code>
          <p>Choose Sign in. Your browser opens Post Social; sign in and press Allow. Then, with a bot selected, choose Use in this bot.</p>
          <p>Post Social&apos;s page on Rakazo is <a href="https://rakazo.com/integrations/post-social/" className="text-accent hover:underline">rakazo.com/integrations/post-social</a>.</p>
        </Card>
        <Card id="other" title="Other MCP apps">
          <p>Add a remote MCP server with the address above. Most apps sign in automatically; for apps that only take keys, send <code className="font-mono text-ink">Authorization: Bearer ps_live_...</code>.</p>
          <Code>{JSON.stringify({ mcpServers: { "post-social": { url: MCP_URL } } }, null, 2)}</Code>
        </Card>
        <Card id="cli" title="Scripts and the terminal">
          <p>No AI app needed: the <Link href="/docs/cli" className="text-accent hover:underline">command line</Link> (<code className="font-mono text-ink">npx postsocial login</code>) takes JSON in and gives JSON out, and the <Link href="/docs/api" className="text-accent hover:underline">REST API</Link> uses an API key.</p>
        </Card>
      </div>

      <Section id="good-to-know" title="Good to know">
        <ul className="list-disc space-y-1 pl-5">
          <li>You connect your social accounts in Post Social yourself; AIs can send you a connect link but never sign in for you.</li>
          <li>On the sign-in screen you choose what the app may do: Read and post, or Read only (it can look but not change anything). See <Link href="/docs/safety" className="text-accent hover:underline">permissions and safety</Link>.</li>
          <li>TikTok posts from an AI go out directly, with the audience you ask for. To finish them in TikTok first, set the account to “Inbox first” in Accounts (or ask your AI to), and each post lands in your TikTok inbox.</li>
          <li>Everything an AI does is labelled with its name in your activity, and you can disconnect it any time under AI apps you signed in to, on the Connect your AI page.</li>
          <li>Your first 2 accounts are free. After that it&apos;s usage based: you pay per connected account, and X posts cost a few cents each (a card is needed for X). See <Link href="/docs/billing" className="text-accent hover:underline">pricing and billing</Link>.</li>
        </ul>
      </Section>
    </div>
  );
}
