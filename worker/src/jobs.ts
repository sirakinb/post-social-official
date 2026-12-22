// Runs background media jobs claimed from public.media_jobs.
import type { R2 } from "../../backend/lib/media/r2";
import type { Sql } from "../../backend/lib/media/service";
import type { ProbeOutcome } from "../../backend/lib/media/probe-result";
import { fileLimit, overFileLimit } from "../../backend/lib/media/file-limit";
import { IMAGE_TOO_LARGE, IMPORT_TOO_LARGE, STANDARD_FILE_BYTES, UPLOAD_LINK_SECONDS, linkMimeType, mediaTypeFor, partLength, planParts, type MediaType } from "../../backend/lib/media/rules";
import type { RelayImport } from "./publish/relay";
import { ImportError, type Download } from "./safe-fetch";

export type WorkerDeps = {
  sql: Sql;
  r2: R2;
  probe: (key: string, sizeBytes: number, expected: MediaType | null) => Promise<ProbeOutcome>;
  download: (url: string, signal: AbortSignal) => Promise<Download>;
  // Brings a link's file in from Cloudflare instead of through here (publish/relay.ts).
  // Absent when the relay isn't set up.
  relayImport?: RelayImport;
  // Rewraps a checked MOV as MP4 next to it (remux.ts); null when that didn't work.
  remux?: (key: string, fileName: string, videoFormat: string | undefined) => Promise<{ key: string; fileName: string; sizeBytes: number } | null>;
  log: (message: string, details?: Record<string, unknown>) => void;
};

type Job = { id: string; workspace_id: string; media_asset_id: string; kind: "probe" | "import"; attempt_count: number; max_attempts: number };
type Asset = { id: string; storage_key: string; size_bytes: string | number; media_type: MediaType; mime_type: string; source_url: string | null; file_name: string };

// Retries ran out on our side, not because of the file.
const KEPT_FAILING = `Processing kept failing. Try uploading the file again, and if it fails again, contact support.`;
const IMPORT_TIMEOUT_MS = 30 * 60 * 1000;
// Through the relay a file can be 20 GB: long enough for that from a slow website. The
// job's claim is renewed all the while.
const RELAY_IMPORT_TIMEOUT_MS = 3 * 60 * 60 * 1000;
// Parts asked of the relay in one call (about 1 GB of a large file).
const RELAY_PARTS_PER_CALL = 16;
const UNSUPPORTED_LINK = "The link is not a supported video or image. Use MP4, MOV or WebM video, or JPEG, PNG or WebP images.";
const PART_BYTES = 16 * 1024 * 1024;

// Claims and runs one job. Returns false when nothing was due. The claim is short and
// renewed while the job runs, so if the worker dies (out of memory, a deploy) another
// slot picks the job up within minutes instead of the job looking stuck.
export async function runNextJob(deps: WorkerDeps, leaseSeconds = 3 * 60, renewEveryMs = 60_000): Promise<boolean> {
  const [job] = await deps.sql<Job>(`SELECT * FROM public.claim_media_job($1)`, [leaseSeconds]);
  if (!job) return false;
  const renew = setInterval(() => {
    deps
      .sql(`UPDATE public.media_jobs SET lease_expires_at = now() + make_interval(secs => $3) WHERE id = $1 AND attempt_count = $2 AND state = 'running'`, [job.id, job.attempt_count, leaseSeconds])
      .catch((error) => deps.log("lease renewal failed", { job: job.id, error: (error as Error).message }));
  }, renewEveryMs);
  try {
    return await runClaimed(deps, job);
  } finally {
    clearInterval(renew);
  }
}

async function runClaimed(deps: WorkerDeps, job: Job): Promise<boolean> {
  const [asset] = await deps.sql<Asset>(`SELECT * FROM public.media_assets WHERE id = $1`, [job.media_asset_id]);
  if (!asset) {
    await finishJob(deps, job, "complete", null);
    return true;
  }
  // Reclaimed after its worker died on every attempt (e.g. a file that exhausts memory):
  // stop instead of crashing the worker again.
  if (job.attempt_count > job.max_attempts) {
    await failAsset(deps, job, asset, KEPT_FAILING);
    await finishJob(deps, job, "failed", "The worker stopped during every attempt.");
    deps.log("job abandoned", { job: job.id, attempt: job.attempt_count });
    return true;
  }
  deps.log("job started", { job: job.id, kind: job.kind, attempt: job.attempt_count });
  try {
    if (job.kind === "import") await runImport(deps, job, asset);
    await runProbe(deps, job, { ...asset, ...(await reload(deps, asset.id)) });
    await finishJob(deps, job, "complete", null);
    deps.log("job finished", { job: job.id });
  } catch (error) {
    const permanent = error instanceof ImportError ? error.permanent : error instanceof PermanentError;
    const reason = error instanceof Error ? error.message : String(error);
    if (permanent || job.attempt_count >= job.max_attempts) {
      await failAsset(deps, job, asset, permanent ? reason : KEPT_FAILING);
      await finishJob(deps, job, "failed", reason);
    } else {
      await finishJob(deps, job, "retry_wait", reason);
    }
    deps.log("job error", { job: job.id, permanent, reason });
  }
  return true;
}

class PermanentError extends Error {}

async function reload(deps: WorkerDeps, id: string) {
  const [fresh] = await deps.sql<Asset>(`SELECT * FROM public.media_assets WHERE id = $1`, [id]);
  return fresh;
}

// SQL condition: this worker still holds the job. If its lease expired and another worker
// claimed the job, attempt_count moved on and every write below becomes a no-op.
const OWNS_JOB = `EXISTS (SELECT 1 FROM public.media_jobs WHERE id = $JOB AND attempt_count = $ATTEMPT AND state = 'running')`;

function owns(jobParam: number, attemptParam: number) {
  return OWNS_JOB.replace("$JOB", `$${jobParam}`).replace("$ATTEMPT", `$${attemptParam}`);
}

async function stillOwns(deps: WorkerDeps, job: Job) {
  const rows = await deps.sql<{ owns: boolean }>(`SELECT ${owns(1, 2)} AS owns`, [job.id, job.attempt_count]);
  return rows[0]?.owns === true;
}

async function finishJob(deps: WorkerDeps, job: Job, state: "complete" | "failed" | "retry_wait", error: string | null) {
  // Back off 1, 4, 9... minutes between retries.
  await deps.sql(
    `UPDATE public.media_jobs
     SET state = $2, last_error = $3, lease_expires_at = NULL,
         next_attempt_at = CASE WHEN $2 = 'retry_wait' THEN now() + make_interval(mins => attempt_count * attempt_count) ELSE next_attempt_at END
     WHERE id = $1 AND attempt_count = $4 AND state = 'running'`,
    [job.id, state, error, job.attempt_count],
  );
}

async function failAsset(deps: WorkerDeps, job: Job, asset: Asset, reason: string) {
  // Never touch a file another worker's newer attempt may be producing.
  if (!(await stillOwns(deps, job))) return;
  await deps.r2.delete(asset.storage_key).catch(() => undefined);
  await deps.sql(
    `WITH ok AS (SELECT 1 WHERE ${owns(5, 6)}),
     audit AS (
       INSERT INTO public.audit_events (workspace_id, entry_point, event_type, entity_type, entity_id, summary, after_values)
       SELECT $2, 'worker', 'media.failed', 'media', $1, $3, jsonb_build_object('reason', $4::text) FROM ok
     )
     UPDATE public.media_assets SET status = 'failed', failure_reason = $4 WHERE id = $1 AND EXISTS (SELECT 1 FROM ok)`,
    [asset.id, job.workspace_id, `Could not process ${asset.file_name}`, reason, job.id, job.attempt_count],
  );
}

async function runProbe(deps: WorkerDeps, job: Job, asset: Asset) {
  const size = Number(asset.size_bytes);
  const stored = await deps.r2.head(asset.storage_key);
  if (!stored) throw new PermanentError("The file is missing from storage. Upload it again.");
  const outcome = await deps.probe(asset.storage_key, size, job.kind === "import" ? null : asset.media_type);
  if (!outcome.ok) throw new PermanentError(outcome.reason);
  // What the file really is decides, whatever the upload or the link said it was.
  if (outcome.mediaType === "image" && size > STANDARD_FILE_BYTES) throw new PermanentError(IMAGE_TOO_LARGE);
  // MOV (iPhones) becomes MP4, which every platform takes. The MOV stays if that fails. A
  // MOV over 1 GB is left alone: only YouTube takes a file that size, and it takes MOV.
  const rewrap = outcome.mimeType === "video/quicktime" && size <= STANDARD_FILE_BYTES;
  const mp4 = rewrap && deps.remux ? await deps.remux(asset.storage_key, asset.file_name, outcome.videoFormat) : null;
  const file = mp4 ?? { key: asset.storage_key, fileName: asset.file_name, sizeBytes: size };
  const updated = await deps.sql<{ id: string }>(
    `WITH ok AS (SELECT 1 WHERE ${owns(9, 10)}),
     audit AS (
       INSERT INTO public.audit_events (workspace_id, entry_point, event_type, entity_type, entity_id, summary, after_values)
       SELECT $2, 'worker', 'media.ready', 'media', $1, $3,
              jsonb_build_object('width', $6::int, 'height', $7::int, 'duration_seconds', $8::numeric) FROM ok
     )
     UPDATE public.media_assets
     SET status = 'ready', failure_reason = NULL, mime_type = $4, media_type = $5,
         width = $6, height = $7, duration_seconds = $8,
         storage_key = $11, file_name = $12, size_bytes = $13
     WHERE id = $1 AND EXISTS (SELECT 1 FROM ok)
     RETURNING id`,
    [asset.id, job.workspace_id, `${asset.file_name} is ready to use`, mp4 ? "video/mp4" : outcome.mimeType, outcome.mediaType, outcome.width, outcome.height, outcome.durationSeconds, job.id, job.attempt_count, file.key, file.fileName, file.sizeBytes],
  );
  if (mp4) {
    // Another worker took the job over: its copy wins, drop ours. Otherwise the MOV goes.
    if (!updated.length) await deps.r2.delete(mp4.key).catch(() => undefined);
    else await deps.r2.delete(asset.storage_key).catch(() => undefined);
    deps.log(updated.length ? "mov rewrapped as mp4" : "mov rewrap discarded", { media: asset.id });
  }
}

// Brings the link's file in through the relay on Cloudflare, so the bytes don't pass through
// here (AWS charges for every GB sent on to storage). Returns false when the relay can't do
// this one (it is down, or the website doesn't send files in parts), leaving it to the
// download below, which is limited to 1 GB.
async function importViaRelay(deps: WorkerDeps, job: Job, asset: Asset): Promise<boolean> {
  const relay = deps.relayImport!;
  const found = await relay.inspect(asset.source_url!).catch(() => null);
  if (!found || found.status !== "ok" || !found.ranges || !found.size) return false;
  const size = found.size;
  const mimeType = linkMimeType(found.content_type, asset.file_name, asset.source_url!);
  const mediaType = mediaTypeFor(mimeType);
  if (!mediaType) throw new ImportError(UNSUPPORTED_LINK);
  const tooLarge = overFileLimit(await fileLimit(deps.sql, job.workspace_id), size);
  if (tooLarge) throw new ImportError(tooLarge);
  if (mediaType === "image" && size > STANDARD_FILE_BYTES) throw new ImportError(IMAGE_TOO_LARGE);
  await assertStorage(deps, job.workspace_id, size);

  const { partSize, partCount } = planParts(size);
  const uploadId = await deps.r2.createMultipartUpload(asset.storage_key, mimeType);
  const stored = new Map<number, string>();
  const deadline = Date.now() + RELAY_IMPORT_TIMEOUT_MS;
  try {
    while (stored.size < partCount) {
      if (Date.now() > deadline) throw new ImportError("The download took too long.", false);
      const next = Array.from({ length: partCount }, (_, index) => index + 1).filter((n) => !stored.has(n)).slice(0, RELAY_PARTS_PER_CALL);
      const parts = await Promise.all(next.map(async (n) => ({ part_number: n, url: await deps.r2.presignPart(asset.storage_key, uploadId, n, UPLOAD_LINK_SECONDS, partLength(size, partSize, n)) })));
      const leg = await relay.parts({ sourceUrl: found.url, size, partSize, parts }).catch(() => null);
      const before = stored.size;
      for (const part of leg?.parts ?? []) if (next.includes(part.part_number) && part.etag) stored.set(part.part_number, part.etag);
      if (leg?.status === "copied" && stored.size > before) continue;
      // Nothing stored yet and small enough for the download below: let it try.
      if (!stored.size && size <= STANDARD_FILE_BYTES) {
        await deps.r2.abortMultipartUpload(asset.storage_key, uploadId).catch(() => undefined);
        return false;
      }
      throw new ImportError(leg?.status === "failed" && leg.at === "link" ? leg.message : "The link could not be downloaded.", false);
    }
    await deps.r2.completeMultipartUpload(asset.storage_key, uploadId, [...stored].sort((a, b) => a[0] - b[0]).map(([partNumber, etag]) => ({ partNumber, etag })));
  } catch (error) {
    await deps.r2.abortMultipartUpload(asset.storage_key, uploadId).catch(() => undefined);
    throw error;
  }
  await recordImported(deps, job, asset, mimeType, mediaType, size);
  return true;
}

// Checks the limit and records the real size in one statement. assert_within_limit locks
// the workspace's storage counter until this commits, so two imports finishing together
// are counted one after the other and cannot both slip under the limit.
async function recordImported(deps: WorkerDeps, job: Job, asset: Asset, mimeType: string, mediaType: MediaType, total: number) {
  try {
    const recorded = await deps.sql<{ id: string }>(
      `WITH lim AS (SELECT public.assert_within_limit($5, 'media_storage_bytes', $4))
       UPDATE public.media_assets SET mime_type = $2, media_type = $3, size_bytes = $4, last_used_at = now()
       FROM lim WHERE media_assets.id = $1 AND ${owns(6, 7)}
       RETURNING media_assets.id`,
      [asset.id, mimeType, mediaType, total, job.workspace_id, job.id, job.attempt_count],
    );
    if (!recorded.length) throw new Error("Lost this job to another worker.");
  } catch (error) {
    await deps.r2.delete(asset.storage_key).catch(() => undefined);
    throw planLimitError(error) ?? error;
  }
}

async function runImport(deps: WorkerDeps, job: Job, asset: Asset) {
  if (!asset.source_url) throw new PermanentError("This import has no link.");
  if (deps.relayImport && (await importViaRelay(deps, job, asset))) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IMPORT_TIMEOUT_MS);
  let uploadId: string | null = null;
  let download: Download | null = null;
  try {
    download = await deps.download(asset.source_url, controller.signal);
    const { response } = download;
    const mimeType = linkMimeType(response.headers.get("content-type") ?? "", asset.file_name, asset.source_url);
    const mediaType = mediaTypeFor(mimeType);
    if (!mediaType) {
      throw new ImportError(UNSUPPORTED_LINK);
    }
    // 1 GB on every plan when the file comes through here (see IMPORT_TOO_LARGE).
    const tooLarge = (bytes: number) => {
      if (bytes > STANDARD_FILE_BYTES) throw new ImportError(IMPORT_TOO_LARGE);
    };
    const announced = Number(response.headers.get("content-length") ?? NaN);
    if (Number.isFinite(announced)) tooLarge(announced);
    // Early answer when the size is known; the binding check happens below with the real size.
    if (Number.isFinite(announced)) await assertStorage(deps, job.workspace_id, announced);
    if (!response.body) throw new ImportError("The link returned no file.");

    uploadId = await deps.r2.createMultipartUpload(asset.storage_key, mimeType);
    const parts: Array<{ partNumber: number; etag: string }> = [];
    let buffer = new Uint8Array(PART_BYTES);
    let filled = 0;
    let total = 0;
    const flush = async () => {
      if (filled === 0) return;
      parts.push({ partNumber: parts.length + 1, etag: await deps.r2.uploadPart(asset.storage_key, uploadId!, parts.length + 1, buffer.slice(0, filled)) });
      filled = 0;
    };
    for await (const chunk of response.body as AsyncIterable<Uint8Array>) {
      total += chunk.byteLength;
      tooLarge(total);
      let offset = 0;
      while (offset < chunk.byteLength) {
        const take = Math.min(PART_BYTES - filled, chunk.byteLength - offset);
        buffer.set(chunk.subarray(offset, offset + take), filled);
        filled += take;
        offset += take;
        if (filled === PART_BYTES) {
          await flush();
          buffer = new Uint8Array(PART_BYTES);
        }
      }
    }
    await flush();
    if (total === 0) throw new ImportError("The link returned an empty file.");
    await deps.r2.completeMultipartUpload(asset.storage_key, uploadId, parts);
    uploadId = null;

    await recordImported(deps, job, asset, mimeType, mediaType, total);
  } catch (error) {
    if (uploadId) await deps.r2.abortMultipartUpload(asset.storage_key, uploadId).catch(() => undefined);
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timer);
    await download?.response.body?.cancel().catch(() => undefined);
    await download?.close();
  }
}

function planLimitError(error: unknown) {
  const plain = String((error as Error)?.message ?? "").match(/Your .* plan allows .*?limit\./)?.[0];
  return plain ? new ImportError(plain) : null;
}

async function assertStorage(deps: WorkerDeps, workspaceId: string, adding: number) {
  try {
    await deps.sql(`SELECT public.assert_within_limit($1, 'media_storage_bytes', $2)`, [workspaceId, adding]);
  } catch (error) {
    throw planLimitError(error) ?? error;
  }
}
