"use client";

import Link from "next/link";
import { useState } from "react";
import { answered } from "@/lib/beta/answered";
import { useInBrowser } from "@/lib/beta/in-browser";
import { cn } from "@/lib/utils";
import { listVideos, type VideoSummary } from "./actions";

const number = (n: number | null) => (n === null ? "–" : n.toLocaleString("en-US"));
export function length(seconds: number | null) {
  if (seconds === null) return "";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
// local: in the person's own time zone (the browser), or UTC (the server, which doesn't know it).
const day = (iso: string | null, local: boolean) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", ...(local ? {} : { timeZone: "UTC" }) }) : "");

// Who can see the video, in the words YouTube Studio uses; a planned release says when, in
// the person's own time. local false (the server's pass) leaves the time out.
export function visibility(v: Pick<VideoSummary, "privacy_status" | "publish_at">, local = true) {
  if (v.publish_at) return local ? `Scheduled · public ${when(v.publish_at)}` : "Scheduled";
  return v.privacy_status === "public" ? "Public" : v.privacy_status === "unlisted" ? "Unlisted" : v.privacy_status === "private" ? "Private" : "";
}

export function VideosView(props: { workspaceId: string; accountId: string; channelName: string; initial: VideoSummary[]; nextCursor: string | null; loadError: string | null; canEdit: boolean }) {
  const { workspaceId, accountId } = props;
  const [videos, setVideos] = useState(props.initial);
  const [cursor, setCursor] = useState(props.nextCursor);
  const [find, setFind] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(props.loadError);
  const inBrowser = useInBrowser();

  async function more() {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    const next = await answered(() => listVideos({ workspaceId, accountId }, cursor));
    setLoading(false);
    if (!next.ok) return setError(next.error);
    setVideos((all) => [...all, ...next.data.videos.filter((v) => !all.some((a) => a.id === v.id))]);
    setCursor(next.data.next_cursor);
  }

  const wanted = find.trim().toLowerCase();
  const shown = wanted ? videos.filter((v) => v.title.toLowerCase().includes(wanted)) : videos;

  return (
    <div className="flex min-h-screen flex-col gap-4 px-4 pb-12 pt-5 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <Link href="/beta/accounts" className="text-xs text-ps-muted hover:text-ps-text">← Accounts</Link>
          <h1 className="m-0 truncate text-lg font-medium">{props.channelName}: videos</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link href={`/beta/accounts/${accountId}/playlists`} className="text-[13px] text-ps-plum-soft hover:underline">Playlists</Link>
          <label className="flex items-center gap-2">
            <span className="sr-only">Find a video by its title</span>
            <input value={find} onChange={(e) => setFind(e.target.value)} type="search" placeholder="Find by title" className="h-9 w-[240px] max-w-full rounded-lg border border-ps-line-strong bg-ps-ground px-3 text-[13px]" />
          </label>
        </div>
      </div>

      {error && <p role="alert" className="m-0 rounded-lg border border-ps-failed/30 bg-ps-failed/[0.08] px-3 py-2 text-ps-failed-text">{error}</p>}

      {shown.length === 0 && !error ? (
        <p className="m-0 rounded-xl border border-ps-line bg-ps-surface px-4 py-14 text-center text-ps-muted">
          {wanted ? (cursor ? "No loaded video has that in its title. Load older videos to look further back." : "No video has that in its title.") : "This channel has no videos yet."}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Videos">
          {shown.map((v) => (
            <li key={v.id}>
              <Link href={`/beta/accounts/${accountId}/videos/${v.id}`} className="flex items-center gap-3 rounded-xl border border-ps-fg/[0.06] bg-ps-surface p-2 hover:border-ps-fg/20">
                <span className="relative block h-[68px] w-[120px] shrink-0 overflow-hidden rounded-lg bg-ps-raised">
                  {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail */}
                  {v.thumbnail_url && <img src={v.thumbnail_url} alt="" className="h-full w-full object-cover" loading="lazy" />}
                  {v.duration_seconds !== null && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 font-mono text-[10px] text-white">{length(v.duration_seconds)}</span>}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-[13.5px] text-ps-text">{v.title || "Untitled"}</span>
                  <span className="flex flex-wrap gap-x-3 text-xs text-ps-subtle">
                    <span className={cn(v.publish_at && "text-ps-plum-soft")}>{visibility(v, inBrowser)}</span>
                    {v.published_at && <span>{day(v.published_at, inBrowser)}</span>}
                    <span>{number(v.views)} views</span>
                    <span>{number(v.likes)} likes</span>
                    <span>{number(v.comments)} comments</span>
                  </span>
                </span>
                <span className="hidden shrink-0 pr-2 text-xs text-ps-plum-soft sm:block">{props.canEdit ? "Edit" : "View"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {cursor && (
        <div>
          <button type="button" onClick={more} disabled={loading} className="h-9 rounded-lg border border-ps-line-strong px-3.5 text-[13px] hover:border-ps-fg/30 disabled:opacity-60">{loading ? "Loading…" : "Load older videos"}</button>
        </div>
      )}
    </div>
  );
}
