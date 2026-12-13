// Tools that give AI agents what people can do in the app (PEN-39): whole-account stats,
// disconnecting an account, billing and the X limit, and an automation's posts.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentCaller, Sql } from "../access";

const mocks = vi.hoisted(() => ({
  analyticsDashboard: vi.fn(),
  disconnectAccount: vi.fn(),
  billingStatus: vi.fn(),
  setXCap: vi.fn(),
  setAutomationCap: vi.fn(),
  automationPosts: vi.fn(),
}));
vi.mock("../analytics-dashboard", async (actual) => ({ ...(await actual<object>()), analyticsDashboard: mocks.analyticsDashboard }));
vi.mock("../connections/service", async (actual) => ({ ...(await actual<object>()), disconnectAccount: mocks.disconnectAccount }));
vi.mock("../billing", async (actual) => ({ ...(await actual<object>()), billingStatus: mocks.billingStatus, setXCap: mocks.setXCap, setAutomationCap: mocks.setAutomationCap }));
vi.mock("../inbox/automations", async (actual) => ({ ...(await actual<object>()), automationPosts: mocks.automationPosts }));
vi.mock("../access", async (actual) => ({ ...(await actual<object>()), membership: vi.fn(async () => ({ role: "owner", actor_id: "a" })) }));

const { availableOperations, operations, runOperation } = await import("./operations");
const { matchRoute } = await import("./rest");

const WORKSPACE = "00000000-0000-4000-8000-000000000002";
const ACCOUNT = "00000000-0000-4000-8000-0000000000aa";
const caller: AgentCaller = {
  kind: "key",
  credentialId: "00000000-0000-4000-8000-000000000001",
  workspaceId: WORKSPACE,
  actorId: "00000000-0000-4000-8000-000000000003",
  mode: "live",
  displayName: "Claude",
  entryPoint: "mcp",
};
type Deps = Parameters<typeof runOperation>[1];
const deps = (sql: Sql, extra: Partial<Deps> = {}): Deps => ({ sql, r2: {} as never, newId: () => "id", webAppUrl: "https://www.postsocial.xyz", analyticsPlatforms: ["instagram"], inbox: { all: true, workspaces: [] }, ...extra });
const op = (name: string) => operations.find((o) => o.name === name)!;
const noSql = (async () => []) as unknown as Sql;

beforeEach(() => {
  for (const fn of Object.values(mocks)) fn.mockReset();
});

describe("agent tools for integrations", () => {
  it("offers them where automations are switched on, each with its own route, and never a way to paste a beehiiv key", () => {
    const names = availableOperations(deps(noSql)).map((o) => o.name);
    const tools = ["list_integrations", "update_integration", "delete_integration", "list_integration_deliveries", "list_beehiiv_automations", "list_mailchimp_audiences", "set_mailchimp_audience"];
    for (const name of tools) expect(names, name).toContain(name);
    const off = availableOperations({ analyticsPlatforms: [] }).map((o) => o.name);
    for (const name of tools) expect(off, name).not.toContain(name);
    const route = (method: string, path: string) => {
      const hit = matchRoute(method, path);
      return hit && "operation" in hit ? hit.operation.name : null;
    };
    expect(route("GET", "/v1/integrations")).toBe("list_integrations");
    expect(route("PATCH", `/v1/integrations/${ACCOUNT}`)).toBe("update_integration");
    expect(route("DELETE", `/v1/integrations/${ACCOUNT}`)).toBe("delete_integration");
    expect(route("GET", `/v1/integrations/${ACCOUNT}/deliveries`)).toBe("list_integration_deliveries");
    expect(route("GET", `/v1/integrations/${ACCOUNT}/beehiiv-automations`)).toBe("list_beehiiv_automations");
    expect(route("GET", `/v1/integrations/${ACCOUNT}/mailchimp-audiences`)).toBe("list_mailchimp_audiences");
    expect(route("POST", `/v1/integrations/${ACCOUNT}/mailchimp-audience`)).toBe("set_mailchimp_audience");
    // Mailchimp is connected by signing in at Mailchimp on the web page: no tool starts or finishes that.
    expect(operations.some((o) => /mailchimp_(start|finish)|connect_mailchimp/.test(o.name))).toBe(false);
    // Connecting beehiiv needs the person's key: it stays on the Integrations page.
    expect(operations.some((o) => JSON.stringify(o.input).includes("api_key"))).toBe(false);
    // Tools that send people's addresses somewhere, or stop doing so, are marked for a confirmation.
    // Adding a webhook was taken off the page as too technical: no tool adds or tests one either.
    expect(operations.some((o) => /webhook/.test(o.name))).toBe(false);
    expect(op("delete_integration").destructive).toBe(true);
    expect(op("list_integrations").readOnly).toBe(true);
    // An automation can be told where its collected emails go.
    expect(Object.keys(op("create_automation").input.properties)).toContain("lead_destinations");
    expect(Object.keys(op("update_automation").input.properties)).toContain("lead_destinations");
  });
});

describe("agent tools for app features", () => {
  it("offers each new tool where its feature is switched on, with its own route", () => {
    const names = availableOperations(deps(noSql)).map((o) => o.name);
    for (const name of ["get_analytics_overview", "disconnect_account", "get_billing", "set_x_monthly_limit", "list_automation_posts"]) expect(names, name).toContain(name);
    const off = availableOperations({ analyticsPlatforms: [] }).map((o) => o.name);
    expect(off).not.toContain("get_analytics_overview");
    expect(off).not.toContain("list_automation_posts");
    expect(off).toContain("disconnect_account");
    const route = (method: string, path: string) => {
      const hit = matchRoute(method, path);
      return hit && "operation" in hit ? hit.operation.name : null;
    };
    expect(route("GET", "/v1/analytics/overview")).toBe("get_analytics_overview");
    expect(route("DELETE", `/v1/accounts/${ACCOUNT}`)).toBe("disconnect_account");
    expect(route("POST", "/v1/accounts/connect-link")).toBe("request_connect_link");
    expect(route("POST", "/v1/media/upload-link")).toBe("request_upload_link");
    expect(route("POST", "/v1/media/uploads")).toBe("start_media_upload");
    expect(route("POST", `/v1/media/${ACCOUNT}/renew`)).toBe("renew_media_upload");
    expect(route("GET", `/v1/accounts/${ACCOUNT}/automation-posts`)).toBe("list_automation_posts");
    expect(op("disconnect_account").destructive).toBe(true);
  });

  it("gives the overview without the long post list, for this workspace only", async () => {
    mocks.analyticsDashboard.mockResolvedValue({ period: "last_7_days", summary: { posts: 2 }, accounts: [{ id: ACCOUNT, insights: { views: 10 }, audience: null, outside_posts: 1 }], posts: [{}, {}] });
    const result = (await runOperation(op("get_analytics_overview"), deps(noSql), caller, { period: "last_7_days" })) as Record<string, unknown>;
    expect(result).not.toHaveProperty("posts");
    expect(result).toMatchObject({ summary: { posts: 2 }, accounts: [{ insights: { views: 10 }, outside_posts: 1 }] });
    expect(mocks.analyticsDashboard).toHaveBeenCalledWith(noSql, caller, ["instagram"], { period: "last_7_days", workspace_id: WORKSPACE });
  });

  it("disconnects only an account in the caller's workspace, and keeps billing in step", async () => {
    const empty = vi.fn(async () => []) as unknown as Sql;
    await expect(runOperation(op("disconnect_account"), deps(empty, { setting: () => "" }), caller, { account_id: ACCOUNT })).rejects.toMatchObject({ status: 404 });
    expect(empty).toHaveBeenCalledWith(expect.stringContaining("workspace_id = $2"), [ACCOUNT, WORKSPACE]);
    expect(mocks.disconnectAccount).not.toHaveBeenCalled();

    await expect(runOperation(op("disconnect_account"), deps(noSql), caller, { account_id: ACCOUNT })).rejects.toMatchObject({ status: 503 });
    await expect(runOperation(op("disconnect_account"), deps(noSql, { setting: () => "" }), { ...caller, mode: "test" }, { account_id: ACCOUNT })).rejects.toMatchObject({ status: 403 });

    const found = vi.fn(async () => [{ id: ACCOUNT }]) as unknown as Sql;
    mocks.disconnectAccount.mockResolvedValue({ account_id: ACCOUNT, status: "disconnected" });
    const setting = () => "";
    await expect(runOperation(op("disconnect_account"), deps(found, { setting }), caller, { account_id: ACCOUNT })).resolves.toMatchObject({ status: "disconnected" });
    const [connectionDeps, passedCaller, input] = mocks.disconnectAccount.mock.calls[0];
    expect(connectionDeps).toMatchObject({ sql: found, setting });
    expect(typeof connectionDeps.afterAccountsChanged).toBe("function");
    expect(passedCaller).toBe(caller);
    expect(input).toEqual({ account_id: ACCOUNT });
  });

  it("reads billing and sets the X limit for the caller's workspace", async () => {
    mocks.billingStatus.mockResolvedValue({ plan: { id: "free" }, x: { monthly_cap: 0 } });
    await expect(runOperation(op("get_billing"), deps(noSql), caller, {})).resolves.toMatchObject({ plan: { id: "free" } });
    expect(mocks.billingStatus.mock.calls[0][2]).toEqual({ workspace_id: WORKSPACE });

    mocks.setXCap.mockResolvedValue({ monthly_cap: 12.5 });
    await expect(runOperation(op("set_x_monthly_limit"), deps(noSql), caller, { monthly_limit: 12.5 })).resolves.toEqual({ monthly_limit: 12.5 });
    expect(mocks.setXCap.mock.calls[0][2]).toEqual({ workspace_id: WORKSPACE, monthly_cap: 12.5 });
    await expect(runOperation(op("set_x_monthly_limit"), deps(noSql), caller, {})).rejects.toMatchObject({ status: 400 });
    await expect(runOperation(op("set_x_monthly_limit"), deps(noSql), { ...caller, mode: "test" }, { monthly_limit: 5 })).rejects.toMatchObject({ status: 403 });
  });

  it("reads automated DM usage and sets its monthly limit for the caller's workspace (PEN-49)", async () => {
    expect(availableOperations(deps(noSql)).map((o) => o.name)).toContain("set_automation_monthly_limit");
    const hit = matchRoute("POST", "/v1/billing/automation-limit");
    expect(hit && "operation" in hit ? hit.operation.name : null).toBe("set_automation_monthly_limit");
    expect(op("set_automation_monthly_limit")).toMatchObject({ destructive: true, strict: true });

    // get_billing passes this environment's start-date setting on, so the answer says whether charging is on.
    mocks.billingStatus.mockResolvedValue({ automations: { people: 12, charging: true } });
    await expect(runOperation(op("get_billing"), deps(noSql, { setting: (name) => (name === "AUTOMATION_CHARGES_FROM" ? "2027-01-05" : "") }), caller, {})).resolves.toMatchObject({ automations: { people: 12 } });
    expect(mocks.billingStatus.mock.calls[0][0]).toMatchObject({ automationChargesFrom: "2027-01-05" });

    mocks.setAutomationCap.mockResolvedValue({ monthly_cap: 20, people_limit: 1400 });
    await expect(runOperation(op("set_automation_monthly_limit"), deps(noSql), caller, { monthly_limit: 20 })).resolves.toEqual({ monthly_limit: 20, people_limit: 1400 });
    expect(mocks.setAutomationCap.mock.calls[0][2]).toEqual({ workspace_id: WORKSPACE, monthly_cap: 20 });
    await expect(runOperation(op("set_automation_monthly_limit"), deps(noSql), caller, {})).rejects.toMatchObject({ status: 400 });
    await expect(runOperation(op("set_automation_monthly_limit"), deps(noSql), { ...caller, mode: "test" }, { monthly_limit: 5 })).rejects.toMatchObject({ status: 403 });
    // The tool notes carry the prices and the day they started.
    expect(op("set_automation_monthly_limit").description).toContain("charged from December 4, 2026");
    expect(op("get_billing").description).toContain("the first 100 people a month are free, then 2 cents a person up to 1,000 and half a cent after that");
  });

  it("tells the agent when automations are paused for new people", async () => {
    const sql = (async (query: string) => (query.includes("AS cap_cents") ? [{ plan: "free", status: null, cap_cents: 1000, used: 100 }] : [])) as unknown as Sql;
    const on = deps(sql, { setting: (name) => (name === "AUTOMATION_CHARGES_FROM" ? "2026-01-01" : "") });
    await expect(runOperation(op("list_automations"), on, caller, {})).resolves.toMatchObject({ enabled: true, automations: [], paused: { reason: "needs_card" } });
    // An environment set to start later never pauses anyone.
    await expect(runOperation(op("list_automations"), deps(sql, { setting: (name) => (name === "AUTOMATION_CHARGES_FROM" ? "2999-01-01" : "") }), caller, {})).resolves.toMatchObject({ paused: null });
  });

  it("lists an account's posts for an automation in the caller's workspace", async () => {
    mocks.automationPosts.mockResolvedValue({ posts: [{ platform_post_id: "1", outside: true }] });
    await expect(runOperation(op("list_automation_posts"), deps(noSql), caller, { account_id: ACCOUNT })).resolves.toEqual({ posts: [{ platform_post_id: "1", outside: true }] });
    expect(mocks.automationPosts.mock.calls[0][2]).toEqual({ account_id: ACCOUNT, workspace_id: WORKSPACE });
  });

  it("includes posts made outside Post Social in the stats list unless asked not to", async () => {
    const sql = vi.fn(async () => []) as unknown as Sql;
    await runOperation(op("list_analytics"), deps(sql), caller, {});
    const listCall = (sql as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([text]) => String(text).includes("account_posts"));
    expect(listCall?.[1]?.[4]).toBe(true);
    // Those posts carry their watch time too, not only the ones sent through Post Social.
    expect(String(listCall?.[0])).toContain("'watch_minutes', o.watch_minutes, 'avg_view_seconds', o.avg_view_seconds, 'avg_view_percent', o.avg_view_percent");
    (sql as unknown as ReturnType<typeof vi.fn>).mockClear();
    await runOperation(op("list_analytics"), deps(sql), caller, { include_outside: false });
    const withoutCall = (sql as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([text]) => String(text).includes("account_posts"));
    expect(withoutCall?.[1]?.[4]).toBe(false);
  });
});

