"use server";

import { revalidatePath } from "next/cache";
import { sessionToken } from "@/lib/sign-in/session";
import { OUR_SIDE, UNREACHABLE, requestError } from "../../../../../../../backend/lib/support";

// A YouTube channel's videos, playlists and subtitles. Everything goes through the `api`
// function with the person's own session, so the same checks apply as for the API and MCP.
export type Outcome<T> = { ok: true; data: T } | { ok: false; error: string };

async function youtube<T>(body: Record<string, unknown>, changes: boolean): Promise<Outcome<T>> {
  const base = process.env.API_BASE_URL;
  if (!base) return { ok: false, error: OUR_SIDE };
  const token = await sessionToken();
  if (!token) return { ok: false, error: "Your session ended. Sign in again." };
  const response = await fetch(`${base}/keys`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  }).catch(() => null);
  if (!response) return { ok: false, error: UNREACHABLE };
  const data = (await response.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!response.ok) return { ok: false, error: requestError(response.status, data?.error?.message) };
  if (changes) {
    revalidatePath("/beta/analytics");
    revalidatePath("/beta/accounts");
  }
  return { ok: true, data: data as T };
}

export type VideoSummary = {
  id: string; url: string; studio_url: string; title: string; privacy_status: string | null; publish_at: string | null; published_at: string | null;
  thumbnail_url: string | null; duration_seconds: number | null; views: number | null; likes: number | null; comments: number | null;
};
export type Video = VideoSummary & {
  description: string; tags: string[]; category: string | null; made_for_kids: boolean;
  contains_synthetic_media: boolean | null; paid_promotion: boolean | null; embeddable: boolean | null; public_stats_viewable: boolean | null;
  license: "youtube" | "creative_commons" | null; language: string | null; audio_language: string | null; recording_date: string | null; chapters_note?: string;
  translations?: Record<string, { title: string; description: string }>;
};
// publish_at null calls a planned release off.
export type VideoChanges = {
  title?: string; description?: string; tags?: string[]; category?: string; privacy_status?: string; publish_at?: string | null; made_for_kids?: boolean;
  contains_synthetic_media?: boolean; paid_promotion?: boolean; embeddable?: boolean; public_stats_viewable?: boolean; license?: string;
  language?: string; audio_language?: string; recording_date?: string; thumbnail_media_id?: string; playlist_id?: string;
  // A language's title and description, or null to remove that language.
  translations?: Record<string, { title: string; description: string } | null>;
};
export type Caption = { id: string; language: string; name: string; kind: string; draft: boolean; updated_at: string | null };
type Channel = { workspaceId: string; accountId: string };
type Target = Channel & { videoId: string };
const channel = (c: Channel) => ({ workspace_id: c.workspaceId, account_id: c.accountId });
const target = (t: Target) => ({ ...channel(t), video_id: t.videoId });

export async function listVideos(c: Channel, cursor?: string | null) {
  return youtube<{ videos: VideoSummary[]; next_cursor: string | null }>({ action: "youtube_videos", ...channel(c), ...(cursor ? { cursor } : {}) }, false);
}
export async function getVideo(t: Target) {
  return youtube<{ video: Video }>({ action: "youtube_video", ...target(t) }, false);
}
export async function updateVideo(t: Target, changes: VideoChanges) {
  return youtube<{ video: Video; playlist_error?: string; thumbnail_error?: string; thumbnail_changed?: boolean }>({ action: "update_youtube_video", ...target(t), ...changes }, true);
}
export async function deleteVideo(t: Target) {
  return youtube<{ deleted: boolean }>({ action: "delete_youtube_video", ...target(t) }, true);
}
export async function listPlaylists(c: Channel) {
  return youtube<{ playlists: Array<{ id: string; title: string; privacy_status: string | null }> }>({ action: "youtube_playlists", ...channel(c) }, false);
}
export async function createPlaylist(c: Channel, title: string, privacy: string) {
  return youtube<{ playlist: { id: string; title: string; privacy_status: string | null } }>({ action: "create_youtube_playlist", ...channel(c), title, privacy_status: privacy }, false);
}
export async function listCaptions(t: Target) {
  return youtube<{ captions: Caption[] }>({ action: "youtube_captions", ...target(t) }, false);
}
export async function addCaptions(t: Target, language: string, name: string, content: string) {
  return youtube<{ caption: Caption }>({ action: "add_youtube_captions", ...target(t), language, ...(name ? { name } : {}), content }, false);
}
export async function deleteCaptions(c: Channel, captionId: string) {
  return youtube<{ deleted: boolean }>({ action: "delete_youtube_captions", ...channel(c), caption_id: captionId }, false);
}

export type Playlist = { id: string; title: string; description: string; privacy_status: string | null; videos: number | null; url: string };
export type PlaylistVideo = { video_id: string; url: string; title: string; position: number | null; privacy_status: string | null };
type InPlaylist = Channel & { playlistId: string };
const playlist = (p: InPlaylist) => ({ ...channel(p), playlist_id: p.playlistId });

export async function listPlaylistsInFull(c: Channel) {
  return youtube<{ playlists: Playlist[]; next_cursor: string | null }>({ action: "youtube_playlists", ...channel(c) }, false);
}
export async function updatePlaylist(p: InPlaylist, changes: { title?: string; description?: string; privacy_status?: string }) {
  return youtube<{ playlist: Playlist }>({ action: "update_youtube_playlist", ...playlist(p), ...changes }, false);
}
export async function deletePlaylist(p: InPlaylist) {
  return youtube<{ deleted: boolean }>({ action: "delete_youtube_playlist", ...playlist(p) }, false);
}
export async function listPlaylistVideos(p: InPlaylist) {
  return youtube<{ videos: PlaylistVideo[]; next_cursor: string | null }>({ action: "youtube_playlist_videos", ...playlist(p) }, false);
}
export async function moveInPlaylist(p: InPlaylist, videoId: string, position: number) {
  return youtube<{ position: number }>({ action: "move_in_youtube_playlist", ...playlist(p), video_id: videoId, position }, false);
}
export async function removeFromPlaylist(p: InPlaylist, videoId: string) {
  return youtube<{ removed: boolean }>({ action: "remove_from_youtube_playlist", ...playlist(p), video_id: videoId }, false);
}
export async function setPlaylistCover(p: InPlaylist, mediaId: string) {
  return youtube<{ cover_set: boolean }>({ action: "set_youtube_playlist_cover", ...playlist(p), media_id: mediaId }, false);
}
export async function removePlaylistCover(p: InPlaylist) {
  return youtube<{ cover_removed: boolean }>({ action: "remove_youtube_playlist_cover", ...playlist(p) }, false);
}
