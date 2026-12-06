import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ConnectPage from "./page";

const card = (title: string) => screen.getByRole("heading", { level: 2, name: title }).closest("section") as HTMLElement;

describe("ConnectPage", () => {
  it("has a card for each AI app, all using the one address", () => {
    render(<ConnectPage />);
    for (const title of ["Claude (claude.ai and the desktop app)", "ChatGPT", "Claude Code", "Codex", "Cursor", "Google Antigravity", "Grok", "Meta Muse", "Hermes", "OpenClaw", "Other MCP apps"]) {
      expect(card(title)).toBeInTheDocument();
    }
    expect(screen.getAllByText("https://www.postsocial.xyz/mcp").length).toBeGreaterThan(0);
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
});
