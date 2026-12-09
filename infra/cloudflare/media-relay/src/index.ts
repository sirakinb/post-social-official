// The Cloudflare Worker around relay.ts and import.ts, called only by Post Social's worker
// with the shared secret as a Bearer token:
//   POST /copy     a stored file into a YouTube upload
//   POST /inspect  what a link leads to
//   POST /import   a link's file into storage, part by part
import { importParts, importProblem, inspect, type ImportRequest } from "./import";
import { copy, requestProblem, type CopyRequest } from "./relay";

type Env = { RELAY_SECRET?: string };

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// Compares hashes, so the time taken says nothing about where two values differ.
async function sameSecret(given: string, expected: string) {
  const [a, b] = await Promise.all([given, expected].map(async (value) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))));
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

type FixedLength = new (length: number) => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!["/copy", "/inspect", "/import"].includes(url.pathname)) return json(404, { error: "Not found." });
    if (request.method !== "POST") return json(405, { error: "Use POST." });
    if (!env.RELAY_SECRET) return json(503, { error: "The relay has no secret set." });
    const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!given || !(await sameSecret(given, env.RELAY_SECRET))) return json(401, { error: "Not allowed." });

    let input: unknown;
    try {
      input = await request.json();
    } catch {
      return json(400, { error: "Send a JSON body." });
    }
    const Fixed = (globalThis as unknown as { FixedLengthStream?: FixedLength }).FixedLengthStream;
    const deps = { fetch: ((resource, init) => fetch(resource, init)) as typeof fetch, now: Date.now, fixedLength: Fixed ? (length: number) => new Fixed(length) : undefined };

    if (url.pathname === "/inspect") return json(200, await inspect(input as { source_url?: unknown }, deps));
    if (url.pathname === "/import") {
      const problem = importProblem(input as ImportRequest);
      return problem ? json(400, { error: problem }) : json(200, await importParts(input as ImportRequest, deps));
    }
    const problem = requestProblem(input as CopyRequest);
    return problem ? json(400, { error: problem }) : json(200, await copy(input as CopyRequest, deps));
  },
};

export default worker;
