// @vitest-environment node
//
// The landing page's waitlist on a plain Postgres: `npm run test:pg`.
import { afterAll, describe, expect, it } from "vitest";
import { joinWaitlist } from "../lib/waitlist";
import { localDatabase, pgTestsEnabled, uniqueSuffix } from "./local-database";

describe.skipIf(!pgTestsEnabled)("waitlist on plain Postgres", () => {
  const db = localDatabase();
  const { sql } = db;
  const email = `wait-${uniqueSuffix()}@postsocial.test`;

  afterAll(async () => {
    await sql(`DELETE FROM public.waitlist WHERE email = $1`, [email]);
    await db.close();
  });

  it("stores the email once, lowercased, however often it is sent", async () => {
    await joinWaitlist(sql, { email: email.toUpperCase(), source: "landing" });
    await joinWaitlist(sql, { email, source: "again" });
    const rows = await sql<{ email: string; source: string }>(`SELECT email, source FROM public.waitlist WHERE email = $1`, [email]);
    expect(rows).toEqual([{ email, source: "landing" }]);
  });

  it("is closed to app clients", async () => {
    const [access] = await sql<Record<string, boolean>>(
      `SELECT has_table_privilege('anon', 'public.waitlist', 'SELECT') AS anon_read, has_table_privilege('anon', 'public.waitlist', 'INSERT') AS anon_write,
              has_table_privilege('authenticated', 'public.waitlist', 'SELECT') AS user_read, has_table_privilege('authenticated', 'public.waitlist', 'INSERT') AS user_write`,
      [],
    );
    expect(access).toEqual({ anon_read: false, anon_write: false, user_read: false, user_write: false });
  });

  it("refuses rows the database rules forbid", async () => {
    await expect(sql(`INSERT INTO public.waitlist (email) VALUES ('Not-Lower@x.com')`, [])).rejects.toMatchObject({ code: "23514" });
  });
});
