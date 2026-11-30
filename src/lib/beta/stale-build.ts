// A tab opened before a deploy still holds the old build's server action ids. Once the new
// build is live the server no longer knows them, and Next.js throws UnrecognizedActionError
// on every call from that tab. Nothing it does can work until it reloads, so the first such
// error marks the tab out of date: later calls stop here without reaching the server (no
// retry loop, at most one error report), and the page asks the person to refresh.
import { useSyncExternalStore } from "react";
import posthog from "posthog-js";

export const STALE_MESSAGE = "Post Social was updated. Refresh the page to continue.";

let stale = false;
const listeners = new Set<() => void>();

export function isUnrecognizedAction(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "UnrecognizedActionError" || /^Server Action "[^"]*" was not found on the server/.test(error.message);
}

export function isStale() {
  return stale;
}

export function markStale(error: unknown) {
  if (stale) return;
  stale = true;
  // One report per tab, so we still see it happen. The error is caught here, so the browser
  // doesn't report it a second time as unhandled.
  try {
    if (posthog.__loaded) posthog.captureException(error, { stale_build: true });
  } catch {
    // reporting must never break the page
  }
  for (const listener of listeners) listener();
}

// Runs a server action. If this tab is out of date, gives back `fallback` instead of
// throwing; any other error is thrown as before.
export async function staleSafe<T, F>(call: () => Promise<T>, fallback: F): Promise<T | F> {
  if (stale) return fallback;
  try {
    return await call();
  } catch (error) {
    if (!isUnrecognizedAction(error)) throw error;
    markStale(error);
    return fallback;
  }
}

// The answer for an action that returns { ok, error }.
export const STALE_RESULT = { ok: false as const, error: STALE_MESSAGE, stale: true as const };

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useStaleBuild() {
  return useSyncExternalStore(subscribe, isStale, () => false);
}

// Tests only.
export function resetStaleForTests() {
  stale = false;
}
