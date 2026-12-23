import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiView, type AiApp } from "./api-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../keys/actions", () => ({ createKey: vi.fn(), revokeGrant: vi.fn(), revokeKey: vi.fn() }));

const app = (name: string, readOnly: boolean): AiApp => ({ id: name, name, label: name, mine: true, readOnly, lastUsedAt: null, createdAt: "2026-12-23T10:00:00Z" });

// Opens an app's row and gives back the section that lists the apps.
function open(name: string, readOnly: boolean) {
  render(<ApiView workspaceId="w1" role="owner" apps={[app(name, readOnly)]} keys={[]} mcpUrl="https://www.postsocial.xyz/mcp" serverName="post-social" />);
  const apps = within(screen.getByRole("region", { name: "AI apps you signed in to" }));
  fireEvent.click(apps.getByRole("button", { name: new RegExp(name) }));
  return apps;
}

describe("the connected apps on Connect your AI", () => {
  it("shows a read-only app as read only, and never as able to publish", () => {
    const apps = open("Glama", true);
    expect(apps.getByText(/Read only · Connected/)).toBeInTheDocument();
    expect(apps.getByText("✓ Read comments, DMs and automations")).toBeInTheDocument();
    expect(apps.getByText("✕ Publish, schedule, edit or delete anything")).toBeInTheDocument();
    expect(apps.queryByText(/^✓.*(publish|upload|edit|reply)/i)).not.toBeInTheDocument();
  });

  it("shows an app with full access everything it can do", () => {
    const apps = open("Claude", false);
    expect(apps.queryByText(/Read only/)).not.toBeInTheDocument();
    expect(apps.getByText("✓ Publish and schedule posts when you ask it to")).toBeInTheDocument();
    expect(apps.getByText("✓ Read and reply to comments and DMs, and set up comment-to-DM automations")).toBeInTheDocument();
    expect(apps.getByText("✕ Create API keys, add a card or invite people")).toBeInTheDocument();
  });
});
