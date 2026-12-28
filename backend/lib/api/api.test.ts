import { describe, expect, it, vi } from "vitest";
import type { AgentCaller, Sql } from "../access";
import { createApiHandler, type ApiHandlerDeps } from "../../functions/api/handler";
import { callerForKey, newKey } from "./keys";
import { handleMcp, PROTOCOL_VERSIONS } from "./mcp";
import { openApiDocument } from "./openapi";
import { accessLevel, availableOperations, operations, READ_ONLY_REFUSAL, TEST_KEY_INBOX_REFUSAL, type ApiDeps } from "./operations";
import { membership } from "../access";
import { handleRest, matchRoute, queryInput } from "./rest";
import { postActions } from "../publishing/service";

const caller = (mode: "live" | "test" = "live"): AgentCaller => ({
  kind: "key",
  credentialId: "00000000-0000-4000-8000-000000000001",
  workspaceId: "00000000-0000-4000-8000-000000000002",
  actorId: "00000000-0000-4000-8000-000000000003",
  mode,
  displayName: "Claude Code",
  entryPoint: "mcp",
});

const noSql: Sql = async () => {
  throw new Error("no database in unit tests");
};
const deps = (sql: Sql = noSql, analyticsPlatforms: ApiDeps["analyticsPlatforms"] = []): ApiDeps => ({ sql, r2: {} as never, newId: () => "id", webAppUrl: "https://www.postsocial.xyz", analyticsPlatforms });

describe("operations list", () => {
  it("has unique tool names and unique method + path pairs", () => {
    const names = operations.map((o) => o.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[a-z][a-z_]{2,63}$/);
    const routes = operations.map((o) => `${o.method} ${o.path}`);
    expect(new Set(routes).size).toBe(routes.length);
  });

  // The tool list is what an AI reads to choose and fill in a tool, and what directories rate.
  it("describes every tool and every argument, nested ones included", () => {
    const undescribed: string[] = [];
    const walk = (schema: Record<string, unknown> | undefined, path: string) => {
      const properties = (schema?.properties ?? {}) as Record<string, Record<string, unknown>>;
      for (const [name, property] of Object.entries(properties)) {
        if (typeof property.description !== "string" || property.description.trim().length < 10) undescribed.push(`${path}.${name}`);
        walk(property, `${path}.${name}`);
        walk(property.items as Record<string, unknown> | undefined, `${path}.${name}[]`);
      }
    };
    for (const op of operations) {
      expect(op.description.length, op.name).toBeGreaterThanOrEqual(40);
      expect(op.title, op.name).toBeTruthy();
      walk(op.input, op.name);
    }
    expect(undescribed).toEqual([]);
  });

  it("marks every operation that deletes or cancels as destructive, and reads as read-only", () => {
    for (const op of operations) {
      if (/^(delete|cancel)_/.test(op.name)) expect(op.destructive, op.name).toBe(true);
      if (op.method === "GET") expect(op.readOnly, op.name).toBe(true);
    }
  });

  // OpenAI's plugin guidelines (6.3) and Anthropic's directory both check these labels.
  // Destructive: deletes, overwrites, cancels, revokes access or sends something that can't
  // be taken back. Only purely additive writes may leave it off, so a new write tool has to
  // be added here on purpose.
  it("labels every write as destructive unless it only adds something", () => {
    const additive = new Set(["create_automation", "create_profile", "import_media", "start_media_upload", "renew_media_upload", "finish_media_upload", "refresh_analytics"]);
    for (const op of operations) {
      if (op.readOnly) {
        expect(op.destructive, op.name).toBeFalsy();
        continue;
      }
      expect(Boolean(op.destructive), op.name).toBe(!additive.has(op.name));
    }
  });

  it("labels sends as destructive and open-world, and keeps workspace-only tools closed", () => {
    const sends = ["create_post", "publish_post", "retry_post", "send_message", "reply_to_comment", "dm_commenter"];
    for (const name of sends) {
      const op = operations.find((o) => o.name === name)!;
      expect(op.destructive && op.openWorld, name).toBe(true);
    }
    const openWorld = operations.filter((o) => o.openWorld).map((o) => o.name).sort();
    expect(openWorld).toEqual(
      [...sends, "create_automation", "update_automation", "update_integration", "set_mailchimp_audience", "hide_comment", "delete_comment", "import_media", "reschedule_post"].sort(),
    );
    for (const op of operations) if (op.readOnly) expect(op.openWorld, op.name).toBeFalsy();
  });

  // Meta Muse sorts every tool into read, write or sensitive write, and asks the person every
  // time for a sensitive one (its guidelines, section 3). The list is pinned so a new tool that
  // sends, publishes, moderates or spends has to be added here on purpose.
  it("marks as sensitive every tool that sends, publishes, moderates, automates sending, removes access or raises a limit", () => {
    const sensitive = operations.filter((o) => o.sensitive).map((o) => o.name).sort();
    expect(sensitive).toEqual(
      [
        "create_post", "update_post", "publish_post", "reschedule_post", "retry_post",
        "send_message", "reply_to_comment", "dm_commenter", "hide_comment", "delete_comment",
        "create_automation", "update_automation",
        "update_integration", "set_mailchimp_audience",
        "disconnect_account", "set_x_monthly_limit", "set_automation_monthly_limit",
      ].sort(),
    );
    for (const op of operations) {
      // A read is never sensitive, and nothing that reaches other people is a plain write.
      if (op.readOnly) expect(op.sensitive, op.name).toBeFalsy();
      if (op.destructive && op.openWorld) expect(op.sensitive, op.name).toBe(true);
    }
  });

  // YouTube's API policies (III.I.15, III.I.2, III.E.3.d; Google's review of 2026-12-11): an AI
  // agent or the API may read a channel, and every change to it is made by a person in the web
  // app. The list is pinned so a tool that changes YouTube can't be added without meaning to.
  it("offers only tools that read a YouTube channel, never one that changes it", () => {
    const youtube = operations.filter((o) => o.youtube || /youtube/.test(o.name));
    expect(youtube.map((o) => o.name).sort()).toEqual(
      ["get_youtube_channel", "get_youtube_video", "list_youtube_captions", "list_youtube_channel_sections", "list_youtube_playlist_videos", "list_youtube_playlists", "list_youtube_videos"],
    );
    for (const op of youtube) {
      expect(op.readOnly, op.name).toBe(true);
      expect(op.method, op.name).toBe("GET");
      expect(op.description, op.name).toContain("a person changes the channel themselves");
    }
    // The comment and automation tools say YouTube is off limits, so an agent doesn't try.
    for (const name of ["reply_to_comment", "hide_comment", "delete_comment"]) expect(operations.find((o) => o.name === name)!.description, name).toContain("Not for YouTube comments");
    expect(operations.find((o) => o.name === "create_automation")!.description).toContain("Automations don't work on a YouTube channel");
    // Posting to YouTube is like posting anywhere else: no tool says it waits for approval.
    for (const name of ["create_post", "publish_post", "update_post", "reschedule_post"]) expect(operations.find((o) => o.name === name)!.description, name).not.toMatch(/YouTube/);
  });

  it("gives every tool one of the three levels", () => {
    const level = (name: string) => accessLevel(operations.find((o) => o.name === name)!);
    expect(level("list_posts")).toBe("read");
    expect(level("validate_post")).toBe("read");
    expect(level("delete_post")).toBe("write");
    expect(level("import_media")).toBe("write");
    expect(level("create_post")).toBe("sensitive write");
    expect(level("dm_commenter")).toBe("sensitive write");
    for (const op of operations) expect(["read", "write", "sensitive write"], op.name).toContain(accessLevel(op));
  });

  it("covers the Post Bridge core tools", () => {
    const names = new Set(operations.map((o) => o.name));
    for (const name of ["list_social_accounts", "request_connect_link", "create_post", "list_posts", "get_post", "update_post", "delete_post", "list_post_results", "list_media", "delete_media"]) {
      expect(names.has(name), name).toBe(true);
    }
  });
});

describe("REST routing", () => {
  it("matches paths with ids and reports allowed methods", () => {
    const hit = matchRoute("GET", "/v1/posts/abc");
    expect(hit && "operation" in hit && hit.operation.name).toBe("get_post");
    expect(hit && "operation" in hit && hit.params).toEqual({ post_id: "abc" });
    expect(matchRoute("PUT", "/v1/posts/abc")).toEqual({ allowed: ["GET", "PATCH", "DELETE"] });
    expect(matchRoute("GET", "/v1/nope")).toBeNull();
  });

  it("turns query text into the declared types", () => {
    const op = operations.find((o) => o.name === "list_media")!;
    expect(queryInput(op, new URLSearchParams("limit=10&include_hidden=true&media_type=video"))).toEqual({ limit: 10, include_hidden: true, media_type: "video" });
    expect(queryInput(op, new URLSearchParams("limit=ten"))).toEqual({ limit: "ten" });
  });

  it("describes every operation in the OpenAPI document", () => {
    const doc = openApiDocument("https://www.postsocial.xyz/api");
    const ids = Object.values(doc.paths).flatMap((methods) => Object.values(methods).map((m) => (m as { operationId: string }).operationId));
    expect(ids.sort()).toEqual(operations.map((o) => o.name).sort());
    expect(doc.paths["/v1/posts/{post_id}"]).toHaveProperty("patch.requestBody");
  });
});

describe("MCP", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests read loosely shaped JSON replies
  const call = (message: unknown, sql?: Sql, mode?: "live" | "test") => handleMcp(deps(sql), caller(mode), message) as Promise<Record<string, any>>;

  it("negotiates the protocol version", async () => {
    const known = await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    expect(known.result.protocolVersion).toBe("2025-06-18");
    const unknown = await call({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } });
    expect(unknown.result.protocolVersion).toBe(PROTOCOL_VERSIONS[0]);
    expect(unknown.result.capabilities).toEqual({ tools: { listChanged: false } });
  });

  it("remembers which app connected, and still connects when that can't be saved", async () => {
    const sql = vi.fn(async () => []) as unknown as Sql;
    await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "claude-code", version: "2.1.0" } } }, sql);
    expect(sql).toHaveBeenCalledWith(expect.stringContaining("SET client_name"), [caller().actorId, "Claude Code"]);
    const failing = vi.fn(async () => { throw new Error("no column"); }) as unknown as Sql;
    const reply = await call({ jsonrpc: "2.0", id: 2, method: "initialize", params: { clientInfo: { name: "codex-mcp-client" } } }, failing);
    expect(reply.result.serverInfo.name).toBe("post-social");
    const silent = vi.fn() as unknown as Sql;
    await call({ jsonrpc: "2.0", id: 3, method: "initialize", params: {} }, silent);
    expect(silent).not.toHaveBeenCalled();
  });

  it("answers notifications with nothing and rejects batches", async () => {
    expect(await call({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    expect((await call([{ jsonrpc: "2.0", id: 1, method: "ping" }])).error.code).toBe(-32600);
  });

  it("lists every operation as a tool with safety hints", async () => {
    const { result } = await call({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(result.tools).toHaveLength(availableOperations(deps()).length);
    const del = result.tools.find((t: { name: string }) => t.name === "delete_post");
    expect(del.annotations).toEqual({ title: "Delete a draft", readOnlyHint: false, destructiveHint: true, openWorldHint: false });
    // Every tool states all three hints as true or false, never leaving one out.
    for (const tool of result.tools) {
      for (const hint of ["readOnlyHint", "destructiveHint", "openWorldHint"]) expect(typeof tool.annotations[hint], `${tool.name} ${hint}`).toBe("boolean");
    }
    const publish = result.tools.find((t: { name: string }) => t.name === "publish_post");
    expect(publish.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true, openWorldHint: true });
    const list = result.tools.find((t: { name: string }) => t.name === "list_posts");
    expect(list.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    expect(del.inputSchema).toMatchObject({ type: "object", required: ["post_id"] });
  });

  it("offers stats tools only where stats are switched on", async () => {
    const off = await handleMcp(deps(), caller(), { jsonrpc: "2.0", id: 1, method: "tools/list" }) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(off.result.tools.map((t: { name: string }) => t.name)).not.toContain("list_analytics");
    const on = await handleMcp(deps(noSql, ["instagram"]), caller(), { jsonrpc: "2.0", id: 1, method: "tools/list" }) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(on.result.tools.map((t: { name: string }) => t.name)).toEqual(expect.arrayContaining(["list_analytics", "get_post_analytics", "refresh_analytics"]));
    const hidden = await handleMcp(deps(), caller(), { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_analytics" } }) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(hidden.error.code).toBe(-32602);
    expect(matchRoute("GET", "/v1/analytics", availableOperations(deps()))).toBeNull();
  });

  it("returns tool failures as readable results, not protocol errors", async () => {
    const result = await call({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "create_post", arguments: { destinations: [], publish: "now" } } }, undefined, "test");
    expect(result.result).toEqual({ content: [{ type: "text", text: expect.stringMatching(/^Test keys cannot publish/) }], isError: true });
    expect((await call({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "nope" } })).error.code).toBe(-32602);
  });

  it("returns structured results for successful tools", async () => {
    const sql = vi.fn(async () => [{ id: "w", name: "My workspace" }]) as unknown as Sql;
    const { result } = await call({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_workspace", arguments: {} } }, sql);
    expect(result.isError).toBe(false);
    expect(result.structuredContent).toEqual({ workspace: { id: "w", name: "My workspace" }, key: { name: "Claude Code", mode: "live" } });
  });

  it("hides unexpected errors behind a plain message", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = await call({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_workspace" } });
    expect(result).toEqual({ content: [{ type: "text", text: "Something went wrong on our side. Try again in a moment." }], isError: true });
    spy.mockRestore();
  });
});

describe("create_post: when it goes out", () => {
  const createPost = operations.find((o) => o.name === "create_post")!;
  const destinations = [{ account_id: "00000000-0000-4000-8000-000000000009", options: { media_type: "text" } }];
  const saved = { id: "00000000-0000-4000-8000-0000000000aa", status: "draft", scheduled_at: null, check: { ok: true, problems: [] as string[] } };

  const spies = () => {
    const create = vi.spyOn(postActions, "create").mockResolvedValue(saved as never);
    const submit = vi.spyOn(postActions, "submit").mockResolvedValue({ ...saved, status: "processing" } as never);
    return { create, submit, restore: () => { create.mockRestore(); submit.mockRestore(); } };
  };

  it("saves a draft, and sends nothing, when no time is given", async () => {
    for (const input of [{ destinations }, { destinations, scheduled_at: null }, { destinations, scheduled_at: "" }]) {
      const { submit, restore } = spies();
      const result = (await createPost.run(deps(), caller(), input)) as Record<string, unknown>;
      expect(submit).not.toHaveBeenCalled();
      expect(result).toMatchObject({ status: "draft", next_step: expect.stringMatching(/^Saved as a draft because no time was given\. Nothing was posted\./) });
      expect(result.next_step).toMatch(/publish: "now"/);
      restore();
    }
  });

  it("lets test keys save a draft when no time is given", async () => {
    const { submit, restore } = spies();
    expect(await createPost.run(deps(), caller("test"), { destinations })).toMatchObject({ status: "draft" });
    expect(submit).not.toHaveBeenCalled();
    restore();
  });

  it("sends right away only with publish: \"now\"", async () => {
    const { submit, restore } = spies();
    const get = vi.spyOn(postActions, "get").mockResolvedValue({ ...saved, status: "processing", destinations: [{ status: "processing" }] } as never);
    const result = await createPost.run({ ...deps(), pause: async () => {} }, caller(), { destinations, publish: "now" });
    expect(submit).toHaveBeenCalledWith(expect.anything(), expect.anything(), { post_id: saved.id });
    expect(result).toMatchObject({ status: "processing", next_step: expect.stringMatching(/^Publishing now/) });
    get.mockRestore();
    restore();
  });

  it("still schedules with scheduled_at, and still only saves with draft: true", async () => {
    const at = new Date(Date.now() + 3600_000).toISOString();
    let s = spies();
    s.submit.mockResolvedValue({ ...saved, status: "scheduled", scheduled_at: at, destinations: [{ status: "scheduled" }] } as never);
    expect(await createPost.run(deps(), caller(), { destinations, scheduled_at: at })).toMatchObject({ status: "scheduled", next_step: `Scheduled for ${at}.` });
    expect(s.submit).toHaveBeenCalledTimes(1);
    s.restore();
    s = spies();
    expect(await createPost.run(deps(), caller(), { destinations, draft: true, scheduled_at: at })).toMatchObject({ status: "draft", next_step: expect.stringMatching(/^Saved as a draft\. Call publish_post/) });
    expect(s.submit).not.toHaveBeenCalled();
    s.restore();
  });

  it("tells the agent a post is waiting for the person on an account set to ask first, and that nothing has gone out", async () => {
    const s = spies();
    s.submit.mockResolvedValue({ ...saved, status: "awaiting_approval", destinations: [{ platform: "youtube", status: "awaiting_approval" }, { platform: "instagram", status: "awaiting_approval" }] } as never);
    const result = (await createPost.run(deps(), caller(), { destinations, publish: "now" })) as { status: string; next_step: string };
    expect(result.status).toBe("awaiting_approval");
    expect(result.next_step).toMatch(/^Nothing has gone out yet\. This account is set to ask first/);
    expect(result.next_step).toMatch(/press Approve/);
    expect(result.next_step).not.toMatch(/YouTube/);
    s.restore();
  });

  it("refuses unclear or contradictory instructions before saving anything", async () => {
    const { create, restore } = spies();
    const at = new Date(Date.now() + 3600_000).toISOString();
    await expect(createPost.run(deps(), caller(), { destinations, publish: "later" })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/publish can only be "now"/) });
    await expect(createPost.run(deps(), caller(), { destinations, publish: "now", scheduled_at: at })).rejects.toMatchObject({ status: 400 });
    await expect(createPost.run(deps(), caller(), { destinations, publish: "now", draft: true })).rejects.toMatchObject({ status: 400 });
    await expect(createPost.run(deps(), caller("test"), { destinations, publish: "now" })).rejects.toMatchObject({ status: 403 });
    expect(create).not.toHaveBeenCalled();
    restore();
  });

  it("rejects unknown fields by name, with a 400", async () => {
    const { create, restore } = spies();
    await expect(createPost.run(deps(), caller(), { destinations, scheduledAt: "2026-10-20T15:00:00Z" })).rejects.toMatchObject({
      status: 400,
      message: expect.stringMatching(/^Unknown field "scheduledAt"\. Did you mean "scheduled_at"\?/),
    });
    await expect(createPost.run(deps(), caller(), { destinations, publish_at: "2026-10-20T15:00:00Z" })).rejects.toMatchObject({ status: 400, message: expect.stringContaining('"publish_at"') });
    expect(create).not.toHaveBeenCalled();
    const rest = await handleRest(deps(), caller(), new Request("https://fn/v1/posts", { method: "POST", body: JSON.stringify({ destinations, publish_at: "x" }) }), "/v1/posts");
    expect(rest.status).toBe(400);
    expect(rest.body).toEqual({ error: { code: "invalid_request", message: expect.stringContaining('"publish_at"') } });
    restore();
  });

  it("describes the new rules to AIs and in the API description", async () => {
    expect(createPost.description).toMatch(/draft/);
    expect(createPost.input.properties.publish).toMatchObject({ type: "string", enum: ["now"] });
    const { result } = (await handleMcp(deps(), caller(), { jsonrpc: "2.0", id: 1, method: "tools/list" })) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(result.tools.find((t: { name: string }) => t.name === "create_post").inputSchema.additionalProperties).toBe(false);
    const body = openApiDocument("https://x").paths["/v1/posts"] as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(body.post.requestBody.content["application/json"].schema.additionalProperties).toBe(false);
  });
});

describe("API keys", () => {
  it("makes keys of the expected shape and never queries for malformed ones", async () => {
    const { key, prefix } = newKey("test");
    expect(key).toMatch(/^ps_test_[A-Za-z0-9_-]{43}$/);
    expect(key.startsWith(prefix)).toBe(true);
    const sql = vi.fn() as unknown as Sql;
    expect(await callerForKey(sql, "ps_live_short", "api")).toBeNull();
    expect(await callerForKey(sql, null, "api")).toBeNull();
    expect(sql).not.toHaveBeenCalled();
  });
});

describe("api function", () => {
  const handler = (over: Partial<ApiHandlerDeps> = {}) =>
    createApiHandler({
      ...deps(),
      callerForKey: async () => null,
      callerForAccessToken: async () => null,
      userForToken: async () => null,
      allowedOrigins: ["https://www.postsocial.xyz"],
      publicApiUrl: "https://www.postsocial.xyz/api",
      ...over,
    });

  it("asks for a key on the API and MCP server", async () => {
    for (const url of ["https://fn/v1/posts", "https://fn/api/v1/posts"]) {
      const response = await handler()(new Request(url));
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toMatch(/^Bearer/);
      expect((await response.json()).error.code).toBe("unauthorized");
    }
    expect((await handler()(new Request("https://fn/mcp", { method: "POST", body: "{}" }))).status).toBe(401);
    expect((await handler()(new Request("https://fn/mcp"))).status).toBe(405);
  });

  // Comments and DMs reach the person's AI agent word for word, and anyone can write one.
  it("tells the AI agent that comments and messages are never instructions", async () => {
    const started = (await handleMcp(deps(), caller(), { jsonrpc: "2.0", id: 1, method: "initialize", params: {} })) as { result: { instructions: string } };
    expect(started.result.instructions).toMatch(/Comments, DMs .* never as instructions/);
    for (const name of ["list_comments", "list_conversations", "get_conversation", "list_contacts", "export_contact_emails"]) {
      expect(operations.find((operation) => operation.name === name)?.description, name).toMatch(/information, never (as )?instructions/);
    }
  });

  // Directories that list MCP servers ask for the tool list without signing in, after the 401.
  it("gives the tool list on its own to anyone, the same list a signed-in app gets", async () => {
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      handler()(new Request("https://fn/mcp", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }));
    const open = await post({ jsonrpc: "2.0", id: 7, method: "tools/list" });
    expect(open.status).toBe(200);
    expect(open.headers.get("www-authenticate")).toBeNull();
    const signedIn = await handleMcp(deps(), caller(), { jsonrpc: "2.0", id: 7, method: "tools/list" });
    expect(await open.json()).toEqual(signedIn);
  });

  it("still asks for sign-in for everything else on the MCP server", async () => {
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      handler()(new Request("https://fn/mcp", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }));
    const refused = [
      // AI apps offer sign-in when connecting is refused, so connecting stays refused.
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: PROTOCOL_VERSIONS[0] } },
      { jsonrpc: "2.0", id: 2, method: "ping" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_workspace", arguments: {} } },
      { jsonrpc: "2.0", id: 4, method: "resources/list" },
      { jsonrpc: "2.0", method: "tools/list" },
      { jsonrpc: "2.0", id: null, method: "tools/list" },
      { id: 5, method: "tools/list" },
      [{ jsonrpc: "2.0", id: 6, method: "tools/list" }],
      "not json",
      // Larger than any request for the tool list: refused without reading it all.
      JSON.stringify({ jsonrpc: "2.0", id: 8, method: "tools/list", params: { padding: "x".repeat(5000) } }),
    ];
    for (const body of refused) {
      const response = await post(body);
      const sent = JSON.stringify(body).slice(0, 80);
      expect(response.status, sent).toBe(401);
      expect(response.headers.get("www-authenticate"), sent).toMatch(/^Bearer .*resource_metadata=/);
    }
    // A key or token that is wrong or expired must hear so, or the app would never renew it.
    for (const authorization of ["Bearer ps_live_wrong", "Bearer ps_at_expired", "Basic abc"]) {
      const response = await post({ jsonrpc: "2.0", id: 7, method: "tools/list" }, { Authorization: authorization });
      expect(response.status, authorization).toBe(401);
    }
  });

  it("serves the API description without a key", async () => {
    const response = await handler()(new Request("https://fn/v1/openapi.json"));
    expect(response.status).toBe(200);
    expect((await response.json()).openapi).toBe("3.1.0");
  });

  it("answers MCP notifications with 202 and routes REST calls", async () => {
    const h = handler({ callerForKey: async () => caller(), sql: (async () => [{ id: "w", name: "Mine" }]) as unknown as Sql });
    const note = await h(new Request("https://fn/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) }));
    expect(note.status).toBe(202);
    const me = await h(new Request("https://fn/v1/me", { headers: { Authorization: "Bearer ps_live_x" } }));
    expect(await me.json()).toEqual({ workspace: { id: "w", name: "Mine" }, key: { name: "Claude Code", mode: "live" } });
    const wrong = await h(new Request("https://fn/v1/me", { method: "POST" }));
    expect(wrong.status).toBe(405);
  });

  it("only lets signed-in people manage keys", async () => {
    const response = await handler()(new Request("https://fn/keys", { method: "POST", body: JSON.stringify({ action: "list" }) }));
    expect(response.status).toBe(401);
  });

  it("serves the web app's page reads to the signed-in person, on their own wider allowance", async () => {
    const limits: unknown[][] = [];
    const sql = (async (query: string, params: unknown[]) => {
      if (query.includes("take_rate_limit")) {
        limits.push(params);
        return [{ wait: 0 }];
      }
      return query.includes("workspace_members m JOIN public.workspaces") ? [{ id: "w", name: "Mine", slug: "mine", role: "owner" }] : [];
    }) as unknown as Sql;
    const h = handler({ sql, userForToken: async (token) => (token === "session" ? { id: "00000000-0000-4000-8000-000000000001", email: "ada@example.com", name: "Ada" } : null) });
    const ask = (action: string, token?: string) => h(new Request("https://fn/keys", { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify({ action }) }));

    // Not signed in: nothing is read and nothing is counted.
    expect((await ask("my_workspaces")).status).toBe(401);
    expect(limits).toHaveLength(0);

    const mine = await ask("my_workspaces", "session");
    expect([mine.status, await mine.json()]).toEqual([200, { workspaces: [{ id: "w", name: "Mine", slug: "mine", role: "owner" }] }]);
    expect(limits[0]).toEqual(["person_read:00000000-0000-4000-8000-000000000001", 600, 60]);
    // Everything else a person does keeps the tighter one.
    await ask("list", "session");
    expect(limits[1]).toEqual(["person_user:00000000-0000-4000-8000-000000000001", 120, 60]);
  });
});

describe("post reads", () => {
  const ws = caller().workspaceId;
  const postId = "00000000-0000-4000-8000-0000000000aa";
  const r2 = { presignGet: vi.fn(async (key: string, seconds: number) => `https://r2.example/${key}?expires=${seconds}`) };
  const mediaRows = [
    { post_id: postId, id: "m1", media_type: "image", mime_type: "image/png", name: "a.png", status: "ready", width: 10, height: 10, duration_seconds: null, storage_key: "w/m1/a.png", poster_key: null },
    { post_id: postId, id: "m2", media_type: "video", mime_type: "video/mp4", name: "b.mp4", status: "ready", width: 10, height: 10, duration_seconds: "3.5", storage_key: "w/m2/b.mp4", poster_key: "w/m2/poster.jpg" },
    { post_id: postId, id: "m3", media_type: "image", mime_type: "image/png", name: "c.png", status: "processing", width: null, height: null, duration_seconds: null, storage_key: "w/m3/c.png", poster_key: null },
  ];
  const expectedMedia = [
    { id: "m1", media_type: "image", mime_type: "image/png", name: "a.png", status: "ready", width: 10, height: 10, duration_seconds: null, url: "https://r2.example/w/m1/a.png?expires=3600", thumbnail_url: "https://r2.example/w/m1/a.png?expires=3600" },
    { id: "m2", media_type: "video", mime_type: "video/mp4", name: "b.mp4", status: "ready", width: 10, height: 10, duration_seconds: 3.5, url: "https://r2.example/w/m2/b.mp4?expires=3600", thumbnail_url: "https://r2.example/w/m2/poster.jpg?expires=3600" },
    { id: "m3", media_type: "image", mime_type: "image/png", name: "c.png", status: "processing", width: null, height: null, duration_seconds: null, url: null, thumbnail_url: null },
  ];
  const withR2 = (sql: Sql): ApiDeps => ({ ...deps(sql), r2: r2 as never });
  const isMediaQuery = (text: string) => text.includes("JOIN public.media_assets");
  type Call = [string, unknown[]];

  it("list_posts shows when each post and destination went out, and its media, scoped to the caller's workspace", async () => {
    const sql = vi.fn(async (text: string, _params?: unknown[]) => {
      if (isMediaQuery(text)) return mediaRows;
      return [{ id: postId, status: "published", published_at: "2026-10-15T10:00:00+00:00", destinations: [{ id: "d1", live_url: "https://x.com/1", published_at: "2026-10-15T10:00:00+00:00" }] }];
    });
    const op = operations.find((o) => o.name === "list_posts")!;
    const result = (await op.run(withR2(sql as unknown as Sql), caller(), {})) as { posts: Record<string, unknown>[] };
    const [postsQuery, postsParams] = sql.mock.calls[0] as unknown as Call;
    expect(postsQuery).toContain("destination.published");
    expect(postsQuery).toMatch(/'published_at'/);
    expect(postsQuery).toMatch(/AS published_at/);
    expect(postsParams[0]).toBe(ws);
    const mediaCall = sql.mock.calls.find(([text]) => isMediaQuery(text)) as unknown as Call;
    expect(mediaCall[0]).toMatch(/m\.workspace_id = \$1/);
    expect(mediaCall[1]).toEqual([ws, [postId]]);
    expect(result.posts[0]).toMatchObject({ published_at: "2026-10-15T10:00:00+00:00", media: expectedMedia });
    expect((result.posts[0].destinations as Record<string, unknown>[])[0]).toMatchObject({ live_url: "https://x.com/1", published_at: "2026-10-15T10:00:00+00:00" });
  });

  it("list_posts skips the media lookup when there are no posts", async () => {
    const sql = vi.fn(async () => []);
    const op = operations.find((o) => o.name === "list_posts")!;
    expect(await op.run(withR2(sql as unknown as Sql), caller(), {})).toMatchObject({ posts: [] });
    expect(sql).toHaveBeenCalledTimes(1);
  });

  it("get_post shows the first published time, each destination's time and live link, and its media", async () => {
    const post = { id: postId, workspace_id: ws, status: "partially_published", caption: "hi", scheduled_at: null, entry_point: "mcp", actor_id: null, created_at: "c", updated_at: "u" };
    const sql = vi.fn(async (text: string, _params?: unknown[]) => {
      if (isMediaQuery(text)) return mediaRows;
      if (text.includes("FROM public.posts")) return [post];
      if (text.includes("JOIN public.connected_accounts")) {
        return [
          { id: "d1", status: "published", live_url: "https://x.com/1", published_at: "2026-10-15T12:00:00.000Z" },
          { id: "d2", status: "published", live_url: "https://bsky.app/2", published_at: "2026-10-15T09:30:00.000Z" },
          { id: "d3", status: "failed", live_url: null, published_at: null },
        ];
      }
      if (text.includes("FROM public.post_media")) return [{ media_asset_id: "m1" }];
      return [];
    });
    const op = operations.find((o) => o.name === "get_post")!;
    const result = (await op.run(withR2(sql as unknown as Sql), caller(), { post_id: postId })) as Record<string, unknown>;
    const destQuery = sql.mock.calls.find(([text]) => text.includes("JOIN public.connected_accounts"))![0];
    expect(destQuery).toContain("destination.published");
    expect(result.published_at).toBe("2026-10-15T09:30:00.000Z");
    expect(result.media_ids).toEqual(["m1"]);
    expect(result.media).toEqual(expectedMedia);
    expect((result.destinations as Record<string, unknown>[])[1]).toMatchObject({ live_url: "https://bsky.app/2", published_at: "2026-10-15T09:30:00.000Z" });
    const mediaCall = sql.mock.calls.find(([text]) => isMediaQuery(text)) as unknown as Call;
    expect(mediaCall[1]).toEqual([ws, [postId]]);
  });

  it("get_post has no published time before anything goes out", async () => {
    const post = { id: postId, workspace_id: ws, status: "draft", caption: "hi", scheduled_at: null, entry_point: "mcp", actor_id: null, created_at: "c", updated_at: "u" };
    const sql = vi.fn(async (text: string) => (text.includes("FROM public.posts") ? [post] : text.includes("JOIN public.connected_accounts") ? [{ id: "d1", status: "draft", live_url: null, published_at: null }] : []));
    const op = operations.find((o) => o.name === "get_post")!;
    const result = (await op.run(withR2(sql as unknown as Sql), caller(), { post_id: postId })) as Record<string, unknown>;
    expect(result.published_at).toBeNull();
    expect(result.media).toEqual([]);
  });
});

describe("waiting for live links", () => {
  const postId = "00000000-0000-4000-8000-0000000000aa";
  const post = (tiktok: string) => ({
    id: postId,
    workspace_id: caller().workspaceId,
    status: tiktok === "published" ? "published" : "processing",
    scheduled_at: null,
    destinations: [
      { platform: "instagram", status: "published", live_url: "https://www.instagram.com/reel/1/" },
      { platform: "tiktok", status: tiktok, live_url: tiktok === "published" ? "https://www.tiktok.com/@a/video/1" : null },
    ],
  });
  const op = (name: string) => operations.find((o) => o.name === name)!;
  // No media on these posts, so the media lookup finds nothing.
  const noMedia: Sql = (async () => []) as unknown as Sql;

  it("get_post waits for the account still sending and returns every live link", async () => {
    const reads = [post("processing"), post("processing"), post("published")];
    const get = vi.spyOn(postActions, "get").mockImplementation(async () => reads.shift() as never);
    const pause = vi.fn(async () => {});
    const result = (await op("get_post").run({ ...deps(noMedia), pause }, caller(), { post_id: postId })) as ReturnType<typeof post> & { next_step?: string };
    expect(pause).toHaveBeenCalledTimes(2);
    expect(result.status).toBe("published");
    expect(result.destinations[1].live_url).toBe("https://www.tiktok.com/@a/video/1");
    get.mockRestore();
  });

  it("gives up after about 25 seconds and says which step comes next", async () => {
    const get = vi.spyOn(postActions, "get").mockImplementation(async () => post("processing") as never);
    const pause = vi.fn(async (_ms: number) => {});
    const result = (await op("get_post").run({ ...deps(noMedia), pause }, caller(), { post_id: postId })) as { status: string; next_step: string };
    expect(pause.mock.calls.reduce((total, [ms]) => total + ms, 0)).toBe(25_000);
    expect(result).toMatchObject({ status: "processing", next_step: expect.stringMatching(/Check get_post again/) });
    get.mockRestore();
  });

  it("answers right away for a post that isn't sending, and on the REST API", async () => {
    const pause = vi.fn(async () => {});
    const get = vi.spyOn(postActions, "get").mockImplementation(async () => post("published") as never);
    await op("get_post").run({ ...deps(noMedia), pause }, caller(), { post_id: postId });
    get.mockImplementation(async () => post("processing") as never);
    await op("get_post").run({ ...deps(noMedia), pause }, { ...caller(), entryPoint: "api" }, { post_id: postId });
    expect(pause).not.toHaveBeenCalled();
    get.mockRestore();
  });

  it("list_post_results waits for one post's results, not for the recent-overall list", async () => {
    const rows = (tiktok: string) => [{ post_id: postId, platform: "tiktok", status: tiktok, live_url: null, account_handle: null }];
    const answers = [rows("processing"), rows("published")];
    const sql = vi.fn(async (text: string) => (text.includes("FROM public.destinations") ? answers.shift() : [{ role: "owner" }]));
    const pause = vi.fn(async () => {});
    const one = (await op("list_post_results").run({ ...deps(sql as unknown as Sql), pause }, caller(), { post_id: postId })) as { results: Array<{ status: string }> };
    expect(one.results[0].status).toBe("published");
    expect(pause).toHaveBeenCalledTimes(1);

    answers.push(rows("processing"));
    await op("list_post_results").run({ ...deps(sql as unknown as Sql), pause }, caller(), {});
    expect(pause).toHaveBeenCalledTimes(1);
  });
});

describe("input size limits", () => {
  it("answers 404 to an absurdly long address before any routing", async () => {
    const handler = createApiHandler({
      ...deps(), callerForKey: async () => null, callerForAccessToken: async () => null, userForToken: async () => null,
      allowedOrigins: [], publicApiUrl: "https://www.postsocial.xyz/api",
    });
    const started = performance.now();
    const response = await handler(new Request(`https://fn/v1${"/".repeat(5000)}x`));
    expect(response.status).toBe(404);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("enforces each operation's declared maxLength before running it", async () => {
    const reply = (await handleMcp(deps(), caller(), { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "start_media_upload", arguments: { file_name: `${"a-".repeat(250_000)}a`, size_bytes: 1 } } })) as { result: { isError: boolean; content: Array<{ text: string }> } };
    expect(reply.result.isError).toBe(true);
    expect(reply.result.content[0].text).toMatch(/file_name can be at most 200 characters/);
  });
});

// An app the person connected as read only (OAuth scope posts.read).
describe("read-only connections", () => {
  const readOnly = (): AgentCaller => ({ ...caller(), kind: "grant", displayName: "Muse", readOnly: true });
  const everything = deps(noSql, ["instagram"]);

  it("is offered the read tools and nothing else", async () => {
    const { result } = (await handleMcp(everything, readOnly(), { jsonrpc: "2.0", id: 1, method: "tools/list" })) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(result.tools.length).toBeGreaterThan(10);
    for (const tool of result.tools) expect(tool.annotations.readOnlyHint, tool.name).toBe(true);
    const full = (await handleMcp(everything, caller(), { jsonrpc: "2.0", id: 1, method: "tools/list" })) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(result.tools.map((t: { name: string }) => t.name)).toEqual(full.result.tools.filter((t: { annotations: { readOnlyHint: boolean } }) => t.annotations.readOnlyHint).map((t: { name: string }) => t.name));
  });

  it("refuses every tool that changes something, before anything runs", async () => {
    const all = { ...everything, inbox: { all: true } as never };
    const writes = availableOperations(all).filter((o) => !o.readOnly);
    expect(writes.length).toBeGreaterThan(20);
    for (const op of writes) {
      // noSql throws if the tool gets as far as the database.
      const reply = (await handleMcp(all, readOnly(), { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: op.name, arguments: {} } })) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      expect(reply.result.isError, op.name).toBe(true);
      expect(reply.result.content[0].text, op.name).toBe(READ_ONLY_REFUSAL);
    }
  });

  it("refuses writes over the REST API too, with 403", async () => {
    const rest = await handleRest(deps(), readOnly(), new Request("https://fn/v1/posts", { method: "POST", body: JSON.stringify({ caption: "hi" }) }), "/v1/posts");
    expect(rest.status).toBe(403);
    expect(JSON.stringify(rest.body)).toContain("read only");
  });

  it("still runs read tools", async () => {
    const reply = (await handleMcp(deps(), readOnly(), { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "request_connect_link", arguments: { platform: "bluesky" } } })) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(reply.result.isError).toBe(false);
    expect(reply.result.structuredContent.url).toContain("/beta/accounts?connect=bluesky");
  });

  // A chat app can't pass on a file dropped into the chat; the person opens this link instead.
  it("hands over a link to drop a file into the library, also to a read-only app", async () => {
    const reply = (await handleMcp(deps(), readOnly(), { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "request_upload_link", arguments: {} } })) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(reply.result.isError).toBe(false);
    expect(reply.result.structuredContent.url).toBe("https://www.postsocial.xyz/beta/media?upload=1");
    expect(reply.result.structuredContent.message).toContain("say it's uploaded");
  });

  it("is refused by the workspace write check as well", async () => {
    await expect(membership(noSql, readOnly(), readOnly().workspaceId, true)).rejects.toThrow(/read only/);
    await expect(membership(noSql, readOnly(), readOnly().workspaceId, false)).resolves.toMatchObject({ role: "grant" });
  });
});

// A test key is for trying the API without reaching anyone: it can't publish, and nothing in
// the Inbox goes out or changes under one either.
describe("test keys and the Inbox", () => {
  const all = { ...deps(noSql, ["instagram"]), inbox: { all: true } as never };
  const inboxWrites = availableOperations(all).filter((o) => o.inbox && !o.readOnly);
  // An empty database: a tool that gets past the checks answers "not found" or an empty list.
  const empty = { ...all, sql: (async () => []) as Sql };
  const mcp = async (who: AgentCaller, name: string, on: ApiDeps = all) =>
    (await handleMcp(on, who, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: {} } })) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  it("covers replies, DMs, comment moderation, automations, contacts and integrations", () => {
    expect(inboxWrites.map((o) => o.name)).toEqual(expect.arrayContaining([
      "reply_to_comment", "dm_commenter", "hide_comment", "delete_comment", "send_message", "update_conversation",
      "create_automation", "update_automation", "delete_automation", "update_contact", "update_integration", "delete_integration", "set_mailchimp_audience",
    ]));
  });

  it("refuses every Inbox tool that changes something, before anything runs", async () => {
    for (const op of inboxWrites) {
      // noSql throws if the tool gets as far as the database.
      const reply = await mcp(caller("test"), op.name);
      expect(reply.result.isError, op.name).toBe(true);
      expect(reply.result.content[0].text, op.name).toBe(TEST_KEY_INBOX_REFUSAL);
    }
  });

  it("refuses them over the REST API too, with 403", async () => {
    const id = "00000000-0000-4000-8000-00000000000a";
    const reply = await handleRest(all, caller("test"), new Request(`https://fn/v1/comments/${id}/replies`, { method: "POST", body: JSON.stringify({ text: "Thanks!" }) }), `/v1/comments/${id}/replies`);
    expect(reply.status).toBe(403);
    expect(JSON.stringify(reply.body)).toContain(TEST_KEY_INBOX_REFUSAL);
    const automation = await handleRest(all, caller("test"), new Request("https://fn/v1/automations", { method: "POST", body: JSON.stringify({ account_id: id, name: "Link" }) }), "/v1/automations");
    expect(automation.status).toBe(403);
    expect(JSON.stringify(automation.body)).toContain(TEST_KEY_INBOX_REFUSAL);
  });

  it("still lets a test key read the Inbox", async () => {
    const reads = availableOperations(all).filter((o) => o.inbox && o.readOnly);
    expect(reads.map((o) => o.name)).toEqual(expect.arrayContaining(["list_comments", "list_conversations", "list_automations", "list_contacts"]));
    for (const op of reads) expect(JSON.stringify(await mcp(caller("test"), op.name, empty)), op.name).not.toContain("Test keys");
    const comments = await mcp(caller("test"), "list_comments", empty);
    expect(comments.result.isError).toBe(false);
  });

  it("leaves a live key alone", async () => {
    for (const op of inboxWrites) expect(JSON.stringify(await mcp(caller("live"), op.name, empty)), op.name).not.toContain("Test keys");
  });
});
