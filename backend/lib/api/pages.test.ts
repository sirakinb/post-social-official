// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { AgentCaller, Caller, Sql } from "../access";
import { accountsPage, activityPage, apiPage, appFrame, calendarPage, composerPage, draftsPage, inboxAccountsList, isPageRead, mediaByIds, mediaPage, myWorkspaces, pageActions } from "./pages";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const person: Caller = { userId: "22222222-2222-4222-8222-222222222222", displayName: "Ada", entryPoint: "ui" };
const key: AgentCaller = { kind: "key", credentialId: "k", workspaceId: WORKSPACE, actorId: "a", mode: "live", displayName: "Key", entryPoint: "api" };

// Answers the membership check, then the page's own statement.
function database(answer: Record<string, unknown>[], member = true) {
  const calls: Array<{ query: string; params: unknown[] }> = [];
  const sql = vi.fn(async (query: string, params: unknown[]) => {
    calls.push({ query, params });
    if (query.includes("WITH member AS")) return member ? [{ role: "owner", actor_id: "actor" }] : [];
    return answer;
  }) as unknown as Sql;
  return { sql, calls };
}

describe("what the web app's pages read", () => {
  it("lists the person's own workspaces, asked for by their id and nothing they sent", async () => {
    const { sql, calls } = database([{ id: WORKSPACE, name: "Pentridge", slug: "pentridge", role: "owner" }]);
    expect(await myWorkspaces(sql, person)).toEqual({ workspaces: [{ id: WORKSPACE, name: "Pentridge", slug: "pentridge", role: "owner" }] });
    expect(calls).toHaveLength(1);
    expect(calls[0].params).toEqual([person.userId]);
    expect(calls[0].query).toMatch(/WHERE m\.user_id = \$1/);
  });

  it("gives the app frame: plan, this month's posts and the getting-started steps", async () => {
    const { sql, calls } = database([{ plan: { name: "Free", max_posts_per_month: 30 }, posts_published: "7", account: true, app: false, key: true, post: false, waiting: 2 }]);
    expect(await appFrame(sql, person, { workspace_id: WORKSPACE })).toEqual({ plan: { name: "Free", max_posts_per_month: 30 }, posts_published: 7, steps: { account: true, ai: true, post: false }, waiting: 2, ask_source: false });
    // Posts waiting for the person's approval are counted for the sidebar.
    expect(calls[1].query).toContain("status = 'awaiting_approval'");
    // One statement after the membership check, scoped to the workspace throughout.
    expect(calls).toHaveLength(2);
    expect(calls[1].params[0]).toBe(WORKSPACE);
    expect(calls[1].query.match(/workspace_id = \$1/g)!.length).toBeGreaterThanOrEqual(6);
  });

  it("copes with a workspace that has no plan and nothing yet", async () => {
    const { sql } = database([{ plan: null, posts_published: 0, account: false, app: false, key: false, post: false }]);
    expect(await appFrame(sql, person, { workspace_id: WORKSPACE })).toEqual({ plan: null, posts_published: 0, steps: { account: false, ai: false, post: false }, waiting: 0, ask_source: false });
  });

  it("answers 'not found' for a workspace the person isn't in, and reads nothing from it", async () => {
    const { sql, calls } = database([{ plan: { name: "Paid" } }], false);
    await expect(appFrame(sql, person, { workspace_id: WORKSPACE })).rejects.toMatchObject({ status: 404 });
    expect(calls).toHaveLength(1);
  });

  it("refuses an id that isn't one before touching the database", async () => {
    const { sql, calls } = database([]);
    for (const bad of [undefined, "", "1 OR 1=1", `${WORKSPACE}'; DROP TABLE posts; --`]) await expect(appFrame(sql, person, { workspace_id: bad })).rejects.toMatchObject({ status: 400 });
    expect(calls).toHaveLength(0);
  });

  it("is for people in the web app, not keys or signed-in apps", async () => {
    const { sql, calls } = database([]);
    await expect(myWorkspaces(sql, key)).rejects.toMatchObject({ status: 403 });
    await expect(appFrame(sql, key, { workspace_id: WORKSPACE })).rejects.toMatchObject({ status: 403 });
    expect(calls).toHaveLength(0);
  });

  it("reads each page in one statement after the membership check, scoped to the workspace", async () => {
    for (const [read, answer] of [
      [accountsPage, { accounts: [{ id: "a" }], last_posted: [], profiles: [] }],
      [composerPage, { accounts: [], media: [{ id: "m" }], profiles: [], post: null, pending_media: null }],
    ] as const) {
      const { sql, calls } = database([answer]);
      expect(await read(sql, person, { workspace_id: WORKSPACE })).toEqual(answer);
      expect(calls).toHaveLength(2);
      expect(calls[1].params[0]).toBe(WORKSPACE);
      // Every table read is narrowed to the workspace.
      expect(calls[1].query.match(/FROM public\.\w+/g)!.length).toBeLessThanOrEqual(calls[1].query.match(/workspace_id = \$1|post_id = o\.id/g)!.length);
    }
    const inbox = database([{ id: "a", platform: "instagram" }]);
    expect(await inboxAccountsList(inbox.sql, person, { workspace_id: WORKSPACE })).toEqual({ accounts: [{ id: "a", platform: "instagram" }] });
  });

  it("says in the app frame whether to ask this person how they heard about Post Social", async () => {
    const asked = database([{ plan: null, posts_published: 0, ask_source: true }]);
    expect((await appFrame(asked.sql, person, { workspace_id: WORKSPACE, user_id: "someone-else" } as { workspace_id: string })).ask_source).toBe(true);
    // Decided for the signed-in person, not for anything the page sent.
    expect(asked.calls[1].params[2]).toBe(person.userId);
    expect(JSON.stringify(asked.calls[1].params)).not.toContain("someone-else");
    expect(asked.calls[1].query).toContain("w.created_by = $3::uuid AND w.created_at > now() - interval '30 days'");
    expect(asked.calls[1].query).toContain("NOT EXISTS (SELECT 1 FROM public.signup_sources s WHERE s.user_id = $3::uuid)");
  });

  it("refuses ids that aren't ids, and long lists, before reading anything", async () => {
    const { sql, calls } = database([]);
    await expect(composerPage(sql, person, { workspace_id: WORKSPACE, post_id: "x' OR '1'='1" })).rejects.toMatchObject({ status: 400 });
    await expect(composerPage(sql, person, { workspace_id: WORKSPACE, media_id: 12 })).rejects.toMatchObject({ status: 400 });
    await expect(mediaByIds(sql, person, { workspace_id: WORKSPACE, ids: "all" })).rejects.toMatchObject({ status: 400 });
    await expect(mediaByIds(sql, person, { workspace_id: WORKSPACE, ids: [WORKSPACE, "nope"] })).rejects.toMatchObject({ status: 400 });
    await expect(mediaByIds(sql, person, { workspace_id: WORKSPACE, ids: Array.from({ length: 61 }, () => WORKSPACE) })).rejects.toMatchObject({ status: 400 });
    // Only the membership checks ran.
    expect(calls.every((call) => call.query.includes("WITH member AS"))).toBe(true);
    expect(await mediaByIds(sql, person, { workspace_id: WORKSPACE, ids: [] })).toEqual({ media: [] });
  });

  it("answers 'not found' for every page read when the person isn't in the workspace, and refuses keys", async () => {
    for (const read of [accountsPage, composerPage, inboxAccountsList, mediaByIds]) {
      const { sql, calls } = database([{ accounts: ["secret"] }], false);
      await expect(read(sql, person, { workspace_id: WORKSPACE, ids: [] })).rejects.toMatchObject({ status: 404 });
      expect(calls).toHaveLength(1);
      await expect(read(sql, key, { workspace_id: WORKSPACE, ids: [] })).rejects.toMatchObject({ status: 403 });
    }
  });

  it("checks what the calendar and the activity log are asked for before reading", async () => {
    const { sql, calls } = database([]);
    const base = { workspace_id: WORKSPACE };
    for (const bad of [{ from: "soon", to: "2031-04-01T00:00:00Z" }, { from: "2031-03-01T00:00:00Z" }, { from: "2030-01-01T00:00:00Z", to: "2031-06-01T00:00:00Z" }]) {
      await expect(calendarPage(sql, person, { ...base, ...bad })).rejects.toMatchObject({ status: 400 });
    }
    for (const bad of [{ event_types: "all" }, { event_types: ["post.created'; --"] }, { prefixes: ["%"] }, { prefixes: Array.from({ length: 41 }, () => "post.") }, { source: "ui OR 1=1" }, { actor_id: "me" }, { before: "yesterday" }, { limit: 0 }, { limit: 500 }]) {
      await expect(activityPage(sql, person, { ...base, ...bad })).rejects.toMatchObject({ status: 400 });
    }
    await expect(draftsPage(sql, person, { ...base, limit: 5000 })).rejects.toMatchObject({ status: 400 });
    expect(calls.every((call) => call.query.includes("WITH member AS"))).toBe(true);
  });

  it("gives the calendar its dates, and every post waiting for the person's approval whatever its date", async () => {
    const { sql, calls } = database([{ id: "p1", status: "awaiting_approval" }]);
    const page = await calendarPage(sql, person, { workspace_id: WORKSPACE, from: "2031-03-01T00:00:00Z", to: "2031-04-01T00:00:00Z" });
    expect(page).toEqual({ posts: [{ id: "p1", status: "awaiting_approval" }], waiting: [{ id: "p1", status: "awaiting_approval" }] });
    const waiting = calls.at(-1)!;
    expect(waiting.query).toMatch(/o\.workspace_id = \$1 AND o\.status = 'awaiting_approval'/);
    // Only this workspace's, with no date window, and a bounded number of them.
    expect(waiting.params).toEqual([WORKSPACE]);
    expect(waiting.query).toMatch(/LIMIT 50/);
  });

  it("passes the log's filters as values, never as part of the statement", async () => {
    const { sql, calls } = database([]);
    await activityPage(sql, person, { workspace_id: WORKSPACE, event_types: ["destination.failed"], prefixes: ["post."], source: "mcp", actor_id: WORKSPACE, before: "2031-03-02T10:00:00Z", limit: 51 });
    const events = calls.find((call) => call.query.includes("public.audit_events"))!;
    expect(events.params).toEqual([WORKSPACE, ["destination.failed"], ["post."], "mcp", WORKSPACE, "2031-03-02T10:00:00.000Z", 51]);
    for (const value of ["destination.failed", "post.", "mcp", "2031"]) expect(events.query).not.toContain(value);
  });

  it("answers 'not found' for the later pages too when the person isn't in the workspace", async () => {
    for (const read of [calendarPage, draftsPage, mediaPage, activityPage, apiPage]) {
      const { sql, calls } = database([{ posts: ["secret"] }], false);
      await expect(read(sql, person, { workspace_id: WORKSPACE, from: "2031-03-01T00:00:00Z", to: "2031-04-01T00:00:00Z" })).rejects.toMatchObject({ status: 404 });
      expect(calls).toHaveLength(1);
      await expect(read(sql, key, { workspace_id: WORKSPACE })).rejects.toMatchObject({ status: 403 });
    }
  });

  it("says which connected apps can only read: Read only was chosen, or a reviewer approved them", async () => {
    const grant = (id: string, scopes: string[], role: string | null) => ({ id, label: `${id}, Studio`, user_id: person.userId, scopes, role });
    const { sql } = database([{ keys: [], grants: [grant("full", ["posts"], "owner"), grant("read", ["posts.read"], "owner"), grant("reviewer", ["posts"], "reviewer"), grant("old", [], "editor")] }]);
    const { grants } = await apiPage(sql, person, { workspace_id: WORKSPACE });
    expect(grants.map((g) => [g.id, g.read_only])).toEqual([["full", false], ["read", true], ["reviewer", true], ["old", false]]);
    expect(grants[0]).toEqual({ id: "full", label: "full, Studio", user_id: person.userId, read_only: false });
  });

  it("names its actions, so the route can give reads their own allowance", () => {
    expect(Object.keys(pageActions).sort()).toEqual(["accounts_page", "activity_page", "api_page", "app_frame", "calendar_page", "composer_page", "drafts_page", "inbox_accounts", "media_by_ids", "media_page", "my_workspaces"]);
    expect(isPageRead("app_frame")).toBe(true);
    expect(isPageRead("create_key")).toBe(false);
    expect(isPageRead("toString")).toBe(false);
  });
});
