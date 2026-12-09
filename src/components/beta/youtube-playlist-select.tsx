"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type PlaylistOption = { id: string; title: string; privacy_status?: string | null };
export type PlaylistCreated = { ok: true; data: PlaylistOption } | { ok: false; error: string };

const NEW = "__new";

// "Add to playlist" for a YouTube video: the channel's playlists, plus "New playlist…", which
// makes one on YouTube right away and chooses it. `playlists` is null while the list is read
// (or when it couldn't be); `none` is what the empty choice says.
export function YouTubePlaylistSelect(props: {
  playlists: PlaylistOption[] | null;
  value: string;
  none: string;
  fieldClass: string;
  onChange: (id: string) => void;
  create: (title: string, privacy: string) => Promise<PlaylistCreated>;
  onCreated: (playlist: PlaylistOption) => void;
}) {
  const { playlists, value, none, fieldClass, onChange, create, onCreated } = props;
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [privacy, setPrivacy] = useState("public");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    const name = title.trim();
    if (!name || busy) return;
    setBusy(true);
    setError(null);
    const result = await create(name, privacy);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    onCreated(result.data);
    onChange(result.data.id);
    setAdding(false);
    setTitle("");
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-ps-muted">Add to playlist</span>
        <select
          value={adding ? NEW : value}
          disabled={!playlists}
          onChange={(e) => {
            const picked = e.target.value;
            setAdding(picked === NEW);
            setError(null);
            if (picked !== NEW) onChange(picked);
          }}
          className={fieldClass}
        >
          <option value="">{none}</option>
          {/* A playlist chosen earlier stays chosen while the list is read. */}
          {value && !playlists?.some((p) => p.id === value) && <option value={value}>The playlist chosen earlier</option>}
          {(playlists ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
              {p.privacy_status && p.privacy_status !== "public" ? ` (${p.privacy_status})` : ""}
            </option>
          ))}
          {playlists && <option value={NEW}>New playlist…</option>}
        </select>
      </label>
      {adding && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="New playlist's name"
            value={title}
            maxLength={150}
            placeholder="Playlist name"
            onChange={(e) => setTitle(e.target.value)}
            // Enter makes the playlist; it must not send the form this sits in.
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              void add();
            }}
            className={cn(fieldClass, "w-auto min-w-0 flex-1")}
          />
          <select aria-label="Who can see the playlist" value={privacy} onChange={(e) => setPrivacy(e.target.value)} className={cn(fieldClass, "w-auto")}>
            <option value="public">Public</option>
            <option value="unlisted">Unlisted</option>
            <option value="private">Private</option>
          </select>
          <button type="button" disabled={busy || !title.trim()} onClick={() => void add()} className="h-9 rounded-lg border border-ps-line-strong px-3.5 text-[13px] hover:border-ps-fg/30 disabled:opacity-60">
            {busy ? "Creating…" : "Create"}
          </button>
          <span className="w-full text-xs text-ps-subtle">The playlist is made on YouTube as soon as you press Create.</span>
        </div>
      )}
      {error && <span role="alert" className="text-xs text-ps-failed-text">{error}</span>}
    </div>
  );
}
