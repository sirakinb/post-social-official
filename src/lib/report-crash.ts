import posthog from "posthog-js";
import { isConnection } from "@/lib/beta/answered";
import { isUnrecognizedAction, markStale } from "@/lib/beta/stale-build";

// A page that crashed is caught by its error page, so the browser's own error tracking never
// sees it. This passes it on, except what isn't a bug or is counted elsewhere: a dropped
// connection, a page older than the versions still running (counted once per tab), and errors
// from our server, which carry a digest and were reported there (src/instrumentation.ts).
export function reportCrash(error: unknown) {
  if (error && typeof error === "object" && "digest" in error && error.digest) return;
  if (isUnrecognizedAction(error)) return markStale(error);
  if (isConnection(error)) return;
  try {
    if (posthog.__loaded) posthog.captureException(error, { page_crashed: true });
  } catch {
    // reporting must never break the page
  }
}
