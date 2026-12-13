import { describe, expect, it } from "vitest";
import type { Sql } from "../../lib/access";
import { adminList } from "../../lib/billing-overview";
import { apiDeps } from "./deps";
import { createApiHandler } from "./handler";

// The signed-in person's email comes from the database, never from the request.
function fakeSql(email: string) {
  const queries: string[] = [];
  const sql = (async (query: string) => {
    queries.push(query);
    if (query.includes("take_rate_limit")) return [{ wait: 0 }];
    if (query.includes("FROM auth.users WHERE id")) return [{ email, email_verified: true }];
    return [];
  }) as Sql;
  return { sql, queries };
}

const handlerFor = (sql: Sql, adminEmails?: string[]) =>
  createApiHandler({
    sql, r2: {} as never, newId: () => crypto.randomUUID(), webAppUrl: "http://localhost:3333", analyticsPlatforms: [], publicApiUrl: "http://localhost:3333/api",
    callerForKey: async () => null, callerForAccessToken: async () => null, allowedOrigins: [], adminEmails,
    userForToken: async (token) => (token === "session" ? { id: "00000000-0000-4000-8000-000000000001", email: "claimed@example.com", name: "Ada" } : null),
  });

const ask = (handler: ReturnType<typeof createApiHandler>, token = "session") =>
  handler(new Request("https://fn/keys", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ action: "billing_overview" }) }));

describe("billing across workspaces on the api function", () => {
  it("answers a signed-in admin", async () => {
    const { sql } = fakeSql("owner@postsocial.example");
    const response = await ask(handlerFor(sql, ["owner@postsocial.example"]));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ stripe: "off", workspaces: [], totals: { outside: { workspaces: 0 } } });
  });

  it("is not found for a customer, and for everyone when no admins are set", async () => {
    const customer = fakeSql("customer@example.com");
    const refused = await ask(handlerFor(customer.sql, ["owner@postsocial.example"]));
    expect(refused.status).toBe(404);
    expect(customer.queries.some((q) => q.includes("public.workspaces"))).toBe(false);

    const unset = fakeSql("owner@postsocial.example");
    expect((await ask(handlerFor(unset.sql))).status).toBe(404);
    expect((await ask(handlerFor(unset.sql, []))).status).toBe(404);
  });

  it("needs a sign-in", async () => {
    const { sql } = fakeSql("owner@postsocial.example");
    expect((await ask(handlerFor(sql, ["owner@postsocial.example"]), "nope")).status).toBe(401);
  });

  it("reads the admins from the ADMIN_EMAILS setting", () => {
    const settings: Record<string, string> = { WEB_APP_HOME: "https://www.postsocial.xyz/beta/accounts", R2_ACCOUNT_ID: "a", R2_BUCKET: "b", R2_ACCESS_KEY_ID: "c", R2_SECRET_ACCESS_KEY: "d", ADMIN_EMAILS: " Owner@PostSocial.example , second@postsocial.example" };
    const base = { sql: (async () => []) as Sql, userForToken: async () => null };
    expect(apiDeps((name) => settings[name], base).adminEmails).toEqual(["owner@postsocial.example", "second@postsocial.example"]);
    expect(apiDeps((name) => (name === "ADMIN_EMAILS" ? undefined : settings[name]), base).adminEmails).toEqual(adminList(""));
  });
});
