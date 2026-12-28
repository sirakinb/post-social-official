"use client";

import Link from "next/link";
import { useState } from "react";
import { answered } from "@/lib/beta/answered";
import { cn } from "@/lib/utils";
import {
  deletePlaylist, listPlaylistVideos, moveInPlaylist, removeFromPlaylist, removePlaylistCover, setPlaylistCover, updatePlaylist,
  type Outcome, type Playlist, type PlaylistVideo,
} from "../videos/actions";

export type CoverChoice = { id: string; name: string };

const field = "h-9 rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px] text-ps-text";
const button = "h-9 rounded-lg border border-ps-line-strong px-3 text-[13px] hover:border-ps-fg/30 disabled:opacity-60";
const quiet = "text-xs text-ps-subtle hover:text-ps-text disabled:opacity-50";

export function PlaylistsView(props: { workspaceId: string; accountId: string; initial: Playlist[]; loadError: string | null; images: CoverChoice[]; canEdit: boolean }) {
  const [playlists, setPlaylists] = useState(props.initial);
  return (
    <div className="flex min-h-screen flex-col gap-4 px-4 pb-12 pt-5 sm:px-8">
      <div className="flex flex-col">
        <Link href={`/beta/accounts/${props.accountId}/videos`} className="text-xs text-ps-muted hover:text-ps-text">← Videos</Link>
        <h1 className="m-0 text-lg font-medium">Playlists</h1>
      </div>
      {props.loadError && <p role="alert" className="m-0 rounded-lg border border-ps-failed/30 bg-ps-failed/[0.08] px-3 py-2 text-ps-failed-text">{props.loadError}</p>}
      {!props.loadError && playlists.length === 0 && (
        <p className="m-0 rounded-xl border border-ps-line bg-ps-surface px-4 py-14 text-center text-ps-muted">This channel has no playlists yet. Make one when you post a video, or from a video&apos;s editor.</p>
      )}
      <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Playlists">
        {playlists.map((playlist) => (
          <li key={playlist.id}>
            <PlaylistCard
              workspaceId={props.workspaceId}
              accountId={props.accountId}
              playlist={playlist}
              images={props.images}
              canEdit={props.canEdit}
              onChanged={(next) => setPlaylists((all) => all.map((p) => (p.id === next.id ? next : p)))}
              onDeleted={() => setPlaylists((all) => all.filter((p) => p.id !== playlist.id))}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function PlaylistCard(props: { workspaceId: string; accountId: string; playlist: Playlist; images: CoverChoice[]; canEdit: boolean; onChanged: (playlist: Playlist) => void; onDeleted: () => void }) {
  const { playlist, canEdit } = props;
  const target = { workspaceId: props.workspaceId, accountId: props.accountId, playlistId: playlist.id };
  const [title, setTitle] = useState(playlist.title);
  const [privacy, setPrivacy] = useState(playlist.privacy_status ?? "public");
  const [videos, setVideos] = useState<PlaylistVideo[] | null>(null);
  const [cover, setCover] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // Runs one change; says what went wrong, or what was done.
  async function run<T>(work: () => Promise<Outcome<T>>, done: (data: T) => string | null) {
    setBusy(true);
    setError(null);
    setNote(null);
    const result = await answered(work);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setNote(done(result.data));
  }

  const changed = title.trim() !== playlist.title || privacy !== (playlist.privacy_status ?? "public");
  const save = () =>
    run(
      () => updatePlaylist(target, { ...(title.trim() !== playlist.title ? { title: title.trim() } : {}), ...(privacy !== (playlist.privacy_status ?? "public") ? { privacy_status: privacy } : {}) }),
      (data) => (props.onChanged(data.playlist), "Saved on YouTube."),
    );
  const show = () => run(() => listPlaylistVideos(target), (data) => (setVideos(data.videos), null));
  // Up or down one place; the list is put in the new order once YouTube has taken it.
  const move = (index: number, by: -1 | 1) =>
    run(
      () => moveInPlaylist(target, videos![index].video_id, index + by + 1),
      () => {
        setVideos((list) => {
          const next = [...(list ?? [])];
          const [moved] = next.splice(index, 1);
          next.splice(index + by, 0, moved);
          return next;
        });
        return null;
      },
    );
  const takeOut = (video: PlaylistVideo) => run(() => removeFromPlaylist(target, video.video_id), () => (setVideos((list) => (list ?? []).filter((v) => v.video_id !== video.video_id)), "Taken out of the playlist. Nothing was deleted from your channel."));

  return (
    <article aria-label={playlist.title} className="flex flex-col gap-3 rounded-xl border border-ps-fg/[0.06] bg-ps-surface p-3.5">
      <fieldset disabled={!canEdit || busy} className="m-0 flex min-w-0 flex-wrap items-end gap-2 border-0 p-0">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1">
          <span className="text-xs text-ps-muted">Name</span>
          <input value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} className={cn(field, "w-full")} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ps-muted">Who can see it</span>
          <select value={privacy} onChange={(e) => setPrivacy(e.target.value)} className={field}>
            <option value="public">Public</option>
            <option value="unlisted">Unlisted</option>
            <option value="private">Private</option>
          </select>
        </label>
        {canEdit && <button type="button" onClick={save} disabled={!changed || !title.trim()} className={button}>Save</button>}
      </fieldset>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ps-subtle">
        <span>{playlist.videos === null ? "" : `${playlist.videos} ${playlist.videos === 1 ? "video" : "videos"}`}</span>
        <a href={playlist.url} target="_blank" rel="noreferrer" className="text-ps-plum-soft hover:underline">Open on YouTube</a>
        {videos === null && <button type="button" onClick={show} disabled={busy} className={quiet}>Show its videos</button>}
        <span className="flex-1" />
        {canEdit &&
          (confirming ? (
            <span className="flex items-center gap-2">
              <span className="text-ps-failed-text">Delete this playlist? Its videos stay on your channel.</span>
              <button type="button" onClick={() => run(() => deletePlaylist(target), () => (props.onDeleted(), null))} disabled={busy} className={cn(button, "h-8 border-ps-failed/40 text-ps-failed-text")}>Delete</button>
              <button type="button" onClick={() => setConfirming(false)} className={cn(button, "h-8")}>Keep</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="text-xs text-ps-subtle hover:text-ps-failed-text">Delete playlist</button>
          ))}
      </div>

      {videos !== null && (
        <ol className="m-0 flex list-none flex-col gap-1 p-0" aria-label={`Videos in ${playlist.title}`}>
          {videos.length === 0 && <li className="text-xs text-ps-muted">No videos in this playlist.</li>}
          {videos.map((video, index) => (
            <li key={video.video_id} className="flex items-center gap-3 rounded-lg bg-ps-ground px-2.5 py-1.5 text-[13px]">
              <span className="w-5 shrink-0 font-mono text-xs text-ps-subtle">{index + 1}</span>
              <Link href={`/beta/accounts/${props.accountId}/videos/${video.video_id}`} className="min-w-0 flex-1 truncate hover:underline">{video.title || "Untitled"}</Link>
              {canEdit && (
                <span className="flex shrink-0 items-center gap-3">
                  <button type="button" onClick={() => move(index, -1)} disabled={busy || index === 0} aria-label={`Move ${video.title} up`} className={quiet}>Up</button>
                  <button type="button" onClick={() => move(index, 1)} disabled={busy || index === videos.length - 1} aria-label={`Move ${video.title} down`} className={quiet}>Down</button>
                  <button type="button" onClick={() => takeOut(video)} disabled={busy} aria-label={`Take ${video.title} out`} className="text-xs text-ps-subtle hover:text-ps-failed-text disabled:opacity-50">Take out</button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-ps-muted">Cover</span>
            <select value={cover} onChange={(e) => setCover(e.target.value)} disabled={busy} className={field}>
              <option value="">Choose a square image from Media</option>
              {props.images.map((image) => <option key={image.id} value={image.id}>{image.name}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => run(() => setPlaylistCover(target, cover), () => (setCover(""), "Cover set. It can take a few minutes to show on YouTube."))} disabled={busy || !cover} className={button}>Set cover</button>
          <button type="button" onClick={() => run(() => removePlaylistCover(target), () => "Cover removed.")} disabled={busy} className={quiet}>Remove its cover</button>
        </div>
      )}

      {error && <p role="alert" className="m-0 text-xs text-ps-failed-text">{error}</p>}
      {note && <p role="status" className="m-0 text-xs text-ps-muted">{note}</p>}
    </article>
  );
}
