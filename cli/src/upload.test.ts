// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Operation } from "./api";
import { uploadFile } from "./upload";

const credentials = { kind: "key" as const, baseUrl: "https://api.example.test", key: "ps_test_x" };
const op = (operationId: string, pathTemplate: string): Operation => ({ operationId, summary: "", description: "", method: operationId === "get_media" ? "GET" : "POST", path: pathTemplate, pathParams: pathTemplate.includes("{media_id}") ? ["media_id"] : [], properties: {}, required: [] });
const OPS = [op("start_media_upload", "/v1/media/uploads"), op("renew_media_upload", "/v1/media/{media_id}/renew"), op("finish_media_upload", "/v1/media/{media_id}/complete"), op("get_media", "/v1/media/{media_id}")];

let dir = "";
let file = "";
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "ps-upload-"));
  file = path.join(dir, "episode.mp4");
  await writeFile(file, "aaaabbbbcc");
});
afterAll(() => rm(dir, { recursive: true, force: true }));

// The server and storage: three parts of 4 bytes; each PUT takes `minutesPerPart`.
function server(minutesPerPart: number) {
  const clock = { now: 0 };
  const puts: string[] = [];
  const asked: string[] = [];
  const http = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("https://storage.example/")) {
      puts.push(url);
      clock.now += minutesPerPart * 60_000;
      return new Response(null, { status: 200, headers: { etag: `"e-${url.split("/").pop()}"` } });
    }
    asked.push(url.replace("https://api.example.test/api", ""));
    const parts = (prefix: string, numbers: number[]) => numbers.map((n) => ({ part_number: n, url: `https://storage.example/${prefix}${n}` }));
    if (url.endsWith("/uploads")) return Response.json({ media_id: "m1", part_size: 4, parts: parts("old", [1, 2, 3]), expires_in_seconds: 3600 });
    if (url.endsWith("/renew")) return Response.json({ media_id: "m1", part_size: 4, parts: parts("new", [3]), uploaded: [{ part_number: 1, etag: '"kept1"' }, { part_number: 2, etag: '"kept2"' }], expires_in_seconds: 3600 });
    return Response.json({ id: "m1", status: "ready", sent: init?.body ? JSON.parse(String(init.body)) : null });
  }) as typeof fetch;
  return { http, puts, asked, now: () => clock.now };
}

describe("postsocial upload", () => {
  it("sends each part to its link and finishes with their ETags", async () => {
    const s = server(1);
    const media = (await uploadFile(credentials, OPS, file, { http: s.http, now: s.now })) as { sent?: { parts: unknown[] } };
    expect(s.puts).toEqual(["https://storage.example/old1", "https://storage.example/old2", "https://storage.example/old3"]);
    expect(s.asked.some((p) => p.endsWith("/renew"))).toBe(false);
    expect(media.sent?.parts).toEqual([{ part_number: 1, etag: '"e-old1"' }, { part_number: 2, etag: '"e-old2"' }, { part_number: 3, etag: '"e-old3"' }]);
  });

  it("gets fresh links when a long upload outlasts the first ones", async () => {
    const s = server(30); // an hour has passed by the third part
    await uploadFile(credentials, OPS, file, { http: s.http, now: s.now });
    expect(s.asked.filter((p) => p.endsWith("/renew"))).toHaveLength(1);
    expect(s.puts).toEqual(["https://storage.example/old1", "https://storage.example/old2", "https://storage.example/new3"]);
  });

  it("carries on an upload that stopped: sends only the missing parts, finishes with all of them", async () => {
    const s = server(1);
    const told: string[] = [];
    const media = (await uploadFile(credentials, OPS, file, { http: s.http, now: s.now, resume: "m1", started: (id) => told.push(id) })) as { sent?: { parts: unknown[] } };
    expect(told).toEqual(["m1"]);
    expect(s.asked.filter((p) => p.endsWith("/uploads"))).toEqual([]); // no new upload started
    expect(s.puts).toEqual(["https://storage.example/new3"]);
    expect(media.sent?.parts).toEqual([{ part_number: 1, etag: '"kept1"' }, { part_number: 2, etag: '"kept2"' }, { part_number: 3, etag: '"e-new3"' }]);
  });

  it("still works against a server without the renew command", async () => {
    const s = server(30);
    await uploadFile(credentials, OPS.filter((o) => o.operationId !== "renew_media_upload"), file, { http: s.http, now: s.now });
    expect(s.puts).toHaveLength(3);
  });
});
