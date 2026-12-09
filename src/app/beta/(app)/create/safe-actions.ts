// The composer's server actions, made safe for a tab left open across a deploy: once the
// server no longer knows this build's actions they answer "Post Social was updated" instead
// of throwing on every keystroke (see lib/beta/stale-build).
import { STALE_RESULT, staleSafe } from "@/lib/beta/stale-build";
import type { CreatorInfo } from "../../../../../backend/lib/connections/tiktok-creator";
import { callPosts as postsAction, createYouTubePlaylist as createPlaylistAction, getCreatorInfo as creatorAction, getMediaLinks as linksAction, getYouTubePlaylists as playlistsAction, type MediaLinks, type YouTubePlaylistOption } from "./actions";

// stale: this tab is out of date and the call didn't reach the server.
export type SafeResult<T> = { ok: true; data: T } | { ok: false; error: string; limited?: boolean; stale?: boolean };

export function callPosts<T = Record<string, unknown>>(action: string, input: Record<string, unknown>): Promise<SafeResult<T>> {
  return staleSafe<SafeResult<T>, SafeResult<T>>(() => postsAction<T>(action, input), STALE_RESULT);
}

export function getCreatorInfo(accountId: string): Promise<SafeResult<CreatorInfo>> {
  return staleSafe<SafeResult<CreatorInfo>, SafeResult<CreatorInfo>>(() => creatorAction(accountId), STALE_RESULT);
}

export function getYouTubePlaylists(workspaceId: string, accountId: string): Promise<SafeResult<YouTubePlaylistOption[]>> {
  return staleSafe<SafeResult<YouTubePlaylistOption[]>, SafeResult<YouTubePlaylistOption[]>>(() => playlistsAction(workspaceId, accountId), STALE_RESULT);
}

export function createYouTubePlaylist(workspaceId: string, accountId: string, title: string, privacy: string): Promise<SafeResult<YouTubePlaylistOption>> {
  return staleSafe<SafeResult<YouTubePlaylistOption>, SafeResult<YouTubePlaylistOption>>(() => createPlaylistAction(workspaceId, accountId, title, privacy), STALE_RESULT);
}

export function getMediaLinks(workspaceId: string, mediaIds: string[]): Promise<MediaLinks> {
  return staleSafe<MediaLinks, MediaLinks>(() => linksAction(workspaceId, mediaIds), { links: {}, posters: {} });
}
