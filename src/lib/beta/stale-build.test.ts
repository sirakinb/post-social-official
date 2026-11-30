import { beforeEach, describe, expect, it, vi } from "vitest";
import posthog from "posthog-js";
import { isStale, isUnrecognizedAction, resetStaleForTests, STALE_RESULT, staleSafe } from "./stale-build";

vi.mock("posthog-js", () => ({ default: { __loaded: true, captureException: vi.fn() } }));

class UnrecognizedActionError extends Error {
  name = "UnrecognizedActionError";
}

describe("stale build", () => {
  beforeEach(() => {
    resetStaleForTests();
    vi.mocked(posthog.captureException).mockClear();
  });

  it("recognises Next.js's missing server action error by name or message only", () => {
    expect(isUnrecognizedAction(new UnrecognizedActionError("x"))).toBe(true);
    expect(isUnrecognizedAction(new Error('Server Action "abc123" was not found on the server. \nRead more: …'))).toBe(true);
    expect(isUnrecognizedAction(new Error("Failed to fetch"))).toBe(false);
    expect(isUnrecognizedAction("Server Action was not found")).toBe(false);
    expect(isUnrecognizedAction(null)).toBe(false);
  });

  it("answers the fallback from the first missing action on, without calling again, and reports once", async () => {
    const call = vi.fn(async () => {
      throw new UnrecognizedActionError("gone");
    });
    expect(await staleSafe(call, STALE_RESULT)).toEqual(STALE_RESULT);
    expect(isStale()).toBe(true);
    expect(await staleSafe(call, STALE_RESULT)).toEqual(STALE_RESULT);
    const other = vi.fn(async () => ({ ok: true }));
    expect(await staleSafe(other, STALE_RESULT)).toEqual(STALE_RESULT);
    expect(call).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    expect(posthog.captureException).toHaveBeenCalledTimes(1);
    expect(posthog.captureException).toHaveBeenCalledWith(expect.any(UnrecognizedActionError), { stale_build: true });
  });

  it("passes answers through and throws other errors as before", async () => {
    expect(await staleSafe(async () => 5, 0)).toBe(5);
    await expect(staleSafe(async () => Promise.reject(new Error("boom")), 0)).rejects.toThrow("boom");
    expect(isStale()).toBe(false);
    expect(posthog.captureException).not.toHaveBeenCalled();
  });
});
