// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createUpload, renewUpload, type Caller, type MediaDeps } from "./service";

const GB = 1024 * 1024 * 1024;
const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const MEDIA = "22222222-2222-4222-8222-222222222222";
const caller: Caller = { userId: "u1", displayName: "Ada", entryPoint: "ui" };

type Call = { query: string; params: unknown[] };

// A fake database and storage: the workspace is on `plan`, and an unfinished upload of
// `upload.size` bytes exists with the parts in `stored` already in storage.
function fake(plan: { name: string; fileBytes: number }, upload?: { size: number; partSize: number; partCount: number; status?: string; stored?: number[] }) {
  const calls: Call[] = [];
  const signed: Array<{ part: number; seconds: number; length: number | null }> = [];
  const sql = (async (query: string, params: unknown[] = []) => {
    calls.push({ query, params });
    if (query.includes("FROM public.workspace_members")) return [{ role: "owner", actor_id: "actor1" }];
    if (query.includes("max_media_file_bytes")) return [{ name: plan.name, max_media_file_bytes: String(plan.fileBytes) }];
    if (query.includes("JOIN public.media_uploads")) return upload ? [{ id: MEDIA, workspace_id: WORKSPACE, storage_key: "k", status: upload.status ?? "uploading", size_bytes: String(upload.size), file_name: "a.mp4", multipart_upload_id: "up1", part_count: upload.partCount, part_size: String(upload.partSize) }] : [];
    if (query.includes("FROM public.media_assets WHERE id")) return upload ? [{ id: MEDIA, workspace_id: WORKSPACE, storage_key: "k", status: upload.status ?? "uploading", size_bytes: String(upload.size), file_name: "a.mp4" }] : [];
    return [];
  }) as MediaDeps["sql"];
  const r2 = {
    createMultipartUpload: async () => "up1",
    presignPart: async (_key: string, _id: string, part: number, seconds: number, length: number | null) => {
      signed.push({ part, seconds, length });
      return `https://storage.example/part-${part}`;
    },
    listParts: async () => (upload?.stored ?? []).map((n) => ({ partNumber: n, etag: `"e${n}"` })),
  } as unknown as MediaDeps["r2"];
  return { deps: { sql, r2, newId: () => MEDIA } as MediaDeps, calls, signed };
}

const start = (deps: MediaDeps, size: number, extra: Record<string, unknown> = {}) =>
  createUpload(deps, caller, { workspace_id: WORKSPACE, file_name: "episode.mp4", mime_type: "video/mp4", size_bytes: size, ...extra });

describe("starting an upload", () => {
  it("takes a 10 GB file on a plan that allows it, in parts small enough to send again", async () => {
    const { deps, signed } = fake({ name: "Paid", fileBytes: 20 * GB });
    const started = await start(deps, 10 * GB);
    expect(started.part_size).toBe(64 * 1024 * 1024);
    expect(started.parts).toHaveLength(160);
    expect(signed.at(-1)).toEqual({ part: 160, seconds: 3600, length: 64 * 1024 * 1024 });
  });

  it("refuses a file over the plan's limit before anything is stored, and says how to get more", async () => {
    const { deps, calls } = fake({ name: "Free", fileBytes: GB });
    await expect(start(deps, GB + 1)).rejects.toMatchObject({ status: 400, message: "Files can be at most 1 GB on the Free plan. Add a card on the Billing page for files up to 20 GB." });
    expect(calls.some((c) => c.query.includes("INSERT INTO public.media_assets"))).toBe(false);
    await expect(start(deps, GB)).resolves.toMatchObject({ media_id: MEDIA });
  });

  it("refuses more than 20 GB on any plan, and more than 1 GB in one request", async () => {
    const { deps } = fake({ name: "Paid", fileBytes: 20 * GB });
    await expect(start(deps, 20 * GB + 1)).rejects.toMatchObject({ status: 400, message: "Files can be at most 20 GB." });
    await expect(start(deps, 2 * GB, { single_part: true })).rejects.toMatchObject({ status: 400, message: "Files sent in one request can be at most 1 GB. Send a larger file in parts." });
  });
});

describe("renewing an unfinished upload's links", () => {
  const partSize = 64 * 1024 * 1024;
  const size = 3 * partSize + 10; // four parts, the last one 10 bytes

  it("gives new links for the parts not stored yet, and says which are", async () => {
    const { deps, calls, signed } = fake({ name: "Paid", fileBytes: 20 * GB }, { size, partSize, partCount: 4, stored: [1, 3] });
    const renewed = await renewUpload(deps, caller, { media_id: MEDIA });
    expect(renewed.parts).toEqual([{ part_number: 2, url: "https://storage.example/part-2" }, { part_number: 4, url: "https://storage.example/part-4" }]);
    expect(renewed.uploaded).toEqual([{ part_number: 1, etag: '"e1"' }, { part_number: 3, etag: '"e3"' }]);
    expect(renewed).toMatchObject({ media_id: MEDIA, part_size: partSize, expires_in_seconds: 3600 });
    // Each link is tied to its part's exact size: the last part is the 10 bytes left over.
    expect(signed).toEqual([{ part: 2, seconds: 3600, length: partSize }, { part: 4, seconds: 3600, length: 10 }]);
    expect(calls.some((c) => c.query.includes("UPDATE public.media_uploads SET expires_at"))).toBe(true);
  });

  it("refuses an upload that is finished or cancelled, or that someone else started", async () => {
    const done = fake({ name: "Paid", fileBytes: 20 * GB }, { size, partSize, partCount: 4, status: "ready" });
    await expect(renewUpload(done.deps, caller, { media_id: MEDIA })).rejects.toMatchObject({ status: 409, message: "This upload is already finished or was cancelled." });
    const none = fake({ name: "Paid", fileBytes: 20 * GB });
    await expect(renewUpload(none.deps, caller, { media_id: MEDIA })).rejects.toMatchObject({ status: 404 });
    const { deps } = fake({ name: "Paid", fileBytes: 20 * GB }, { size, partSize, partCount: 4 });
    const otherWorkspaceKey: Caller = { kind: "key", credentialId: "c", workspaceId: "33333333-3333-4333-8333-333333333333", actorId: "a", mode: "live", displayName: "Key", entryPoint: "api" };
    await expect(renewUpload(deps, otherWorkspaceKey, { media_id: MEDIA })).rejects.toMatchObject({ status: 404 });
  });
});
