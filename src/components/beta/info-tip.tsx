"use client";

// A small "i" beside a title that says, in a sentence or two, what the section shows.
// Opens on hover, on keyboard focus and on a tap; closes on Escape, on scrolling or on a tap
// elsewhere. The text is placed against the window, not its parent: it stays on a phone's
// screen wherever the "i" is, and a table that scrolls sideways can't cut it off.
import { useEffect, useId, useRef, useState } from "react";

const WIDTH = 256;
const EDGE = 12; // the least space kept to either side of the screen
const GAP = 6;

// Where the text goes for an "i" at `box`: under it, or above when it sits low on the screen.
export function tipPlace(box: { left: number; right: number; top: number; bottom: number }, screen: { width: number; height: number }, align: "left" | "right") {
  const width = Math.min(WIDTH, screen.width - 2 * EDGE);
  const wanted = align === "right" ? box.right - width : box.left;
  const left = Math.max(EDGE, Math.min(screen.width - EDGE - width, wanted));
  return box.bottom > screen.height * 0.65 ? { left, width, bottom: screen.height - box.top + GAP } : { left, width, top: box.bottom + GAP };
}

export function InfoTip({ label, children, align = "left" }: { label: string; children: React.ReactNode; align?: "left" | "right" }) {
  const [place, setPlace] = useState<ReturnType<typeof tipPlace> | null>(null);
  const open = place !== null;
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const show = () => {
    if (root.current) setPlace(tipPlace(root.current.getBoundingClientRect(), { width: document.documentElement.clientWidth, height: window.innerHeight }, align));
  };
  const hide = () => setPlace(null);

  // Phones have no hover and don't always blur a tapped button, so a tap elsewhere closes it.
  // Scrolling closes it too: it is placed against the window and would be left behind.
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setPlace(null);
    };
    const moved = () => setPlace(null);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", moved, true);
    window.addEventListener("resize", moved);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", moved, true);
      window.removeEventListener("resize", moved);
    };
  }, [open]);

  return (
    <span ref={root} className="relative inline-flex flex-none" onMouseEnter={show} onMouseLeave={hide}>
      <button
        type="button"
        aria-label={`About ${label}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={show}
        onFocus={show}
        onBlur={hide}
        onKeyDown={(e) => e.key === "Escape" && hide()}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-ps-subtle hover:text-ps-text focus-visible:text-ps-text focus-visible:outline focus-visible:outline-1 focus-visible:outline-ps-plum"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <circle cx="8" cy="8" r="6.4" />
          <path d="M8 7.2v3.9" strokeLinecap="round" />
          <circle cx="8" cy="4.9" r="0.55" fill="currentColor" stroke="none" />
        </svg>
      </button>
      {place && (
        <span
          id={id}
          role="tooltip"
          style={place}
          className="fixed z-50 block whitespace-normal rounded-lg border border-ps-line-strong bg-ps-raised px-3 py-2 text-left text-[11px] font-normal leading-relaxed text-ps-muted shadow-lg"
        >
          {children}
        </span>
      )}
    </span>
  );
}
