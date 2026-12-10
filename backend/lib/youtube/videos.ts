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
import type { R2 } from "../media/r2";
import { YOUTUBE_CATEGORIES, YOUTUBE_LANGUAGE, YOUTUBE_LICENSES, YOUTUBE_PLAYLIST_ID, chapterProblem, youtubePublishAt, youtubeTagsLength } from "../publishing/validate";
import { OUR_SIDE } from "../support";
import { accountToken } from "../../../worker/src/credentials";

// r2: storage, for a thumbnail taken from the media library.
export type YouTubeDeps = { sql: Sql; setting?: Settings; http?: typeof fetch; r2?: R2 };

const API = "https://www.googleapis.com/youtube/v3";
const UPLOAD_API = "https://www.googleapis.com/upload/youtube/v3";
const TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;
const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;
const CHANGES_PER_DAY = 30;
const PRIVACY = ["public", "unlisted", "private"] as const;
type Privacy = (typeof PRIVACY)[number];
export type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type Channel = { id: string; workspace_id: string; display_name: string; token: string; member: Membership };

// The YouTube channel named by account_id, in the caller's workspace, with its access. Writing
// needs a member who may change things and a live key (a test key never changes a channel).
export async function channelFor(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>, write: boolean): Promise<Channel> {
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

// Counts a change against the channel's day; refuses once the day's changes are used. A
// change that costs Google more than the usual 50 units counts as several (`weight`).
export async function countChange(deps: YouTubeDeps, channel: Channel, weight = 1) {
  let raw = "";
  try {
    raw = deps.setting?.("YOUTUBE_CHANGES_PER_DAY") ?? "";
  } catch {
    // not set
  }
  const max = raw.trim() && Number.isFinite(Number(raw)) && Number(raw) >= 0 ? Math.floor(Number(raw)) : CHANGES_PER_DAY;
  let limit: { retry_at: string | null } | undefined = max > 0 ? undefined : { retry_at: "now" };
  for (let i = 0; i < weight && !limit?.retry_at; i++) {
    [limit] = await deps.sql<{ retry_at: string | null }>(`SELECT public.reserve_platform_call($1, 'youtube_change', $2, 86400) AS retry_at`, [channel.id, max]);
  }
  if (limit?.retry_at) throw new ApiError(429, `This channel has made ${max} changes on YouTube through Post Social today, the most allowed in a day. Try again tomorrow, or make the change in YouTube Studio.`);
}

// One request to YouTube, with its refusals turned into something a person can act on.
// upload: a file's bytes (a thumbnail, a subtitle file), which go to YouTube's upload address.
export async function youtube(deps: YouTubeDeps, token: string, path: string, init: { method?: string; body?: unknown; what?: string; upload?: { contentType: string; bytes: BodyInit } } = {}): Promise<Json> {
  const response = await (deps.http ?? fetch)(`${init.upload ? UPLOAD_API : API}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, ...(init.upload ? { "Content-Type": init.upload.contentType } : init.body === undefined ? {} : { "Content-Type": "application/json; charset=UTF-8" }) },
    ...(init.upload ? { body: init.upload.bytes } : init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    signal: AbortSignal.timeout(init.upload ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS),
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

export const videoId = (value: unknown) => {
  if (typeof value !== "string" || !VIDEO_ID.test(value)) throw new ApiError(400, "video_id is missing or not a YouTube video id.");
  return value;
};
export const playlistId = (value: unknown) => {
  if (typeof value !== "string" || !YOUTUBE_PLAYLIST_ID.test(value)) throw new ApiError(400, "playlist_id must be the id of one of the channel's playlists.");
  return value;
};
export const privacy = (value: unknown): Privacy => {
  if (!PRIVACY.includes(value as Privacy)) throw new ApiError(400, "privacy_status must be public, unlisted or private.");
  return value as Privacy;
};
export function words(value: unknown, label: string, max: number, required: boolean): string | undefined {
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

export async function audit(deps: YouTubeDeps, caller: Caller, channel: Channel, event: string, summary: string, values: Record<string, unknown>) {
  await deps.sql(
    `INSERT INTO public.audit_events (workspace_id, actor_id, entry_point, event_type, entity_type, entity_id, summary, after_values)
     VALUES ($1, $2, $3, $4, 'account', $5, $6, $7::jsonb)`,
    [channel.workspace_id, channel.member.actor_id, caller.entryPoint, event, channel.id, summary.slice(0, 300), JSON.stringify(values)],
  );
}

export type YouTubePlaylist = { id: string; title: string; description: string; privacy_status: string | null; videos: number | null; url: string };
export const playlistOf = (item: Json): YouTubePlaylist => ({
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
    youtube(deps, channel.token, `/videos?part=snippet,status,contentDetails,statistics,recordingDetails,paidProductPlacementDetails&id=${encodeURIComponent(id)}`),
  ]);
  const item = (Array.isArray(found.items) ? (found.items[0] as Json | undefined) : undefined) ?? null;
  const own = typeof mine.items?.[0]?.id === "string" ? (mine.items[0].id as string) : null;
  if (!item || !own || item.snippet?.channelId !== own) throw new ApiError(404, "YouTube couldn't find that video on this channel.");
  return { snippet: (item.snippet ?? {}) as Json, status: (item.status ?? {}) as Json, item };
}

const count = (value: unknown) => (value === undefined || value === null || !Number.isFinite(Number(value)) ? null : Number(value));
const text = (value: unknown) => (typeof value === "string" && value ? value : null);
// "PT1H2M3S" -> 3723
function durationSeconds(value: unknown) {
  const match = typeof value === "string" ? /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value) : null;
  return match ? Number(match[1] ?? 0) * 86400 + Number(match[2] ?? 0) * 3600 + Number(match[3] ?? 0) * 60 + Number(match[4] ?? 0) : null;
}
const licenseName = (value: unknown) => (value === YOUTUBE_LICENSES.creative_commons ? "creative_commons" : value === "youtube" ? "youtube" : null);
// A release still to come: YouTube keeps the time on the video after it has passed.
const pendingRelease = (status: Json) => (status.privacyStatus === "private" && Date.parse(String(status.publishAt ?? "")) > Date.now() ? String(status.publishAt) : null);

function videoOf(id: string, parts: { snippet: Json; status: Json; item?: Json }) {
  const thumbnails = (parts.snippet.thumbnails ?? {}) as Record<string, { url?: unknown } | undefined>;
  const thumbnail = [thumbnails.maxres, thumbnails.high, thumbnails.medium, thumbnails.default].map((t) => t?.url).find((url) => typeof url === "string" && url.startsWith("https://"));
  const description = String(parts.snippet.description ?? "");
  const chapters = chapterProblem(description);
  return {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    // Where the person adds what no app can: end screens, cards and ad breaks.
    studio_url: `https://studio.youtube.com/video/${id}/edit`,
    title: String(parts.snippet.title ?? ""),
    description,
    tags: Array.isArray(parts.snippet.tags) ? (parts.snippet.tags as unknown[]).filter((t): t is string => typeof t === "string") : [],
    category: categoryName(parts.snippet.categoryId),
    privacy_status: typeof parts.status.privacyStatus === "string" ? parts.status.privacyStatus : null,
    // Set while the video is private and YouTube will make it public at this time.
    publish_at: pendingRelease(parts.status),
    made_for_kids: parts.status.selfDeclaredMadeForKids === true || parts.status.madeForKids === true,
    published_at: typeof parts.snippet.publishedAt === "string" ? parts.snippet.publishedAt : null,
    thumbnail_url: (thumbnail as string | undefined) ?? null,
    duration_seconds: durationSeconds(parts.item?.contentDetails?.duration),
    // null where YouTube doesn't say (it doesn't always return these).
    contains_synthetic_media: typeof parts.status.containsSyntheticMedia === "boolean" ? parts.status.containsSyntheticMedia : null,
    paid_promotion: typeof parts.item?.paidProductPlacementDetails?.hasPaidProductPlacement === "boolean" ? (parts.item.paidProductPlacementDetails.hasPaidProductPlacement as boolean) : null,
    embeddable: typeof parts.status.embeddable === "boolean" ? parts.status.embeddable : null,
    public_stats_viewable: typeof parts.status.publicStatsViewable === "boolean" ? parts.status.publicStatsViewable : null,
    license: licenseName(parts.status.license),
    language: text(parts.snippet.defaultLanguage),
    audio_language: text(parts.snippet.defaultAudioLanguage),
    recording_date: text(parts.item?.recordingDetails?.recordingDate)?.slice(0, 10) ?? null,
    views: count(parts.item?.statistics?.viewCount),
    likes: count(parts.item?.statistics?.likeCount),
    comments: count(parts.item?.statistics?.commentCount),
    ...(chapters ? { chapters_note: chapters } : {}),
  };
}

export async function getYouTubeVideo(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = videoId(input.video_id);
  const channel = await channelFor(deps, caller, input, false);
  return { video: videoOf(id, await loadVideo(deps, channel, id)) };
}

// Every video on the channel, newest first, 50 at a time: public, unlisted and private, posted
// through Post Social or not. Three cheap reads (the channel's uploads list, a page of it,
// then those videos' details).
export async function listYouTubeVideos(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const channel = await channelFor(deps, caller, input, false);
  const cursor = typeof input.cursor === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(input.cursor) ? input.cursor : null;
  const mine = await youtube(deps, channel.token, "/channels?part=contentDetails&mine=true", { what: "channel" });
  const uploads = text(mine.items?.[0]?.contentDetails?.relatedPlaylists?.uploads);
  if (!uploads) return { videos: [], next_cursor: null };
  // A channel with no uploads yet has no uploads list: that is an empty channel, not an error.
  const page = await youtube(deps, channel.token, `/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(uploads)}&maxResults=50${cursor ? `&pageToken=${cursor}` : ""}`, { what: "channel" }).catch((error) => {
    if (error instanceof ApiError && error.status === 404) return { items: [] } as Json;
    throw error;
  });
  const ids = (Array.isArray(page.items) ? (page.items as Json[]) : []).map((item) => text(item.contentDetails?.videoId)).filter((id): id is string => Boolean(id && VIDEO_ID.test(id)));
  if (!ids.length) return { videos: [], next_cursor: null };
  const found = await youtube(deps, channel.token, `/videos?part=snippet,status,contentDetails,statistics&id=${ids.map(encodeURIComponent).join(",")}&maxResults=50`);
  const byId = new Map((Array.isArray(found.items) ? (found.items as Json[]) : []).map((item) => [String(item.id), item]));
  const videos = ids.flatMap((id) => {
    const item = byId.get(id);
    if (!item) return [];
    const { id: _id, url, studio_url, title, privacy_status, publish_at, published_at, thumbnail_url, duration_seconds, views, likes, comments } = videoOf(id, { snippet: (item.snippet ?? {}) as Json, status: (item.status ?? {}) as Json, item });
    return [{ id, url, studio_url, title, privacy_status, publish_at, published_at, thumbnail_url, duration_seconds, views, likes, comments }];
  });
  return { videos, next_cursor: typeof page.nextPageToken === "string" ? page.nextPageToken : null };
}

const THUMBNAIL_TYPES = ["image/jpeg", "image/png"];
const THUMBNAIL_MAX_BYTES = 10 * 1024 * 1024;

// Sets a picture from the media library as the video's thumbnail.
async function setThumbnail(deps: YouTubeDeps, channel: Channel, id: string, mediaId: string) {
  if (!deps.r2) throw new ApiError(503, OUR_SIDE);
  const [image] = await deps.sql<{ storage_key: string; mime_type: string; size_bytes: string | number; status: string; media_type: string }>(
    `SELECT storage_key, mime_type, size_bytes, status, media_type FROM public.media_assets WHERE id = $1 AND workspace_id = $2`,
    [mediaId, channel.workspace_id],
  );
  if (!image) throw new ApiError(404, "That thumbnail image was not found in this workspace's media.");
  if (image.status !== "ready") throw new ApiError(409, "That thumbnail image isn't ready to use yet.");
  if (image.media_type !== "image" || !THUMBNAIL_TYPES.includes(image.mime_type)) throw new ApiError(400, "A thumbnail must be a JPEG or PNG image.");
  if (Number(image.size_bytes) > THUMBNAIL_MAX_BYTES) throw new ApiError(400, "A thumbnail image can be at most 10 MB.");
  const stored = await (deps.http ?? fetch)(await deps.r2.presignGet(image.storage_key, 300), { signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) }).catch(() => null);
  if (!stored?.ok) throw new ApiError(502, "The thumbnail image couldn't be read. Try again in a moment.");
  await youtube(deps, channel.token, `/thumbnails/set?videoId=${encodeURIComponent(id)}&uploadType=media`, { method: "POST", upload: { contentType: image.mime_type, bytes: await stored.arrayBuffer() }, what: "video" });
}

const flag = (input: Record<string, unknown>, key: string): boolean | undefined => {
  const value = input[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") throw new ApiError(400, `${key} must be true or false.`);
  return value;
};
const language = (input: Record<string, unknown>, key: string): string | undefined => {
  const value = input[key];
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !YOUTUBE_LANGUAGE.test(value)) throw new ApiError(400, `${key} must be a language code like en, es or pt-BR.`);
  return value;
};

const CHANGEABLE = "title, description, tags, category, privacy_status, publish_at, made_for_kids, contains_synthetic_media, paid_promotion, embeddable, public_stats_viewable, license, language, audio_language, recording_date, thumbnail_media_id or playlist_id";

// Changes a video that is already up. YouTube replaces a whole part at once, and resets
// some settings that are left out (embedding, public stats, the license, the spoken
// language), so what isn't being changed is sent back as it was, and only the parts that
// change are sent at all.
export async function updateYouTubeVideo(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = videoId(input.video_id);
  const title = words(input.title, "a title", 100, false);
  if (title !== undefined && !title) throw new ApiError(400, "A YouTube video needs a title.");
  const description = words(input.description, "the description", 5000, false);
  const tags = tagList(input.tags);
  const category = categoryId(input.category);
  const status = input.privacy_status === undefined || input.privacy_status === null ? undefined : privacy(input.privacy_status);
  const kids = flag(input, "made_for_kids");
  const synthetic = flag(input, "contains_synthetic_media");
  const paid = flag(input, "paid_promotion");
  const embeddable = flag(input, "embeddable");
  const publicStats = flag(input, "public_stats_viewable");
  if (input.license !== undefined && input.license !== null && !(typeof input.license === "string" && input.license in YOUTUBE_LICENSES)) throw new ApiError(400, "license must be youtube or creative_commons.");
  const license = typeof input.license === "string" ? YOUTUBE_LICENSES[input.license as keyof typeof YOUTUBE_LICENSES] : undefined;
  const titleLanguage = language(input, "language");
  const audioLanguage = language(input, "audio_language");
  const recorded = input.recording_date === undefined || input.recording_date === null || input.recording_date === "" ? undefined : String(input.recording_date).trim();
  if (recorded !== undefined && !(/^\d{4}-\d{2}-\d{2}$/.test(recorded) && !Number.isNaN(Date.parse(`${recorded}T00:00:00Z`)))) throw new ApiError(400, "recording_date must be a date like 2027-01-15.");
  // publish_at: a time (YouTube makes the private video public then), or null to call a
  // planned release off. Left out, a planned release stands.
  const release = input.publish_at === undefined || input.publish_at === "" ? undefined : input.publish_at === null ? null : youtubePublishAt(input.publish_at, Date.now());
  if (release && "problem" in release) throw new ApiError(400, release.problem);
  if (release && status !== undefined && status !== "private") throw new ApiError(400, "With publish_at the video stays private until YouTube makes it public at that time. Leave privacy_status out, or set it to private.");
  const playlist = input.playlist_id === undefined || input.playlist_id === null || input.playlist_id === "" ? undefined : playlistId(input.playlist_id);
  const thumbnail = input.thumbnail_media_id === undefined || input.thumbnail_media_id === null || input.thumbnail_media_id === "" ? undefined : requireUuid(input.thumbnail_media_id, "Thumbnail image");

  const snippetChanges = title !== undefined || description !== undefined || tags !== undefined || category !== undefined || titleLanguage !== undefined || audioLanguage !== undefined;
  const statusChanges = status !== undefined || kids !== undefined || synthetic !== undefined || embeddable !== undefined || publicStats !== undefined || license !== undefined || release !== undefined;
  const videoChanges = snippetChanges || statusChanges || recorded !== undefined || paid !== undefined;
  if (!videoChanges && !playlist && !thumbnail) throw new ApiError(400, `Say what to change: ${CHANGEABLE}.`);

  const channel = await channelFor(deps, caller, input, true);
  const now = await loadVideo(deps, channel, id);
  if (release && now.status.privacyStatus !== "private") {
    throw new ApiError(409, `YouTube can only schedule a video that is private and has never been public. This one is ${String(now.status.privacyStatus ?? "not private")}.`);
  }
  await countChange(deps, channel);
  let after = { snippet: now.snippet, status: now.status };
  let item = now.item;
  if (videoChanges) {
    const body: Json = { id };
    const parts: string[] = [];
    if (snippetChanges) {
      parts.push("snippet");
      const spoken = audioLanguage ?? now.snippet.defaultAudioLanguage;
      const written = titleLanguage ?? now.snippet.defaultLanguage;
      body.snippet = {
        title: title ?? now.snippet.title,
        description: description ?? now.snippet.description ?? "",
        categoryId: category ?? now.snippet.categoryId,
        tags: tags ?? now.snippet.tags ?? [],
        ...(written ? { defaultLanguage: written } : {}),
        // Left out, YouTube sets the spoken language back to English.
        ...(spoken ? { defaultAudioLanguage: spoken } : {}),
      };
    }
    if (statusChanges) {
      parts.push("status");
      const keep = ["embeddable", "license", "publicStatsViewable", "containsSyntheticMedia"].filter((key) => now.status[key] !== undefined);
      const privacyStatus = release ? "private" : (status ?? now.status.privacyStatus);
      const madeForKids = kids ?? now.status.selfDeclaredMadeForKids;
      // A release planned earlier only stands while the video stays private; one whose time
      // has passed is left out, or YouTube would publish the video at once.
      const releaseAt = release === null ? null : release ? release.at : privacyStatus === "private" ? pendingRelease(now.status) : null;
      body.status = {
        ...Object.fromEntries(keep.map((key) => [key, now.status[key]])),
        privacyStatus,
        // Only said when the person says it or the channel had: YouTube can also decide a
        // video is for kids by itself, and that isn't ours to undo.
        ...(typeof madeForKids === "boolean" ? { selfDeclaredMadeForKids: madeForKids } : {}),
        ...(synthetic !== undefined ? { containsSyntheticMedia: synthetic } : {}),
        ...(embeddable !== undefined ? { embeddable } : {}),
        ...(publicStats !== undefined ? { publicStatsViewable: publicStats } : {}),
        ...(license !== undefined ? { license } : {}),
        ...(releaseAt ? { publishAt: releaseAt } : {}),
      };
    }
    if (recorded !== undefined) {
      parts.push("recordingDetails");
      body.recordingDetails = { recordingDate: `${recorded}T00:00:00.000Z` };
    }
    if (paid !== undefined) {
      parts.push("paidProductPlacementDetails");
      body.paidProductPlacementDetails = { hasPaidProductPlacement: paid };
    }
    const updated = await youtube(deps, channel.token, `/videos?part=${parts.join(",")}`, { method: "PUT", body });
    after = { snippet: (updated.snippet ?? body.snippet ?? now.snippet) as Json, status: (updated.status ?? body.status ?? now.status) as Json };
    item = { ...now.item, ...(body.recordingDetails ? { recordingDetails: updated.recordingDetails ?? body.recordingDetails } : {}), ...(body.paidProductPlacementDetails ? { paidProductPlacementDetails: updated.paidProductPlacementDetails ?? body.paidProductPlacementDetails } : {}) };
  }
  // The video's own changes are made by now. If the thumbnail or the playlist then refuses,
  // they still stand and are still recorded: the answer says what didn't take, instead of
  // failing. With nothing else asked for, the refusal is the answer.
  const others = async (run: () => Promise<unknown>, alone: boolean): Promise<string | null> => {
    try {
      await run();
      return null;
    } catch (error) {
      if (alone || !(error instanceof ApiError)) throw error;
      return error.message;
    }
  };
  const thumbnailError = thumbnail ? await others(() => setThumbnail(deps, channel, id, thumbnail), !videoChanges && !playlist) : null;
  const playlistError = playlist
    ? await others(() => youtube(deps, channel.token, "/playlistItems?part=snippet", { method: "POST", body: { snippet: { playlistId: playlist, resourceId: { kind: "youtube#video", videoId: id } } }, what: "playlist" }), !videoChanges && !(thumbnail && !thumbnailError))
    : null;
  const added = Boolean(playlist) && !playlistError;
  const newThumbnail = Boolean(thumbnail) && !thumbnailError;
  const changed = [
    title !== undefined && "title", description !== undefined && "description", tags !== undefined && "tags", category !== undefined && "category", status !== undefined && "privacy_status",
    release !== undefined && "publish_at", kids !== undefined && "made_for_kids", synthetic !== undefined && "contains_synthetic_media", paid !== undefined && "paid_promotion", embeddable !== undefined && "embeddable",
    publicStats !== undefined && "public_stats_viewable", license !== undefined && "license", titleLanguage !== undefined && "language", audioLanguage !== undefined && "audio_language", recorded !== undefined && "recording_date",
    newThumbnail && "thumbnail", added && "playlist",
  ].filter(Boolean);
  await audit(deps, caller, channel, "youtube.video_updated", `Changed the YouTube video ${String(after.snippet.title ?? id)}`, { video_id: id, changed, ...(added ? { playlist_id: playlist } : {}), ...(release ? { publish_at: release.at } : {}) });
  return {
    video: videoOf(id, { ...after, item }),
    ...(added ? { added_to_playlist: playlist } : {}),
    // YouTube takes a few minutes to show a new thumbnail everywhere.
    ...(newThumbnail ? { thumbnail_changed: true } : {}),
    ...(thumbnailError ? { thumbnail_error: `The other changes were saved, but the thumbnail wasn't changed: ${thumbnailError}` } : {}),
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
  // The video is gone, so nothing should still link to it: a post made here keeps its record
  // without the link, and a video read from the channel leaves the stats.
  await deps.sql(`UPDATE public.destinations SET live_url = NULL WHERE connected_account_id = $1 AND platform_request_id = $2`, [channel.id, id]);
  await deps.sql(`DELETE FROM public.account_posts WHERE connected_account_id = $1 AND platform_post_id = $2`, [channel.id, id]);
  await audit(deps, caller, channel, "youtube.video_deleted", `Deleted the YouTube video ${String(snippet.title ?? id)}`, { video_id: id, title: snippet.title ?? null });
  return { video_id: id, deleted: true };
}
