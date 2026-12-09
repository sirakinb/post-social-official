// Media actions behind the `media` function (and later the v1 API and MCP tools). Every
// change checks workspace membership, runs the plan-limit check in the same statement as
// the write, and records an audit event naming the actor.
import type { R2 } from "./r2";
import { ApiError as MediaError, membership as membershipShared, requireUuid as requireUuidShared, type Caller, type Sql } from "../access";
import { fileLimit, overFileLimit } from "./file-limit";
import {
  SINGLE_REQUEST_TOO_LARGE,
  STANDARD_FILE_BYTES,
  UPLOAD_LOST,
  UPLOAD_OVER,
  UPLOAD_LINK_SECONDS,
  importUrlProblem,
  mediaTypeFor,
  mimeTypeFromName,
  normalizeMimeType,
  partLength,
  planParts,
  safeFileName,
  MAX_FILE_NAME_LENGTH,
  storageKey,
  uploadProblem,
} from "./rules";

// MediaError is the shared ApiError; the alias keeps existing imports and instanceof checks.
export { ApiError as MediaError } from "../access";
export type { Caller, Sql } from "../access";

export type MediaDeps = { sql: Sql; r2: R2; newId: () => string };

const requireUuid = requireUuidShared;

async function membership(deps: MediaDeps, caller: Caller, workspaceId: string, write: boolean) {
  return membershipShared(deps.sql, caller, workspaceId, write, "Reviewers can view media but not change it.");
}

export type AssetRow = {
  id: string;
  workspace_id: string;
  storage_key: string;
  status: string;
  size_bytes: number;
  mime_type: string;
  file_name: string;
  display_name: string | null;
  media_type: string;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  failure_reason: string | null;
  hidden_from_library_at: string | null;
  created_at: string;
};

async function loadAsset(deps: MediaDeps, caller: Caller, mediaId: string, write: boolean) {
  const rows = await deps.sql<AssetRow>(`SELECT * FROM public.media_assets WHERE id = $1`, [mediaId]);
  const asset = rows[0];
  if (!asset) throw new MediaError(404, "That media was not found.");
  const member = await membership(deps, caller, asset.workspace_id, write).catch((error) => {
    // Do not reveal that media exists in a workspace the caller cannot see.
    if (error instanceof MediaError && error.status === 404) throw new MediaError(404, "That media was not found.");
    throw error;
  });
  return { asset, member };
}

export function publicAsset(asset: AssetRow) {
  return {
    id: asset.id,
    workspace_id: asset.workspace_id,
    status: asset.status,
    name: asset.display_name ?? asset.file_name,
    file_name: asset.file_name,
    media_type: asset.media_type,
    mime_type: asset.mime_type,
    size_bytes: Number(asset.size_bytes),
    width: asset.width,
    height: asset.height,
    duration_seconds: asset.duration_seconds === null ? null : Number(asset.duration_seconds),
    failure_reason: asset.failure_reason,
    hidden: asset.hidden_from_library_at !== null,
    created_at: asset.created_at,
  };
}

function limitError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);
  const plain = message.match(/Your .* plan allows .*?limit\./)?.[0];
  if (plain) throw new MediaError(402, plain);
  throw error;
}

export async function createUpload(
  deps: MediaDeps,
  caller: Caller,
  input: { workspace_id?: unknown; file_name?: unknown; mime_type?: unknown; size_bytes?: unknown; single_part?: unknown },
) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  const singlePart = input.single_part === true;
  const fileName = String(input.file_name ?? "");
  const rawSize = typeof input.size_bytes === "string" ? input.size_bytes.replace(/[,\s]/g, "") : input.size_bytes;
  const request = {
    fileName,
    // Apple Shortcuts can leave out the type (taken from the name) and, for a single-part
    // upload, the size (checked against the limits when the upload finishes).
    mimeType: normalizeMimeType(String(input.mime_type ?? "")) || mimeTypeFromName(fileName),
    sizeBytes: singlePart && (rawSize === undefined || rawSize === null || rawSize === "") ? null : Number(rawSize),
  };
  const problem = uploadProblem({ ...request, singlePart });
  if (problem) throw new MediaError(400, problem);
  const member = await membership(deps, caller, workspaceId, true);
  if (request.sizeBytes !== null) {
    const tooLarge = overFileLimit(await fileLimit(deps.sql, workspaceId), request.sizeBytes);
    if (tooLarge) throw new MediaError(400, tooLarge);
  }

  const mediaId = deps.newId();
  const key = storageKey(workspaceId, mediaId, request.fileName);
  const { partSize, partCount } = request.sizeBytes === null ? { partSize: STANDARD_FILE_BYTES, partCount: 1 } : planParts(request.sizeBytes, singlePart);

  await deps
    .sql(
      `WITH lim AS (SELECT public.assert_within_limit($1, 'media_storage_bytes', $2))
       INSERT INTO public.media_assets
         (id, workspace_id, uploaded_by_actor_id, storage_key, file_name, display_name,
          mime_type, media_type, size_bytes, status)
       SELECT $3, $1, $4, $5, $6, $6, $7, $8, $2, 'uploading' FROM lim`,
      [workspaceId, request.sizeBytes ?? 0, mediaId, member.actor_id, key, safeFileName(request.fileName), request.mimeType, mediaTypeFor(request.mimeType)],
    )
    .catch(limitError);

  let uploadId: string;
  try {
    uploadId = await deps.r2.createMultipartUpload(key, request.mimeType);
  } catch (error) {
    await deps.sql(`UPDATE public.media_assets SET status = 'failed', failure_reason = $2 WHERE id = $1`, [
      mediaId,
      "The upload could not be started. Try again.",
    ]);
    throw error;
  }

  await deps.sql(
    `INSERT INTO public.media_uploads (media_asset_id, workspace_id, multipart_upload_id, part_size, part_count, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))`,
    [mediaId, workspaceId, uploadId, partSize, partCount, UPLOAD_LINK_SECONDS],
  );

  const parts = await Promise.all(
    Array.from({ length: partCount }, async (_, index) => ({
      part_number: index + 1,
      url: await deps.r2.presignPart(key, uploadId, index + 1, UPLOAD_LINK_SECONDS, request.sizeBytes === null ? null : partLength(request.sizeBytes, partSize, index + 1)),
    })),
  );
  return { media_id: mediaId, part_size: partSize, parts, expires_in_seconds: UPLOAD_LINK_SECONDS };
}

type UploadRow = AssetRow & { multipart_upload_id: string; part_count: number; part_size: string | number; expired: boolean };

async function loadUpload(deps: MediaDeps, caller: Caller, mediaId: string) {
  const { asset, member } = await loadAsset(deps, caller, mediaId, true);
  const rows = await deps.sql<UploadRow>(
    `SELECT m.*, u.multipart_upload_id, u.part_count, u.part_size, u.expires_at < now() AS expired
     FROM public.media_assets m JOIN public.media_uploads u ON u.media_asset_id = m.id
     WHERE m.id = $1`,
    [asset.id],
  );
  const upload = rows[0];
  if (!upload || asset.status !== "uploading") throw new MediaError(409, UPLOAD_OVER);
  return { upload, member };
}

export async function completeUpload(
  deps: MediaDeps,
  caller: Caller,
  input: { media_id?: unknown; parts?: unknown },
) {
  const mediaId = requireUuid(input.media_id, "Media");
  const { upload, member } = await loadUpload(deps, caller, mediaId);
  const parts = Array.isArray(input.parts) ? input.parts : [];
  // No parts listed (Apple Shortcuts can't read the ETag of its own upload): ask storage
  // which parts arrived. The count check below still requires every one of them.
  const cleaned = parts.length
    ? parts.map((p) => ({
        partNumber: Number((p as { part_number?: unknown }).part_number),
        etag: String((p as { etag?: unknown }).etag ?? ""),
      }))
    : await deps.r2.listParts(upload.storage_key, upload.multipart_upload_id).catch(() => []);
  const numbers = new Set(cleaned.map((p) => p.partNumber));
  if (
    cleaned.length !== upload.part_count ||
    numbers.size !== upload.part_count ||
    cleaned.some((p) => !Number.isInteger(p.partNumber) || p.partNumber < 1 || p.partNumber > upload.part_count || !p.etag)
  ) {
    throw new MediaError(400, `Expected ${upload.part_count} uploaded parts with their ETags.`);
  }

  try {
    await deps.r2.completeMultipartUpload(upload.storage_key, upload.multipart_upload_id, cleaned);
  } catch {
    throw new MediaError(409, "The upload is incomplete. Upload every part again, then finish.");
  }

  const stored = await deps.r2.head(upload.storage_key);
  // Size 0: a single-part upload whose size wasn't given; the stored size must fit the limits.
  const announced = Number(upload.size_bytes);
  const unannounced = announced === 0;
  const fail = async (reason: string): Promise<never> => {
    await deps.r2.delete(upload.storage_key);
    await deps.sql(
      `WITH up AS (DELETE FROM public.media_uploads WHERE media_asset_id = $1)
       UPDATE public.media_assets SET status = 'failed', failure_reason = $2 WHERE id = $1`,
      [mediaId, reason],
    );
    throw new MediaError(400, reason);
  };
  if (!stored || (unannounced ? stored.sizeBytes <= 0 : stored.sizeBytes !== announced)) {
    await fail("The uploaded file did not match the size that was announced. Upload it again.");
  }
  if (unannounced) {
    if (stored!.sizeBytes > STANDARD_FILE_BYTES) await fail(SINGLE_REQUEST_TOO_LARGE);
    // Count it against the plan now, the way a known size is counted when the upload starts.
    try {
      await deps.sql(
        `WITH lim AS (SELECT public.assert_within_limit($2, 'media_storage_bytes', $3))
         UPDATE public.media_assets SET size_bytes = $3 FROM lim WHERE media_assets.id = $1`,
        [mediaId, upload.workspace_id, stored!.sizeBytes],
      );
    } catch (error) {
      const plain = String((error as Error)?.message ?? "").match(/Your .* plan allows .*?limit\./)?.[0];
      if (plain) await fail(plain);
      throw error;
    }
  }

  const rows = await deps.sql<AssetRow>(
    `WITH up AS (DELETE FROM public.media_uploads WHERE media_asset_id = $1),
     job AS (
       INSERT INTO public.media_jobs (workspace_id, media_asset_id, kind) VALUES ($2, $1, 'probe')
     ),
     audit AS (
       INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary, after_values)
       VALUES ($2, $3, $4, 'media.uploaded', 'media', $1, $5, jsonb_build_object('size_bytes', $6::bigint))
     )
     UPDATE public.media_assets SET status = 'processing', last_used_at = now() WHERE id = $1
     RETURNING *`,
    [mediaId, upload.workspace_id, member.actor_id, caller.entryPoint, `Uploaded ${upload.file_name}`, stored!.sizeBytes],
  );
  return publicAsset(rows[0]);
}

// Fresh links for an upload that isn't finished yet: the hour the first ones last isn't
// enough for a large file on a slow connection, and a tool that was restarted has lost
// them. Says which parts storage already holds, so only the others are sent.
export async function renewUpload(deps: MediaDeps, caller: Caller, input: { media_id?: unknown }) {
  const mediaId = requireUuid(input.media_id, "Media");
  const { upload } = await loadUpload(deps, caller, mediaId);
  const stored = await deps.r2.listParts(upload.storage_key, upload.multipart_upload_id).catch(() => {
    throw new MediaError(409, UPLOAD_LOST);
  });
  const uploaded = stored
    .filter((p) => Number.isInteger(p.partNumber) && p.partNumber >= 1 && p.partNumber <= upload.part_count)
    .map((p) => ({ part_number: p.partNumber, etag: p.etag }))
    .sort((a, b) => a.part_number - b.part_number);
  const have = new Set(uploaded.map((p) => p.part_number));
  // Size 0: a single-part upload whose size wasn't given, so its link isn't tied to one.
  const size = Number(upload.size_bytes);
  const partSize = Number(upload.part_size);
  const missing = Array.from({ length: upload.part_count }, (_, index) => index + 1).filter((n) => !have.has(n));
  const parts = await Promise.all(
    missing.map(async (n) => ({
      part_number: n,
      url: await deps.r2.presignPart(upload.storage_key, upload.multipart_upload_id, n, UPLOAD_LINK_SECONDS, size > 0 ? partLength(size, partSize, n) : null),
    })),
  );
  await deps.sql(`UPDATE public.media_uploads SET expires_at = now() + make_interval(secs => $2) WHERE media_asset_id = $1`, [mediaId, UPLOAD_LINK_SECONDS]);
  return { media_id: mediaId, part_size: partSize, parts, uploaded, expires_in_seconds: UPLOAD_LINK_SECONDS };
}

export async function abortUpload(deps: MediaDeps, caller: Caller, input: { media_id?: unknown }) {
  const mediaId = requireUuid(input.media_id, "Media");
  const { upload } = await loadUpload(deps, caller, mediaId);
  await deps.r2.abortMultipartUpload(upload.storage_key, upload.multipart_upload_id);
  // Cancelled uploads leave no trace in the library.
  await deps.sql(`DELETE FROM public.media_assets WHERE id = $1`, [mediaId]);
  return { media_id: mediaId, status: "cancelled" };
}

export async function importMedia(
  deps: MediaDeps,
  caller: Caller,
  input: { workspace_id?: unknown; url?: unknown; name?: unknown },
) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  const url = String(input.url ?? "").trim();
  const problem = importUrlProblem(url);
  if (problem) throw new MediaError(400, problem);
  if (typeof input.name === "string" && input.name.length > MAX_FILE_NAME_LENGTH) throw new MediaError(400, `Names can be at most ${MAX_FILE_NAME_LENGTH} characters.`);
  const member = await membership(deps, caller, workspaceId, true);

  const mediaId = deps.newId();
  const lastSegment = new URL(url).pathname.split("/").pop() ?? "";
  let fromPath = lastSegment;
  try {
    fromPath = decodeURIComponent(lastSegment);
  } catch {
    // Malformed escapes like %zz: keep the raw segment; safeFileName cleans it.
  }
  fromPath = fromPath || "imported-file";
  const fileName = safeFileName(typeof input.name === "string" && input.name.trim() ? input.name : fromPath);
  const rows = await deps.sql<AssetRow>(
    `WITH asset AS (
       INSERT INTO public.media_assets
         (id, workspace_id, uploaded_by_actor_id, storage_key, file_name, display_name, mime_type,
          media_type, size_bytes, status, source_url)
       VALUES ($1, $2, $3, $4, $5, $5, 'application/octet-stream', 'video', 0, 'processing', $6)
       RETURNING *
     ), job AS (
       INSERT INTO public.media_jobs (workspace_id, media_asset_id, kind) SELECT workspace_id, id, 'import' FROM asset
     ), audit AS (
       INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary, after_values)
       SELECT workspace_id, $3, $7, 'media.import_requested', 'media', id, $8, jsonb_build_object('url', $6::text) FROM asset
     )
     SELECT * FROM asset`,
    [mediaId, workspaceId, member.actor_id, storageKey(workspaceId, mediaId, fileName), fileName, url, caller.entryPoint, `Asked to import ${fileName} from a link`],
  );
  return publicAsset(rows[0]);
}

export async function renameMedia(deps: MediaDeps, caller: Caller, input: { media_id?: unknown; name?: unknown }) {
  const mediaId = requireUuid(input.media_id, "Media");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 200) throw new MediaError(400, "Names must be 1 to 200 characters.");
  const { asset, member } = await loadAsset(deps, caller, mediaId, true);
  const rows = await deps.sql<AssetRow>(
    `WITH audit AS (
       INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary, before_values, after_values)
       VALUES ($2, $3, $4, 'media.renamed', 'media', $1, $5, jsonb_build_object('name', $6::text), jsonb_build_object('name', $7::text))
     )
     UPDATE public.media_assets SET display_name = $7 WHERE id = $1 RETURNING *`,
    [mediaId, asset.workspace_id, member.actor_id, caller.entryPoint, `Renamed media to ${name}`, asset.display_name ?? asset.file_name, name],
  );
  return publicAsset(rows[0]);
}

export async function setHidden(deps: MediaDeps, caller: Caller, input: { media_id?: unknown; hidden?: unknown }) {
  const mediaId = requireUuid(input.media_id, "Media");
  if (typeof input.hidden !== "boolean") throw new MediaError(400, "Say whether the media should be hidden (true or false).");
  const { asset, member } = await loadAsset(deps, caller, mediaId, true);
  const rows = await deps.sql<AssetRow>(
    `WITH audit AS (
       INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary)
       VALUES ($2, $3, $4, $5, 'media', $1, $6)
     )
     UPDATE public.media_assets
     SET hidden_from_library_at = CASE WHEN $7::boolean THEN coalesce(hidden_from_library_at, now()) ELSE NULL END
     WHERE id = $1 RETURNING *`,
    [
      mediaId,
      asset.workspace_id,
      member.actor_id,
      caller.entryPoint,
      input.hidden ? "media.hidden" : "media.unhidden",
      `${input.hidden ? "Hid" : "Restored"} ${asset.display_name ?? asset.file_name} ${input.hidden ? "from" : "to"} the library`,
      input.hidden,
    ],
  );
  return publicAsset(rows[0]);
}

export async function getMedia(deps: MediaDeps, caller: Caller, input: { media_id?: unknown }) {
  const mediaId = requireUuid(input.media_id, "Media");
  const { asset } = await loadAsset(deps, caller, mediaId, false);
  return publicAsset(asset);
}

export const mediaActions = {
  create_upload: createUpload,
  complete_upload: completeUpload,
  renew_upload: renewUpload,
  abort_upload: abortUpload,
  import: importMedia,
  rename: renameMedia,
  set_hidden: setHidden,
  get: getMedia,
} as const;
