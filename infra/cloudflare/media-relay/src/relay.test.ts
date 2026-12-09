// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHUNK_BYTES, copy, requestProblem, type CopyRequest } from "./relay";

const SOURCE = "https://abc123.r2.cloudflarestorage.com/postsocial-media-dev/workspaces/w/media/m/episode.mp4?X-Amz-Signature=s";
const UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=u1";
const request = (overrides: Partial<CopyRequest> = {}): CopyRequest => ({ source_url: SOURCE, upload_url: UPLOAD, size: 3 * CHUNK_BYTES + 10, offset: 0, authorization: "Bearer t", ...overrides });

// Storage that answers ranges, and an upload session that keeps what it is sent.
function world(size: number, options: { keepOnly?: number; failAt?: number; sourceStatus?: number } = {}) {
  const puts: Array<{ range: string; length: string; auth: string | null; bytes: number }> = [];
  let clock = 0;
  const fetcher = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const headers = new Headers(init.headers);
    clock += 1000;
    if (url === SOURCE) {
      if (options.sourceStatus) return new Response("no", { status: options.sourceStatus });
      const [, from, to] = /bytes=(\d+)-(\d+)/.exec(headers.get("range") ?? "")!;
      return new Response(new Uint8Array(Number(to) - Number(from) + 1), { status: 206 });
    }
    const [, from, to] = /bytes (\d+)-(\d+)\//.exec(headers.get("content-range") ?? "")!;
    const sent = init.body instanceof ArrayBuffer ? init.body.byteLength : -1;
    puts.push({ range: headers.get("content-range")!, length: headers.get("content-length")!, auth: headers.get("authorization"), bytes: sent });
    if (options.failAt === puts.length) return new Response('{"error":{"message":"quotaExceeded"}}', { status: 403 });
    if (Number(to) === size - 1) return Response.json({ id: "yt-1" }, { status: 200 });
    const kept = options.keepOnly !== undefined && puts.length === 1 ? Number(from) + options.keepOnly : Number(to) + 1;
    return new Response(null, { status: 308, headers: kept > 0 ? { range: `bytes=0-${kept - 1}` } : {} });
  }) as typeof fetch;
  return { deps: { fetch: fetcher, now: () => clock }, puts };
}

describe("the media relay's checks", () => {
  it("only moves bytes from our storage to a YouTube upload", () => {
    expect(requestProblem(request())).toBeNull();
    expect(requestProblem(request({ source_url: "https://evil.example/file.mp4" }))).toMatch(/storage/);
    expect(requestProblem(request({ source_url: "https://r2.cloudflarestorage.com.evil.example/x" }))).toMatch(/storage/);
    expect(requestProblem(request({ source_url: SOURCE.replace("https:", "http:") }))).toMatch(/storage/);
    expect(requestProblem(request({ upload_url: "https://evil.example/upload/youtube/v3/videos" }))).toMatch(/YouTube/);
    expect(requestProblem(request({ upload_url: "https://www.googleapis.com/drive/v3/files" }))).toMatch(/YouTube/);
    expect(requestProblem(request({ upload_url: "https://user:pw@www.googleapis.com/upload/youtube/v3/videos" }))).toMatch(/YouTube/);
  });

  it("refuses sizes and positions that make no sense, and header tricks", () => {
    expect(requestProblem(request({ size: 0 }))).toMatch(/size/);
    expect(requestProblem(request({ offset: -1 }))).toMatch(/offset/);
    expect(requestProblem(request({ size: 10, offset: 10 }))).toMatch(/offset/);
    expect(requestProblem(request({ authorization: "Bearer t\r\nX-Other: 1" }))).toMatch(/authorization/);
    expect(requestProblem(null)).toMatch(/JSON/);
  });
});

describe("copying a stored file into an upload", () => {
  const size = 3 * CHUNK_BYTES + 10;

  it("sends every chunk with its exact range and finishes with the destination's answer", async () => {
    const { deps, puts } = world(size);
    expect(await copy(request(), deps)).toEqual({ status: "done", offset: size, response: { id: "yt-1" } });
    expect(puts.map((p) => p.range)).toEqual([
      `bytes 0-${CHUNK_BYTES - 1}/${size}`,
      `bytes ${CHUNK_BYTES}-${2 * CHUNK_BYTES - 1}/${size}`,
      `bytes ${2 * CHUNK_BYTES}-${3 * CHUNK_BYTES - 1}/${size}`,
      `bytes ${3 * CHUNK_BYTES}-${size - 1}/${size}`,
    ]);
    expect(puts.at(-1)).toMatchObject({ length: "10", bytes: 10, auth: "Bearer t" });
  });

  it("stops at its size limit and says where it got to, so the next call carries on", async () => {
    const { deps, puts } = world(size);
    expect(await copy(request({ max_bytes: 2 * CHUNK_BYTES }), deps)).toEqual({ status: "copied", offset: 2 * CHUNK_BYTES });
    expect(puts).toHaveLength(2);
    expect(await copy(request({ offset: 2 * CHUNK_BYTES }), deps)).toMatchObject({ status: "done" });
  });

  it("stops at its time limit", async () => {
    const { deps, puts } = world(size);
    // Each fetch takes a second here: two chunks fit in three seconds.
    expect(await copy(request({ max_ms: 3000 }), deps)).toEqual({ status: "copied", offset: 2 * CHUNK_BYTES });
    expect(puts).toHaveLength(2);
  });

  it("carries on from what the destination kept, not from what was sent", async () => {
    const { deps, puts } = world(size, { keepOnly: 1024 });
    await copy(request({ max_bytes: 2 * CHUNK_BYTES }), deps);
    expect(puts[1].range).toBe(`bytes 1024-${1024 + CHUNK_BYTES - 1}/${size}`);
  });

  it("reports a refusal with the last position confirmed, and a storage failure as its own", async () => {
    const refused = world(size, { failAt: 2 });
    expect(await copy(request(), refused.deps)).toEqual({ status: "failed", offset: CHUNK_BYTES, at: "destination", http: 403, message: '{"error":{"message":"quotaExceeded"}}' });
    const gone = world(size, { sourceStatus: 403 });
    expect(await copy(request(), gone.deps)).toEqual({ status: "failed", offset: 0, at: "source", http: 403, message: "The stored file could not be read." });
    expect(gone.puts).toHaveLength(0);
  });
});
