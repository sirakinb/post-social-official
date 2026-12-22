// @vitest-environment node
import { describe, expect, it } from "vitest";
import { runNextJob, type WorkerDeps } from "./jobs";

type Call = { query: string; params: unknown[] };

// A fake database: hands out one claimed job and records every statement.
function fakeDeps(job: Record<string, unknown>, probe: WorkerDeps["probe"], options: { fileName?: string; lostJob?: boolean; sizeBytes?: number; sourceUrl?: string } = {}) {
  const calls: Call[] = [];
  const deleted: string[] = [];
  const asset = { id: "a1", storage_key: `ws/media/a1/${options.fileName ?? "clip.mp4"}`, size_bytes: options.sizeBytes ?? 10, media_type: "video", mime_type: "video/mp4", source_url: options.sourceUrl ?? null, file_name: options.fileName ?? "clip.mp4" };
  const sql = (async (query: string, params: unknown[] = []) => {
    calls.push({ query, params });
    if (query.includes("claim_media_job")) return [job];
    if (query.includes("FROM public.media_assets")) return [asset];
    if (query.includes("AS owns")) return [{ owns: true }];
    if (query.includes("SET status = 'ready'")) return options.lostJob ? [] : [{ id: "a1" }];
    return [];
  }) as WorkerDeps["sql"];
  const deps: WorkerDeps = {
    sql,
    r2: { head: async () => ({ sizeBytes: 10 }), delete: async (key: string) => void deleted.push(key) } as unknown as WorkerDeps["r2"],
    probe,
    download: async () => {
      throw new Error("not used");
    },
    log: () => undefined,
  };
  return { deps, calls, deleted };
}

const job = (attempt: number) => ({ id: "j1", workspace_id: "w1", media_asset_id: "a1", kind: "probe", attempt_count: attempt, max_attempts: 3 });
const renewals = (calls: Call[]) => calls.filter((c) => c.query.includes("SET lease_expires_at = now()"));

describe("runNextJob", () => {
  it("keeps renewing its claim while a long check runs, then stops", async () => {
    const ok = { ok: true as const, mimeType: "video/mp4", mediaType: "video" as const, width: 1, height: 1, durationSeconds: 1 };
    const { deps, calls } = fakeDeps(job(1), () => new Promise((r) => setTimeout(() => r(ok), 120)));
    await runNextJob(deps, 180, 25);
    const during = renewals(calls).length;
    expect(during).toBeGreaterThanOrEqual(3);
    expect(renewals(calls)[0].params).toEqual(["j1", 1, 180]);
    await new Promise((r) => setTimeout(r, 80));
    expect(renewals(calls).length).toBe(during);
  });

  it("fails a job whose worker died on every attempt instead of running it again", async () => {
    let probed = false;
    const { deps, calls } = fakeDeps(job(4), async () => {
      probed = true;
      return { ok: false, reason: "x" };
    });
    await runNextJob(deps);
    expect(probed).toBe(false);
    expect(calls.some((c) => c.query.includes("SET status = 'failed'") && c.params.some((p) => typeof p === "string" && p.startsWith("Processing kept failing. Try uploading the file again") && p.includes("contact support")))).toBe(true);
    expect(calls.some((c) => c.query.includes("UPDATE public.media_jobs") && c.params[1] === "failed")).toBe(true);
  });

  describe("MOV videos", () => {
    const mov = { ok: true as const, mimeType: "video/quicktime", mediaType: "video" as const, width: 1080, height: 1920, durationSeconds: 4, videoFormat: "HEVC" };
    const ready = (calls: Call[]) => calls.find((c) => c.query.includes("SET status = 'ready'"))!;

    it("are rewrapped as MP4 and the MOV is removed", async () => {
      const { deps, calls, deleted } = fakeDeps(job(1), async () => mov, { fileName: "IMG_0001.MOV" });
      const asked: unknown[] = [];
      deps.remux = async (...args) => {
        asked.push(args);
        return { key: "ws/media/a1/IMG_0001.mp4", fileName: "IMG_0001.mp4", sizeBytes: 9 };
      };
      await runNextJob(deps);
      expect(asked).toEqual([["ws/media/a1/IMG_0001.MOV", "IMG_0001.MOV", "HEVC"]]);
      const { params } = ready(calls);
      expect(params[3]).toBe("video/mp4");
      expect(params.slice(10)).toEqual(["ws/media/a1/IMG_0001.mp4", "IMG_0001.mp4", 9]);
      expect(deleted).toEqual(["ws/media/a1/IMG_0001.MOV"]);
    });

    it("stay MOV when rewrapping fails", async () => {
      const { deps, calls, deleted } = fakeDeps(job(1), async () => mov, { fileName: "IMG_0001.MOV" });
      deps.remux = async () => null;
      await runNextJob(deps);
      const { params } = ready(calls);
      expect(params[3]).toBe("video/quicktime");
      expect(params.slice(10)).toEqual(["ws/media/a1/IMG_0001.MOV", "IMG_0001.MOV", 10]);
      expect(deleted).toEqual([]);
    });

    it("drop their MP4 copy when another worker took the job over", async () => {
      const { deps, deleted } = fakeDeps(job(1), async () => mov, { fileName: "IMG_0001.MOV", lostJob: true });
      deps.remux = async () => ({ key: "ws/media/a1/IMG_0001.mp4", fileName: "IMG_0001.mp4", sizeBytes: 9 });
      await runNextJob(deps);
      expect(deleted).toEqual(["ws/media/a1/IMG_0001.mp4"]);
    });

    it("over 1 GB are left as MOV: only YouTube takes a file that size, and it takes MOV", async () => {
      const size = 1024 ** 3 + 1;
      const { deps, calls } = fakeDeps(job(1), async () => mov, { fileName: "episode.MOV", sizeBytes: size });
      let asked = false;
      deps.remux = async () => {
        asked = true;
        return null;
      };
      await runNextJob(deps);
      expect(asked).toBe(false);
      expect(ready(calls).params.slice(10)).toEqual(["ws/media/a1/episode.MOV", "episode.MOV", size]);
    });

    it("MP4 uploads are not touched", async () => {
      const { deps } = fakeDeps(job(1), async () => ({ ...mov, mimeType: "video/mp4" }));
      let asked = false;
      deps.remux = async () => {
        asked = true;
        return null;
      };
      await runNextJob(deps);
      expect(asked).toBe(false);
    });
  });

  it("fails an image over 1 GB, whatever the upload said it was", async () => {
    const picture = { ok: true as const, mimeType: "image/png", mediaType: "image" as const, width: 1, height: 1, durationSeconds: null };
    const { deps, calls } = fakeDeps(job(1), async () => picture, { sizeBytes: 1024 ** 3 + 1 });
    await runNextJob(deps);
    expect(calls.find((c) => c.query.includes("SET status = 'failed'"))?.params[3]).toBe("Images can be at most 1 GB.");
    expect(calls.some((c) => c.query.includes("SET status = 'ready'"))).toBe(false);
  });

  describe("importing from a link", () => {
    const GB = 1024 ** 3;
    const importJob = { ...job(1), kind: "import" };
    const failure = (calls: Call[]) => calls.find((c) => c.query.includes("SET status = 'failed'"))?.params[3];
    const announcing = (bytes: number): WorkerDeps["download"] => async () =>
      ({ response: new Response("x", { headers: { "content-type": "video/mp4", "content-length": String(bytes) } }), close: async () => {} }) as unknown as Awaited<ReturnType<WorkerDeps["download"]>>;

    describe("through the relay on Cloudflare", () => {
      const MB = 1024 * 1024;
      const size = 10 * GB;
      const found = { status: "ok" as const, url: "https://files.example.net/real.mp4", content_type: "video/mp4", size, ranges: true };
      const ok = { ok: true as const, mimeType: "video/mp4", mediaType: "video" as const, width: 1920, height: 1080, durationSeconds: 3600 };

      // Storage that signs part links and records how the upload ended.
      function withStorage(deps: WorkerDeps, plan = { name: "Paid", max_media_file_bytes: String(20 * GB) }) {
        const storage = { signed: [] as number[], completed: null as Array<{ partNumber: number; etag: string }> | null, aborted: false };
        const sql = deps.sql;
        deps.sql = (async (query: string, params: unknown[] = []) => {
          const rows = await sql(query, params); // also records the statement
          if (query.includes("max_media_file_bytes")) return [plan];
          if (query.includes("UPDATE public.media_assets SET mime_type")) return [{ id: "a1" }];
          return rows;
        }) as WorkerDeps["sql"];
        Object.assign(deps.r2, {
          createMultipartUpload: async () => "up1",
          presignPart: async (_k: string, _u: string, n: number) => (storage.signed.push(n), `https://abc.r2.cloudflarestorage.com/b/k?partNumber=${n}`),
          completeMultipartUpload: async (_k: string, _u: string, parts: Array<{ partNumber: number; etag: string }>) => void (storage.completed = parts),
          abortMultipartUpload: async () => void (storage.aborted = true),
        });
        return storage;
      }
      const start = () => fakeDeps(importJob, async () => ok, { sourceUrl: "https://cdn.example.com/episode.mp4", sizeBytes: size });

      it("brings a 10 GB file in part by part without downloading it here", async () => {
        const { deps, calls } = start();
        const storage = withStorage(deps);
        const legs: number[][] = [];
        deps.relayImport = {
          inspect: async () => found,
          parts: async (input) => {
            expect(input).toMatchObject({ sourceUrl: found.url, size, partSize: 64 * MB });
            legs.push(input.parts.map((p) => p.part_number));
            return { status: "copied", parts: input.parts.map((p) => ({ part_number: p.part_number, etag: `"e${p.part_number}"` })) };
          },
        };
        await runNextJob(deps);
        expect(legs).toHaveLength(10); // 160 parts of 64 MB, 16 a call
        expect(legs[0]).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
        expect(storage.completed).toHaveLength(160);
        expect(storage.completed!.at(-1)).toEqual({ partNumber: 160, etag: '"e160"' });
        expect(calls.find((c) => c.query.includes("UPDATE public.media_assets SET mime_type"))?.params.slice(1, 4)).toEqual(["video/mp4", "video", size]);
        expect(calls.some((c) => c.query.includes("SET status = 'ready'"))).toBe(true);
      });

      it("brings in a video the website only calls some file, as GitHub does", async () => {
        const { deps, calls } = start();
        const storage = withStorage(deps);
        const types: string[] = [];
        deps.r2.createMultipartUpload = async (_key: string, type: string) => (types.push(type), "up1");
        deps.relayImport = {
          inspect: async () => ({ ...found, size: 5 * MB, content_type: "application/octet-stream" }),
          parts: async (input) => ({ status: "copied", parts: input.parts.map((p) => ({ part_number: p.part_number, etag: '"e"' })) }),
        };
        await runNextJob(deps);
        expect(failure(calls)).toBeUndefined();
        expect(types).toEqual(["video/mp4"]);
        expect(storage.completed).toHaveLength(1);
        expect(calls.some((c) => c.query.includes("SET status = 'ready'"))).toBe(true);
      });

      it("still refuses a web page, before anything is stored", async () => {
        const { deps, calls } = start();
        const storage = withStorage(deps);
        deps.relayImport = { inspect: async () => ({ ...found, content_type: "text/html; charset=utf-8" }), parts: async () => ({ status: "copied", parts: [] }) };
        await runNextJob(deps);
        expect(failure(calls)).toMatch(/^The link is not a supported video or image\./);
        expect(storage.signed).toEqual([]);
      });

      it("asks again for the parts a call didn't get to", async () => {
        const { deps } = start();
        const storage = withStorage(deps);
        const legs: number[][] = [];
        deps.relayImport = {
          inspect: async () => ({ ...found, size: 20 * MB }), // three parts of 8 MB
          parts: async (input) => {
            legs.push(input.parts.map((p) => p.part_number));
            const done = input.parts.slice(0, 2); // time ran out after two
            return { status: "copied", parts: done.map((p) => ({ part_number: p.part_number, etag: `"e${p.part_number}"` })) };
          },
        };
        await runNextJob(deps);
        expect(legs).toEqual([[1, 2, 3], [3]]);
        expect(storage.completed!.map((p) => p.partNumber)).toEqual([1, 2, 3]);
      });

      it("keeps to the plan's file limit, before anything is stored", async () => {
        const { deps, calls } = start();
        const storage = withStorage(deps, { name: "Free", max_media_file_bytes: String(GB) });
        deps.relayImport = { inspect: async () => found, parts: async () => ({ status: "copied", parts: [] }) };
        await runNextJob(deps);
        expect(failure(calls)).toBe("Files can be at most 1 GB on the Free plan. Add a card on the Billing page for files up to 20 GB.");
        expect(storage.signed).toEqual([]);
      });

      it("cancels the upload and tries again later when a large file stops part-way", async () => {
        const { deps, calls } = start();
        const storage = withStorage(deps);
        let asked = 0;
        deps.relayImport = {
          inspect: async () => found,
          parts: async (input) => (asked++ ? { status: "failed", at: "link", http: 503, message: "The link could not be downloaded (the website answered 503).", parts: [] } : { status: "copied", parts: input.parts.map((p) => ({ part_number: p.part_number, etag: '"e"' })) }),
        };
        await runNextJob(deps);
        expect(storage.aborted).toBe(true);
        expect(storage.completed).toBeNull();
        expect(calls.some((c) => c.query.includes("UPDATE public.media_jobs") && c.params[1] === "retry_wait")).toBe(true);
      });

      it("leaves a website that can't send parts to the download here, with its 1 GB limit", async () => {
        const { deps, calls } = start();
        const storage = withStorage(deps);
        deps.relayImport = { inspect: async () => ({ ...found, ranges: false }), parts: async () => ({ status: "copied", parts: [] }) };
        deps.download = announcing(GB + 1);
        await runNextJob(deps);
        expect(storage.signed).toEqual([]);
        expect(failure(calls)).toBe("Files imported from a link can be at most 1 GB. Upload a larger file from the web app or the CLI instead.");
      });
    });

    describe("without the relay, from a website that only calls it some file", () => {
      const clip = { ok: true as const, mimeType: "video/mp4", mediaType: "video" as const, width: 1080, height: 1920, durationSeconds: 30 };
      const github = "https://raw.githubusercontent.com/someone/videos/main/clip.mp4?token=ABC";

      function downloading(probe: WorkerDeps["probe"]) {
        const fake = fakeDeps(importJob, probe, { sourceUrl: github });
        const sql = fake.deps.sql;
        fake.deps.sql = (async (query: string, params: unknown[] = []) => {
          const rows = await sql(query, params);
          return query.includes("UPDATE public.media_assets SET mime_type") ? [{ id: "a1" }] : rows;
        }) as WorkerDeps["sql"];
        const types: string[] = [];
        Object.assign(fake.deps.r2, {
          createMultipartUpload: async (_key: string, type: string) => (types.push(type), "up1"),
          uploadPart: async () => '"e1"',
          completeMultipartUpload: async () => undefined,
          abortMultipartUpload: async () => undefined,
        });
        fake.deps.download = async () => ({ response: new Response("bytes", { headers: { "content-type": "application/octet-stream" } }), close: async () => {} }) as unknown as Awaited<ReturnType<WorkerDeps["download"]>>;
        return { ...fake, types };
      }

      it("brings in the video its name says it is", async () => {
        const { deps, calls, types } = downloading(async () => clip);
        await runNextJob(deps);
        expect(failure(calls)).toBeUndefined();
        expect(types).toEqual(["video/mp4"]);
        expect(calls.some((c) => c.query.includes("SET status = 'ready'"))).toBe(true);
      });

      it("still fails, and removes, a file that only has a video's name", async () => {
        const reason = "This file is not a supported video or image.";
        const { deps, calls, deleted } = downloading(async () => ({ ok: false, reason }));
        await runNextJob(deps);
        expect(failure(calls)).toBe(reason);
        expect(deleted).toEqual(["ws/media/a1/clip.mp4"]);
      });
    });

    // A link comes in through AWS, which charges for sending it on to storage; an upload doesn't.
    it("without the relay, refuses a file over 1 GB before copying it, on every plan", async () => {
      const { deps, calls } = fakeDeps(importJob, async () => ({ ok: false, reason: "not reached" }), { sourceUrl: "https://cdn.example.com/episode.mp4" });
      deps.download = announcing(GB + 1);
      await runNextJob(deps);
      expect(failure(calls)).toBe("Files imported from a link can be at most 1 GB. Upload a larger file from the web app or the CLI instead.");
      // The plan isn't even looked up: the limit for a link is the same on all of them.
      expect(calls.some((c) => c.query.includes("max_media_file_bytes"))).toBe(false);
    });
  });
});
