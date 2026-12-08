// Managing a YouTube channel after posting: its playlists, and changing or deleting a video
// that is already up (posted through Post Social or in YouTube itself). All of it uses the
// permission youtube.force-ssl (connections/youtube-access.ts), so a channel that hasn't
// allowed it is told to reconnect. Every change is audited.
//
// Each call spends Google's daily units, shared by everyone on Post Social: 1 for a read and
// 50 for a change (a new playlist, an edit, adding to a playlist, a delete). So one channel
// can't use them up, a channel gets so many changes a day (YOUTUBE_CHANGES_PER_DAY, 30 unless set).
import { ApiError, isAgentCaller, membership, requireUuid, type Caller, type Membership, type Sql } from "../access";
import type { Settings } from "../connections/platforms";
import { canManageYouTube } from "../connections/youtube-access";
import { YOUTUBE_CATEGORIES, YOUTUBE_PLAYLIST_ID, youtubeTagsLength } from "../publishing/validate";
import { OUR_SIDE } from "../support";
import { accountToken } from "../../../worker/src/credentials";

export type YouTubeDeps = { sql: Sql; setting?: Settings; http?: typeof fetch };

const API = "https://www.googleapis.com/youtube/v3";
const TIMEOUT_MS = 15_000;
const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;
const CHANGES_PER_DAY = 30;
const PRIVACY = ["public", "unlisted", "private"] as const;
type Privacy = (typeof PRIVACY)[number];
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

type Channel = { id: string; workspace_id: string; display_name: string; token: string; member: Membership };

// The YouTube channel named by account_id, in the caller's workspace, with its access. Writing
// needs a member who may change things and a live key (a test key never changes a channel).
async function channelFor(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>, write: boolean): Promise<Channel> {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  const member = await membership(deps.sql, caller, workspaceId, write, "Reviewers cannot change YouTube videos.");
  if (write && isAgentCaller(caller) && caller.mode === "test") throw new ApiError(403, "Test keys cannot change a YouTube channel. Use a live key.");
  const accountId = requireUuid(input.account_id, "Account");
  const [account] = await deps.sql<{ id: string; platform: string; health: string; display_name: string; scopes: string[] | null }>(
    `SELECT id, platform, health, display_name, scopes FROM public.connected_accounts WHERE id = $1 AND workspace_id = $2`,
    [accountId, workspaceId],
  );
  if (!account) throw new ApiError(404, "That account was not found in this workspace.");
  if (account.platform !== "youtube") throw new ApiError(400, "That account isn't a YouTube channel.");
  if (account.health === "disconnected") throw new ApiError(409, "That account is disconnected. Reconnect it first.");
  if (!canManageYouTube(account.scopes)) throw new ApiError(409, "This YouTube connection can't manage the channel yet. Reconnect YouTube and allow it.");
  if (!deps.setting) throw new ApiError(503, OUR_SIDE);
  const token = await accountToken({ sql: deps.sql, setting: deps.setting }, { id: account.id, platform: "youtube", displayName: account.display_name });
  return { id: account.id, workspace_id: workspaceId, display_name: account.display_name, token, member };
}

// Counts one change against the channel's day; refuses once the day's changes are used.
async function countChange(deps: YouTubeDeps, channel: Channel) {
  let raw = "";
  try {
    raw = deps.setting?.("YOUTUBE_CHANGES_PER_DAY") ?? "";
  } catch {
    // not set
  }
  const max = raw.trim() && Number.isFinite(Number(raw)) && Number(raw) >= 0 ? Math.floor(Number(raw)) : CHANGES_PER_DAY;
  const [limit] = max > 0 ? await deps.sql<{ retry_at: string | null }>(`SELECT public.reserve_platform_call($1, 'youtube_change', $2, 86400) AS retry_at`, [channel.id, max]) : [{ retry_at: "now" }];
  if (limit?.retry_at) throw new ApiError(429, `This channel has made ${max} changes on YouTube through Post Social today, the most allowed in a day. Try again tomorrow, or make the change in YouTube Studio.`);
}

// One request to YouTube, with its refusals turned into something a person can act on.
async function youtube(deps: YouTubeDeps, token: string, path: string, init: { method?: string; body?: unknown; what?: string } = {}): Promise<Json> {
  const response = await (deps.http ?? fetch)(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, ...(init.body === undefined ? {} : { "Content-Type": "application/json; charset=UTF-8" }) },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null);
  if (!response) throw new ApiError(502, "YouTube couldn't be reached. Try again in a moment.");
  const text = await response.text();
  let body: Json = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    // keep empty
  }
  if (response.ok) return body;
  const reason = String(body.error?.errors?.[0]?.reason ?? "");
  if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") throw new ApiError(429, "YouTube's daily limit for Post Social is used up. Try again after midnight Pacific time.");
  if (response.status === 401) throw new ApiError(409, "YouTube refused the account's access. Reconnect YouTube and try again.");
  if (reason === "insufficientPermissions") throw new ApiError(409, "This YouTube connection can't manage the channel yet. Reconnect YouTube and allow it.");
  if (response.status === 404) throw new ApiError(404, `YouTube couldn't find that ${init.what ?? "video"} on this channel.`);
  const message = typeof body.error?.message === "string" ? body.error.message.replace(/<[^>]+>/g, "").slice(0, 300) : "";
  if (response.status === 403) throw new ApiError(403, message ? `YouTube refused: ${message}` : "YouTube refused. The video may belong to another channel.");
  if (response.status === 400) throw new ApiError(400, message ? `YouTube didn't accept that: ${message}` : "YouTube didn't accept that.");
  throw new ApiError(502, message ? `YouTube answered: ${message}` : `YouTube answered ${response.status}. Try again in a moment.`);
}

const videoId = (value: unknown) => {
  if (typeof value !== "string" || !VIDEO_ID.test(value)) throw new ApiError(400, "video_id is missing or not a YouTube video id.");
  return value;
};
const playlistId = (value: unknown) => {
  if (typeof value !== "string" || !YOUTUBE_PLAYLIST_ID.test(value)) throw new ApiError(400, "playlist_id must be the id of one of the channel's playlists.");
  return value;
};
const privacy = (value: unknown): Privacy => {
  if (!PRIVACY.includes(value as Privacy)) throw new ApiError(400, "privacy_status must be public, unlisted or private.");
  return value as Privacy;
};
function words(value: unknown, label: string, max: number, required: boolean): string | undefined {
  if (value === undefined || value === null) {
    if (required) throw new ApiError(400, `Add ${label}.`);
    return undefined;
  }
  if (typeof value !== "string") throw new ApiError(400, `${label[0].toUpperCase()}${label.slice(1)} must be text.`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new ApiError(400, `Add ${label}.`);
  if (trimmed.length > max) throw new ApiError(400, `Keep ${label} to ${max.toLocaleString("en-US")} characters.`);
  // YouTube refuses both characters anywhere in a title or description.
  if (/[<>]/.test(trimmed)) throw new ApiError(400, `${label[0].toUpperCase()}${label.slice(1)} can't contain < or >.`);
  return trimmed;
}
function tagList(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const list = typeof value === "string" ? value.split(",") : value;
  if (!Array.isArray(list) || list.some((t) => typeof t !== "string")) throw new ApiError(400, "tags must be a list of words or phrases.");
  const tags = [...new Set((list as string[]).map((t) => t.trim().replace(/^#/, "").replace(/\s+/g, " ")).filter(Boolean))];
  if (tags.some((t) => /[<>,]/.test(t))) throw new ApiError(400, "Tags can't contain commas, < or >.");
  if (youtubeTagsLength(tags) > 500) throw new ApiError(400, `YouTube tags can be at most 500 characters in all; these are ${youtubeTagsLength(tags)}.`);
  return tags;
}
function categoryId(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const key = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!(key in YOUTUBE_CATEGORIES)) throw new ApiError(400, `category must be one of: ${Object.keys(YOUTUBE_CATEGORIES).join(", ")}.`);
  return YOUTUBE_CATEGORIES[key].id;
}
const categoryName = (id: unknown) => Object.entries(YOUTUBE_CATEGORIES).find(([, c]) => c.id === String(id))?.[0] ?? null;

async function audit(deps: YouTubeDeps, caller: Caller, channel: Channel, event: string, summary: string, values: Record<string, unknown>) {
  await deps.sql(
    `INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary, after_values)
     VALUES ($1, $2, $3, $4, 'account', $5, $6, $7::jsonb)`,
    [channel.workspace_id, channel.member.actor_id, caller.entryPoint, event, channel.id, summary.slice(0, 300), JSON.stringify(values)],
  );
}

export type YouTubePlaylist = { id: string; title: string; description: string; privacy_status: string | null; videos: number | null; url: string };
const playlistOf = (item: Json): YouTubePlaylist => ({
  id: String(item.id ?? ""),
  title: String(item.snippet?.title ?? ""),
  description: String(item.snippet?.description ?? ""),
  privacy_status: typeof item.status?.privacyStatus === "string" ? item.status.privacyStatus : null,
  videos: Number.isFinite(Number(item.contentDetails?.itemCount)) ? Number(item.contentDetails.itemCount) : null,
  url: `https://www.youtube.com/playlist?list=${encodeURIComponent(String(item.id ?? ""))}`,
});

// The channel's playlists, 50 at a time.
export async function listYouTubePlaylists(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const channel = await channelFor(deps, caller, input, false);
  const cursor = typeof input.cursor === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(input.cursor) ? input.cursor : null;
  const body = await youtube(deps, channel.token, `/playlists?part=snippet,contentDetails,status&mine=true&maxResults=50${cursor ? `&pageToken=${cursor}` : ""}`, { what: "playlist" });
  const playlists = (Array.isArray(body.items) ? (body.items as Json[]) : []).map(playlistOf).filter((p) => p.id);
  return { playlists, next_cursor: typeof body.nextPageToken === "string" ? body.nextPageToken : null };
}

export async function createYouTubePlaylist(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const title = words(input.title, "a title", 150, true)!;
  const description = words(input.description, "the description", 5000, false) ?? "";
  const status = input.privacy_status === undefined || input.privacy_status === null ? "public" : privacy(input.privacy_status);
  const channel = await channelFor(deps, caller, input, true);
  await countChange(deps, channel);
  const created = await youtube(deps, channel.token, "/playlists?part=snippet,status,contentDetails", { method: "POST", body: { snippet: { title, description }, status: { privacyStatus: status } }, what: "playlist" });
  const playlist = playlistOf(created);
  await audit(deps, caller, channel, "youtube.playlist_created", `Created the YouTube playlist ${title}`, { playlist_id: playlist.id, privacy_status: status });
  return { playlist };
}

type VideoParts = { snippet: Json; status: Json; item: Json };

// The video as YouTube has it now. A video on someone else's channel counts as not found.
async function loadVideo(deps: YouTubeDeps, channel: Channel, id: string): Promise<VideoParts> {
  const [mine, found] = await Promise.all([
    youtube(deps, channel.token, "/channels?part=id&mine=true"),
    youtube(deps, channel.token, `/videos?part=snippet,status,contentDetails,statistics&id=${encodeURIComponent(id)}`),
  ]);
  const item = (Array.isArray(found.items) ? (found.items[0] as Json | undefined) : undefined) ?? null;
  const own = typeof mine.items?.[0]?.id === "string" ? (mine.items[0].id as string) : null;
  if (!item || !own || item.snippet?.channelId !== own) throw new ApiError(404, "YouTube couldn't find that video on this channel.");
  return { snippet: (item.snippet ?? {}) as Json, status: (item.status ?? {}) as Json, item };
}

const count = (value: unknown) => (value === undefined || value === null || !Number.isFinite(Number(value)) ? null : Number(value));
function videoOf(id: string, parts: { snippet: Json; status: Json; item?: Json }) {
  const thumbnails = (parts.snippet.thumbnails ?? {}) as Record<string, { url?: unknown } | undefined>;
  const thumbnail = [thumbnails.maxres, thumbnails.high, thumbnails.medium, thumbnails.default].map((t) => t?.url).find((url) => typeof url === "string" && url.startsWith("https://"));
  return {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    title: String(parts.snippet.title ?? ""),
    description: String(parts.snippet.description ?? ""),
    tags: Array.isArray(parts.snippet.tags) ? (parts.snippet.tags as unknown[]).filter((t): t is string => typeof t === "string") : [],
    category: categoryName(parts.snippet.categoryId),
    privacy_status: typeof parts.status.privacyStatus === "string" ? parts.status.privacyStatus : null,
    made_for_kids: parts.status.selfDeclaredMadeForKids === true || parts.status.madeForKids === true,
    published_at: typeof parts.snippet.publishedAt === "string" ? parts.snippet.publishedAt : null,
    thumbnail_url: (thumbnail as string | undefined) ?? null,
    views: count(parts.item?.statistics?.viewCount),
    likes: count(parts.item?.statistics?.likeCount),
    comments: count(parts.item?.statistics?.commentCount),
  };
}

export async function getYouTubeVideo(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = videoId(input.video_id);
  const channel = await channelFor(deps, caller, input, false);
  return { video: videoOf(id, await loadVideo(deps, channel, id)) };
}

// Changes a video that is already up. YouTube replaces a whole part at once, so what isn't
// being changed is sent back as it was, and only the parts that change are sent at all.
export async function updateYouTubeVideo(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = videoId(input.video_id);
  const title = words(input.title, "a title", 100, false);
  if (title !== undefined && !title) throw new ApiError(400, "A YouTube video needs a title.");
  const description = words(input.description, "the description", 5000, false);
  const tags = tagList(input.tags);
  const category = categoryId(input.category);
  const status = input.privacy_status === undefined || input.privacy_status === null ? undefined : privacy(input.privacy_status);
  if (input.made_for_kids !== undefined && input.made_for_kids !== null && typeof input.made_for_kids !== "boolean") throw new ApiError(400, "made_for_kids must be true or false.");
  const kids = typeof input.made_for_kids === "boolean" ? input.made_for_kids : undefined;
  const playlist = input.playlist_id === undefined || input.playlist_id === null || input.playlist_id === "" ? undefined : playlistId(input.playlist_id);
  const snippetChanges = title !== undefined || description !== undefined || tags !== undefined || category !== undefined;
  const statusChanges = status !== undefined || kids !== undefined;
  if (!snippetChanges && !statusChanges && !playlist) throw new ApiError(400, "Say what to change: title, description, tags, category, privacy_status, made_for_kids or playlist_id.");

  const channel = await channelFor(deps, caller, input, true);
  const now = await loadVideo(deps, channel, id);
  await countChange(deps, channel);
  let after = { snippet: now.snippet, status: now.status };
  if (snippetChanges || statusChanges) {
    const body: Json = { id };
    if (snippetChanges) {
      body.snippet = {
        title: title ?? now.snippet.title,
        description: description ?? now.snippet.description ?? "",
        categoryId: category ?? now.snippet.categoryId,
        tags: tags ?? now.snippet.tags ?? [],
        ...(now.snippet.defaultLanguage ? { defaultLanguage: now.snippet.defaultLanguage } : {}),
      };
    }
    if (statusChanges) {
      const keep = ["embeddable", "license", "publicStatsViewable", "containsSyntheticMedia"].filter((key) => now.status[key] !== undefined);
      const privacyStatus = status ?? now.status.privacyStatus;
      const madeForKids = kids ?? now.status.selfDeclaredMadeForKids;
      // A release scheduled for later only stands while the video stays private; one whose
      // time has passed is left out, or YouTube would publish the video at once.
      const scheduled = privacyStatus === "private" && Date.parse(String(now.status.publishAt ?? "")) > Date.now();
      body.status = {
        ...Object.fromEntries(keep.map((key) => [key, now.status[key]])),
        privacyStatus,
        // Only said when the person says it or the channel had: YouTube can also decide a
        // video is for kids by itself, and that isn't ours to undo.
        ...(typeof madeForKids === "boolean" ? { selfDeclaredMadeForKids: madeForKids } : {}),
        ...(scheduled ? { publishAt: now.status.publishAt } : {}),
      };
    }
    const updated = await youtube(deps, channel.token, `/videos?part=${[snippetChanges ? "snippet" : "", statusChanges ? "status" : ""].filter(Boolean).join(",")}`, { method: "PUT", body });
    after = { snippet: (updated.snippet ?? body.snippet ?? now.snippet) as Json, status: (updated.status ?? body.status ?? now.status) as Json };
  }
  // The video's own changes are made by now. If the playlist then refuses, they still stand
  // and are still recorded: the answer says the playlist didn't take it, instead of failing.
  let playlistError: string | null = null;
  if (playlist) {
    await youtube(deps, channel.token, "/playlistItems?part=snippet", { method: "POST", body: { snippet: { playlistId: playlist, resourceId: { kind: "youtube#video", videoId: id } } }, what: "playlist" }).catch((error) => {
      if (!(snippetChanges || statusChanges) || !(error instanceof ApiError)) throw error;
      playlistError = error.message;
    });
  }
  const added = Boolean(playlist) && !playlistError;
  const changed = [title !== undefined && "title", description !== undefined && "description", tags !== undefined && "tags", category !== undefined && "category", status !== undefined && "privacy_status", kids !== undefined && "made_for_kids", added && "playlist"].filter(Boolean);
  await audit(deps, caller, channel, "youtube.video_updated", `Changed the YouTube video ${String(after.snippet.title ?? id)}`, { video_id: id, changed, ...(added ? { playlist_id: playlist } : {}) });
  return {
    video: videoOf(id, { ...after, item: now.item }),
    ...(added ? { added_to_playlist: playlist } : {}),
    ...(playlistError ? { playlist_error: `The other changes were saved, but the video wasn't added to the playlist: ${playlistError}` } : {}),
  };
}

// Deletes a video from YouTube for good. Our own record of the post stays, as for every sent
// post; the video's comments leave the inbox.
export async function deleteYouTubeVideo(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = videoId(input.video_id);
  const channel = await channelFor(deps, caller, input, true);
  const { snippet } = await loadVideo(deps, channel, id);
  await countChange(deps, channel);
  await youtube(deps, channel.token, `/videos?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  await deps.sql(`UPDATE public.inbox_comments SET deleted_at = now() WHERE connected_account_id = $1 AND platform_post_id = $2 AND deleted_at IS NULL`, [channel.id, id]);
  await audit(deps, caller, channel, "youtube.video_deleted", `Deleted the YouTube video ${String(snippet.title ?? id)}`, { video_id: id, title: snippet.title ?? null });
  return { video_id: id, deleted: true };
}
