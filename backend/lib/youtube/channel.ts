// The channel itself: its description and keywords, its banner, the watermark shown on its
// videos, and the sections on its home page. Same permission as the rest of channel
// management, the same daily count of changes, and every change is audited.
import { ApiError, type Caller } from "../access";
import { audit, channelFor, countChange, libraryImage, playlistId, videoId, withDetails, words, youtube, type Channel, type Json, type YouTubeDeps } from "./videos";

const MIB = 1024 * 1024;

async function ownChannel(deps: YouTubeDeps, channel: Channel): Promise<Json> {
  const found = await youtube(deps, channel.token, "/channels?part=snippet,brandingSettings,statistics&mine=true", { what: "channel" });
  const item = Array.isArray(found.items) ? (found.items[0] as Json | undefined) : undefined;
  if (!item?.id) throw new ApiError(404, "YouTube couldn't find this channel.");
  return item;
}

const number = (value: unknown) => (value === undefined || value === null || !Number.isFinite(Number(value)) ? null : Number(value));
const channelOf = (item: Json) => ({
  id: String(item.id),
  title: String(item.snippet?.title ?? ""),
  handle: typeof item.snippet?.customUrl === "string" ? (item.snippet.customUrl as string) : null,
  url: `https://www.youtube.com/channel/${String(item.id)}`,
  description: String(item.brandingSettings?.channel?.description ?? item.snippet?.description ?? ""),
  keywords: String(item.brandingSettings?.channel?.keywords ?? ""),
  country: typeof item.brandingSettings?.channel?.country === "string" ? (item.brandingSettings.channel.country as string) : null,
  // The video shown to people who haven't subscribed yet.
  trailer_video_id: typeof item.brandingSettings?.channel?.unsubscribedTrailer === "string" && item.brandingSettings.channel.unsubscribedTrailer ? (item.brandingSettings.channel.unsubscribedTrailer as string) : null,
  banner_url: typeof item.brandingSettings?.image?.bannerExternalUrl === "string" ? (item.brandingSettings.image.bannerExternalUrl as string) : null,
  subscribers: item.statistics?.hiddenSubscriberCount === true ? null : number(item.statistics?.subscriberCount),
  videos: number(item.statistics?.videoCount),
});

export async function getYouTubeChannel(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const channel = await channelFor(deps, caller, input, false);
  return { channel: channelOf(await ownChannel(deps, channel)) };
}

// Changes the channel's description, keywords, country or trailer. YouTube replaces all of
// these at once and clears whatever is left out, so the ones not changing go back as they were.
export async function updateYouTubeChannel(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const description = words(input.description, "the description", 1000, false);
  const keywords = words(input.keywords, "the keywords", 500, false);
  if (input.country !== undefined && input.country !== null && !(typeof input.country === "string" && /^[A-Za-z]{2}$/.test(input.country))) throw new ApiError(400, "country must be a two-letter country code like US or GB.");
  const country = typeof input.country === "string" ? input.country.toUpperCase() : undefined;
  // "" takes the trailer away.
  const trailer = input.trailer_video_id === undefined || input.trailer_video_id === null ? undefined : input.trailer_video_id === "" ? "" : videoId(input.trailer_video_id);
  if (description === undefined && keywords === undefined && country === undefined && trailer === undefined) throw new ApiError(400, "Say what to change: description, keywords, country or trailer_video_id.");
  const channel = await channelFor(deps, caller, input, true);
  const now = await ownChannel(deps, channel);
  const was = (now.brandingSettings?.channel ?? {}) as Json;
  await countChange(deps, channel);
  const next: Json = {
    description: description ?? was.description ?? "",
    keywords: keywords ?? was.keywords ?? "",
    ...((country ?? was.country) ? { country: country ?? was.country } : {}),
    ...((trailer ?? was.unsubscribedTrailer) ? { unsubscribedTrailer: trailer ?? was.unsubscribedTrailer } : {}),
    // Left out, YouTube sets the language to English and drops the analytics account.
    ...(was.defaultLanguage ? { defaultLanguage: was.defaultLanguage } : {}),
    ...(was.trackingAnalyticsAccountId ? { trackingAnalyticsAccountId: was.trackingAnalyticsAccountId } : {}),
  };
  const updated = await youtube(deps, channel.token, "/channels?part=brandingSettings", { method: "PUT", body: { id: now.id, brandingSettings: { channel: next } }, what: "channel" });
  const changed = [description !== undefined && "description", keywords !== undefined && "keywords", country !== undefined && "country", trailer !== undefined && "trailer"].filter(Boolean);
  await audit(deps, caller, channel, "youtube.channel_updated", "Changed the YouTube channel's details", { changed });
  return { channel: channelOf({ ...now, brandingSettings: { ...now.brandingSettings, channel: { ...was, ...(updated.brandingSettings?.channel ?? next) } } }) };
}

// The banner across the top of the channel, from a picture in the media library.
export async function setYouTubeBanner(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const mediaId = typeof input.media_id === "string" ? input.media_id : "";
  const channel = await channelFor(deps, caller, input, true);
  const image = await libraryImage(deps, channel, mediaId, "A banner", 6 * MIB, (width, height) => {
    if (!width || !height) return null; // unknown: YouTube decides
    if (width < 2048 || height < 1152) return `A banner must be at least 2048 × 1152 pixels; this image is ${width} × ${height}.`;
    return Math.abs(width / height - 16 / 9) > 0.02 ? `A banner must be 16:9 (2560 × 1440 works best); this image is ${width} × ${height}.` : null;
  });
  await countChange(deps, channel);
  const set = await youtube(deps, channel.token, "/channelBanners/insert?uploadType=media", { method: "POST", upload: { contentType: image.contentType, bytes: image.bytes }, what: "channel" });
  await audit(deps, caller, channel, "youtube.banner_set", "Changed the YouTube channel's banner", { media_id: mediaId });
  return { banner_set: true, banner_url: typeof set.url === "string" ? set.url : null };
}

// The small picture shown in the corner of the channel's videos.
export async function setYouTubeWatermark(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const mediaId = typeof input.media_id === "string" ? input.media_id : "";
  const from = input.show === undefined || input.show === null ? "whole_video" : input.show;
  if (!["whole_video", "from_start", "last_seconds"].includes(from as string)) throw new ApiError(400, "show must be whole_video, from_start or last_seconds.");
  const seconds = input.seconds === undefined || input.seconds === null ? null : Number(input.seconds);
  if (from !== "whole_video" && !(seconds !== null && Number.isFinite(seconds) && seconds >= 1 && seconds <= 43_200)) throw new ApiError(400, "seconds must be a number of seconds, 1 or more: where the watermark starts (from_start), or how long before the end it appears (last_seconds).");
  const channel = await channelFor(deps, caller, input, true);
  const image = await libraryImage(deps, channel, mediaId, "A watermark", MIB, (width, height) => {
    if (!width || !height) return null;
    if (width !== height) return `A watermark must be square; this image is ${width} × ${height}.`;
    return width < 150 || width > 1920 ? `A watermark must be between 150 and 1920 pixels a side; this image is ${width}.` : null;
  });
  const own = await ownChannel(deps, channel);
  await countChange(deps, channel);
  // Shown until the end of the video from the moment it starts (YouTube hides it before an end screen).
  const timing = from === "last_seconds" ? { type: "offsetFromEnd", offsetMs: String(Math.round(seconds! * 1000)) } : { type: "offsetFromStart", offsetMs: String(from === "from_start" ? Math.round(seconds! * 1000) : 0) };
  await youtube(deps, channel.token, `/watermarks/set?channelId=${encodeURIComponent(String(own.id))}&uploadType=multipart`, { method: "POST", upload: withDetails({ timing }, { contentType: image.contentType, bytes: image.bytes }), what: "channel" });
  await audit(deps, caller, channel, "youtube.watermark_set", "Set the watermark on the YouTube channel's videos", { media_id: mediaId, show: from, seconds });
  return { watermark_set: true };
}

export async function removeYouTubeWatermark(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const channel = await channelFor(deps, caller, input, true);
  const own = await ownChannel(deps, channel);
  await countChange(deps, channel);
  await youtube(deps, channel.token, `/watermarks/unset?channelId=${encodeURIComponent(String(own.id))}`, { method: "POST", what: "watermark" }).catch((error) => {
    // Only a watermark set through an app can be taken off by one.
    if (error instanceof ApiError && error.status === 404) throw new ApiError(404, "This channel has no watermark set through Post Social. One set in YouTube Studio has to be removed there.");
    throw error;
  });
  await audit(deps, caller, channel, "youtube.watermark_removed", "Removed the watermark from the YouTube channel's videos", {});
  return { watermark_removed: true };
}

// The sections on the channel's home page. A channel can have ten.
const SECTION_TYPES: Record<string, string> = {
  recent_uploads: "recentUploads", popular_uploads: "popularUploads", all_playlists: "allPlaylists", single_playlist: "singlePlaylist", multiple_playlists: "multiplePlaylists",
  live_now: "liveEvents", upcoming_live: "upcomingEvents", past_live: "completedEvents", subscriptions: "subscriptions", channels: "multipleChannels",
};
// YouTube answers with these in lower case ("recentuploads"), whatever its reference says.
const sectionKind = (type: unknown) => Object.entries(SECTION_TYPES).find(([, google]) => google.toLowerCase() === String(type ?? "").toLowerCase())?.[0] ?? null;
// A section YouTube shows but doesn't name for apps (Shorts and "For you" are two): it can be
// listed and removed, not changed.
const OTHER_SECTION = "other";
const SECTION_ID = /^[A-Za-z0-9._-]{4,200}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{10,40}$/;
const sectionOf = (item: Json) => ({
  id: String(item.id ?? ""),
  type: sectionKind(item.snippet?.type) ?? OTHER_SECTION,
  title: typeof item.snippet?.title === "string" ? (item.snippet.title as string) : "",
  position: Number.isInteger(item.snippet?.position) ? (item.snippet.position as number) + 1 : null,
  playlist_ids: Array.isArray(item.contentDetails?.playlists) ? (item.contentDetails.playlists as string[]) : [],
  channel_ids: Array.isArray(item.contentDetails?.channels) ? (item.contentDetails.channels as string[]) : [],
});

export async function listYouTubeChannelSections(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const channel = await channelFor(deps, caller, input, false);
  const found = await youtube(deps, channel.token, "/channelSections?part=snippet,contentDetails&mine=true", { what: "channel" });
  const sections = (Array.isArray(found.items) ? (found.items as Json[]) : []).map(sectionOf).filter((s) => s.id);
  return { sections: sections.sort((a, b) => (a.position ?? 99) - (b.position ?? 99)) };
}

// What a section's type needs, checked before anything is sent.
function sectionBody(input: Record<string, unknown>, existing?: Json): Json {
  const kind = input.type === undefined || input.type === null ? sectionKind(existing?.snippet?.type) : input.type;
  if (typeof kind !== "string" || !(kind in SECTION_TYPES)) throw new ApiError(400, `type must be one of: ${Object.keys(SECTION_TYPES).join(", ")}.`);
  const title = words(input.title, "a title", 100, false);
  const list = (value: unknown, label: string) => {
    if (value === undefined || value === null) return undefined;
    if (!Array.isArray(value) || value.some((v) => typeof v !== "string") || value.length > 100) throw new ApiError(400, `${label} must be a list of up to 100 ids.`);
    return [...new Set(value as string[])];
  };
  const playlists = list(input.playlist_ids, "playlist_ids")?.map((id) => playlistId(id)) ?? (existing?.contentDetails?.playlists as string[] | undefined);
  const channels = list(input.channel_ids, "channel_ids") ?? (existing?.contentDetails?.channels as string[] | undefined);
  if (channels?.some((id) => !CHANNEL_ID.test(id))) throw new ApiError(400, "channel_ids must be YouTube channel ids (they start with UC).");
  if (kind === "single_playlist" && playlists?.length !== 1) throw new ApiError(400, "A single_playlist section needs exactly one playlist id in playlist_ids.");
  if (kind === "multiple_playlists" && !playlists?.length) throw new ApiError(400, "A multiple_playlists section needs playlist_ids.");
  if (kind === "channels" && !channels?.length) throw new ApiError(400, "A channels section needs channel_ids.");
  const position = input.position === undefined || input.position === null ? undefined : Number(input.position);
  if (position !== undefined && !(Number.isInteger(position) && position >= 1 && position <= 10)) throw new ApiError(400, "position must be 1 to 10: 1 is the top of the page.");
  // YouTube clears a title that is left out, so the one it had goes back.
  const keptTitle = title ?? (typeof existing?.snippet?.title === "string" ? (existing.snippet.title as string) : undefined);
  const withContent = ["single_playlist", "multiple_playlists", "channels"].includes(kind);
  return {
    snippet: { type: SECTION_TYPES[kind], ...(keptTitle ? { title: keptTitle } : {}), ...(position !== undefined ? { position: position - 1 } : {}) },
    ...(withContent ? { contentDetails: kind === "channels" ? { channels } : { playlists } } : {}),
  };
}
const sectionParts = (body: Json) => (body.contentDetails ? "snippet,contentDetails" : "snippet");

export async function createYouTubeChannelSection(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const body = sectionBody(input);
  const channel = await channelFor(deps, caller, input, true);
  await countChange(deps, channel);
  await youtube(deps, channel.token, `/channelSections?part=${sectionParts(body)}`, { method: "POST", body, what: "channel" });
  await audit(deps, caller, channel, "youtube.section_created", "Added a section to the YouTube channel's home page", { type: input.type });
  // YouTube's answer to an insert can be another section, so the page is read again.
  return listYouTubeChannelSections(deps, caller, input);
}

async function ownSection(deps: YouTubeDeps, channel: Channel, id: unknown): Promise<Json> {
  if (typeof id !== "string" || !SECTION_ID.test(id)) throw new ApiError(400, "section_id is missing or not a section's id (from list_youtube_channel_sections).");
  const found = await youtube(deps, channel.token, "/channelSections?part=snippet,contentDetails&mine=true", { what: "channel" });
  const section = (Array.isArray(found.items) ? (found.items as Json[]) : []).find((item) => item.id === id);
  if (!section) throw new ApiError(404, "YouTube couldn't find that section on this channel.");
  return section;
}

export async function updateYouTubeChannelSection(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  if (["type", "title", "position", "playlist_ids", "channel_ids"].every((key) => input[key] === undefined || input[key] === null)) throw new ApiError(400, "Say what to change: type, title, position, playlist_ids or channel_ids.");
  const channel = await channelFor(deps, caller, input, true);
  const existing = await ownSection(deps, channel, input.section_id);
  if (!sectionKind(existing.snippet?.type)) throw new ApiError(409, "YouTube doesn't let apps change this kind of section (Shorts and \"For you\" are two). Move or change it in YouTube Studio.");
  const body = sectionBody(input, existing);
  await countChange(deps, channel);
  await youtube(deps, channel.token, `/channelSections?part=${sectionParts(body)}`, { method: "PUT", body: { id: existing.id, ...body }, what: "section" });
  await audit(deps, caller, channel, "youtube.section_updated", "Changed a section on the YouTube channel's home page", { section_id: existing.id });
  return listYouTubeChannelSections(deps, caller, input);
}

export async function deleteYouTubeChannelSection(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const channel = await channelFor(deps, caller, input, true);
  const existing = await ownSection(deps, channel, input.section_id);
  await countChange(deps, channel);
  await youtube(deps, channel.token, `/channelSections?id=${encodeURIComponent(String(existing.id))}`, { method: "DELETE", what: "section" });
  await audit(deps, caller, channel, "youtube.section_deleted", "Removed a section from the YouTube channel's home page", { section_id: existing.id });
  return { section_id: String(existing.id), deleted: true };
}
