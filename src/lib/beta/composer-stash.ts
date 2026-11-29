// Keeps the post being written when an out-of-date tab has to refresh (lib/beta/stale-build).
// It lives in this tab's sessionStorage only (gone when the tab closes), is read back once,
// and only by the same workspace and the same post within an hour.
import type { Cover, PlatformChoice } from "@/lib/beta/composer-model";

export type ComposerStash = {
  workspaceId: string;
  editingId: string | null;
  caption: string;
  selected: string[];
  choices: Record<string, PlatformChoice>;
  mediaIds: string[];
  cover: Cover;
  when: "now" | "later";
  at: string;
};

const KEY = "ps:composer-stash";
const GOOD_FOR_MS = 60 * 60_000;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
function session(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null; // storage blocked
  }
}

export function stashComposer(stash: ComposerStash, store: Store | null = session(), now = Date.now()) {
  try {
    store?.setItem(KEY, JSON.stringify({ v: 1, savedAt: now, ...stash }));
  } catch {
    // full or blocked: nothing to keep
  }
}

const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === "string");

export function takeComposerStash(workspaceId: string, editingId: string | null, store: Store | null = session(), now = Date.now()): ComposerStash | null {
  try {
    const raw = store?.getItem(KEY);
    if (!store || !raw) return null;
    const s = JSON.parse(raw) as Partial<ComposerStash> & { v?: unknown; savedAt?: unknown };
    const expired = typeof s.savedAt !== "number" || now - s.savedAt > GOOD_FOR_MS || now < s.savedAt;
    if (expired || s.v !== 1) {
      store.removeItem(KEY);
      return null;
    }
    // Another workspace or post: leave it for that page.
    if (s.workspaceId !== workspaceId || (s.editingId ?? null) !== editingId) return null;
    store.removeItem(KEY);
    const valid =
      typeof s.caption === "string" &&
      strings(s.selected) &&
      strings(s.mediaIds) &&
      typeof s.choices === "object" && s.choices !== null && !Array.isArray(s.choices) &&
      typeof s.cover === "object" && s.cover !== null && typeof (s.cover as { kind?: unknown }).kind === "string" &&
      (s.when === "now" || s.when === "later") &&
      typeof s.at === "string";
    if (!valid) return null;
    const ok = s as ComposerStash;
    return { workspaceId, editingId, caption: ok.caption, selected: ok.selected, choices: ok.choices, mediaIds: ok.mediaIds, cover: ok.cover, when: ok.when, at: ok.at };
  } catch {
    return null;
  }
}
