"use client";

import { useEffect, useState } from "react";
import { defaultTitle, splitTags, type ComposerAccount, type PlatformChoice } from "@/lib/beta/composer-model";
import { cn } from "@/lib/utils";
import { YOUTUBE_CATEGORIES, youtubeTagsLength } from "../../../../../backend/lib/publishing/validate";
import type { YouTubePlaylistOption } from "./actions";
import { getYouTubePlaylists } from "./safe-actions";

const field = "h-9 rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px]";

// A YouTube post's own settings: title and who can see it, then the ones most posts leave
// alone (tags, category, playlist, made for kids, telling subscribers). The playlist list is
// read from YouTube, and only for channels that allowed managing them.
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
  const [more, setMore] = useState(() => Boolean(choice.tags || choice.category || choice.playlistId || choice.madeForKids || choice.notifySubscribers === false));
  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="flex justify-between text-xs text-ps-muted">Title <span className="font-mono">{title.length} / 100</span></span>
        <input value={title} maxLength={100} onChange={(e) => onChange({ title: e.target.value })} className={field} />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-ps-muted">Visibility</span>
        <span className="inline-flex rounded-[9px] border border-ps-fg/[0.08] bg-ps-ground p-[3px]" role="radiogroup" aria-label="YouTube visibility">
          {(["public", "unlisted", "private"] as const).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={(choice.privacy ?? "public") === p} onClick={() => onChange({ privacy: p })} className={cn("h-7 rounded-md px-2.5 text-xs capitalize", (choice.privacy ?? "public") === p ? "bg-ps-segment text-ps-text" : "text-ps-muted hover:text-ps-text")}>
              {p}
            </button>
          ))}
        </span>
      </div>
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
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-ps-muted">Add to playlist</span>
              <select value={choice.playlistId ?? ""} onChange={(e) => onChange({ playlistId: e.target.value || undefined })} disabled={!playlists} className={field}>
                <option value="">{playlists ? "No playlist" : playlistError ? "Playlists couldn't be read" : "Reading playlists…"}</option>
                {/* A playlist chosen earlier stays chosen while the list is read. */}
                {choice.playlistId && !playlists?.some((p) => p.id === choice.playlistId) && <option value={choice.playlistId}>The playlist chosen earlier</option>}
                {(playlists ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}{p.privacy_status && p.privacy_status !== "public" ? ` (${p.privacy_status})` : ""}</option>)}
              </select>
              {playlistError && <span className="text-xs text-ps-subtle">{playlistError}</span>}
            </label>
          )}
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="h-4 w-4 accent-[#9B6CFF]" checked={choice.madeForKids === true} onChange={(e) => onChange({ madeForKids: e.target.checked || undefined })} />
            Made for kids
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
