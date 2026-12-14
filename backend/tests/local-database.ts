// Helpers for the database tests that run on a plain Postgres set up the way the AWS one is
// (scripts/local-database.sh): `npm run test:pg`, which CI runs on every pull request. They
// hold no real data: each test file makes its own throwaway people and removes them after.
import pg from "pg";
import type { Sql } from "../lib/access";
import { poolConfig, poolSql, userSql } from "../lib/database";
import { ownerSetupSql, reviewerSetupSql, slugify } from "../../scripts/lib/accounts";

export const pgTestsEnabled = process.env.POSTSOCIAL_PG_TESTS === "1";

const port = process.env.LOCAL_DB_PORT ?? "55432";
const adminUrl = process.env.DATABASE_URL ?? `postgres://app_admin:local@127.0.0.1:${port}/postsocial`;
const userUrl = process.env.DATABASE_USER_URL ?? `postgres://app_user:local@127.0.0.1:${port}/postsocial`;

export function uniqueSuffix() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// A network address of this run's own. The API counts requests per address (for example 20
// app registrations an hour), and a request with no address counts as "unknown": without
// this, running the tests a few times in an hour on the same database would trip the limit.
export function testAddress() {
  const part = () => 1 + Math.floor(Math.random() * 254);
  return `10.${part()}.${part()}.${part()}`;
}

export type Owner = { userId: string; workspaceId: string; workspaceSlug: string; email: string };

export type LocalDatabase = {
  // Queries as the service (project_admin), the way the API and the worker run them.
  sql: Sql;
  // Queries for one signed-in person: the database's access policies apply.
  as: (userId: string) => Sql;
  // A sign-in with a confirmed email, as the API leaves one after sign-up.
  createUser: (email: string, name?: string) => Promise<string>;
  // A person with their own workspace on the Tester plan, set up by the admin account
  // script's own statement (scripts/lib/accounts.ts): no plan limits, no sample post.
  createOwner: (email: string, displayName: string, workspaceName: string) => Promise<Owner>;
  // A second person who can only look at that owner's workspace, set up the same way.
  createReviewer: (email: string, displayName: string, owner: Owner) => Promise<Owner>;
  // Removes these people and every workspace they created.
  removeUsers: (userIds: string[]) => Promise<void>;
  close: () => Promise<void>;
};

// Nothing connects until the first query, so this is safe to call in a skipped test file.
export function localDatabase(): LocalDatabase {
  const adminPool = new pg.Pool(poolConfig({ url: adminUrl, max: 4 }));
  // One connection, so every signed-in query reuses it: a leak between people would show.
  const userPool = new pg.Pool(poolConfig({ url: userUrl, max: 1 }));
  const sql = poolSql(adminPool);
  return {
    sql,
    as: (userId) => userSql(userPool, userId),
    createUser: async (email, name = "Test Person") => {
      const [user] = await sql<{ id: string }>(`INSERT INTO auth.users (email, email_verified, profile) VALUES ($1, true, $2) RETURNING id`, [email, { name }]);
      return user.id;
    },
    createOwner: async (email, displayName, workspaceName) => {
      const [user] = await sql<{ id: string }>(`INSERT INTO auth.users (email, email_verified, profile) VALUES ($1, true, $2) RETURNING id`, [email, { name: displayName }]);
      const setup = ownerSetupSql(user.id, { role: "owner", email, displayName, password: "", workspaceName, workspaceSlug: slugify(workspaceName) });
      const [workspace] = await sql<{ workspace_id: string }>(setup.query, setup.params);
      return { userId: user.id, workspaceId: workspace.workspace_id, workspaceSlug: setup.slug, email };
    },
    createReviewer: async (email, displayName, owner) => {
      const [user] = await sql<{ id: string }>(`INSERT INTO auth.users (email, email_verified, profile) VALUES ($1, true, $2) RETURNING id`, [email, { name: displayName }]);
      const setup = reviewerSetupSql(user.id, { role: "reviewer", email, displayName, password: "", workspaceSlug: owner.workspaceSlug });
      const [workspace] = await sql<{ workspace_id: string }>(setup.query, setup.params);
      return { userId: user.id, workspaceId: workspace.workspace_id, workspaceSlug: owner.workspaceSlug, email };
    },
    removeUsers: async (userIds) => {
      const ids = userIds.filter(Boolean);
      if (!ids.length) return;
      await sql(`DELETE FROM public.workspaces WHERE created_by = ANY($1::uuid[])`, [ids]);
      await sql(`DELETE FROM auth.users WHERE id = ANY($1::uuid[])`, [ids]);
    },
    close: async () => {
      await adminPool.end();
      await userPool.end();
    },
  };
}
