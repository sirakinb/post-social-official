"use server";

import { revalidatePath } from "next/cache";
import { sessionToken } from "@/lib/sign-in/session";
import { OUR_SIDE, UNREACHABLE, requestError } from "../../../../../backend/lib/support";

// Asks for fresh stats now (the same action AIs use, at most every 30 minutes per post).
export async function refreshStats(workspaceId: string): Promise<{ ok: boolean; message: string; left?: number }> {
  const base = process.env.API_BASE_URL;
  const token = await sessionToken();
  if (!base || !token) return { ok: false, message: "Your session ended. Sign in again." };
  const response = await fetch(`${base}/keys`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "refresh_analytics", workspace_id: workspaceId }),
    cache: "no-store",
  }).catch(() => null);
  const data = (await response?.json().catch(() => null)) as { message?: string; refreshes_left?: number; error?: { message?: string } } | null;
  if (response?.status === 429) return { ok: false, message: data?.error?.message ?? "Today's refreshes are used.", left: 0 };
  if (!response?.ok) return { ok: false, message: data?.error?.message ?? "Stats could not be refreshed. Try again." };
  return { ok: true, message: data?.message ?? "Refreshing.", left: data?.refreshes_left };
}

// A YouTube video that is already up: reading it, changing it and deleting it go through the
// `api` function with the person's own session, so the same checks apply as for the API and MCP.
type Outcome<T> = { ok: true; data: T } | { ok: false; error: string };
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
  if (changes) revalidatePath("/beta/analytics");
  return { ok: true, data: data as T };
}

export type YouTubeVideo = { id: string; url: string; title: string; description: string; tags: string[]; category: string | null; privacy_status: string | null; made_for_kids: boolean };
export type YouTubeVideoChanges = { title?: string; description?: string; tags?: string[]; category?: string; privacy_status?: string; made_for_kids?: boolean; playlist_id?: string };
type Target = { workspaceId: string; accountId: string; videoId: string };
const target = (t: Target) => ({ workspace_id: t.workspaceId, account_id: t.accountId, video_id: t.videoId });

export async function getYouTubeVideo(t: Target) {
  return youtube<{ video: YouTubeVideo }>({ action: "youtube_video", ...target(t) }, false);
}
export async function getYouTubePlaylists(workspaceId: string, accountId: string) {
  return youtube<{ playlists: Array<{ id: string; title: string }> }>({ action: "youtube_playlists", workspace_id: workspaceId, account_id: accountId }, false);
}
export async function createYouTubePlaylist(workspaceId: string, accountId: string, title: string, privacy: string) {
  return youtube<{ playlist: { id: string; title: string; privacy_status: string | null } }>({ action: "create_youtube_playlist", workspace_id: workspaceId, account_id: accountId, title, privacy_status: privacy }, false);
}
export async function updateYouTubeVideo(t: Target, changes: YouTubeVideoChanges) {
  return youtube<{ video: YouTubeVideo; playlist_error?: string }>({ action: "update_youtube_video", ...target(t), ...changes }, true);
}
export async function deleteYouTubeVideo(t: Target) {
  return youtube<{ deleted: boolean }>({ action: "delete_youtube_video", ...target(t) }, true);
}
