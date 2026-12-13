"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { FailedPostActions } from "@/components/beta/failed-post-actions";
import { ActorMark, type ActorKind } from "@/components/beta/marks";
import { Label, PlatformMark, Status, Thumb, type Tone } from "@/components/beta/ui";
import { cn } from "@/lib/utils";
import { approve, approveAll, cancel, reschedule } from "./actions";

// What each account's status means, in plain words.
const STATUS_LABEL: Record<string, string> = {
  queued: "waiting to send",
  processing: "sending",
  scheduled: "scheduled",
  published: "published",
  partially_published: "partly published",
  failed: "failed",
  cancelled: "cancelled",
  awaiting_approval: "waiting for approval",
};

export type CalendarPost = {
  id: string;
  status: string;
  caption: string;
  at: string;
  scheduled: boolean;
  by: { kind: string; name: string } | null;
  via: string;
  thumb: { url: string | null; isVideo: boolean } | null;
  // title, privacy: a YouTube video's title and who will see it.
  destinations: Array<{ platform: string; status: string; account: string; liveUrl: string | null; drafted?: boolean; accountId?: string; error?: string | null; mayBeLive?: boolean; title?: string | null; privacy?: string | null }>;
};

const PRIVACY_LABEL: Record<string, string> = { public: "Public", unlisted: "Unlisted", private: "Private" };

const subscribe = () => () => {};
const DAY = 86_400_000;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function statusOf(p: CalendarPost): { tone: Tone; label: string; bar: string } {
  switch (p.status) {
    case "published":
      if (p.destinations.length && p.destinations.every((d) => d.drafted)) return { tone: "attention", label: "In drafts", bar: "#F5B54A" };
      return { tone: "live", label: "Live", bar: "#3DD68C" };
    case "partially_published":
      return { tone: "attention", label: "Partly live", bar: "#F5B54A" };
    case "failed":
      return { tone: "failed", label: "Failed", bar: "#F2555A" };
    case "processing":
      return { tone: "attention", label: "Publishing", bar: "#F5B54A" };
    case "cancelled":
      return { tone: "quiet", label: "Cancelled", bar: "#6E6784" };
    case "awaiting_approval":
      return { tone: "attention", label: "Waiting", bar: "#F5B54A" };
    default:
      return { tone: "scheduled", label: "Scheduled", bar: "#9B6CFF" };
  }
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const mondayOf = (t: number) => {
  const d = new Date(startOfDay(t));
  const shift = (d.getDay() + 6) % 7;
  return d.getTime() - shift * DAY;
};
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export type CalendarMode = "month" | "week" | "list";

// The server loads posts from 40 days before the anchor to 70 days after it; ranges past
// that are fetched again around a new anchor.
const LOADED_BEFORE = 40 * DAY;
const LOADED_AFTER = 70 * DAY;

// The weeks (Monday to Sunday) that cover a month, so the grid is always whole weeks.
export function monthRange(year: number, month: number) {
  const first = new Date(year, month, 1, 12).getTime();
  const last = new Date(year, month + 1, 0, 12).getTime();
  const start = mondayOf(first);
  const end = mondayOf(last) + 7 * DAY;
  return { start, end, days: Math.round((end - start) / DAY) };
}

// initialView left out: month, or the list on phone-sized screens, where a month is too wide.
// waiting: posts that need the person's approval before they go out (one an AI agent prepared
// for YouTube, say), whatever their date. They are listed above the calendar.
export function CalendarView({ posts, waiting = [], anchor, canEdit, initialView }: { posts: CalendarPost[]; waiting?: CalendarPost[]; anchor: string; canEdit: boolean; initialView?: CalendarMode }) {
  const router = useRouter();
  // The current minute, read outside render (0 on the server, where the view isn't drawn).
  const minute = useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 60_000), () => 0);
  const ready = minute > 0;
  const [view, setViewState] = useState<CalendarMode>(() => initialView ?? (typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches ? "list" : "month"));
  // Months from the anchor's month (month and list), or weeks from the anchor's week.
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  // Approve all: asked for, then confirmed, so one stray click approves nothing.
  const [confirmAll, setConfirmAll] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  async function approveEvery() {
    setApproving(true);
    setApproveError(null);
    const r = await approveAll(waiting.map((p) => p.id));
    setApproving(false);
    setConfirmAll(false);
    if (!r.ok) setApproveError(r.error ?? "That didn't work. Try again.");
    router.refresh();
  }
  // Days showing every post, after "+N more" was clicked (by the day's start time).
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const toggleDay = (day: number) =>
    setExpanded((was) => {
      const next = new Set(was);
      if (!next.delete(day)) next.add(day);
      return next;
    });

  const anchorAt = Date.parse(anchor);
  const anchorDate = new Date(anchorAt);
  const rangeFor = (mode: CalendarMode, n: number) => {
    if (mode === "week") {
      const start = mondayOf(anchorAt) + n * 7 * DAY;
      return { start, end: start + 7 * DAY, days: 7 };
    }
    return monthRange(anchorDate.getFullYear(), anchorDate.getMonth() + n);
  };
  const range = rangeFor(view, offset);
  const { start: rangeStart, end: rangeEnd } = range;
  const shown = useMemo(() => posts.filter((p) => Date.parse(p.at) >= rangeStart && Date.parse(p.at) < rangeEnd).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)), [posts, rangeStart, rangeEnd]);
  const counts = { scheduled: shown.filter((p) => ["scheduled", "approved"].includes(p.status)).length, live: shown.filter((p) => p.status === "published").length };
  const selected = posts.find((p) => p.id === open) ?? waiting.find((p) => p.id === open) ?? null;

  if (!ready) return <div className="p-8 text-ps-subtle">Loading your calendar…</div>;

  const today = startOfDay(minute * 60_000);
  const shownMonth = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + (view === "week" ? 0 : offset), 1);
  const title =
    view === "week"
      ? `${new Date(range.start).toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${new Date(range.end - DAY).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
      : shownMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const loaded = (r: { start: number; end: number }) => r.start >= anchorAt - LOADED_BEFORE && r.end <= anchorAt + LOADED_AFTER;
  const reload = (mode: CalendarMode, at?: number) => {
    const qs = new URLSearchParams();
    if (at !== undefined) qs.set("from", new Date(at).toISOString().slice(0, 10));
    qs.set("view", mode); // explicit, so a phone that picked Month stays on Month
    router.push(`/beta/calendar${qs.size ? `?${qs}` : ""}`);
  };
  // Outside the loaded window: ask the server for posts around the new dates.
  const goTo = (step: number) => {
    setExpanded(new Set());
    const next = rangeFor(view, offset + step);
    if (loaded(next)) setOffset(offset + step);
    else reload(view, next.start + Math.floor(next.days / 2) * DAY);
  };
  const goToday = () => {
    setExpanded(new Set());
    if (Math.abs(today - anchorAt) < 7 * DAY) setOffset(0);
    else reload(view);
  };
  const setView = (mode: CalendarMode) => {
    // Keep the same dates in view: month to week lands on today's week when it's in the
    // month, else the month's first week; week to month lands on that week's month.
    if (mode === "week" && view !== "week") {
      const day = today >= range.start && today < range.end ? today : shownMonth.getTime();
      setOffset(Math.round((mondayOf(day) - mondayOf(anchorAt)) / (7 * DAY)));
    } else if (mode !== "week" && view === "week") {
      const d = new Date(range.start + 3 * DAY);
      setOffset((d.getFullYear() - anchorDate.getFullYear()) * 12 + d.getMonth() - anchorDate.getMonth());
    }
    setExpanded(new Set());
    setViewState(mode);
  };

  return (
    <div className="flex flex-col gap-4 px-4 sm:px-8 pb-12 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="m-0 text-lg font-medium">{title}</h1>
          <span className="text-ps-subtle">{counts.scheduled} scheduled · {counts.live} live</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex">
            <button type="button" aria-label="Earlier" onClick={() => goTo(-1)} className="h-[30px] rounded-l-lg border border-ps-fg/[0.08] px-2.5 text-ps-muted hover:text-ps-text">‹</button>
            <button type="button" onClick={goToday} className="h-[30px] border-y border-ps-fg/[0.08] px-3 text-xs text-ps-muted hover:text-ps-text">Today</button>
            <button type="button" aria-label="Later" onClick={() => goTo(1)} className="h-[30px] rounded-r-lg border border-ps-fg/[0.08] px-2.5 text-ps-muted hover:text-ps-text">›</button>
          </div>
          <span className="font-mono text-[11px] text-ps-subtle">{tz}</span>
          <div className="inline-flex rounded-[9px] border border-ps-fg/[0.08] bg-ps-surface p-[3px]" role="radiogroup" aria-label="View">
            {(
              [
                ["month", "Month"],
                ["week", "Week"],
                ["list", "List"],
              ] as const
            ).map(([id, text]) => (
              <button key={id} type="button" role="radio" aria-checked={view === id} onClick={() => setView(id)} className={cn("h-[26px] rounded-md px-3 text-xs", view === id ? "bg-ps-segment text-ps-text" : "text-ps-muted hover:text-ps-text")}>
                {text}
              </button>
            ))}
          </div>
          {canEdit && <Link href="/beta/create" className="inline-flex h-[30px] items-center rounded-lg bg-ps-plum px-3 font-medium text-ps-ground hover:bg-ps-plum-hover">New post</Link>}
        </div>
      </div>

      {waiting.length > 0 && (
        <section aria-labelledby="waiting-heading" className="rounded-xl border border-ps-line bg-ps-surface">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 pb-2 pt-3">
            <h2 id="waiting-heading" className="m-0 text-[13px] font-medium">Waiting for your approval</h2>
            <span className="text-xs text-ps-subtle">These go out only after you approve them.</span>
            {canEdit && waiting.length > 1 && !confirmAll && (
              <button type="button" data-attr="approve-all-posts" onClick={() => setConfirmAll(true)} className="ml-auto h-7 flex-none rounded-lg border border-ps-fg/[0.12] px-2.5 text-xs hover:border-ps-fg/25">Approve all</button>
            )}
          </div>
          {confirmAll && (
            <div role="group" aria-label="Approve all" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-ps-fg/[0.04] px-4 py-2.5">
              <span className="min-w-0 flex-1 text-xs text-ps-muted">Approve all {waiting.length} posts listed here? Each goes out at its time, or right away if it has none or the time has passed.</span>
              <button type="button" data-attr="confirm-approve-all-posts" disabled={approving} onClick={approveEvery} className="h-8 flex-none rounded-lg bg-ps-plum px-3 font-medium text-ps-ground hover:bg-ps-plum-hover disabled:opacity-60">{approving ? "Approving…" : `Approve all ${waiting.length}`}</button>
              <button type="button" disabled={approving} onClick={() => setConfirmAll(false)} className="h-8 flex-none rounded-lg border border-ps-fg/[0.12] px-3 hover:border-ps-fg/25 disabled:opacity-60">Not yet</button>
            </div>
          )}
          {approveError && <p role="alert" className="m-0 border-t border-ps-fg/[0.04] px-4 py-2.5 text-xs text-ps-failed-text">{approveError}</p>}
          {waiting.map((p) => (
            <div key={p.id} className="flex items-center gap-3 border-t border-ps-fg/[0.04] px-4 py-2.5">
              <Thumb url={p.thumb?.url ?? null} isVideo={p.thumb?.isVideo ?? false} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{p.destinations.find((d) => d.title)?.title || p.caption || "No caption"}</span>
                <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ps-subtle">
                  {p.destinations.map((d, i) => (
                    <span key={i} className="inline-flex min-w-0 items-center gap-1.5">
                      <PlatformMark platform={d.platform} size={16} className="rounded-[5px]" />
                      <span className="truncate">{d.account}</span>
                    </span>
                  ))}
                  <span>{p.scheduled ? new Date(p.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Goes out when you approve"}</span>
                </span>
              </span>
              <button type="button" data-attr="review-waiting-post" onClick={() => setOpen(p.id)} className="h-8 flex-none rounded-lg bg-ps-plum px-3 font-medium text-ps-ground hover:bg-ps-plum-hover">Review</button>
            </div>
          ))}
        </section>
      )}

      {view === "list" ? (
        <div className="rounded-xl border border-ps-line bg-ps-surface">
          {shown.length === 0 && (
            <p className="m-0 px-4 py-10 text-center text-ps-muted">
              Nothing in these dates.{" "}
              {canEdit && (
                <>
                  <Link href="/beta/create" className="text-ps-plum-soft hover:text-ps-text">Create a post</Link>, or{" "}
                  <Link href="/beta/api" className="text-ps-plum-soft hover:text-ps-text">connect your AI agent</Link> and ask it to schedule a week of posts.
                </>
              )}
            </p>
          )}
          {groupByDay(shown).map((g) => (
            <div key={g.day}>
              <Label className="border-b border-ps-fg/[0.04] px-4 pb-1.5 pt-3">{dayLabel(g.day, today)}</Label>
              {g.posts.map((p) => (
                <button key={p.id} type="button" onClick={() => setOpen(p.id)} className="flex w-full items-center gap-3 border-b border-ps-fg/[0.04] px-4 py-2.5 text-left hover:bg-ps-fg/[0.02]">
                  <span className="w-16 flex-none font-mono text-xs text-ps-muted">{time(p.at)}</span>
                  <Thumb url={p.thumb?.url ?? null} isVideo={p.thumb?.isVideo ?? false} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{p.caption || "No caption"}</span>
                    <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ps-subtle">
                      {/* Each account with its platform's logo: one brand often has the same name everywhere. */}
                      {p.destinations.map((d, i) => (
                        <span key={i} className="inline-flex min-w-0 items-center gap-1.5">
                          <PlatformMark platform={d.platform} size={16} className="rounded-[5px]" />
                          <span className="truncate">{d.account}</span>
                        </span>
                      ))}
                    </span>
                  </span>
                  <Status tone={statusOf(p).tone} label={statusOf(p).label} />
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-ps-line">
          <div className="grid min-w-[840px] [grid-template-columns:repeat(7,minmax(0,1fr))]">
            {WEEKDAYS.map((w) => <Label key={w} className="border-b border-ps-fg/[0.06] bg-ps-surface px-3 py-2.5">{w}</Label>)}
            {Array.from({ length: range.days }, (_, i) => {
              const dayStart = new Date(range.start + i * DAY + 12 * 3600_000);
              const key = startOfDay(dayStart.getTime());
              const items = shown.filter((p) => startOfDay(Date.parse(p.at)) === key);
              const isToday = key === today;
              const weekend = i % 7 >= 5;
              // In the month view, the days of the neighbouring months are dimmed.
              const outside = view === "month" && dayStart.getMonth() !== shownMonth.getMonth();
              // A full day shows its first few posts; "+N more" opens the rest in place.
              const limit = view === "month" ? 3 : 4;
              const all = expanded.has(key);
              return (
                <div key={key} className={cn("border-b border-r border-ps-fg/[0.05] p-2", view === "month" ? "min-h-[112px]" : "min-h-[160px]", weekend ? "bg-ps-weekend" : "bg-ps-ground", (key < today || outside) && "opacity-60", isToday && "shadow-[inset_0_2px_0_#9B6CFF]")}>
                  <div className="mb-1.5 flex items-center justify-between">
                    {isToday ? <span className="text-[11px] text-ps-plum-soft">Today</span> : <span />}
                    <span className={cn("font-mono text-[11px]", isToday ? "rounded-full bg-ps-plum px-1.5 text-ps-ground" : "text-ps-subtle")}>{dayStart.getDate()}</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {(all ? items : items.slice(0, limit)).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setOpen(p.id)}
                        className={cn("flex h-[26px] w-full items-center gap-1.5 rounded-md border bg-ps-raised px-1.5 text-left text-xs text-ps-text", open === p.id ? "border-ps-plum/70" : "border-ps-fg/[0.06] hover:border-ps-fg/20")}
                        style={{ boxShadow: `inset 2px 0 0 ${statusOf(p).bar}` }}
                        title={`${time(p.at)} · ${p.caption}`}
                      >
                        <PlatformMark platform={p.destinations[0]?.platform ?? "instagram"} size={16} className="rounded-[5px]" />
                        <span className="font-mono text-[11px] text-ps-muted">{time(p.at).replace(/ (AM|PM)/, (m) => m.trim().toLowerCase()[0])}</span>
                        <span className="min-w-0 flex-1 truncate">{p.caption || "No caption"}</span>
                        {p.destinations.length > 1 && <span className="font-mono text-[10px] text-ps-subtle">+{p.destinations.length - 1}</span>}
                      </button>
                    ))}
                    {items.length > limit && (
                      <button type="button" aria-expanded={all} onClick={() => toggleDay(key)} className="text-left text-[11px] text-ps-subtle hover:text-ps-text">
                        {all ? "Show less" : `+${items.length - limit} more`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {selected && <PostCard post={selected} canEdit={canEdit} now={minute * 60_000} onClose={() => setOpen(null)} />}
    </div>
  );
}

function groupByDay(posts: CalendarPost[]) {
  const out: Array<{ day: number; posts: CalendarPost[] }> = [];
  for (const p of posts) {
    const day = startOfDay(Date.parse(p.at));
    const last = out[out.length - 1];
    if (last?.day === day) last.posts.push(p);
    else out.push({ day, posts: [p] });
  }
  return out;
}

function dayLabel(day: number, today: number) {
  const d = new Date(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return day === today ? `Today · ${d}` : day === today + DAY ? `Tomorrow · ${d}` : d;
}

function PostCard({ post, canEdit, now, onClose }: { post: CalendarPost; canEdit: boolean; now: number; onClose: () => void }) {
  const router = useRouter();
  const [moving, setMoving] = useState(false);
  const [when, setWhen] = useState(toLocalInput(post.at));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const s = statusOf(post);
  const editable = canEdit && ["scheduled", "approved", "awaiting_approval"].includes(post.status);
  const waiting = post.status === "awaiting_approval";
  // A time that has passed means the post goes out as soon as it is approved.
  const later = post.scheduled && Date.parse(post.at) > now;

  async function act(run: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setError(null);
    const r = await run();
    setBusy(false);
    if (!r.ok) return setError(r.error ?? "That didn't work. Try again.");
    onClose();
    router.refresh();
  }

  // Escape closes the card.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Sits above the support chat bubble (bottom right), which would otherwise cover Close.
  return (
    <div role="dialog" aria-label="Post" className="fixed bottom-24 right-4 z-40 w-[360px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-ps-fg/10 bg-ps-dialog shadow-[0_24px_60px_rgba(0,0,0,0.55)] sm:right-6">
      <div className="flex items-start gap-3 p-4">
        <Thumb url={post.thumb?.url ?? null} isVideo={post.thumb?.isVideo ?? false} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-ps-muted">{new Date(post.at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
            <Status tone={s.tone} label={s.label} />
          </div>
          <p className="m-0 mt-1.5 line-clamp-3 leading-snug">{post.caption || "No caption"}</p>
        </div>
      </div>
      <div className="flex flex-col gap-1.5 border-t border-ps-fg/[0.06] px-4 py-3">
        {post.destinations.map((d, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-xs">
              <PlatformMark platform={d.platform} size={18} />
              <span className="min-w-0 flex-1 truncate">{d.account}</span>
              {waiting && d.privacy && <span className="flex-none text-ps-subtle">{PRIVACY_LABEL[d.privacy] ?? d.privacy}</span>}
              {d.liveUrl?.startsWith("https://") ? <a href={d.liveUrl} target="_blank" rel="noreferrer" className="text-ps-plum-soft hover:text-ps-text">View live ↗</a> : <span className={d.status === "failed" ? "text-ps-failed-text" : "text-ps-subtle"}>{d.drafted ? "in TikTok drafts" : STATUS_LABEL[d.status] ?? d.status.replaceAll("_", " ")}</span>}
            </div>
            {waiting && d.title && <p className="m-0 line-clamp-2 pl-[26px] text-xs text-ps-muted">{d.title}</p>}
            {d.status === "failed" && (
              <div className="flex flex-col gap-1.5 pl-[26px]">
                {d.error && (
                  <p className="m-0 line-clamp-3 text-xs text-ps-failed-text">
                    {d.error}
                    {/Billing page/.test(d.error) && (
                      <>
                        {" "}
                        <Link href="/beta/billing" className="underline underline-offset-2">Go to Billing</Link>
                      </>
                    )}
                  </p>
                )}
                {canEdit && d.accountId && <FailedPostActions postId={post.id} accountId={d.accountId} platform={d.platform} mayBeLive={Boolean(d.mayBeLive)} onDone={onClose} />}
              </div>
            )}
          </div>
        ))}
        {post.by && (
          <div className="mt-1 flex items-center gap-2 text-xs text-ps-subtle">
            <ActorMark kind={post.by.kind as ActorKind} name={post.by.name} size={16} />
            {post.scheduled ? "Scheduled" : "Posted"} by {post.by.name}{post.via === "mcp" ? " via your AI agent" : post.via === "api" ? " via the API" : ""}
          </div>
        )}
      </div>
      {moving && (
        <div className="flex items-center gap-2 border-t border-ps-fg/[0.06] px-4 py-3">
          <label className="sr-only" htmlFor="move-to">New time</label>
          <input id="move-to" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="h-8 flex-1 rounded-lg border border-ps-line-strong bg-ps-ground px-2 text-[13px]" />
          <button type="button" data-attr="reschedule-post" disabled={busy} onClick={() => act(() => reschedule(post.id, new Date(when).toISOString()))} className="h-8 rounded-lg bg-ps-plum px-3 font-medium text-ps-ground disabled:opacity-60">Move</button>
        </div>
      )}
      {waiting && (
        <p className="m-0 border-t border-ps-fg/[0.06] px-4 py-3 text-xs text-ps-muted">
          {post.destinations.some((d) => d.platform === "youtube")
            ? "This post goes to YouTube, which asks that you approve each post your AI agent or the API prepares. Nothing goes out until you do."
            : "This post is waiting for your approval. Nothing goes out until you approve it."}
          {canEdit ? " Open Edit to see or change everything first." : ""}
        </p>
      )}
      {error && <p role="alert" className="m-0 px-4 pb-2 text-xs text-ps-failed-text">{error}</p>}
      <div className="flex flex-wrap gap-2 border-t border-ps-fg/[0.06] px-4 py-3">
        {editable && waiting && (
          <button type="button" data-attr="approve-post" disabled={busy} onClick={() => act(() => approve(post.id))} className="h-8 w-full whitespace-nowrap rounded-lg bg-ps-plum px-3 font-medium text-ps-ground hover:bg-ps-plum-hover disabled:opacity-60">
            {later ? "Approve and schedule" : "Approve and publish"}
          </button>
        )}
        {editable && <Link href={`/beta/create?post=${post.id}`} className={cn("inline-flex h-8 flex-1 items-center justify-center rounded-lg", waiting ? "border border-ps-fg/[0.12] hover:border-ps-fg/25" : "bg-ps-plum font-medium text-ps-ground hover:bg-ps-plum-hover")}>Edit</Link>}
        {editable && post.status === "scheduled" && !moving && (
          <button type="button" onClick={() => setMoving(true)} className="h-8 flex-1 rounded-lg border border-ps-fg/[0.12] hover:border-ps-fg/25">Move</button>
        )}
        {editable && (confirmCancel ? (
          <button type="button" data-attr="cancel-post" disabled={busy} onClick={() => act(() => cancel(post.id))} className="h-8 flex-1 whitespace-nowrap rounded-lg border border-ps-failed/40 px-2 text-ps-failed-text">Confirm cancel</button>
        ) : (
          <button type="button" onClick={() => setConfirmCancel(true)} className="h-8 flex-1 whitespace-nowrap rounded-lg border border-ps-fg/[0.12] px-2 text-ps-failed-text hover:border-ps-failed/40">Cancel post</button>
        ))}
        <button type="button" onClick={onClose} className="h-8 rounded-lg px-3 text-ps-subtle hover:text-ps-text">Close</button>
      </div>
    </div>
  );
}
