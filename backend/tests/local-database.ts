// Helpers for the database tests that run on a plain Postgres set up the way the AWS one is
// (scripts/local-database.sh): `npm run test:pg`, which CI runs on every pull request. They
// hold no real data: each test file makes its own throwaway people and removes them after.
import pg from "pg";
import type { Sql } from "../lib/access";
import { poolConfig, poolSql, userSql } from "../lib/database";

export const pgTestsEnabled = process.env.POSTSOCIAL_PG_TESTS === "1";

const port = process.env.LOCAL_DB_PORT ?? "55432";
const adminUrl = process.env.DATABASE_URL ?? `postgres://app_admin:local@127.0.0.1:${port}/postsocial`;
const userUrl = process.env.DATABASE_USER_URL ?? `postgres://app_user:local@127.0.0.1:${port}/postsocial`;

export function uniqueSuffix() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export type LocalDatabase = {
  // Queries as the service (project_admin), the way the API and the worker run them.
  sql: Sql;
  // Queries for one signed-in person: the database's access policies apply.
  as: (userId: string) => Sql;
  // A sign-in with a confirmed email, as the API leaves one after sign-up.
  createUser: (email: string, name?: string) => Promise<string>;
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
