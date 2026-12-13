// Brings a file in from a link someone gave us, straight into storage, a few parts at a time.
// Like relay.ts, it runs on Cloudflare so the bytes never pass through AWS, which charges
// for every GB it sends on. The worker on AWS still decides everything: it checks the plan's
// limits, starts the upload in storage, signs a link for each part and finishes the upload.
// This fetches byte ranges from the link and puts each one to its signed link.
//
// The link is whatever a person or an AI typed, so every hop is checked the same way the
// worker checks it (https only, no private or local addresses, no logins in the link), and
// redirects are followed by hand so each one is checked too.
import { importUrlProblem } from "../../../../backend/lib/media/rules";

const MAX_REDIRECTS = 5;
const MAX_PARTS_PER_CALL = 64;
const DEFAULT_LEG_MS = 90_000;
const MAX_LEG_MS = 4 * 60_000;
const MIN_PART_BYTES = 5 * 1024 * 1024;
const STORAGE_HOST = /^[a-z0-9-]+\.r2\.cloudflarestorage\.com$/;
const AGENT = "PostSocial-MediaImport/1.0";

type Fetch = typeof fetch;
export type FixedLength = (length: number) => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };
type Deps = { fetch: Fetch; now: () => number; fixedLength?: FixedLength };

type Refused = { status: "failed"; at: "link" | "storage"; http: number; message: string };

// Follows redirects by hand, checking each address before asking it for the byte range.
async function fetchRange(deps: Deps, link: string, start: number, end: number): Promise<{ response: Response; url: string } | Refused> {
  let url = link;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const problem = importUrlProblem(url);
    if (problem) return { status: "failed", at: "link", http: 0, message: problem };
    let response: Response;
    try {
      response = await deps.fetch(url, { redirect: "manual", headers: { Range: `bytes=${start}-${end}`, "User-Agent": AGENT } });
    } catch {
      return { status: "failed", at: "link", http: 0, message: "The link could not be downloaded." };
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => undefined);
      if (!location) return { status: "failed", at: "link", http: response.status, message: "The link redirected without saying where to." };
      try {
        url = new URL(location, url).toString();
      } catch {
        return { status: "failed", at: "link", http: response.status, message: "The link redirected somewhere that isn't a valid link." };
      }
      continue;
    }
    return { response, url };
  }
  return { status: "failed", at: "link", http: 0, message: "The link redirected too many times." };
}

// "bytes 0-0/12345" -> { start: 0, end: 0, total: 12345 }
function contentRange(response: Response) {
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("content-range")?.trim() ?? "");
  return match ? { start: Number(match[1]), end: Number(match[2]), total: Number(match[3]) } : null;
}

export type InspectResult =
  // ranges: the link's host sends any stretch of the file that is asked for, with the file's
  // size. Without that the file can't be brought in part by part.
  | { status: "ok"; url: string; content_type: string; size: number | null; ranges: boolean }
  | Refused;

// What the link leads to, from its first byte.
export async function inspect(input: { source_url?: unknown }, deps: Deps): Promise<InspectResult> {
  const got = await fetchRange(deps, String(input?.source_url ?? ""), 0, 0);
  if ("status" in got) return got;
  const { response, url } = got;
  await response.body?.cancel().catch(() => undefined);
  if (!response.ok) return { status: "failed", at: "link", http: response.status, message: `The link could not be downloaded (the website answered ${response.status}).` };
  const range = response.status === 206 ? contentRange(response) : null;
  const whole = Number(response.headers.get("content-length") ?? NaN);
  return {
    status: "ok",
    url,
    content_type: response.headers.get("content-type") ?? "",
    size: range ? range.total : Number.isSafeInteger(whole) && whole > 0 ? whole : null,
    ranges: Boolean(range && range.start === 0 && range.end === 0),
  };
}

export type ImportRequest = {
  source_url: string;
  size: number; // the whole file's size, from inspect
  part_size: number; // every part but the last is this long
  parts: Array<{ part_number: number; url: string }>; // signed links to put each part to
  max_ms?: number;
};

export type ImportResult =
  // The parts stored by this call, in order; fewer than asked for when time ran out.
  | { status: "copied"; parts: Array<{ part_number: number; etag: string }> }
  | (Refused & { parts: Array<{ part_number: number; etag: string }> });

export function importProblem(input: Partial<ImportRequest> | null | undefined): string | null {
  if (!input || typeof input !== "object") return "Send a JSON body.";
  const link = importUrlProblem(String(input.source_url ?? ""));
  if (link) return link;
  if (!Number.isSafeInteger(input.size) || (input.size as number) <= 0) return "size must be the file's size in bytes.";
  if (!Number.isSafeInteger(input.part_size) || (input.part_size as number) < MIN_PART_BYTES) return "part_size is too small.";
  const partCount = Math.ceil((input.size as number) / (input.part_size as number));
  if (!Array.isArray(input.parts) || input.parts.length === 0 || input.parts.length > MAX_PARTS_PER_CALL) return `Send 1 to ${MAX_PARTS_PER_CALL} parts.`;
  for (const part of input.parts) {
    if (!part || !Number.isInteger(part.part_number) || part.part_number < 1 || part.part_number > partCount) return "A part's number is outside the file.";
    let url: URL;
    try {
      url = new URL(String(part.url));
    } catch {
      return "A part's link is not valid.";
    }
    // Parts go to Post Social's storage and nowhere else.
    if (url.protocol !== "https:" || url.username || url.password || !STORAGE_HOST.test(url.hostname)) return "Each part must go to a signed link in Post Social's storage.";
  }
  return null;
}

export async function importParts(input: ImportRequest, deps: Deps): Promise<ImportResult> {
  const started = deps.now();
  const legMs = typeof input.max_ms === "number" && input.max_ms > 0 ? Math.min(input.max_ms, MAX_LEG_MS) : DEFAULT_LEG_MS;
  const stored: Array<{ part_number: number; etag: string }> = [];
  const failed = (refusal: Omit<Refused, "status">): ImportResult => ({ status: "failed", ...refusal, parts: stored });

  for (const part of input.parts) {
    if (stored.length && deps.now() - started >= legMs) break;
    const start = (part.part_number - 1) * input.part_size;
    const end = Math.min(start + input.part_size, input.size) - 1;
    const length = end - start + 1;
    const got = await fetchRange(deps, input.source_url, start, end);
    if ("status" in got) return failed(got);
    const { response } = got;
    const range = response.status === 206 ? contentRange(response) : null;
    // The same stretch of the same file that was inspected, or nothing is stored.
    if (!range || range.start !== start || range.end !== end || range.total !== input.size || !response.body) {
      await response.body?.cancel().catch(() => undefined);
      return failed({ at: "link", http: response.status, message: response.ok ? "The file at the link changed, or its website stopped sending it in parts." : `The link could not be downloaded (the website answered ${response.status}).` });
    }

    let body: BodyInit;
    if (deps.fixedLength) {
      // Carries exactly this part's bytes: a website that sends more or fewer breaks the upload.
      const pipe = deps.fixedLength(length);
      void response.body.pipeTo(pipe.writable).catch(() => undefined);
      body = pipe.readable;
    } else {
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== length) return failed({ at: "link", http: response.status, message: "The link's website sent a different amount than it said." });
      body = bytes;
    }
    let put: Response;
    try {
      put = await deps.fetch(part.url, { method: "PUT", headers: { "Content-Length": String(length) }, body });
    } catch {
      return failed({ at: "storage", http: 0, message: "The part could not be stored." });
    }
    const etag = put.headers.get("etag");
    await put.body?.cancel().catch(() => undefined);
    if (!put.ok || !etag) return failed({ at: "storage", http: put.status, message: "The part could not be stored." });
    stored.push({ part_number: part.part_number, etag });
  }
  return { status: "copied", parts: stored };
}
