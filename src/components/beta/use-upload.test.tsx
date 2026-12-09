import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ media: [] as Array<Record<string, unknown>>, puts: [] as string[], down: false, gone: false }));
vi.mock("@/app/beta/(app)/media/actions", () => ({
  callMedia: async (payload: Record<string, unknown>) => {
    calls.media.push(payload);
    if (payload.action === "create_upload") return { ok: true, data: { media_id: "m1", part_size: 4, parts: [1, 2, 3].map((n) => ({ part_number: n, url: `u${n}` })) } };
    if (payload.action === "complete_upload") return { ok: true, data: {} };
    if (payload.action === "renew_upload") return calls.gone ? { ok: false, error: "This upload is already finished or was cancelled." } : { ok: true, data: { parts: [2, 3].map((n) => ({ part_number: n, url: `new-u${n}` })) } };
    if (payload.action === "get") return { ok: true, data: { id: "m1", status: "ready", media_type: "video" } };
    return { ok: true, data: {} };
  },
}));
vi.mock("@/lib/media/part-upload", async (original) => ({
  ...(await original<typeof import("@/lib/media/part-upload")>()),
  xhrPutPart: async (url: string, body: Blob, onProgress: (n: number) => void) => {
    if (calls.down && url.endsWith("u2")) throw new Error("Network error while uploading");
    calls.puts.push(url);
    onProgress(body.size);
    return `"e-${url}"`;
  },
}));

const { useUpload } = await import("./use-upload");

describe("useUpload", () => {
  it("pauses on a dropped connection and resumes with only the missing parts", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const ready = vi.fn();
    const { result } = renderHook(() => useUpload("w1", ready));
    const file = new File(["aaaabbbbcc"], "clip.mov", { type: "video/quicktime" });
    calls.down = true; // part 2 can't get through
    await act(async () => {
      const going = result.current.upload(file);
      await vi.advanceTimersByTimeAsync(5000);
      await going;
    });
    expect(result.current.uploads[0]).toMatchObject({ status: "paused" });
    expect(result.current.keepOpen).toBe(true);
    expect(calls.media.some((c) => c.action === "abort_upload")).toBe(false); // kept for resuming
    expect(calls.puts.sort()).toEqual(["u1", "u3"]);

    calls.down = false;
    await act(async () => {
      result.current.resume(result.current.uploads[0].key);
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(calls.puts.sort()).toEqual(["u1", "u2", "u3"]); // only the missing part was sent again
    expect(calls.media.filter((c) => c.action === "create_upload")).toHaveLength(1);
    expect(calls.media.find((c) => c.action === "complete_upload")?.parts).toEqual([
      { part_number: 1, etag: '"e-u1"' },
      { part_number: 2, etag: '"e-u2"' },
      { part_number: 3, etag: '"e-u3"' },
    ]);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(result.current.uploads).toEqual([]);
    vi.useRealTimers();
  });

  // A large file takes longer than its links last (an hour).
  async function pausedForAnHour(ready = vi.fn()) {
    calls.media.length = 0;
    calls.puts.length = 0;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const hook = renderHook(() => useUpload("w1", ready));
    calls.down = true;
    await act(async () => {
      const going = hook.result.current.upload(new File(["aaaabbbbcc"], "episode.mp4", { type: "video/mp4" }));
      await vi.advanceTimersByTimeAsync(5000);
      await going;
    });
    expect(hook.result.current.uploads[0]).toMatchObject({ status: "paused" });
    calls.down = false;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61 * 60_000);
    });
    return hook;
  }

  it("gets new links when the old ones have run out, and keeps the parts already sent", async () => {
    const ready = vi.fn();
    const { result } = await pausedForAnHour(ready);
    await act(async () => {
      result.current.resume(result.current.uploads[0].key);
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(calls.media.filter((c) => c.action === "renew_upload")).toEqual([{ action: "renew_upload", media_id: "m1" }]);
    expect(calls.media.some((c) => c.action === "abort_upload")).toBe(false);
    expect(calls.media.filter((c) => c.action === "create_upload")).toHaveLength(1); // not started over
    expect(calls.puts.sort()).toEqual(["new-u2", "u1", "u3"]);
    expect(ready).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("says so when the upload no longer exists, instead of waiting forever", async () => {
    calls.gone = true;
    const { result } = await pausedForAnHour();
    await act(async () => {
      result.current.resume(result.current.uploads[0].key);
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(result.current.uploads[0]).toMatchObject({ status: "failed", error: "This upload can't be continued. Upload the file again." });
    expect(result.current.keepOpen).toBe(false);
    calls.gone = false;
    vi.useRealTimers();
  });
});
