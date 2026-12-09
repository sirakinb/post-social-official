// @vitest-environment node
import { describe, expect, it } from "vitest";
import { importParts, importProblem, inspect, type ImportRequest } from "./import";

const MB = 1024 * 1024;
const LINK = "https://cdn.example.com/episode.mp4";
const part = (n: number) => ({ part_number: n, url: `https://abc123.r2.cloudflarestorage.com/postsocial-media-dev/k?partNumber=${n}&X-Amz-Signature=s` });
const request = (overrides: Partial<ImportRequest> = {}): ImportRequest => ({ source_url: LINK, size: 2 * 8 * MB + 10, part_size: 8 * MB, parts: [part(1), part(2), part(3)], ...overrides });

// A website that serves the file in ranges, and storage that keeps each part it is sent.
function world(size: number, options: { redirectTo?: string; noRanges?: boolean; grewTo?: number; storageFailsAt?: number; status?: number } = {}) {
  const asked: string[] = [];
  const stored: Array<{ part: string; bytes: number; length: string | null }> = [];
  let clock = 0;
  const fetcher = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const headers = new Headers(init.headers);
    clock += 1000;
    if (url.hostname.endsWith(".r2.cloudflarestorage.com")) {
      const sent = init.body instanceof ArrayBuffer ? init.body.byteLength : -1;
      stored.push({ part: url.searchParams.get("partNumber")!, bytes: sent, length: headers.get("content-length") });
      return stored.length === options.storageFailsAt ? new Response("no", { status: 403 }) : new Response(null, { status: 200, headers: { etag: `"e${url.searchParams.get("partNumber")}"` } });
    }
    asked.push(`${url.origin}${url.pathname} ${headers.get("range")}`);
    if (options.redirectTo && url.toString() === LINK) return new Response(null, { status: 302, headers: { location: options.redirectTo } });
    if (options.status) return new Response("no", { status: options.status });
    if (options.noRanges) return new Response(new Uint8Array(10), { status: 200, headers: { "content-type": "video/mp4", "content-length": String(size) } });
    const [, from, to] = /bytes=(\d+)-(\d+)/.exec(headers.get("range") ?? "")!;
    return new Response(new Uint8Array(Number(to) - Number(from) + 1), { status: 206, headers: { "content-type": "video/mp4", "content-range": `bytes ${from}-${to}/${options.grewTo ?? size}` } });
  }) as typeof fetch;
  return { deps: { fetch: fetcher, now: () => clock }, asked, stored };
}

describe("looking at a link", () => {
  it("reads the file's type and size from its first byte", async () => {
    const { deps, asked } = world(5000);
    expect(await inspect({ source_url: LINK }, deps)).toEqual({ status: "ok", url: LINK, content_type: "video/mp4", size: 5000, ranges: true });
    expect(asked).toEqual(["https://cdn.example.com/episode.mp4 bytes=0-0"]);
  });

  it("follows a redirect and says where the file really is", async () => {
    const { deps } = world(5000, { redirectTo: "https://files.example.net/real.mp4" });
    expect(await inspect({ source_url: LINK }, deps)).toMatchObject({ status: "ok", url: "https://files.example.net/real.mp4", size: 5000 });
  });

  it("refuses private addresses, including one a redirect points to, without asking them", async () => {
    const direct = world(5000);
    expect(await inspect({ source_url: "https://169.254.169.254/latest/meta-data" }, direct.deps)).toMatchObject({ status: "failed", at: "link", message: "Links to private or local network addresses cannot be imported." });
    expect(await inspect({ source_url: "http://cdn.example.com/a.mp4" }, direct.deps)).toMatchObject({ status: "failed", message: "Only https links can be imported." });
    expect(direct.asked).toEqual([]);
    const hop = world(5000, { redirectTo: "https://localhost/secret" });
    expect(await inspect({ source_url: LINK }, hop.deps)).toMatchObject({ status: "failed", at: "link", message: "Links to private or local network addresses cannot be imported." });
    expect(hop.asked).toHaveLength(1);
  });

  it("says when a website doesn't send files in parts, or refuses", async () => {
    expect(await inspect({ source_url: LINK }, world(5000, { noRanges: true }).deps)).toMatchObject({ status: "ok", size: 5000, ranges: false });
    expect(await inspect({ source_url: LINK }, world(5000, { status: 404 }).deps)).toMatchObject({ status: "failed", http: 404 });
  });
});

describe("the import's checks", () => {
  it("only stores parts in our storage", () => {
    expect(importProblem(request())).toBeNull();
    expect(importProblem(request({ parts: [{ part_number: 1, url: "https://evil.example/part" }] }))).toMatch(/storage/);
    expect(importProblem(request({ parts: [{ part_number: 1, url: part(1).url.replace("https:", "http:") }] }))).toMatch(/storage/);
  });

  it("refuses bad links, sizes and part numbers", () => {
    expect(importProblem(request({ source_url: "https://10.0.0.5/a.mp4" }))).toMatch(/private/);
    expect(importProblem(request({ size: 0 }))).toMatch(/size/);
    expect(importProblem(request({ part_size: 1024 }))).toMatch(/part_size/);
    expect(importProblem(request({ parts: [part(4)] }))).toMatch(/outside the file/);
    expect(importProblem(request({ parts: [] }))).toMatch(/1 to 64/);
    expect(importProblem(request({ parts: Array.from({ length: 65 }, () => part(1)) }))).toMatch(/1 to 64/);
  });
});

describe("bringing a link's file into storage", () => {
  const size = 2 * 8 * MB + 10;

  it("fetches each part's exact stretch and stores it, returning the ETags", async () => {
    const { deps, asked, stored } = world(size);
    expect(await importParts(request(), deps)).toEqual({ status: "copied", parts: [{ part_number: 1, etag: '"e1"' }, { part_number: 2, etag: '"e2"' }, { part_number: 3, etag: '"e3"' }] });
    expect(asked.map((a) => a.split(" ")[1])).toEqual([`bytes=0-${8 * MB - 1}`, `bytes=${8 * MB}-${16 * MB - 1}`, `bytes=${16 * MB}-${size - 1}`]);
    expect(stored).toEqual([{ part: "1", bytes: 8 * MB, length: String(8 * MB) }, { part: "2", bytes: 8 * MB, length: String(8 * MB) }, { part: "3", bytes: 10, length: "10" }]);
  });

  it("stops when its time is up and returns the parts it stored", async () => {
    const { deps } = world(size);
    // Each fetch takes a second here: one part (two fetches) fits in two seconds.
    expect(await importParts(request({ max_ms: 2000 }), deps)).toEqual({ status: "copied", parts: [{ part_number: 1, etag: '"e1"' }] });
  });

  it("stores nothing more when the file changed size since it was looked at", async () => {
    const { deps, stored } = world(size, { grewTo: size + 1 });
    expect(await importParts(request(), deps)).toMatchObject({ status: "failed", at: "link", parts: [], message: "The file at the link changed, or its website stopped sending it in parts." });
    expect(stored).toEqual([]);
  });

  it("reports the parts it did store when storage then refuses one", async () => {
    const { deps } = world(size, { storageFailsAt: 2 });
    expect(await importParts(request(), deps)).toEqual({ status: "failed", at: "storage", http: 403, message: "The part could not be stored.", parts: [{ part_number: 1, etag: '"e1"' }] });
  });

  it("checks a redirect on the way to each part", async () => {
    const { deps, stored } = world(size, { redirectTo: "https://192.168.1.10/a.mp4" });
    expect(await importParts(request(), deps)).toMatchObject({ status: "failed", at: "link", message: "Links to private or local network addresses cannot be imported." });
    expect(stored).toEqual([]);
  });
});
