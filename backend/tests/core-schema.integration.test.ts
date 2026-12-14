// @vitest-environment node
//
// The core schema's own rules on a plain Postgres: `npm run test:pg`. Skipped by `npm test`.
// "The service" below is the API and the worker (project_admin); "a signed-in person" is a
// query the API runs on someone's behalf, where the database's access policies apply.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseError } from "../lib/database";
import { localDatabase, pgTestsEnabled, uniqueSuffix } from "./local-database";

type Row = Record<string, unknown> & { id: string };

// Postgres's own codes for the refusals these tests expect.
const NOT_ALLOWED = "42501"; // no permission on the table, column or function
const DUPLICATE = "23505";
const BROKEN_LINK = "23503"; // a row would point at, or be left pointing at, the wrong thing
const RULE_BROKEN = "23514"; // a CHECK on the row

describe.skipIf(!pgTestsEnabled)("core schema on plain Postgres", () => {
  const db = localDatabase();
  const { sql } = db;
  const suffix = uniqueSuffix();

  async function insert(table: string, row: Record<string, unknown>): Promise<Row> {
    const columns = Object.keys(row);
    const [created] = await sql<Row>(
      `INSERT INTO public.${table} (${columns.join(", ")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(", ")}) RETURNING *`,
      columns.map((column) => row[column]),
    );
    return created;
  }
  // The error a query ends in, or null when it went through.
  const refusal = (work: Promise<unknown>) => work.then(() => null, (error: DatabaseError) => error);

  let userA = "";
  let userB = "";
  let workspaceA: Row;
  let workspaceB: Row;
  let accountA: Row;
  let postA: Row;
  let postB: Row;
  let apiKeyActor: Row;

  const asA = <T = Row>(query: string, params: unknown[] = []) => db.as(userA)<T>(query, params);

  beforeAll(async () => {
    userA = await db.createUser(`schema-test-a-${suffix}@postsocial.test`);
    userB = await db.createUser(`schema-test-b-${suffix}@postsocial.test`);

    workspaceA = await insert("workspaces", { name: "Workspace A", slug: `ws-a-${suffix}`, created_by: userA, publishing_paused: true });
    workspaceB = await insert("workspaces", { name: "Workspace B", slug: `ws-b-${suffix}`, created_by: userB, publishing_paused: true });
    await insert("workspace_members", { workspace_id: workspaceA.id, user_id: userA, role: "owner" });
    await insert("workspace_members", { workspace_id: workspaceB.id, user_id: userB, role: "owner" });

    accountA = await insert("connected_accounts", {
      workspace_id: workspaceA.id,
      platform: "instagram",
      external_account_id: `ig-${suffix}`,
      handle: "test_handle",
      display_name: "Test Account",
    });
    await insert("credentials", {
      workspace_id: workspaceA.id,
      connected_account_id: accountA.id,
      encrypted_payload: "ciphertext",
      initialization_vector: "iv",
      key_version: 1,
    });
    const apiKey = await insert("api_keys", {
      workspace_id: workspaceA.id,
      created_by: userA,
      name: "Zapier",
      key_prefix: "ps_test_abc",
      key_hash: `hash-${suffix}`,
      mode: "test",
    });
    apiKeyActor = await insert("actors", {
      workspace_id: workspaceA.id,
      kind: "api_key",
      api_key_id: apiKey.id,
      display_name: "Zapier key",
    });

    postA = await insert("posts", {
      workspace_id: workspaceA.id,
      actor_id: apiKeyActor.id,
      entry_point: "api",
      caption: "Post in A",
      effective_approval_policy: "confirm_each",
    });
    postB = await insert("posts", {
      workspace_id: workspaceB.id,
      entry_point: "ui",
      caption: "Post in B",
      effective_approval_policy: "confirm_each",
    });
    // Media in use by a post: deleting the workspace must still succeed (see afterAll).
    const media = await insert("media_assets", {
      workspace_id: workspaceA.id,
      storage_key: `test/${suffix}/clip.mp4`,
      file_name: "clip.mp4",
      mime_type: "video/mp4",
      media_type: "video",
      size_bytes: 1024,
    });
    await insert("post_media", { post_id: postA.id, media_asset_id: media.id, workspace_id: workspaceA.id, position: 0 });

    await insert("audit_events", {
      workspace_id: workspaceA.id,
      actor_id: apiKeyActor.id,
      entry_point: "api",
      event_type: "post.created",
      entity_type: "post",
      entity_id: postA.id,
      summary: "Created a draft post",
      after_values: { caption: "Post in A" },
    });
  }, 60_000);

  afterAll(async () => {
    try {
      const workspaceIds = [workspaceA?.id, workspaceB?.id].filter(Boolean);
      if (workspaceIds.length) {
        // Audit rows are append-only by trigger, so they go away only with their workspace.
        // This also proves a full workspace deletion works with every kind of child row.
        const deleted = await sql<Row>(`DELETE FROM public.workspaces WHERE id = ANY($1::uuid[]) RETURNING id`, [workspaceIds]);
        expect(deleted).toHaveLength(workspaceIds.length);
        const [left] = await sql<{ rows: number }>(
          `SELECT (SELECT count(*) FROM public.audit_events WHERE workspace_id = ANY($1::uuid[]))::int
                + (SELECT count(*) FROM public.posts WHERE workspace_id = ANY($1::uuid[]))::int
                + (SELECT count(*) FROM public.publish_jobs WHERE workspace_id = ANY($1::uuid[]))::int AS rows`,
          [workspaceIds],
        );
        expect(left.rows).toBe(0);
      }
      await db.removeUsers([userA, userB]);
    } finally {
      await db.close();
    }
  }, 60_000);

  describe("workspace isolation (US-005)", () => {
    it("a member sees only their own workspace", async () => {
      expect((await asA(`SELECT id FROM public.workspaces`)).map((workspace) => workspace.id)).toEqual([workspaceA.id]);
    });

    it("a member of workspace A cannot read workspace B's posts, even by asking for them", async () => {
      expect((await asA(`SELECT id FROM public.posts`)).map((post) => post.id)).toEqual([postA.id]);
      expect(await asA(`SELECT id FROM public.posts WHERE workspace_id = $1`, [workspaceB.id])).toEqual([]);
      expect(await asA(`SELECT id FROM public.posts WHERE id = $1`, [postB.id])).toEqual([]);
    });

    it("a signed-in person cannot write directly, even to their own workspace", async () => {
      const create = await refusal(
        asA(`INSERT INTO public.posts (workspace_id, entry_point, caption, effective_approval_policy) VALUES ($1, 'ui', 'x', 'autonomous')`, [workspaceA.id]),
      );
      expect(create).toMatchObject({ code: NOT_ALLOWED });

      const update = await refusal(asA(`UPDATE public.posts SET caption = 'changed' WHERE id = $1`, [postA.id]));
      expect(update).toMatchObject({ code: NOT_ALLOWED });

      const membership = await refusal(asA(`INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`, [workspaceB.id, userA]));
      expect(membership).toMatchObject({ code: NOT_ALLOWED });

      const [post] = await sql<{ caption: string }>(`SELECT caption FROM public.posts WHERE id = $1`, [postA.id]);
      expect(post.caption).toBe("Post in A");
      expect(await sql(`SELECT 1 FROM public.workspace_members WHERE workspace_id = $1 AND user_id = $2`, [workspaceB.id, userA])).toEqual([]);
    });
  });

  describe("credentials stay server-only (US-006)", () => {
    it("a signed-in person cannot select from credentials", async () => {
      expect(await refusal(asA(`SELECT * FROM public.credentials`))).toMatchObject({ code: NOT_ALLOWED });
      expect(await refusal(asA(`SELECT id FROM public.credentials`))).toMatchObject({ code: NOT_ALLOWED });
    });

    it("a signed-in person cannot read API key hashes", async () => {
      expect(await refusal(asA(`SELECT key_hash FROM public.api_keys`))).toMatchObject({ code: NOT_ALLOWED });

      const safe = await asA<{ id: string; name: string; key_prefix: string }>(`SELECT id, name, key_prefix FROM public.api_keys`);
      expect(safe).toHaveLength(1);
      expect(safe[0].name).toBe("Zapier");
    });
  });

  describe("publishing model (US-007)", () => {
    const setStatus = (status: string) => sql<Row>(`UPDATE public.posts SET status = $2 WHERE id = $1 RETURNING id`, [postA.id, status]);

    it("rejects impossible post transitions and allows valid ones", async () => {
      const skip = await refusal(setStatus("published"));
      expect(skip?.message).toContain("Invalid post transition");

      expect(await setStatus("awaiting_approval")).toHaveLength(1);
      expect(await setStatus("approved")).toHaveLength(1);
      // A caption edit after approval sends the post back for approval.
      expect(await setStatus("awaiting_approval")).toHaveLength(1);
    });

    it("never allows two publish jobs with the same idempotency key, or two live jobs per destination", async () => {
      const destination = await insert("destinations", {
        workspace_id: workspaceA.id,
        post_id: postA.id,
        connected_account_id: accountA.id,
        platform: "instagram",
        effective_approval_policy: "confirm_each",
      });
      const job = {
        workspace_id: workspaceA.id,
        post_id: postA.id,
        destination_id: destination.id,
        idempotency_key: `idem-${suffix}`,
      };
      await insert("publish_jobs", job);

      expect(await refusal(insert("publish_jobs", job))).toMatchObject({ code: DUPLICATE });
      expect(await refusal(insert("publish_jobs", { ...job, idempotency_key: `idem2-${suffix}` }))).toMatchObject({ code: DUPLICATE });
      expect(await sql(`SELECT id FROM public.publish_jobs WHERE destination_id = $1`, [destination.id])).toHaveLength(1);
    });
  });

  describe("workspace integrity", () => {
    it("rejects a destination that mixes a post and an account from different workspaces", async () => {
      const mixed = await refusal(
        insert("destinations", {
          workspace_id: workspaceA.id,
          post_id: postB.id,
          connected_account_id: accountA.id,
          platform: "instagram",
          effective_approval_policy: "confirm_each",
        }),
      );
      expect(mixed).toMatchObject({ code: BROKEN_LINK });
    });

    it("rejects a post attributed to another workspace's actor", async () => {
      const foreignActor = await refusal(
        insert("posts", {
          workspace_id: workspaceB.id,
          actor_id: apiKeyActor.id,
          entry_point: "api",
          effective_approval_policy: "confirm_each",
        }),
      );
      expect(foreignActor).toMatchObject({ code: BROKEN_LINK });
    });

    it("does not let a connected account with posts be deleted on its own", async () => {
      const removal = await refusal(sql(`DELETE FROM public.connected_accounts WHERE id = $1`, [accountA.id]));
      expect(removal).toMatchObject({ code: BROKEN_LINK });
      expect(await sql(`SELECT id FROM public.connected_accounts WHERE id = $1`, [accountA.id])).toHaveLength(1);
    });
  });

  describe("who did it (US-008)", () => {
    it("the audit log names the API key that created a post", async () => {
      const events = await asA<{ summary: string; display_name: string; kind: string }>(
        `SELECT e.summary, a.display_name, a.kind FROM public.audit_events e JOIN public.actors a ON a.id = e.actor_id WHERE e.entity_id = $1`,
        [postA.id],
      );
      expect(events).toEqual([{ summary: "Created a draft post", display_name: "Zapier key", kind: "api_key" }]);
    });

    it("the audit log accepts automation changes", async () => {
      const event = await insert("audit_events", {
        workspace_id: workspaceA.id,
        actor_id: apiKeyActor.id,
        entry_point: "api",
        event_type: "automation.created",
        entity_type: "automation",
        entity_id: crypto.randomUUID(),
        summary: "Created the automation GUIDE",
      });
      expect(event.id).toBeTruthy();
    });

    it("the audit log is append-only, even for the service", async () => {
      const edit = await refusal(sql(`UPDATE public.audit_events SET summary = 'rewritten' WHERE entity_id = $1`, [postA.id]));
      expect(edit?.message).toContain("audit_events is append-only");
      const removal = await refusal(sql(`DELETE FROM public.audit_events WHERE entity_id = $1`, [postA.id]));
      expect(removal?.message).toContain("audit_events is append-only");
      const [event] = await sql<{ summary: string }>(`SELECT summary FROM public.audit_events WHERE entity_id = $1`, [postA.id]);
      expect(event.summary).toBe("Created a draft post");
    });

    it("an actor's kind must match the identity it points to", async () => {
      const mismatched = await refusal(insert("actors", { workspace_id: workspaceA.id, kind: "user", api_key_id: apiKeyActor.api_key_id, display_name: "bad" }));
      expect(mismatched).toMatchObject({ code: RULE_BROKEN });
    });

    it("an API key actor must point at a key when created", async () => {
      const missing = await refusal(insert("actors", { workspace_id: workspaceA.id, kind: "api_key", display_name: "No key" }));
      expect(missing?.message).toContain("must point at its API key");
    });

    it("an actor cannot be re-pointed or change kind", async () => {
      const rekind = await refusal(sql(`UPDATE public.actors SET kind = 'system' WHERE id = $1`, [apiKeyActor.id]));
      expect(rekind?.message).toContain("An actor cannot be re-pointed at a different identity");
      const [actor] = await sql<{ kind: string }>(`SELECT kind FROM public.actors WHERE id = $1`, [apiKeyActor.id]);
      expect(actor.kind).toBe("api_key");
      expect(await sql(`UPDATE public.actors SET display_name = 'Zapier key' WHERE id = $1 RETURNING id`, [apiKeyActor.id])).toHaveLength(1);
    });
  });

  describe("usage and limits (US-010)", () => {
    it("returns current-period usage only for the caller's own workspace", async () => {
      await insert("usage_events", { workspace_id: workspaceA.id, event_type: "post_published", quantity: 2 });
      await insert("usage_events", { workspace_id: workspaceA.id, event_type: "post_published", quantity: 1 });
      await insert("usage_events", { workspace_id: workspaceB.id, event_type: "post_published", quantity: 7 });

      const own = await asA<{ event_type: string; quantity: string }>(`SELECT event_type, quantity FROM public.workspace_usage($1)`, [workspaceA.id]);
      expect(own).toEqual([{ event_type: "post_published", quantity: "3" }]);

      expect(await asA(`SELECT event_type, quantity FROM public.workspace_usage($1)`, [workspaceB.id])).toEqual([]);
    });

    it("explains in plain language when a plan limit would be exceeded", async () => {
      const check = (adding: number) => sql(`SELECT public.assert_within_limit($1, 'connected_accounts', $2)`, [workspaceA.id, adding]);
      expect(await refusal(check(1))).toBeNull();

      const over = await refusal(check(1000));
      expect(over?.message).toContain("Your Tester plan allows 50 connected accounts. You have used 1");
    });

    it("a signed-in person cannot call the limit check directly", async () => {
      const result = await refusal(asA(`SELECT public.assert_within_limit($1, 'connected_accounts', 1)`, [workspaceA.id]));
      expect(result).toMatchObject({ code: NOT_ALLOWED });
    });
  });
});
