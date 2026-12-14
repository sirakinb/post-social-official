// @vitest-environment node
//
// The statements the admin account script runs (scripts/lib/accounts.ts), on a plain
// Postgres: `npm run test:pg`. Each sets up a person's workspace in one go, or not at all.
// The script's own call to make the sign-in is not covered here: that part talks to InsForge.
import { afterAll, describe, expect, it } from "vitest";
import { ownerSetupSql, reviewerSetupSql } from "../../scripts/lib/accounts";
import { localDatabase, pgTestsEnabled, uniqueSuffix, type Owner } from "./local-database";

describe.skipIf(!pgTestsEnabled)("account script on plain Postgres (US-012)", () => {
  const db = localDatabase();
  const { sql } = db;
  const suffix = uniqueSuffix();
  const ownerEmail = `account-owner-${suffix}@postsocial.test`;
  const reviewerEmail = `account-reviewer-${suffix}@postsocial.test`;
  const created: string[] = [];
  let owner: Owner;

  afterAll(async () => {
    await db.removeUsers(created);
    await db.close();
  }, 60_000);

  it("sets up an owner who can see their new workspace, on the Tester plan", async () => {
    owner = await db.createOwner(ownerEmail, "Test Owner", `Account Test ${suffix}`);
    created.push(owner.userId);

    const asOwner = db.as(owner.userId);
    const memberships = await asOwner<{ role: string; slug: string }>(`SELECT m.role, w.slug FROM public.workspace_members m JOIN public.workspaces w ON w.id = m.workspace_id`, []);
    expect(memberships).toEqual([{ role: "owner", slug: owner.workspaceSlug }]);

    const audit = await asOwner<{ event_type: string }>(`SELECT event_type FROM public.audit_events WHERE workspace_id = $1`, [owner.workspaceId]);
    expect(audit).toEqual([{ event_type: "workspace.created" }]);

    const [setup] = await sql<{ plan_id: string; actors: number }>(
      `SELECT p.plan_id, (SELECT count(*)::int FROM public.actors a WHERE a.workspace_id = p.workspace_id AND a.kind = 'user' AND a.user_id = $2) AS actors
       FROM public.workspace_plans p WHERE p.workspace_id = $1`,
      [owner.workspaceId, owner.userId],
    );
    expect(setup).toEqual({ plan_id: "tester", actors: 1 });
  });

  it("adds a reviewer to an existing workspace", async () => {
    const reviewer = await db.createReviewer(reviewerEmail, "Test Reviewer", owner);
    created.push(reviewer.userId);
    expect(reviewer.workspaceId).toBe(owner.workspaceId);

    const memberships = await db.as(reviewer.userId)<{ role: string }>(`SELECT role FROM public.workspace_members WHERE user_id = $1`, [reviewer.userId]);
    expect(memberships).toEqual([{ role: "reviewer" }]);
    const audit = await sql<{ event_type: string }>(`SELECT event_type FROM public.audit_events WHERE workspace_id = $1 ORDER BY occurred_at`, [owner.workspaceId]);
    expect(audit.map((event) => event.event_type)).toEqual(["workspace.created", "member.added"]);
  });

  it("refuses a duplicate workspace address and leaves nothing half made; an unknown address adds no one", async () => {
    const stray = await db.createUser(`account-dup-${suffix}@postsocial.test`, "Dup");
    created.push(stray);
    const counts = async () =>
      (await sql<{ members: number; actors: number; workspaces: number }>(
        `SELECT (SELECT count(*)::int FROM public.workspace_members WHERE user_id = $1) AS members,
                (SELECT count(*)::int FROM public.actors WHERE user_id = $1) AS actors,
                (SELECT count(*)::int FROM public.workspaces WHERE created_by = $1) AS workspaces`,
        [stray],
      ))[0];

    const duplicate = ownerSetupSql(stray, { role: "owner", email: "dup@postsocial.test", displayName: "Dup", password: "", workspaceName: "Whatever", workspaceSlug: owner.workspaceSlug });
    await expect(sql(duplicate.query, duplicate.params)).rejects.toMatchObject({ code: "23505" });
    expect(await counts()).toEqual({ members: 0, actors: 0, workspaces: 0 });

    const unknown = reviewerSetupSql(stray, { role: "reviewer", email: "none@postsocial.test", displayName: "None", password: "", workspaceSlug: `missing-${suffix}` });
    expect(await sql(unknown.query, unknown.params)).toEqual([]);
    expect(await counts()).toEqual({ members: 0, actors: 0, workspaces: 0 });
  });

  // The same address in capitals is the sign-up code's to catch: it saves emails in lower case.
  it("refuses an email that already has a sign-in", async () => {
    await expect(db.createUser(ownerEmail, "Again")).rejects.toMatchObject({ code: "23505" });
  });
});
