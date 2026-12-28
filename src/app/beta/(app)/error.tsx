"use client";

import { useEffect } from "react";
import { STALE_MESSAGE, isUnrecognizedAction } from "@/lib/beta/stale-build";
import { reportCrash } from "@/lib/report-crash";

const BUTTON = "inline-flex h-[30px] items-center rounded-lg border border-ps-fg/[0.12] px-3 text-xs hover:border-ps-fg/25";

// Shown in place of an app page that crashed. The sidebar stays, so the rest of the app is
// still one click away.
export default function AppErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportCrash(error), [error]);
  // A page from before an update can't recover by trying again, only by loading afresh.
  const outOfDate = isUnrecognizedAction(error);
  return (
    <div role="alert" className="flex w-full max-w-[760px] flex-col items-start gap-4 px-4 pb-14 pt-5 sm:px-8">
      <div>
        <h1 className="m-0 text-lg font-medium">This page didn&apos;t load</h1>
        <p className="mt-1 text-ps-muted">
          {outOfDate ? STALE_MESSAGE : (
            <>
              Something went wrong on our side. Try again, and if it keeps happening, email{" "}
              <a href="mailto:support@postsocial.xyz" className="text-ps-plum-soft hover:text-ps-text">support@postsocial.xyz</a>.
            </>
          )}
        </p>
      </div>
      {outOfDate
        ? <button type="button" onClick={() => window.location.reload()} className={BUTTON}>Refresh</button>
        : <button type="button" onClick={() => retry()} className={BUTTON}>Try again</button>}
    </div>
  );
}
