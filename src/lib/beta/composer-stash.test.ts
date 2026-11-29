import { describe, expect, it } from "vitest";
import { stashComposer, takeComposerStash, type ComposerStash } from "./composer-stash";

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const post: ComposerStash = {
  workspaceId: "w1",
  editingId: null,
  caption: "Hello",
  selected: ["a1"],
  choices: { a1: { caption: "Hi Bluesky" } },
  mediaIds: ["m1"],
  cover: { kind: "default" },
  when: "later",
  at: "2026-12-01T09:00",
};

describe("composer stash", () => {
  it("gives the post back once, to the same workspace and post", () => {
    const store = memory();
    stashComposer(post, store, 1_000);
    expect(takeComposerStash("w2", null, store, 2_000)).toBeNull();
    expect(takeComposerStash("w1", "p1", store, 2_000)).toBeNull();
    expect(takeComposerStash("w1", null, store, 2_000)).toEqual(post);
    expect(takeComposerStash("w1", null, store, 2_000)).toBeNull();
  });

  it("drops a stash older than an hour", () => {
    const store = memory();
    stashComposer(post, store, 0);
    expect(takeComposerStash("w1", null, store, 60 * 60_000 + 1)).toBeNull();
    expect(store.data.size).toBe(0);
  });

  it("ignores anything malformed, and works without storage", () => {
    const store = memory();
    store.setItem("ps:composer-stash", "{not json");
    expect(takeComposerStash("w1", null, store, 0)).toBeNull();
    store.setItem("ps:composer-stash", JSON.stringify({ v: 1, savedAt: 0, ...post, selected: "a1" }));
    expect(takeComposerStash("w1", null, store, 0)).toBeNull();
    expect(takeComposerStash("w1", null, null, 0)).toBeNull();
    expect(() => stashComposer(post, null)).not.toThrow();
  });
});
