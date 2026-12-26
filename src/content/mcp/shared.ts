import { ACCOUNTS_COST, AUTOMATION_COST, CHATGPT_STEP, CLAUDE_STEP, UPLOAD } from "@/content/connect/shared";
import type { McpSetup } from "@/lib/mcp-pages";
import { X_PRICES, xPriceText } from "@/lib/pricing";
import { SITE } from "@/lib/site";

// Text the six network pages share: the server's address, the setup steps and the cost lines.
// Everything else on a page is that network's own. The steps match /docs/connect and
// src/content/connect/shared.ts: change them together.
export const SERVER_URL = `${SITE}/mcp`; // the same address as MCP_URL in src/lib/api-docs.ts
export const UPDATED = "2026-12-25";

export const SETUP: McpSetup[] = [
  { app: "Claude", anchor: "claude", text: CLAUDE_STEP.text },
  { app: "ChatGPT", anchor: "chatgpt", text: CHATGPT_STEP.text },
  {
    app: "Claude Code",
    anchor: "claude-code",
    text: "A connector added in Claude also works in Claude Code when Claude Code is signed in with the same Claude plan. If it isn't, add the server with this command, then run `/mcp` in Claude Code and choose Authenticate.",
    code: `claude mcp add --transport http post-social ${SERVER_URL}`,
  },
  {
    app: "Cursor",
    anchor: "cursor",
    text: "Add this to `~/.cursor/mcp.json`, or to `.cursor/mcp.json` in a project. Then press Connect next to Post Social in Cursor's MCP settings.",
    code: JSON.stringify({ mcpServers: { "post-social": { url: SERVER_URL } } }, null, 2),
  },
  {
    app: "Codex",
    anchor: "codex",
    text: "In the Codex CLI, run `codex`, enter `/plugins`, install Post Social and start a new session. To add it without the plugin directory, run both lines. The second opens your browser to approve.",
    code: `codex mcp add post-social --url ${SERVER_URL}\ncodex mcp login post-social`,
  },
];

export { ACCOUNTS_COST, AUTOMATION_COST, UPLOAD };
export const AGENT_COST = "The AI app you use is billed by its own maker.";
export const X_COST = `X posts are billed by use on top of that: ${xPriceText()}. Posting to X needs a card, even with one account, and you set a monthly limit for X spending ($${X_PRICES.defaultMonthlyCap} to start).`;
