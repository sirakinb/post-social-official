"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { YOUTUBE_CATEGORIES } from "../../../../../backend/lib/publishing/validate";
import { YouTubePlaylistSelect, type PlaylistOption } from "@/components/beta/youtube-playlist-select";
import { createYouTubePlaylist, deleteYouTubeVideo, getYouTubePlaylists, getYouTubeVideo, updateYouTubeVideo, type YouTubeVideo, type YouTubeVideoChanges } from "./actions";

const field = "h-9 w-full rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px] text-ps-text";
const splitTags = (text: string) => [...new Set(text.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean))];
const same = (a: string[], b: string[]) => a.length === b.length && a.every((t, i) => t === b[i]);

// "Edit on YouTube" under a YouTube post: change the video's title, description, tags,
// category and who can see it, add it to a playlist, or delete it. Shown only for channels
// that allowed managing them, to people who may change things.
export function YouTubeVideoButton(props: { workspaceId: string; accountId: string; videoId: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      {" · "}
      <button type="button" onClick={() => setOpen(true)} className="text-ps-plum-soft hover:underline">Edit on YouTube</button>
      {open && <YouTubeVideoDialog {...props} onClose={close} />}
    </>
  );
}

function YouTubeVideoDialog(props: { workspaceId: string; accountId: string; videoId: string; onClose: () => void }) {
  const router = useRouter();
  const [video, setVideo] = useState<YouTubeVideo | null>(null);
  const [playlists, setPlaylists] = useState<PlaylistOption[] | null>(null);
  const [playlistsError, setPlaylistsError] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", tags: "", category: "people", privacy: "public", kids: false, playlist: "" });
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const { workspaceId, accountId, videoId, onClose } = props;

  useEffect(() => {
    let live = true;
    void getYouTubeVideo({ workspaceId, accountId, videoId }).then((r) => {
      if (!live) return;
      if (!r.ok) return setError(r.error);
      const v = r.data.video;
      setVideo(v);
      setForm({ title: v.title, description: v.description, tags: v.tags.join(", "), category: v.category ?? "people", privacy: v.privacy_status ?? "public", kids: v.made_for_kids, playlist: "" });
    });
    void getYouTubePlaylists(workspaceId, accountId).then((r) => {
      if (!live) return;
      if (r.ok) setPlaylists(r.data.playlists);
      else setPlaylistsError(true);
    });
    return () => {
      live = false;
    };
  }, [workspaceId, accountId, videoId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Only what the person changed is sent, so nothing else on the video is touched.
  function changes(v: YouTubeVideo): YouTubeVideoChanges {
    const tags = splitTags(form.tags);
    return {
      ...(form.title.trim() !== v.title ? { title: form.title.trim() } : {}),
      ...(form.description.trim() !== v.description.trim() ? { description: form.description } : {}),
      ...(!same(tags, v.tags) ? { tags } : {}),
      ...(form.category !== (v.category ?? "people") ? { category: form.category } : {}),
      ...(form.privacy !== (v.privacy_status ?? "public") ? { privacy_status: form.privacy } : {}),
      ...(form.kids !== v.made_for_kids ? { made_for_kids: form.kids } : {}),
      ...(form.playlist ? { playlist_id: form.playlist } : {}),
    };
  }
  const pending = video ? changes(video) : {};
  const changed = Object.keys(pending).length > 0;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!video || !changed) return;
    setBusy("save");
    setError(null);
    const result = await updateYouTubeVideo({ workspaceId, accountId, videoId }, pending);
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setVideo(result.data.video);
    setForm((f) => ({ ...f, playlist: "" }));
    setSaved(true);
    // Saved, but the playlist didn't take the video: say so next to "Saved".
    if (result.data.playlist_error) setError(result.data.playlist_error);
    router.refresh();
  }

  async function remove() {
    setBusy("delete");
    setError(null);
    const result = await deleteYouTubeVideo({ workspaceId, accountId, videoId });
    setBusy(null);
    if (!result.ok) return setError(result.error);
    router.refresh();
    onClose();
  }

  const set = (change: Partial<typeof form>) => (setForm((f) => ({ ...f, ...change })), setSaved(false));
  // Drawn at the end of the page, not inside the line of text the button sits in.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Edit on YouTube" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <form onSubmit={save} className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-2xl border border-ps-fg/10 bg-ps-dialog text-left shadow-[0_24px_60px_rgba(0,0,0,0.55)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 border-b border-ps-fg/[0.06] px-5 py-3.5">
          <h2 className="m-0 text-sm font-medium text-ps-text">Edit on YouTube</h2>
          <button type="button" onClick={onClose} className="px-1 text-xs text-ps-subtle hover:text-ps-text">Close</button>
        </div>
        <div className="flex flex-col gap-3.5 overflow-y-auto px-5 py-4 text-[13px] text-ps-text">
          {!video && !error && <p className="m-0 text-ps-muted">Reading the video from YouTube…</p>}
          {video && (
            <>
              <label className="flex flex-col gap-1.5">
                <span className="flex justify-between text-xs text-ps-muted">Title <span className="font-mono">{form.title.length} / 100</span></span>
                <input required maxLength={100} value={form.title} onChange={(e) => set({ title: e.target.value })} className={field} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-ps-muted">Description</span>
                <textarea maxLength={5000} rows={5} value={form.description} onChange={(e) => set({ description: e.target.value })} className={cn(field, "h-auto resize-y py-2")} />
              </label>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs text-ps-muted">Who can see it</span>
                  <select value={form.privacy} onChange={(e) => set({ privacy: e.target.value })} className={field}>
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs text-ps-muted">Category</span>
                  <select value={form.category} onChange={(e) => set({ category: e.target.value })} className={field}>
                    {Object.entries(YOUTUBE_CATEGORIES).map(([id, category]) => <option key={id} value={id}>{category.label}</option>)}
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-ps-muted">Tags</span>
                <input value={form.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="how to, social media" className={field} />
                <span className="text-xs text-ps-subtle">Separate with commas.</span>
              </label>
              <YouTubePlaylistSelect
                playlists={playlists}
                value={form.playlist}
                none={playlists ? "Don't add" : playlistsError ? "Playlists couldn't be read" : "Reading playlists…"}
                fieldClass={field}
                onChange={(id) => set({ playlist: id })}
                create={async (title, privacy) => {
                  const made = await createYouTubePlaylist(workspaceId, accountId, title, privacy);
                  return made.ok ? { ok: true, data: made.data.playlist } : made;
                }}
                onCreated={(playlist) => setPlaylists((list) => [...(list ?? []), playlist])}
              />
              <label className="flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-[#9B6CFF]" checked={form.kids} onChange={(e) => set({ kids: e.target.checked })} />
                Made for kids
              </label>
            </>
          )}
          {error && <p role="alert" className="m-0 text-xs text-ps-failed-text">{error}</p>}
          {saved && <p role="status" className="m-0 text-xs text-ps-muted">Saved on YouTube.</p>}
        </div>
        {video && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ps-fg/[0.06] px-5 py-3.5">
            {confirming ? (
              <span className="flex flex-wrap items-center gap-2 text-xs text-ps-muted">
                This deletes the video from YouTube for good.
                <button type="button" disabled={busy !== null} onClick={remove} className="h-8 rounded-lg border border-ps-failed-text/50 px-3 text-xs text-ps-failed-text disabled:opacity-60">{busy === "delete" ? "Deleting…" : "Delete it"}</button>
                <button type="button" disabled={busy !== null} onClick={() => setConfirming(false)} className="h-8 px-2 text-xs text-ps-subtle hover:text-ps-text">Keep it</button>
              </span>
            ) : (
              <button type="button" disabled={busy !== null} onClick={() => setConfirming(true)} className="h-8 px-1 text-xs text-ps-subtle hover:text-ps-failed-text">Delete from YouTube</button>
            )}
            {!confirming && (
              <button type="submit" disabled={busy !== null || !changed || !form.title.trim()} className="h-9 rounded-lg bg-ps-plum px-4 text-[13px] font-medium text-ps-ground hover:bg-ps-plum-hover disabled:opacity-60">
                {busy === "save" ? "Saving…" : "Save changes"}
              </button>
            )}
          </div>
        )}
      </form>
    </div>,
    document.body,
  );
}
