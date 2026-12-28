"use client";

import { useEffect } from "react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { reportCrash } from "@/lib/report-crash";

// Shown in place of a public page that crashed.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportCrash(error), [error]);
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 text-center">
      <Brand className="mb-8" />
      <h1 className="font-display text-2xl font-semibold text-ink">This page didn&apos;t load</h1>
      <p className="mt-2 max-w-md text-ink-muted">
        Something went wrong on our side. Try again, and if it keeps happening, email{" "}
        <a href="mailto:support@postsocial.xyz" className="text-accent hover:underline">support@postsocial.xyz</a>.
      </p>
      <Button variant="primary" className="mt-6" onClick={() => retry()}>Try again</Button>
    </div>
  );
}
