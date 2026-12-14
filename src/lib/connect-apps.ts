// Every app with setup steps on /docs/connect, in the order the page shows them.
// To add one: an entry here and a card with the same id on the page. The index at the top
// of the page, the page's description and the docs search all read this list.
export const CONNECT_GROUPS = ["Chat apps", "Coding tools", "Agents that run on their own", "Anything else"] as const;

export type ConnectGroup = (typeof CONNECT_GROUPS)[number];

export type ConnectApp = {
  id: string; // the card's anchor: /docs/connect#<id>
  name: string;
  group: ConnectGroup;
  keywords?: string; // extra words the docs search matches
};

export const CONNECT_APPS: ConnectApp[] = [
  { id: "claude", name: "Claude", group: "Chat apps" },
  { id: "chatgpt", name: "ChatGPT", group: "Chat apps" },
  { id: "grok", name: "Grok", group: "Chat apps" },
  { id: "muse", name: "Meta Muse", group: "Chat apps" },
  { id: "claude-code", name: "Claude Code", group: "Coding tools" },
  { id: "codex", name: "Codex", group: "Coding tools" },
  { id: "cursor", name: "Cursor", group: "Coding tools" },
  { id: "antigravity", name: "Google Antigravity", group: "Coding tools" },
  { id: "gemini-cli", name: "Gemini CLI", group: "Coding tools" },
  { id: "hermes", name: "Hermes", group: "Agents that run on their own" },
  { id: "openclaw", name: "OpenClaw", group: "Agents that run on their own" },
  { id: "rakazo", name: "Rakazo", group: "Agents that run on their own", keywords: "bot bots routine plugin" },
  { id: "other", name: "Other MCP apps", group: "Anything else" },
  { id: "cli", name: "Scripts and the terminal", group: "Anything else" },
];

// The apps with a name of their own, for sentences such as "Connect Claude, ChatGPT, ...".
export const CONNECT_APP_NAMES: string[] = CONNECT_APPS.filter((app) => app.group !== "Anything else").map((app) => app.name);
