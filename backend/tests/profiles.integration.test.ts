// @vitest-environment node
//
// Profiles on a plain Postgres: `npm run test:pg`. Checks the schema rules (one workspace
// per profile, unique names, members can only read) and the audited service calls.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Caller } from "../lib/access";
import { createProfile, deleteProfile, listProfiles, moveAccount, updateProfile } from "../lib/connections/profiles";
import { localDatabase, pgTestsEnabled, uniqueSuffix, type Owner } from "./local-database";

describe.skipIf(!pgTestsEnabled)("profiles on plain Postgres", () => {
  const db = localDatabase();
  const { sql } = db;
  const suffix = uniqueSuffix();
  let owner: Owner;
  let stranger: Owner;
  let account = "";
  let strangerProfile = "";
  const person = (who: Owner): Caller => ({ userId: who.userId, displayName: "Owner", entryPoint: "ui" });

  beforeAll(async () => {
    owner = await db.createOwner(`profiles-${suffix}@postsocial.test`, "Owner", `Profiles ${suffix}`);
    stranger = await db.createOwner(`profiles-other-${suffix}@postsocial.test`, "Other", `Profiles Other ${suffix}`);
    const [row] = await sql<{ id: string }>(
      `INSERT INTO public.connected_accounts (workspace_id, platform, external_account_id, handle, display_name, capabilities)
       VALUES ($1, 'x', $2, $2, 'Test X', '{}') RETURNING id`,
      [owner.workspaceId, `x-profiles-${suffix}`],
    );
    account = row.id;
    strangerProfile = (await createProfile(sql, person(stranger), { workspace_id: stranger.workspaceId, name: "Theirs" })).profile.id;
  }, 120_000);

  afterAll(async () => {
    await db.removeUsers([owner, stranger].filter(Boolean).map((who) => who.userId));
    await db.close();
  }, 60_000);

  it("creates, renames, fills and deletes a profile, keeping its accounts", async () => {
    const { profile } = await createProfile(sql, person(owner), { workspace_id: owner.workspaceId, name: "Vibe Code Philly", color: "#3DD68C", timezone: "America/New_York" });
    await expect(createProfile(sql, person(owner), { workspace_id: owner.workspaceId, name: " vibe code philly " })).rejects.toMatchObject({ status: 409 });

    await updateProfile(sql, person(owner), { profile_id: profile.id, description: "Builders in Philly" });
    await moveAccount(sql, person(owner), { account_id: account, profile_id: profile.id });
    const listed = await listProfiles(sql, person(owner), { workspace_id: owner.workspaceId });
    expect(listed.profiles).toEqual([expect.objectContaining({ id: profile.id, description: "Builders in Philly", account_count: 1 })]);

    expect(await deleteProfile(sql, person(owner), { profile_id: profile.id })).toMatchObject({ accounts_moved: 1 });
    const [row] = await sql<{ profile_id: string | null; health: string }>(`SELECT profile_id, health FROM public.connected_accounts WHERE id = $1`, [account]);
    expect(row).toEqual({ profile_id: null, health: "connected" });

    const audit = await sql<{ event_type: string }>(`SELECT event_type FROM public.audit_events WHERE workspace_id = $1 AND entity_type IN ('profile', 'account') ORDER BY occurred_at`, [owner.workspaceId]);
    expect(audit.map((a) => a.event_type)).toEqual(["profile.created", "profile.updated", "account.moved", "profile.deleted"]);
  });

  it("never puts an account in another workspace's profile", async () => {
    await expect(moveAccount(sql, person(owner), { account_id: account, profile_id: strangerProfile })).rejects.toMatchObject({ status: 404 });
    await expect(updateProfile(sql, person(owner), { profile_id: strangerProfile, name: "Mine" })).rejects.toMatchObject({ status: 404 });
    // The database refuses it too, even for the server.
    await expect(sql(`UPDATE public.connected_accounts SET profile_id = $1 WHERE id = $2`, [strangerProfile, account])).rejects.toMatchObject({ code: "23503" });
  });

  it("lets members read their own profiles only, and never write them", async () => {
    const asOwner = db.as(owner.userId);
    const mine = await createProfile(sql, person(owner), { workspace_id: owner.workspaceId, name: "Still Meditation" });
    const read = await asOwner<{ id: string }>(`SELECT id FROM public.profiles`, []);
    expect(read.map((p) => p.id)).toEqual([mine.profile.id]);
    await expect(asOwner(`INSERT INTO public.profiles (workspace_id, name) VALUES ($1, 'Sneaky')`, [owner.workspaceId])).rejects.toMatchObject({ code: "42501" });
    expect(await sql(`SELECT 1 FROM public.profiles WHERE workspace_id = $1 AND name = 'Sneaky'`, [owner.workspaceId])).toEqual([]);
  });
});
