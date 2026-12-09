// The Cloudflare Worker around relay.ts: POST /copy with the shared secret as a Bearer
// token. Only Post Social's worker calls it.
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
    if (url.pathname !== "/copy") return json(404, { error: "Not found." });
    if (request.method !== "POST") return json(405, { error: "Use POST." });
    if (!env.RELAY_SECRET) return json(503, { error: "The relay has no secret set." });
    const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!given || !(await sameSecret(given, env.RELAY_SECRET))) return json(401, { error: "Not allowed." });

    let input: CopyRequest;
    try {
      input = (await request.json()) as CopyRequest;
    } catch {
      return json(400, { error: "Send a JSON body." });
    }
    const problem = requestProblem(input);
    if (problem) return json(400, { error: problem });

    const Fixed = (globalThis as unknown as { FixedLengthStream?: FixedLength }).FixedLengthStream;
    const result = await copy(input, { fetch: (resource, init) => fetch(resource, init), now: Date.now, fixedLength: Fixed ? (length) => new Fixed(length) : undefined });
    return json(200, result);
  },
};

export default worker;
