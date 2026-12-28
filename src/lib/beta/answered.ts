// Every button in the app waits for the server's answer before it unlocks. When no answer
// comes (the internet dropped, the server failed, or the page is older than the versions
// still running, see lib/beta/stale-build) the call throws, and the button used to stay on
// "Saving…" for good with nothing said. This turns that into an ordinary { ok: false, error },
// so the page unlocks and shows a short note where it shows any other error.
import { unstable_rethrow } from "next/navigation";
import posthog from "posthog-js";
import { STALE_MESSAGE, STALE_RESULT, staleSafe } from "@/lib/beta/stale-build";

// The request never got an answer. `ok` and `error` read like any other refusal. Don't call
// router.refresh() after one: with no server to reach, Next.js reloads the whole page, which
// wipes the note and anything typed.
export type Unanswered = { ok: false; error: string; unanswered: true };

export const NO_ANSWER = "Couldn't reach Post Social. Check your connection and try again.";
// For what must not happen twice (a message, a post, a key): it may have worked.
export const MAYBE_DONE = "The connection dropped, so this may have gone through. Check before you try again.";
// For an out-of-date page holding something typed. Nothing refreshes by itself.
export const STALE_TYPED = "This page is out of date. Copy what you wrote, then refresh.";

export const isConnection = (error: unknown) =>
  (typeof navigator !== "undefined" && navigator.onLine === false) || (error instanceof TypeError && /fetch|load failed|network/i.test(error.message));

export async function answered<T>(call: () => Promise<T>, say: { lost?: string; stale?: string } = {}): Promise<T | Unanswered> {
  try {
    const result = await staleSafe<T, typeof STALE_RESULT>(call, STALE_RESULT);
    return result === STALE_RESULT ? { ok: false, error: say.stale ?? STALE_MESSAGE, unanswered: true } : (result as T);
  } catch (error) {
    // Redirects from the server travel as errors: let Next.js follow them.
    unstable_rethrow(error);
    // A dropped connection is nobody's bug. Anything else still reaches error tracking.
    try {
      if (!isConnection(error) && posthog.__loaded) posthog.captureException(error, { action_unanswered: true });
    } catch {
      // reporting must never break the page
    }
    return { ok: false, error: say.lost ?? NO_ANSWER, unanswered: true };
  }
}

export const wasUnanswered = (result: object): boolean => "unanswered" in result;
