import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  check: { ok: true, client_name: "Claude", client_uri: null, redirect_host: "claude.ai", read_only: false } as Record<string, unknown>,
  insforgeRows: [] as Array<{ role: string; workspace_id: string; workspaces: { name: string } }>,
}));
vi.mock("@/lib/insforge/server", () => ({
  currentUser: async () => ({ id: "u1", email: "ada@example.com" }),
  insforgeServerClient: async () => ({ database: { from: () => ({ select: () => ({ eq: async () => ({ data: state.insforgeRows }) }) }) } }),
}));
vi.mock("@/lib/sign-in/session", () => ({ sessionToken: async () => "person-token", signedOutPath: async (next: string) => `/beta/login?next=${encodeURIComponent(next)}` }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/components/brand", () => ({ Brand: () => null }));
vi.mock("./actions", () => ({ checkRequest: async () => state.check }));
vi.mock("./consent-form", () => ({
  ConsentForm: (props: { clientName: string; workspaces: Array<{ id: string; name: string }> }) => <p>{`Allow ${props.clientName} into ${props.workspaces.map((w) => w.name).join(", ")}`}</p>,
}));

import AuthorizePage from "./page";

// The API's answers: the person's workspaces, and what creating the first one does.
let mine: Array<{ id: string; name: string; slug: string; role: string }> = [];
let provision: "creates" | "fails" = "creates";
const asked: string[] = [];
const FIRST = { id: "w-new", name: "Ada's workspace", slug: "ada-1a2b3c", role: "owner" };
const params = { response_type: "code", client_id: "https://claude.ai/oauth/mcp-oauth-client-metadata", redirect_uri: "https://claude.ai/api/mcp/auth_callback" };
const page = async () => render(await AuthorizePage({ searchParams: Promise.resolve(params) }));

beforeEach(() => {
  mine = [];
  provision = "creates";
  asked.length = 0;
  state.check = { ok: true, client_name: "Claude", client_uri: null, redirect_host: "claude.ai", read_only: false };
  state.insforgeRows = [];
  vi.stubEnv("API_BASE_URL", "https://api.postsocial.test/api");
  vi.stubEnv("PAGE_READS", "api");
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { action } = JSON.parse(String(init.body)) as { action: string };
    asked.push(action);
    if (action === "my_workspaces") return new Response(JSON.stringify({ workspaces: mine }), { status: 200 });
    if (action === "provision_workspace" && provision === "creates") {
      mine = [FIRST];
      state.insforgeRows = [{ role: "owner", workspace_id: FIRST.id, workspaces: { name: FIRST.name } }];
      return new Response(JSON.stringify({ workspace_id: FIRST.id }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: { message: "Setting up your workspace failed. Try again." } }), { status: 500 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the screen an AI app sends people to", () => {
  it("creates the workspace of someone who has never opened Post Social, and asks them to allow the app", async () => {
    await page();
    expect(screen.getByRole("heading", { name: "Connect Claude to Post Social?" })).toBeInTheDocument();
    expect(screen.getByText("Allow Claude into Ada's workspace")).toBeInTheDocument();
    expect(asked).toEqual(["my_workspaces", "provision_workspace", "my_workspaces"]);
  });

  it("does the same while the pages still read workspaces from InsForge", async () => {
    vi.stubEnv("PAGE_READS", "");
    await page();
    expect(screen.getByText("Allow Claude into Ada's workspace")).toBeInTheDocument();
    expect(asked).toEqual(["provision_workspace"]);
  });

  it("creates nothing for someone who already has a workspace", async () => {
    mine = [{ id: "w1", name: "Studio", slug: "studio", role: "owner" }];
    await page();
    expect(screen.getByText("Allow Claude into Studio")).toBeInTheDocument();
    expect(asked).toEqual(["my_workspaces"]);
  });

  it("says the workspace couldn't be set up, and how to try again, when creating it fails", async () => {
    provision = "fails";
    const { container } = await page();
    expect(screen.getByRole("heading", { name: "Your workspace isn't ready yet" })).toBeInTheDocument();
    expect(screen.getByRole("alert").textContent).toMatch(/Reload this page to try again.*contact support/);
    expect(container.textContent).not.toMatch(/Allow Claude|not a member of any workspace/);
  });

  it("creates no workspace for a sign-in link that can't be used", async () => {
    state.check = { ok: false, error: "This app isn't registered with Post Social." };
    await page();
    expect(screen.getByRole("heading", { name: "This sign-in link can't be used" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("This app isn't registered with Post Social.");
    expect(asked).toEqual([]);
  });

  it("sends a finished request straight back to the app, without touching workspaces", async () => {
    state.check = { ok: true, redirect: "https://claude.ai/api/mcp/auth_callback?code=abc" };
    await expect(page()).rejects.toThrow("REDIRECT https://claude.ai/api/mcp/auth_callback?code=abc");
    expect(asked).toEqual([]);
  });
});
