// @vitest-environment node
//
// The rate-limit counter on a plain Postgres: `npm run test:pg`.
import { afterAll, describe, expect, it } from "vitest";
import { localDatabase, pgTestsEnabled, uniqueSuffix } from "./local-database";

describe.skipIf(!pgTestsEnabled)("rate limits on plain Postgres", () => {
  const db = localDatabase();
  const { sql } = db;
  const key = `test:${uniqueSuffix()}`;
  const take = async (limit: number, windowSeconds = 3600) => (await sql<{ wait: number }>(`SELECT public.take_rate_limit($1, $2, $3) AS wait`, [key, limit, windowSeconds]))[0].wait;

  afterAll(async () => {
    await sql(`DELETE FROM public.rate_limits WHERE key = $1`, [key]);
    await db.close();
  });

  it("allows up to the limit, then says how long to wait", async () => {
    expect(await take(3)).toBe(0);
    expect(await take(3)).toBe(0);
    expect(await take(3)).toBe(0);
    const wait = await take(3);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(3600);
  });

  it("refuses nonsense limits", async () => {
    await expect(take(0)).rejects.toThrow();
  });

  it("is closed to app clients", async () => {
    const [access] = await sql<Record<string, boolean>>(
      `SELECT has_table_privilege('anon', 'public.rate_limits', 'SELECT') AS anon_read,
              has_table_privilege('authenticated', 'public.rate_limits', 'INSERT') AS user_write,
              has_function_privilege('anon', 'public.take_rate_limit(text, integer, integer)', 'EXECUTE') AS anon_call,
              has_function_privilege('authenticated', 'public.take_rate_limit(text, integer, integer)', 'EXECUTE') AS user_call`,
      [],
    );
    expect(access).toEqual({ anon_read: false, user_write: false, anon_call: false, user_call: false });
  });
});
