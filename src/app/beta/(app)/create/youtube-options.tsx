"use client";

import { useEffect, useState } from "react";
import { defaultTitle, splitTags, type ComposerAccount, type PlatformChoice } from "@/lib/beta/composer-model";
import { fromLocalField, toLocalField } from "@/lib/beta/datetime-field";
import { cn } from "@/lib/utils";
import { YOUTUBE_CATEGORIES, youtubeTagsLength } from "../../../../../backend/lib/publishing/validate";
import type { YouTubePlaylistOption } from "./actions";
import { YouTubePlaylistSelect } from "@/components/beta/youtube-playlist-select";
import { createYouTubePlaylist, getYouTubePlaylists } from "./safe-actions";

const field = "h-9 rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px]";

// A release time to start from when "Scheduled" is picked; the person sets the real one.
function tomorrowAtThisHour() {
  const start = new Date(Date.now() + 24 * 3600_000);
  start.setMinutes(0, 0, 0);
  return start.toISOString();
}

// A YouTube post's own settings: title and who can see it, then the ones most posts leave
// alone (tags, category, playlist, made for kids, telling subscribers). The playlist list is
// read from YouTube, and only for channels that allowed managing them; a new playlist can be
// made from the same list.
export function YouTubeOptions({ workspaceId, account, choice, caption, onChange }: { workspaceId: string; account: ComposerAccount; choice: PlatformChoice; caption: string; onChange: (c: Partial<PlatformChoice>) => void }) {
  const [playlists, setPlaylists] = useState<YouTubePlaylistOption[] | null>(null);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  useEffect(() => {
    if (!account.youtubeManage) return;
    let live = true;
    void getYouTubePlaylists(workspaceId, account.id).then((r) => {
      if (!live) return;
      if (r.ok) setPlaylists(r.data);
      else setPlaylistError(r.error);
    });
    return () => {
      live = false;
    };
  }, [workspaceId, account.id, account.youtubeManage]);

  const title = choice.title ?? defaultTitle(caption);
  const tagsUsed = youtubeTagsLength(splitTags(choice.tags ?? ""));
  // Open from the start when the post already uses one of them; after that the person decides.
  const [more, setMore] = useState(() => Boolean(choice.tags || choice.category || choice.playlistId || choice.madeForKids || choice.notifySubscribers === false || choice.syntheticMedia || choice.paidPromotion));
  // "Scheduled" is YouTube's own scheduling: private until YouTube makes it public at a time.
  const visibility = choice.publishAt ? "scheduled" : (choice.privacy ?? "public");
  const pick = (value: "public" | "unlisted" | "private" | "scheduled") => {
    if (value !== "scheduled") return onChange({ privacy: value, publishAt: undefined });
    onChange({ privacy: "private", publishAt: tomorrowAtThisHour() });
  };
  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="flex justify-between text-xs text-ps-muted">Title <span className="font-mono">{title.length} / 100</span></span>
        <input value={title} maxLength={100} onChange={(e) => onChange({ title: e.target.value })} className={field} />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-ps-muted">Visibility</span>
        <span className="inline-flex rounded-[9px] border border-ps-fg/[0.08] bg-ps-ground p-[3px]" role="radiogroup" aria-label="YouTube visibility">
          {(["public", "unlisted", "private", "scheduled"] as const).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={visibility === p} onClick={() => pick(p)} className={cn("h-7 rounded-md px-2.5 text-xs capitalize", visibility === p ? "bg-ps-segment text-ps-text" : "text-ps-muted hover:text-ps-text")}>
              {p}
            </button>
          ))}
        </span>
      </div>
      {choice.publishAt && (
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-ps-muted">YouTube makes it public at</span>
          <input type="datetime-local" value={toLocalField(choice.publishAt)} onChange={(e) => e.target.value && onChange({ publishAt: fromLocalField(e.target.value) })} className={field} />
          <span className="text-xs text-ps-subtle">The video goes up when this post is sent and stays private until then, so it has finished processing and you can add an end screen and cards in YouTube Studio first. Pick a time after the post is sent.</span>
        </label>
      )}
      <details open={more} onToggle={(e) => setMore(e.currentTarget.open)} className="group">
        <summary className="cursor-pointer list-none text-xs text-ps-plum hover:underline">
          <span className="group-open:hidden">More settings</span>
          <span className="hidden group-open:inline">Fewer settings</span>
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="flex justify-between text-xs text-ps-muted">Tags <span className={cn("font-mono", tagsUsed > 500 && "text-ps-failed-text")}>{tagsUsed} / 500</span></span>
            <input value={choice.tags ?? ""} onChange={(e) => onChange({ tags: e.target.value })} placeholder="how to, social media" className={field} />
            <span className="text-xs text-ps-subtle">Separate with commas.</span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-ps-muted">Category</span>
            <select value={choice.category ?? "people"} onChange={(e) => onChange({ category: e.target.value === "people" ? undefined : e.target.value })} className={field}>
              {Object.entries(YOUTUBE_CATEGORIES).map(([id, category]) => <option key={id} value={id}>{category.label}</option>)}
            </select>
          </label>
          {account.youtubeManage && (
            <div className="flex flex-col gap-1.5">
              <YouTubePlaylistSelect
                playlists={playlists}
                value={choice.playlistId ?? ""}
                none={playlists ? "No playlist" : playlistError ? "Playlists couldn't be read" : "Reading playlists…"}
                fieldClass={field}
                onChange={(id) => onChange({ playlistId: id || undefined })}
                create={(title, privacy) => createYouTubePlaylist(workspaceId, account.id, title, privacy)}
                onCreated={(playlist) => setPlaylists((list) => [...(list ?? []), { id: playlist.id, title: playlist.title, privacy_status: playlist.privacy_status ?? null }])}
              />
              {playlistError && <span className="text-xs text-ps-subtle">{playlistError}</span>}
            </div>
          )}
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="h-4 w-4 accent-[#9B6CFF]" checked={choice.madeForKids === true} onChange={(e) => onChange({ madeForKids: e.target.checked || undefined })} />
            Made for kids
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="h-4 w-4 accent-[#9B6CFF]" checked={choice.syntheticMedia === true} onChange={(e) => onChange({ syntheticMedia: e.target.checked || undefined })} />
            Has realistic altered or AI-made content
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="h-4 w-4 accent-[#9B6CFF]" checked={choice.paidPromotion === true} onChange={(e) => onChange({ paidPromotion: e.target.checked || undefined })} />
            Contains a paid promotion
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="h-4 w-4 accent-[#9B6CFF]" checked={choice.notifySubscribers !== false} onChange={(e) => onChange({ notifySubscribers: e.target.checked ? undefined : false })} />
            Tell subscribers about it
          </label>
        </div>
      </details>
    </>
  );
}
