import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CONNECT_APPS, CONNECT_GROUPS } from "@/lib/connect-apps";
import ConnectPage from "./page";

const card = (title: string) => screen.getByRole("heading", { level: 2, name: title }).closest("section") as HTMLElement;

describe("ConnectPage", () => {
  it("has a card for each AI app, all using the one address", () => {
    render(<ConnectPage />);
    for (const title of ["Claude (claude.ai and the desktop app)", "ChatGPT", "Claude Code", "Codex", "Cursor", "Google Antigravity", "Gemini CLI", "Grok", "Meta Muse", "Hermes", "OpenClaw", "Rakazo", "Other MCP apps"]) {
      expect(card(title)).toBeInTheDocument();
    }
    expect(screen.getAllByText("https://www.postsocial.xyz/mcp").length).toBeGreaterThan(0);
  });

  it("lists every app at the top, grouped, each linking to its own card", () => {
    const { container } = render(<ConnectPage />);
    const index = screen.getByRole("navigation", { name: "Apps on this page" });
    for (const group of CONNECT_GROUPS) expect(within(index).getByText(group)).toBeInTheDocument();
    for (const app of CONNECT_APPS) {
      expect(within(index).getByRole("link", { name: app.name })).toHaveAttribute("href", `#${app.id}`);
      expect(container.querySelector(`section#${app.id}`)).not.toBeNull();
    }
    // No card is left out of the list, and the cards come in the list's order.
    const cards = [...container.querySelectorAll("section[id]")].map((s) => s.id).filter((id) => id !== "good-to-know");
    expect(cards).toEqual(CONNECT_APPS.map((app) => app.id));
  });

  // Checked on 2026-12-22 against claude.com/docs/connectors/getting-started and
  // help.openai.com/en/articles/20001256-plugins-in-chatgpt (Developer mode is no longer needed).
  it("sends Claude, ChatGPT and Codex users to the directories first, with the by-hand way after", () => {
    render(<ConnectPage />);
    const claude = card("Claude (claude.ai and the desktop app)");
    expect(within(claude).getByRole("link", { name: "claude.ai/customize/connectors" })).toHaveAttribute("href", "https://claude.ai/customize/connectors");
    expect(claude).toHaveTextContent("search for Post Social, and choose Connect to Claude (or Add)");
    expect(claude).toHaveTextContent("Add → Add custom connector");
    const chatgpt = card("ChatGPT");
    expect(within(chatgpt).getByRole("link", { name: "chatgpt.com/plugins" })).toHaveAttribute("href", "https://chatgpt.com/plugins");
    expect(chatgpt).toHaveTextContent("Search for Post Social, install it");
    expect(chatgpt).toHaveTextContent("Add custom MCP server");
    expect(card("Codex")).toHaveTextContent("enter /plugins, install Post Social");
    expect(document.body.textContent).not.toMatch(/Developer mode/i);
  });

  // Checked against rakazo.com/docs/integrations.md, /docs/build-a-plugin.md and
  // /docs/routines.md on 2026-12-10: the steps are the ones Rakazo gives for installing any
  // plugin from its repo. Post Social's own page, rakazo.com/integrations/post-social, was
  // live on 2026-12-13.
  it("tells Rakazo users how to connect: install from GitHub, sign in, then use it in a bot", () => {
    render(<ConnectPage />);
    const rakazo = card("Rakazo");
    expect(rakazo).toHaveAttribute("id", "rakazo");
    expect(rakazo).toHaveTextContent("open-source app for AI bots");
    expect(rakazo).toHaveTextContent("choose Connect apps at the bottom of the sidebar to open Integrations");
    expect(rakazo).toHaveTextContent("Choose + → From GitHub");
    expect(rakazo).toHaveTextContent("https://github.com/sirakinb/post-social-plugin");
    expect(rakazo).toHaveTextContent("Add skills");
    expect(rakazo).toHaveTextContent("sign in and press Allow");
    expect(rakazo).toHaveTextContent("Use in this bot");
    expect(within(rakazo).getByRole("link", { name: "rakazo.com/integrations/post-social" })).toHaveAttribute("href", "https://rakazo.com/integrations/post-social/");
  });

  // Checked against docs.grok.com/grok/connectors, /grok/connector-management and
  // /build/features/mcp-servers on 2026-12-05, and against grok.com itself on 2026-12-06, where
  // the button is under Settings → Connect Apps and is called Add a custom connector.
  it("tells Grok users how to connect: on grok.com, on a team plan, and in Grok Build", () => {
    render(<ConnectPage />);
    const grok = card("Grok");
    expect(grok).toHaveAttribute("id", "grok");
    expect(grok).toHaveTextContent("Settings → Connect Apps → Add a custom connector");
    expect(grok).toHaveTextContent("New Connector → Custom");
    expect(grok).toHaveTextContent("press Add MCP");
    expect(grok).toHaveTextContent("sign in and press Allow");
    expect(grok).toHaveTextContent("console.x.ai → Grok Business → Connectors → Add Connector → Other");
    expect(grok).toHaveTextContent("grok mcp add --transport http post-social https://www.postsocial.xyz/mcp");
    expect(within(grok).getByRole("link", { name: "Cursor steps" })).toHaveAttribute("href", "#cursor");
    expect(card("Cursor")).toHaveAttribute("id", "cursor");
  });

  // Checked against docs/tools/mcp-server.md and docs/extensions/reference.md in
  // github.com/google-gemini/gemini-cli on 2026-12-06.
  it("tells Gemini CLI users how to connect: by adding the server, or by installing the extension", () => {
    render(<ConnectPage />);
    const gemini = card("Gemini CLI");
    expect(gemini).toHaveAttribute("id", "gemini-cli");
    expect(gemini).toHaveTextContent("gemini mcp add --transport http post-social https://www.postsocial.xyz/mcp");
    expect(gemini).toHaveTextContent("/mcp auth post-social");
    expect(gemini).toHaveTextContent("sign in and press Allow");
    expect(gemini).toHaveTextContent("gemini extensions install https://github.com/sirakinb/post-social-plugin");
  });
});
