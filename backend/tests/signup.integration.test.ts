// @vitest-environment node
//
// Open sign-up on a plain Postgres: `npm run test:pg`. A new sign-in gets exactly one
// workspace of its own on the Free plan, however often the app asks.
import { afterAll, describe, expect, it } from "vitest";
import { provisionWorkspace } from "../lib/signup";
import { localDatabase, pgTestsEnabled, uniqueSuffix } from "./local-database";

describe.skipIf(!pgTestsEnabled)("sign-up workspaces on plain Postgres", () => {
  const db = localDatabase();
  const { sql } = db;
  let userId = "";

  afterAll(async () => {
    await db.removeUsers([userId]);
    await db.close();
  }, 60_000);

  it("creates one Free workspace, even when asked twice at once", async () => {
    userId = await db.createUser(`signup-${uniqueSuffix()}@postsocial.test`, "Sign Up Test");
    const caller = { userId, displayName: "Sign Up Test", entryPoint: "ui" as const };

    const [a, b] = await Promise.all([provisionWorkspace(sql, caller), provisionWorkspace(sql, caller)]);
    expect(a.workspace_id).toBe(b.workspace_id);
    expect(await provisionWorkspace(sql, caller)).toEqual(a);

    const rows = await sql<{ name: string; role: string; plan_id: string; actors: number }>(
      `SELECT w.name, m.role, p.plan_id,
              (SELECT count(*)::int FROM public.actors x WHERE x.workspace_id = w.id AND x.user_id = $1) AS actors
       FROM public.workspaces w
       JOIN public.workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
       JOIN public.workspace_plans p ON p.workspace_id = w.id`,
      [userId],
    );
    expect(rows).toEqual([{ name: "Sign Up Test's workspace", role: "owner", plan_id: "free", actors: 1 }]);
  });

  it("is closed to app clients", async () => {
    const [access] = await sql<{ anon: boolean; user: boolean }>(
      `SELECT has_function_privilege('anon', 'public.provision_owner_workspace(uuid, text, text, text, text)', 'EXECUTE') AS anon,
              has_function_privilege('authenticated', 'public.provision_owner_workspace(uuid, text, text, text, text)', 'EXECUTE') AS user`,
      [],
    );
    expect(access).toEqual({ anon: false, user: false });
  });

  it("gives Free 2 connected accounts and Paid room to grow", async () => {
    const plans = await sql<{ id: string; max_connected_accounts: number }>(
      `SELECT id, max_connected_accounts FROM public.plans WHERE id IN ('free', 'paid') ORDER BY id`,
      [],
    );
    expect(plans).toEqual([{ id: "free", max_connected_accounts: 2 }, { id: "paid", max_connected_accounts: 2000 }]);
  });
});
