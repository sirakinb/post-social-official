// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: { id: "u1", email: "ada@example.com", profile: { name: "Ada" } } as { id: string; email: string; profile?: { name?: string } } | null }));
vi.mock("@/lib/sign-in/current-user", () => ({
  currentUser: async () => state.user,
}));
const jar = vi.hoisted(() => ({ cookies: {} as Record<string, string> }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (name in jar.cookies ? { value: jar.cookies[name] } : undefined) }) }));
vi.mock("@/lib/sign-in/session", () => ({ sessionToken: async () => "person-token", signedOutPath: async (next: string) => `/beta/login?next=${encodeURIComponent(next)}` }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T>(fn: T) => fn }));

import { loadGetStarted } from "./get-started";
import { loadFrame, loadViewer } from "./workspace";

const calls: Array<{ url: string; auth: string; body: Record<string, unknown> }> = [];
let answers: Record<string, unknown> = {};

beforeEach(() => {
  calls.length = 0;
  jar.cookies = {};
  state.user = { id: "u1", email: "ada@example.com", profile: { name: "Ada" } };
  vi.stubEnv("API_BASE_URL", "https://api.postsocial.test/api");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, auth: (init.headers as Record<string, string>).Authorization, body });
    const answer = answers[body.action as string];
    return answer === undefined ? new Response(JSON.stringify({ error: { message: "Unknown action." } }), { status: 400 }) : new Response(JSON.stringify(answer), { status: 200 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("every page's start: the person and their workspace", () => {
  it("asks our API for the workspaces, and picks the one in the address", async () => {
    answers = { my_workspaces: { workspaces: [{ id: "w1", name: "Pentridge", slug: "pentridge", role: "owner" }, { id: "w2", name: "Second", slug: "second", role: "reviewer" }] } };
    const { viewer, workspace, workspaces } = await loadViewer("/beta/calendar", "second");
    expect(viewer).toMatchObject({ id: "u1", name: "Ada" });
    expect(workspace).toEqual({ id: "w2", name: "Second", slug: "second", role: "reviewer" });
    expect(workspaces).toHaveLength(2);
    expect(calls[0]).toEqual({ url: "https://api.postsocial.test/api/keys", auth: "Bearer person-token", body: { action: "my_workspaces" } });
  });

  it("creates a first workspace for someone who has none, then reads again", async () => {
    answers = { my_workspaces: { workspaces: [] }, provision_workspace: { workspace_id: "w-new" } };
    await loadViewer("/beta");
    expect(calls.map((call) => call.body.action)).toEqual(["my_workspaces", "provision_workspace", "my_workspaces"]);
  });

  it("leaves someone without a workspace, rather than failing the page, when creating one doesn't work", async () => {
    answers = { my_workspaces: { workspaces: [] } };
    const { workspace, workspaces } = await loadViewer("/beta");
    expect(workspace).toBeNull();
    expect(workspaces).toEqual([]);
    expect(calls.map((call) => call.body.action)).toEqual(["my_workspaces", "provision_workspace"]);
  });

  it("sends the affiliate referral this browser holds with the new workspace, and nothing without one", async () => {
    answers = { my_workspaces: { workspaces: [] }, provision_workspace: { workspace_id: "w-new" } };
    jar.cookies = { "rewardful.referral": JSON.stringify({ id: "98288128-0d5f-45a9-88b3-ef95b229f798", link_token: "ada" }) };
    await loadViewer("/beta");
    expect(calls[1].body).toEqual({ action: "provision_workspace", referral: "98288128-0d5f-45a9-88b3-ef95b229f798" });

    calls.length = 0;
    jar.cookies = {};
    await loadViewer("/beta");
    expect(calls[1].body).toEqual({ action: "provision_workspace" });
  });

  it("sends a signed-out visitor to sign in, to come back to the page", async () => {
    state.user = null;
    await expect(loadViewer("/beta/calendar")).rejects.toThrow("REDIRECT /beta/login?next=%2Fbeta%2Fcalendar");
  });
});

describe("the app frame through our API", () => {
  it("gives the getting-started steps from one read", async () => {
    answers = { app_frame: { plan: { name: "Free", max_posts_per_month: 30 }, posts_published: 4, steps: { account: true, ai: false, post: false } } };
    expect(await loadGetStarted("w1")).toEqual({ account: true, ai: false, post: false });
    expect(calls[0].body).toEqual({ action: "app_frame", workspace_id: "w1" });
    expect((await loadFrame("w1"))?.posts_published).toBe(4);
  });

  it("shows no steps done, rather than failing the page, when the read doesn't come back", async () => {
    answers = {};
    expect(await loadGetStarted("w1")).toEqual({ account: false, ai: false, post: false });
  });
});
