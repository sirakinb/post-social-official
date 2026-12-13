// Looking after a YouTube channel's playlists: renaming one, deleting one, seeing what is in
// it, taking a video out and moving one up or down. Creating a playlist and listing them
// live in videos.ts with the rest of what a post needs. Same permission, same daily count of
// changes, and every change is audited.
import { ApiError, type Caller } from "../access";
import { audit, channelFor, countChange, libraryImage, playlistId, playlistOf, privacy, videoId, withDetails, words, youtube, type Channel, type Json, type YouTubeDeps } from "./videos";

// The playlist as YouTube has it, only when it is this channel's own.
async function loadPlaylist(deps: YouTubeDeps, channel: Channel, id: string): Promise<Json> {
  const [mine, found] = await Promise.all([
    youtube(deps, channel.token, "/channels?part=id&mine=true"),
    youtube(deps, channel.token, `/playlists?part=snippet,status,contentDetails&id=${encodeURIComponent(id)}`, { what: "playlist" }),
  ]);
  const item = (Array.isArray(found.items) ? (found.items[0] as Json | undefined) : undefined) ?? null;
  const own = typeof mine.items?.[0]?.id === "string" ? (mine.items[0].id as string) : null;
  if (!item || !own || item.snippet?.channelId !== own) throw new ApiError(404, "YouTube couldn't find that playlist on this channel.");
  return item;
}

export async function updateYouTubePlaylist(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = playlistId(input.playlist_id);
  const title = words(input.title, "a title", 150, false);
  if (title !== undefined && !title) throw new ApiError(400, "A playlist needs a name.");
  const description = words(input.description, "the description", 5000, false);
  const status = input.privacy_status === undefined || input.privacy_status === null ? undefined : privacy(input.privacy_status);
  if (title === undefined && description === undefined && status === undefined) throw new ApiError(400, "Say what to change: title, description or privacy_status.");
  const channel = await channelFor(deps, caller, input, true);
  const now = await loadPlaylist(deps, channel, id);
  await countChange(deps, channel);
  // YouTube replaces both parts whole, so what isn't changing goes back as it was.
  const updated = await youtube(deps, channel.token, "/playlists?part=snippet,status,contentDetails", {
    method: "PUT",
    body: {
      id,
      snippet: { title: title ?? now.snippet?.title, description: description ?? now.snippet?.description ?? "", ...(now.snippet?.defaultLanguage ? { defaultLanguage: now.snippet.defaultLanguage } : {}) },
      status: { privacyStatus: status ?? now.status?.privacyStatus },
    },
    what: "playlist",
  });
  const playlist = playlistOf({ ...now, ...updated, id });
  const changed = [title !== undefined && "title", description !== undefined && "description", status !== undefined && "privacy_status"].filter(Boolean);
  await audit(deps, caller, channel, "youtube.playlist_updated", `Changed the YouTube playlist ${playlist.title}`, { playlist_id: id, changed });
  return { playlist };
}

// Deletes the playlist. Its videos stay on the channel.
export async function deleteYouTubePlaylist(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = playlistId(input.playlist_id);
  const channel = await channelFor(deps, caller, input, true);
  const now = await loadPlaylist(deps, channel, id);
  await countChange(deps, channel);
  await youtube(deps, channel.token, `/playlists?id=${encodeURIComponent(id)}`, { method: "DELETE", what: "playlist" });
  await audit(deps, caller, channel, "youtube.playlist_deleted", `Deleted the YouTube playlist ${String(now.snippet?.title ?? id)}`, { playlist_id: id, title: now.snippet?.title ?? null });
  return { playlist_id: id, deleted: true };
}

// A playlist's videos in order, 50 at a time.
export async function listYouTubePlaylistVideos(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = playlistId(input.playlist_id);
  const channel = await channelFor(deps, caller, input, false);
  await loadPlaylist(deps, channel, id);
  const cursor = typeof input.cursor === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(input.cursor) ? input.cursor : null;
  const page = await youtube(deps, channel.token, `/playlistItems?part=snippet,contentDetails,status&playlistId=${encodeURIComponent(id)}&maxResults=50${cursor ? `&pageToken=${cursor}` : ""}`, { what: "playlist" });
  const videos = (Array.isArray(page.items) ? (page.items as Json[]) : []).flatMap((item) => {
    const video = typeof item.contentDetails?.videoId === "string" ? (item.contentDetails.videoId as string) : null;
    if (!video) return [];
    return [{
      video_id: video,
      url: `https://www.youtube.com/watch?v=${video}`,
      title: String(item.snippet?.title ?? ""),
      position: Number.isInteger(item.snippet?.position) ? (item.snippet.position as number) : null,
      privacy_status: typeof item.status?.privacyStatus === "string" ? (item.status.privacyStatus as string) : null,
    }];
  });
  return { videos, next_cursor: typeof page.nextPageToken === "string" ? page.nextPageToken : null };
}

// Where a video sits in a playlist (it can be there more than once).
async function playlistEntries(deps: YouTubeDeps, channel: Channel, playlist: string, video: string): Promise<Json[]> {
  const byVideo = await youtube(deps, channel.token, `/playlistItems?part=snippet&playlistId=${encodeURIComponent(playlist)}&videoId=${encodeURIComponent(video)}&maxResults=50`, { what: "playlist" }).catch((error) => {
    // YouTube can't look a deleted video up this way, though its place in the playlist is
    // still there: the playlist is read through instead.
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  let entries = Array.isArray(byVideo?.items) ? (byVideo.items as Json[]).filter((item) => typeof item.id === "string") : [];
  if (!byVideo) {
    let cursor: string | null = null;
    for (let page = 0; page < 10; page++) {
      const found: Json = await youtube(deps, channel.token, `/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(playlist)}&maxResults=50${cursor ? `&pageToken=${cursor}` : ""}`, { what: "playlist" });
      entries = entries.concat((Array.isArray(found.items) ? (found.items as Json[]) : []).filter((item) => typeof item.id === "string" && item.contentDetails?.videoId === video));
      cursor = typeof found.nextPageToken === "string" ? found.nextPageToken : null;
      if (!cursor) break;
    }
  }
  if (!entries.length) throw new ApiError(404, "That video isn't in this playlist.");
  return entries;
}

// Takes a video out of a playlist. The video itself stays on the channel.
export async function removeFromYouTubePlaylist(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = playlistId(input.playlist_id);
  const video = videoId(input.video_id);
  const channel = await channelFor(deps, caller, input, true);
  await loadPlaylist(deps, channel, id);
  const entries = await playlistEntries(deps, channel, id, video);
  await countChange(deps, channel, entries.length);
  for (const entry of entries) await youtube(deps, channel.token, `/playlistItems?id=${encodeURIComponent(String(entry.id))}`, { method: "DELETE", what: "playlist" });
  await audit(deps, caller, channel, "youtube.playlist_video_removed", `Took a video out of a YouTube playlist`, { playlist_id: id, video_id: video });
  return { playlist_id: id, video_id: video, removed: true };
}

// Moves a video to a place in the playlist: 1 is first.
export async function moveInYouTubePlaylist(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = playlistId(input.playlist_id);
  const video = videoId(input.video_id);
  const place = Number(input.position);
  if (!Number.isInteger(place) || place < 1 || place > 5000) throw new ApiError(400, "position must be a whole number: 1 puts the video first.");
  const channel = await channelFor(deps, caller, input, true);
  await loadPlaylist(deps, channel, id);
  const [entry] = await playlistEntries(deps, channel, id, video);
  await countChange(deps, channel);
  await youtube(deps, channel.token, "/playlistItems?part=snippet", {
    method: "PUT",
    body: { id: entry.id, snippet: { playlistId: id, resourceId: { kind: "youtube#video", videoId: video }, position: place - 1 } },
    what: "playlist",
  });
  await audit(deps, caller, channel, "youtube.playlist_video_moved", `Moved a video in a YouTube playlist`, { playlist_id: id, video_id: video, position: place });
  return { playlist_id: id, video_id: video, position: place };
}

// A playlist's own cover, where YouTube otherwise shows its first video's thumbnail. From a
// square JPEG or PNG in the media library. A playlist has one: a second replaces the first.
export async function setYouTubePlaylistCover(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = playlistId(input.playlist_id);
  const mediaId = typeof input.media_id === "string" ? input.media_id : "";
  const channel = await channelFor(deps, caller, input, true);
  await loadPlaylist(deps, channel, id);
  const image = await libraryImage(deps, channel, mediaId, "A playlist cover", 50 * 1024 * 1024, (width, height) =>
    width && height && Math.abs(width / height - 1) > 0.05 ? `A playlist cover must be square; this image is ${width} × ${height}.` : null,
  );
  await countChange(deps, channel);
  const file = { contentType: image.contentType, bytes: image.bytes };
  const added = await youtube(deps, channel.token, "/playlistImages?part=snippet&uploadType=multipart", { method: "POST", upload: withDetails({ snippet: { playlistId: id, type: "hero" } }, file), what: "playlist" }).catch((error) => {
    // It already has a cover: that one is replaced below.
    if (error instanceof ApiError && /already ?exists/i.test(error.message)) return null;
    throw error;
  });
  if (!added) {
    const current = await playlistCover(deps, channel, id);
    if (!current) throw new ApiError(502, "YouTube says this playlist has a cover but didn't show it. Try again in a moment.");
    await youtube(deps, channel.token, "/playlistImages?uploadType=multipart", { method: "PUT", upload: withDetails({ id: current }, file), what: "playlist" });
  }
  await audit(deps, caller, channel, "youtube.playlist_cover_set", "Set a YouTube playlist's cover", { playlist_id: id, media_id: mediaId });
  return { playlist_id: id, cover_set: true };
}

async function playlistCover(deps: YouTubeDeps, channel: Channel, playlist: string): Promise<string | null> {
  const found = await youtube(deps, channel.token, `/playlistImages?part=snippet&parent=${encodeURIComponent(playlist)}&maxResults=5`, { what: "playlist" });
  const hero = (Array.isArray(found.items) ? (found.items as Json[]) : []).find((item) => item.snippet?.type === "hero" || item.id);
  return typeof hero?.id === "string" ? hero.id : null;
}

// Takes the cover off again; YouTube goes back to the first video's thumbnail.
export async function removeYouTubePlaylistCover(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = playlistId(input.playlist_id);
  const channel = await channelFor(deps, caller, input, true);
  await loadPlaylist(deps, channel, id);
  const current = await playlistCover(deps, channel, id);
  if (!current) throw new ApiError(404, "This playlist has no cover of its own.");
  await countChange(deps, channel);
  await youtube(deps, channel.token, `/playlistImages?id=${encodeURIComponent(current)}`, { method: "DELETE", what: "playlist cover" });
  await audit(deps, caller, channel, "youtube.playlist_cover_removed", "Removed a YouTube playlist's cover", { playlist_id: id });
  return { playlist_id: id, cover_removed: true };
}
