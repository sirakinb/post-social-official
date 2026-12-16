"use client";

// The Analytics page's charts. Each one answers to the pointer: point at a bar or anywhere
// along a line and a small card shows the exact numbers for that week or day. The arrow keys
// do the same once a chart has focus, and on a phone a tap or a drag does.
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { count, signed } from "@/lib/beta/analytics-view";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const weekday = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const FOCUS = "rounded-md outline-none focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-ps-plum";

// Which point of a chart is being read, by pointer or by keyboard.
export function useScrub(points: number) {
  const [at, setAt] = useState<number | null>(null);
  const clamp = (i: number) => Math.max(0, Math.min(points - 1, i));
  return {
    active: at !== null && points > 0 ? clamp(at) : null,
    set: (i: number) => setAt(clamp(i)),
    props: {
      tabIndex: 0,
      // A finger lifting off the chart leaves the numbers up; a mouse moving away clears them.
      onPointerLeave: (e: React.PointerEvent) => e.pointerType === "mouse" && setAt(null),
      onFocus: () => setAt((i) => i ?? points - 1),
      onBlur: () => setAt(null),
      onKeyDown: (e: React.KeyboardEvent) => {
        const from = at ?? points - 1;
        const to = e.key === "ArrowLeft" ? from - 1 : e.key === "ArrowRight" ? from + 1 : e.key === "Home" ? 0 : e.key === "End" ? points - 1 : null;
        if (e.key === "Escape") setAt(null);
        if (to === null) return;
        e.preventDefault();
        setAt(clamp(to));
      },
    },
  };
}

// The card of numbers beside the point being read. `x` is how far across the chart the point
// is (0 to 1); the card slides with it, so it never hangs over either edge.
export function ChartTip({ x, bottom = "100%", wide, children }: { x: number; bottom?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className={cn("pointer-events-none absolute z-20 mb-2 rounded-lg border border-ps-line-strong bg-ps-raised px-2.5 py-2 text-[11px] leading-snug text-ps-muted shadow-lg", wide ? "w-60 max-w-full" : "whitespace-nowrap")}
      style={{ left: `${x * 100}%`, bottom, transform: `translateX(-${x * 100}%)` }}
    >
      {children}
    </div>
  );
}

export function TipRows({ title, rows, total }: { title: string; rows: Array<{ label: string; value: string; color?: string }>; total?: { label: string; value: string } }) {
  return (
    <>
      <p className="font-medium text-ps-text">{title}</p>
      <ul className="mt-1 space-y-0.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5">
              {r.color && <span className="h-2 w-2 flex-none rounded-full" style={{ background: r.color }} />}
              {r.label}
            </span>
            <span className="tabular-nums text-ps-text">{r.value}</span>
          </li>
        ))}
      </ul>
      {total && (
        <p className="mt-1 flex items-center justify-between gap-4 border-t border-ps-fg/[0.08] pt-1">
          <span>{total.label}</span>
          <span className="font-medium tabular-nums text-ps-text">{total.value}</span>
        </p>
      )}
    </>
  );
}

export type WeekBar = {
  week_start: string;
  cut?: "start" | "end" | "both" | null; // the period holds only part of this week
  aria: string; // the whole week in words, for screen readers
  parts: Array<{ label: string; value: number; color: string }>;
  rows?: Array<{ label: string; value: string; color?: string }>; // the card's lines, when they differ from the parts
  total?: { label: string; value: string };
  top: string; // the number written above the bar
};

// Weekly bars, stacked by part. The newest bar is the week still running, and says so.
export function WeekBars({ name, bars, max }: { name: string; bars: WeekBar[]; max: number }) {
  const scrub = useScrub(bars.length);
  const active = scrub.active;
  const last = bars.length - 1;
  // A week the period only holds part of says so: its bar is lower for that reason alone.
  const part = (i: number) => (bars[i].cut === "start" ? " (only partly in this period)" : bars[i].cut || i === last ? " (so far)" : "");
  const title = (i: number) => `Week of ${day(bars[i].week_start)}${part(i)}`;
  // With many weeks only some are dated, spaced so the dates never run into each other or
  // into "This week" at the end.
  const step = bars.length <= 6 ? 1 : bars.length <= 10 ? 2 : 3;
  const dated = (i: number) => i % step === 0 && last - i >= step;
  return (
    <div className={cn("relative", FOCUS)} role="group" aria-label={`${name}. Use the left and right arrow keys to read each week.`} {...scrub.props}>
      <div className="flex h-40 items-end gap-1.5" role="img" aria-label={name}>
        {bars.map((b, i) => {
          const sum = b.parts.reduce((t, p) => t + p.value, 0);
          return (
            <div
              key={b.week_start}
              aria-label={b.aria}
              onPointerEnter={() => scrub.set(i)}
              onPointerDown={() => scrub.set(i)}
              className={cn("mx-auto flex h-full min-w-0 max-w-14 flex-1 flex-col justify-end transition-opacity", active !== null && active !== i && "opacity-40")}
            >
              <span className="mb-1 truncate text-center text-[10px] tabular-nums text-ps-subtle">{sum > 0 ? b.top : ""}</span>
              {b.parts.map((p) => (p.value ? <div key={p.label} style={{ height: `${(p.value / max) * 86}%`, background: p.color }} className="w-full first-of-type:rounded-t-sm" /> : null))}
              {sum === 0 && <div className="h-px w-full bg-ps-fg/[0.12]" />}
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1.5 text-[10px] text-ps-subtle" aria-hidden="true">
        {bars.map((b, i) => (
          <span key={b.week_start} className={cn("flex min-w-0 flex-1 justify-center", active === i && "text-ps-text")}>
            <span className="whitespace-nowrap">{i === last && bars.length > 1 ? "This week" : dated(i) || bars.length === 1 ? day(b.week_start) : ""}</span>
          </span>
        ))}
      </div>
      {active !== null && (
        <ChartTip x={(active + 0.5) / bars.length} bottom="calc(100% - 0.5rem)">
          <TipRows title={title(active)} rows={bars[active].rows ?? bars[active].parts.map((p) => ({ label: p.label, value: count(p.value), color: p.color }))} total={bars[active].total} />
        </ChartTip>
      )}
    </div>
  );
}

// An account's followers day by day. Pointing anywhere along it shows that day's count and
// how it moved from the count before.
// `today` is the newest day a count can carry (counts are filed under UTC days, which run
// ahead of an evening in the US), so that point reads "Today" instead of tomorrow's date.
export function FollowerLine({ name, color, points, today }: { name: string; color: string; points: Array<{ day: string; followers: number }>; today?: string }) {
  const scrub = useScrub(points.length);
  const box = useRef<HTMLDivElement>(null);
  const W = 260;
  const H = 64;
  const values = points.map((p) => p.followers);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // The line fills the height, but never zooms in so far that one follower coming or going
  // looks like a mountain: the scale always spans at least a few followers (1% on big accounts).
  const span = Math.max(max - min, 4, Math.round(max * 0.01));
  const low = (max + min) / 2 - span / 2;
  const x = (i: number) => (points.length === 1 ? 0.5 : i / (points.length - 1));
  const y = (v: number) => (H - 6 - ((v - low) / span) * (H - 12)) / H;
  const line = points.map((p, i) => `${x(i) * W},${y(p.followers) * H}`).join(" ");
  const read = (e: React.PointerEvent) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect?.width) return;
    scrub.set(Math.round(((e.clientX - rect.left) / rect.width) * (points.length - 1)));
  };
  const active = scrub.active;
  const point = active === null ? null : points[active];
  const before = active ? points[active - 1] : null;
  const nextDay = (iso: string) => new Date(Date.parse(iso) + 86_400_000).toISOString().slice(0, 10);
  return (
    <div className="mt-3">
      <div
        ref={box}
        className={cn("relative h-16 cursor-crosshair touch-pan-y", FOCUS)}
        role="group"
        aria-label={`${name}: followers day by day. Use the left and right arrow keys to read each day.`}
        {...scrub.props}
        onPointerMove={read}
        onPointerDown={read}
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="none" role="img" aria-label={`${name} followers over time`}>
          <polygon fill={color} opacity={0.1} points={`0,${H} ${line} ${W},${H}`} />
          <polyline fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" points={line} vectorEffect="non-scaling-stroke" />
        </svg>
        {point && active !== null && (
          <>
            <span className="pointer-events-none absolute inset-y-0 w-px bg-ps-fg/20" style={{ left: `${x(active) * 100}%` }} />
            <span className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ps-surface" style={{ left: `${x(active) * 100}%`, top: `${y(point.followers) * 100}%`, background: color }} />
            <ChartTip x={x(active)} bottom={`${(1 - y(point.followers)) * 100}%`}>
              <p className="font-medium text-ps-text">{point.day === today ? "Today" : weekday(point.day)}</p>
              <p className="mt-0.5"><span className="tabular-nums text-ps-text">{count(point.followers)}</span> followers</p>
              {before && (
                <p className="mt-0.5">
                  <span className={cn("tabular-nums", point.followers > before.followers ? "text-ps-live-text" : point.followers < before.followers ? "text-ps-failed-text" : "")}>{signed(point.followers - before.followers)}</span>{" "}
                  {nextDay(before.day) === point.day ? "from the day before" : `since ${day(before.day)}`}
                </p>
              )}
            </ChartTip>
          </>
        )}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-ps-subtle" aria-hidden="true">
        <span>{day(points[0].day)}</span>
        <span>{points[points.length - 1].day === today ? "Today" : day(points[points.length - 1].day)}</span>
      </div>
    </div>
  );
}
