import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { redirect } from "next/navigation";
import posthog from "posthog-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { answered, MAYBE_DONE, NO_ANSWER, STALE_TYPED, wasUnanswered } from "./answered";
import { resetStaleForTests, STALE_MESSAGE } from "./stale-build";

vi.mock("posthog-js", () => ({ default: { __loaded: true, captureException: vi.fn() } }));

class UnrecognizedActionError extends Error {
  name = "UnrecognizedActionError";
}
const throwing = (error: Error) => async (): Promise<{ ok: true }> => {
  throw error;
};

describe("answered", () => {
  beforeEach(() => {
    resetStaleForTests();
    vi.mocked(posthog.captureException).mockClear();
  });

  it("passes the server's answers through, refusals included", async () => {
    const refused = { ok: false as const, error: "Not allowed." };
    expect(await answered(async () => refused)).toBe(refused);
    expect(wasUnanswered(refused)).toBe(false);
    expect(await answered(async () => ({ ok: true as const, data: 1 }))).toEqual({ ok: true, data: 1 });
  });

  it("says the connection dropped, in Chrome's, Safari's and Firefox's words, without reporting a bug", async () => {
    for (const words of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."]) {
      const result = await answered(throwing(new TypeError(words)));
      expect(result).toEqual({ ok: false, error: NO_ANSWER, unanswered: true });
      expect(wasUnanswered(result)).toBe(true);
    }
    expect(posthog.captureException).not.toHaveBeenCalled();
  });

  it("doesn't invite a second try where the first may have worked", async () => {
    expect(await answered(throwing(new TypeError("Failed to fetch")), { lost: MAYBE_DONE })).toMatchObject({ error: MAYBE_DONE });
  });

  it("asks for a refresh on an out-of-date page, and to copy typed text first", async () => {
    expect(await answered(throwing(new UnrecognizedActionError("gone")))).toEqual({ ok: false, error: STALE_MESSAGE, unanswered: true });
    // The page is known to be out of date now, so nothing more is sent.
    const next = vi.fn(async () => ({ ok: true }));
    expect(await answered(next, { stale: STALE_TYPED })).toMatchObject({ error: STALE_TYPED });
    expect(next).not.toHaveBeenCalled();
    expect(posthog.captureException).toHaveBeenCalledTimes(1);
  });

  it("still reports real failures", async () => {
    const boom = new Error("boom");
    expect(await answered(throwing(boom))).toMatchObject({ ok: false, unanswered: true });
    expect(posthog.captureException).toHaveBeenCalledWith(boom, { action_unanswered: true });
  });

  it("lets a redirect from the server through", async () => {
    await expect(answered(async () => redirect("/beta/login"))).rejects.toThrow("NEXT_REDIRECT");
  });
});

// A button that waits on a server action without this stays locked when no answer comes.
describe("pages that call server actions", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".tsx") && !path.includes(".test."))
    .map((path) => ({ path, text: readFileSync(join("src", path), "utf8") }))
    .filter(({ text }) => /^"use client"/m.test(text) && /import \{[^}]*\} from "[^"]*(?<![\w-])actions"/.test(text.replace(/import type [^;]+;/g, "")));

  it("handle a missing answer (forms posted through useActionState are Next.js's own)", () => {
    expect(files.length).toBeGreaterThan(12);
    const without = files.filter(({ text }) => !text.includes("lib/beta/answered") && !text.includes("useActionState"));
    // Only types are taken from the actions here.
    expect(without.map((f) => f.path).filter((path) => !path.endsWith("profile-dialog.tsx"))).toEqual([]);
  });
});
