import posthog from "posthog-js";

// A page that crashed is caught by its error page, so the browser's own error tracking never
// sees it. This passes it on. Errors from our server carry a digest and were already reported
// there (src/instrumentation.ts).
export function reportCrash(error: unknown) {
  try {
    if (error && typeof error === "object" && "digest" in error && error.digest) return;
    if (posthog.__loaded) posthog.captureException(error, { page_crashed: true });
  } catch {
    // reporting must never break the page
  }
}
