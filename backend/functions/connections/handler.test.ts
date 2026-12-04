import { afterEach, describe, expect, it, vi } from "vitest";
import { createConnectionsHandler, type ConnectionsHandlerDeps } from "./handler";

describe("connections function router", () => {
  const handler = createConnectionsHandler({ webAppHome: "https://www.postsocial.xyz/beta/accounts" } as unknown as ConnectionsHandlerDeps);

  it("refuses very long paths before any routing, quickly", async () => {
    const started = performance.now();
    const response = await handler(new Request(`https://fn/${"/".repeat(100_000)}a`));
    expect(response.status).toBe(404);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("still routes normal paths with a trailing slash", async () => {
    expect((await handler(new Request("https://fn/nothing-here/"))).status).toBe(404);
  });
});

describe("refused attempts to connect an account", () => {
  afterEach(() => vi.restoreAllMocks());

  const WORKSPACE = "11111111-1111-4111-8111-111111111111";
  const deps = {
    webAppHome: "https://www.postsocial.xyz/beta/accounts",
    allowedReturnOrigins: ["https://www.postsocial.xyz"],
    userForToken: async (token: string | null) => (token === "good" ? { id: "22222222-2222-4222-8222-222222222222", name: "Vida", email: "vida@example.com" } : null),
    // The person owns the workspace, on a plan with room for more accounts.
    sql: async (query: string) => (/max_connected_accounts/.test(query) ? [{ plan_name: "Free", max: 2, connected: 0, on_platform: 0 }] : [{ role: "owner", actor_id: "33333333-3333-4333-8333-333333333333" }]),
    setting: (name: string) => {
      if (name === "CONNECTIONS_BASE_URL") return "https://fn.example.app/connections";
      throw new Error(`missing ${name}`);
    },
    http: (async () => { throw new Error("no network in this test"); }) as typeof fetch,
  } as unknown as ConnectionsHandlerDeps;
  const handler = createConnectionsHandler(deps);
  const start = (body: Record<string, unknown>) =>
    handler(new Request("https://fn/start", { method: "POST", headers: { Authorization: "Bearer good", "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const logged = (spy: ReturnType<typeof vi.spyOn>) => spy.mock.calls.map(([line]) => JSON.parse(String(line)));

  it("logs the platform and a reason code, never what the person typed", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const response = await start({ workspace_id: WORKSPACE, platform: "bluesky", handle: "vida_posts@example.com", return_to: "https://www.postsocial.xyz/beta/accounts" });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("That's an email address");
    const lines = logged(spy);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ message: "connect refused", platform: "bluesky", status: 400, reason: "email_as_handle" });
    expect(Object.keys(lines[0]).sort()).toEqual(["message", "platform", "reason", "status", "time"]);
    expect(JSON.stringify(lines)).not.toMatch(/vida|example\.com/i);
  });

  it("names the other reasons a start is refused", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    expect((await start({ workspace_id: WORKSPACE, platform: "bluesky", handle: "not a handle" })).status).toBe(400);
    expect((await start({ workspace_id: WORKSPACE, platform: "myspace" })).status).toBe(400);
    expect((await start({ workspace_id: WORKSPACE, platform: "instagram", return_to: "https://elsewhere.example/beta/accounts" })).status).toBe(400);
    expect((await start({ workspace_id: "nope", platform: "instagram" })).status).toBe(400);
    expect(logged(spy).map((line) => [line.platform, line.reason])).toEqual([
      ["bluesky", "invalid_handle"],
      [null, "unknown_platform"],
      ["instagram", "return_address"],
      ["instagram", "invalid_id"],
    ]);
  });

  it("logs nothing for someone who is not signed in", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const response = await handler(new Request("https://fn/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));
    expect(response.status).toBe(401);
    expect(spy).not.toHaveBeenCalled();
  });
});
