"use client";

// A small "i" beside a title that says, in a sentence or two, what the section shows.
// Opens on hover, on keyboard focus and on a tap; closes on Escape or a tap elsewhere.
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export function InfoTip({ label, children, align = "left" }: { label: string; children: React.ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);

  // Phones have no hover and don't always blur a tapped button, so a tap elsewhere closes it.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <span ref={root} className="relative inline-flex flex-none" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={`About ${label}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-ps-subtle hover:text-ps-text focus-visible:text-ps-text focus-visible:outline focus-visible:outline-1 focus-visible:outline-ps-plum"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <circle cx="8" cy="8" r="6.4" />
          <path d="M8 7.2v3.9" strokeLinecap="round" />
          <circle cx="8" cy="4.9" r="0.55" fill="currentColor" stroke="none" />
        </svg>
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className={cn(
            "absolute top-full z-30 mt-1.5 block w-64 max-w-[calc(100vw-3rem)] rounded-lg border border-ps-line-strong bg-ps-raised px-3 py-2 text-left text-[11px] font-normal leading-relaxed text-ps-muted shadow-lg",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {children}
        </span>
      )}
    </span>
  );
}
