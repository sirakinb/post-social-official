import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { STALE_MESSAGE } from "@/lib/beta/stale-build";

class UnrecognizedActionError extends Error {
  name = "UnrecognizedActionError";
}
const calls = vi.hoisted(() => ({ media: [] as Array<Record<string, unknown>> }));
vi.mock("@/app/beta/(app)/media/actions", () => ({
  callMedia: async (payload: Record<string, unknown>) => {
    calls.media.push(payload);
    throw new UnrecognizedActionError('Server Action "abc" was not found on the server.');
  },
}));
vi.mock("posthog-js", () => ({ default: { __loaded: false } }));

const { useUpload } = await import("./use-upload");

describe("useUpload in a tab left open across a deploy", () => {
  it("fails the upload with the refresh message and stops calling the server", async () => {
    const { result } = renderHook(() => useUpload("w1"));
    await act(async () => result.current.upload(new File(["aaaa"], "a.jpg", { type: "image/jpeg" })));
    expect(result.current.uploads[0]).toMatchObject({ status: "failed", error: STALE_MESSAGE });

    await act(async () => result.current.upload(new File(["bbbb"], "b.jpg", { type: "image/jpeg" })));
    expect(result.current.uploads[1]).toMatchObject({ status: "failed", error: STALE_MESSAGE });
    expect(calls.media).toHaveLength(1);
  });
});
