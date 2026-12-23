"use client";

// A thin line under a link that has been pressed while its page is still loading, for links
// that only change what a page shows (a period, a filter, a tab): the old numbers stay up until
// the new ones arrive, so without it a press looks like it did nothing. Goes inside the Link,
// which must be `relative`. Always there and only faded in, so nothing moves.
import { useLinkStatus } from "next/link";
import { cn } from "@/lib/utils";

export function LinkPending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  return (
    <span aria-hidden="true" data-pending={pending || undefined} className={cn("pointer-events-none absolute -bottom-0.5 inset-x-0 h-0.5 rounded-full bg-ps-plum transition-opacity", pending ? "opacity-100 motion-safe:animate-pulse" : "opacity-0", className)} />
  );
}
