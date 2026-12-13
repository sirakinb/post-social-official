"use server";

import { functionsBaseUrl } from "@/lib/sign-in/rules";
import { sessionToken } from "@/lib/sign-in/session";
import { callServer, callServerResult } from "@/lib/beta/workspace";
import type { CreatorInfo } from "../../../../../backend/lib/connections/tiktok-creator";
import { UNREACHABLE, requestError } from "../../../../../backend/lib/support";

// limited: the backend said "too many requests" (429). The composer's as-you-type check
// treats that as "not checked", not as a problem with the post.
export type Result<T> = { ok: true; data: T } | { ok: false; error: string; limited?: boolean };

// The composer uses the same `posts` function as AIs (validate, create, update, submit),
// with the person's own session, so it gets exactly the same checks and audit trail.
// approve: only a signed-in person can (the backend refuses it from a key or an AI app).
const ACTIONS = new Set(["validate", "create", "update", "submit", "approve", "get", "reschedule", "cancel", "delete", "retry", "mark_published"]);

export async function callPosts<T = Record<string, unknown>>(action: string, input: Record<string, unknown>): Promise<Result<T>> {
  if (!ACTIONS.has(action)) return { ok: false, error: "That action is not available." };
  const token = await sessionToken();
  if (!token) return { ok: false, error: "Your session ended. Sign in again." };
  const response = await fetch(`${functionsBaseUrl()}/posts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...input }),
    cache: "no-store",
  }).catch(() => null);
  if (!response) return { ok: false, error: UNREACHABLE };
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) return { ok: false, error: requestError(response.status, body?.error), ...(response.status === 429 ? { limited: true } : {}) };
  return { ok: true, data: body as T };
}

export async function getCreatorInfo(accountId: string): Promise<Result<CreatorInfo>> {
  const data = await callServer<CreatorInfo>("tiktok_creator_info", { account_id: accountId });
  return data ? { ok: true, data } : { ok: false, error: "TikTok didn't return this account's settings. Try again in a moment." };
}

export type YouTubePlaylistOption = { id: string; title: string; privacy_status: string | null };

// A YouTube channel's playlists, for the composer's "Add to playlist" (first 50).
export async function getYouTubePlaylists(workspaceId: string, accountId: string): Promise<Result<YouTubePlaylistOption[]>> {
  const data = await callServer<{ playlists: YouTubePlaylistOption[] }>("youtube_playlists", { workspace_id: workspaceId, account_id: accountId });
  return data ? { ok: true, data: data.playlists } : { ok: false, error: "YouTube didn't return this channel's playlists. Try again in a moment." };
}

// A new playlist on the channel, made on YouTube right away (the composer's "New playlist…").
export async function createYouTubePlaylist(workspaceId: string, accountId: string, title: string, privacy: string): Promise<Result<YouTubePlaylistOption>> {
  const { data, error } = await callServerResult<{ playlist: YouTubePlaylistOption }>("create_youtube_playlist", { workspace_id: workspaceId, account_id: accountId, title, privacy_status: privacy });
  return data ? { ok: true, data: data.playlist } : { ok: false, error: error ?? "YouTube didn't make the playlist. Try again in a moment." };
}

export type MediaLinks = { links: Record<string, string>; posters: Record<string, string> };

// View links for media (and a still frame for each video), valid for an hour.
export async function getMediaLinks(workspaceId: string, mediaIds: string[]): Promise<MediaLinks> {
  if (!mediaIds.length) return { links: {}, posters: {} };
  const r = await callServer<MediaLinks>("media_links", { workspace_id: workspaceId, media_ids: mediaIds.slice(0, 60) });
  return { links: r?.links ?? {}, posters: r?.posters ?? {} };
}
