// Copies a stretch of a stored file into a resumable upload, a chunk at a time. It runs on
// Cloudflare, next to the storage, because Cloudflare doesn't charge for data going out and
// AWS (where the worker runs) does: 9 cents a GB, which is real money for a 10 GB video.
//
// The worker on AWS still starts the upload, holds the account's access and finishes the
// post. This only moves bytes, and only between the two places it is allowed to: a signed
// link to our storage, and an upload session at YouTube. One call copies for a limited time
// and says how far it got; the destination keeps count, so a call that is cut off is simply
// asked again.

export const CHUNK_BYTES = 32 * 1024 * 1024; // a multiple of 256 KiB, as YouTube requires
const DEFAULT_LEG_MS = 90_000;
const MAX_LEG_MS = 4 * 60_000;
const DEFAULT_LEG_BYTES = 2 * 1024 * 1024 * 1024;

export type CopyRequest = {
  source_url: string; // a signed GET link to the stored file
  upload_url: string; // the resumable upload session
  size: number; // the whole file's size in bytes
  offset: number; // the next byte the destination needs
  authorization?: string; // sent with each chunk, e.g. "Bearer …"
  max_ms?: number;
  max_bytes?: number;
};

export type CopyResult =
  // Stopped at the time or size limit with more to send (or all sent, not yet confirmed).
  | { status: "copied"; offset: number }
  // The destination has the whole file; `response` is what it answered.
  | { status: "done"; offset: number; response: unknown }
  // A chunk failed. `offset` is the last byte count the destination confirmed.
  | { status: "failed"; offset: number; at: "source" | "destination"; http: number; message: string };

// Where bytes may come from and go to. With these, a caller that knows the secret still
// can't use the relay to read anything it doesn't already hold a link to, or send it anywhere
// but an upload it started at YouTube.
const SOURCE_HOST = /^[a-z0-9-]+\.r2\.cloudflarestorage\.com$/;
const DESTINATIONS: Array<{ host: string; path: RegExp }> = [{ host: "www.googleapis.com", path: /^\/upload\/youtube\/v3\/videos$/ }];

function httpsUrl(value: unknown): URL | null {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" && !url.username && !url.password && (!url.port || url.port === "443") ? url : null;
  } catch {
    return null;
  }
}

export function requestProblem(input: Partial<CopyRequest> | null | undefined): string | null {
  if (!input || typeof input !== "object") return "Send a JSON body.";
  const source = httpsUrl(input.source_url);
  if (!source || !SOURCE_HOST.test(source.hostname)) return "source_url must be a signed link to Post Social's storage.";
  const destination = httpsUrl(input.upload_url);
  if (!destination || !DESTINATIONS.some((d) => d.host === destination.hostname && d.path.test(destination.pathname))) return "upload_url must be a YouTube upload session.";
  if (!Number.isSafeInteger(input.size) || (input.size as number) <= 0) return "size must be the file's size in bytes.";
  if (!Number.isSafeInteger(input.offset) || (input.offset as number) < 0 || (input.offset as number) >= (input.size as number)) return "offset must be inside the file.";
  if (input.authorization !== undefined && (typeof input.authorization !== "string" || input.authorization.length > 4096 || /[\r\n]/.test(input.authorization))) return "authorization is not valid.";
  return null;
}

type Deps = {
  fetch: typeof fetch;
  now: () => number;
  // A stream that carries exactly `length` bytes, so the chunk is sent with its size and
  // never held in memory (Cloudflare's FixedLengthStream). Left out, the chunk is buffered.
  fixedLength?: (length: number) => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };
};

const clamp = (value: unknown, fallback: number, max: number) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(value, max) : fallback);

export async function copy(input: CopyRequest, deps: Deps): Promise<CopyResult> {
  const { size } = input;
  const started = deps.now();
  const legMs = clamp(input.max_ms, DEFAULT_LEG_MS, MAX_LEG_MS);
  const stopAt = input.offset + clamp(input.max_bytes, DEFAULT_LEG_BYTES, Number.MAX_SAFE_INTEGER);
  let offset = input.offset;

  while (offset < size && offset < stopAt && deps.now() - started < legMs) {
    const end = Math.min(offset + CHUNK_BYTES, size) - 1;
    const length = end - offset + 1;
    const source = await deps.fetch(input.source_url, { headers: { Range: `bytes=${offset}-${end}` } });
    const whole = source.status === 200 && offset === 0 && end === size - 1;
    if ((source.status !== 206 && !whole) || !source.body) {
      await source.body?.cancel().catch(() => undefined);
      return { status: "failed", offset, at: "source", http: source.status, message: "The stored file could not be read." };
    }

    let body: BodyInit;
    if (deps.fixedLength) {
      const pipe = deps.fixedLength(length);
      // A failure here surfaces through the upload below, which is what gets reported.
      void source.body.pipeTo(pipe.writable).catch(() => undefined);
      body = pipe.readable;
    } else {
      body = await source.arrayBuffer();
    }
    const put = await deps.fetch(input.upload_url, {
      method: "PUT",
      headers: { "Content-Length": String(length), "Content-Range": `bytes ${offset}-${end}/${size}`, ...(input.authorization ? { Authorization: input.authorization } : {}) },
      body,
    });
    if (put.status === 200 || put.status === 201) return { status: "done", offset: size, response: await put.json().catch(() => null) };
    if (put.status !== 308) {
      return { status: "failed", offset, at: "destination", http: put.status, message: (await put.text().catch(() => "")).slice(0, 2000) };
    }
    await put.body?.cancel().catch(() => undefined);
    // The destination says how much it has; it may have kept less than was sent.
    const range = put.headers.get("range");
    const confirmed = range ? Number(range.split("-")[1]) + 1 : offset;
    if (!Number.isSafeInteger(confirmed) || confirmed <= offset) {
      return { status: "failed", offset, at: "destination", http: 308, message: "The upload did not move forward." };
    }
    offset = confirmed;
  }
  return { status: "copied", offset };
}
