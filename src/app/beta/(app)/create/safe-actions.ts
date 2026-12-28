// The composer's server actions, made safe for a tab left open across a deploy: once the
// server no longer knows this build's actions they answer "Post Social was updated" instead
// of throwing on every keystroke (see lib/beta/stale-build). A dropped connection gets an
// answer too, so the buttons unlock (see lib/beta/answered).
import { answered, MAYBE_DONE } from "@/lib/beta/answered";
import { staleSafe } from "@/lib/beta/stale-build";
import type { CreatorInfo } from "../../../../../backend/lib/connections/tiktok-creator";
import { callPosts as postsAction, createYouTubePlaylist as createPlaylistAction, getCreatorInfo as creatorAction, getMediaLinks as linksAction, getYouTubePlaylists as playlistsAction, type MediaLinks, type YouTubePlaylistOption } from "./actions";

// unanswered: this tab is out of date or the connection dropped, so there is no verdict.
export type SafeResult<T> = { ok: true; data: T } | { ok: false; error: string; limited?: boolean; unanswered?: boolean };

export function callPosts<T = Record<string, unknown>>(action: string, input: Record<string, unknown>): Promise<SafeResult<T>> {
  return answered<SafeResult<T>>(() => postsAction<T>(action, input), { lost: MAYBE_DONE });
}

export function getCreatorInfo(accountId: string): Promise<SafeResult<CreatorInfo>> {
  return answered<SafeResult<CreatorInfo>>(() => creatorAction(accountId));
}

export function getYouTubePlaylists(workspaceId: string, accountId: string): Promise<SafeResult<YouTubePlaylistOption[]>> {
  return answered<SafeResult<YouTubePlaylistOption[]>>(() => playlistsAction(workspaceId, accountId));
}

export function createYouTubePlaylist(workspaceId: string, accountId: string, title: string, privacy: string): Promise<SafeResult<YouTubePlaylistOption>> {
  return answered<SafeResult<YouTubePlaylistOption>>(() => createPlaylistAction(workspaceId, accountId, title, privacy));
}

export function getMediaLinks(workspaceId: string, mediaIds: string[]): Promise<MediaLinks> {
  return staleSafe<MediaLinks, MediaLinks>(() => linksAction(workspaceId, mediaIds), { links: {}, posters: {} });
}
