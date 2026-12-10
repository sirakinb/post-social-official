// A YouTube video's subtitle tracks: listing them, adding one from a subtitle file's text
// (SubRip .srt or WebVTT .vtt) and deleting one. Same permission as the rest of channel
// management. These cost Google far more than other calls (50 units to list, 400 to add), so
// they count for more against the channel's changes for the day.
import { ApiError, type Caller } from "../access";
import { YOUTUBE_LANGUAGE } from "../publishing/validate";
import { audit, channelFor, countChange, videoId, words, youtube, type Json, type YouTubeDeps } from "./videos";

// As much subtitle text as one request to our API carries (several hours of speech).
export const CAPTIONS_MAX_CHARS = 200_000;
const CAPTION_ID = /^[A-Za-z0-9_=-]{8,200}$/;
const ADD_WEIGHT = 8; // 400 units against the usual 50

const captionOf = (item: Json) => ({
  id: String(item.id ?? ""),
  language: String(item.snippet?.language ?? ""),
  name: String(item.snippet?.name ?? ""),
  // standard: added by the channel. asr: YouTube's automatic captions, which can't be deleted here.
  kind: typeof item.snippet?.trackKind === "string" ? (item.snippet.trackKind as string).toLowerCase() : "standard",
  draft: item.snippet?.isDraft === true,
  updated_at: typeof item.snippet?.lastUpdated === "string" ? (item.snippet.lastUpdated as string) : null,
});

export async function listYouTubeCaptions(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = videoId(input.video_id);
  const channel = await channelFor(deps, caller, input, false);
  await countChange(deps, channel);
  const found = await youtube(deps, channel.token, `/captions?part=snippet&videoId=${encodeURIComponent(id)}`);
  return { captions: (Array.isArray(found.items) ? (found.items as Json[]) : []).map(captionOf).filter((c) => c.id) };
}

export async function addYouTubeCaptions(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  const id = videoId(input.video_id);
  if (typeof input.language !== "string" || !YOUTUBE_LANGUAGE.test(input.language)) throw new ApiError(400, "language must be a language code like en, es or pt-BR.");
  const name = words(input.name, "the track's name", 150, false) ?? "";
  const content = typeof input.content === "string" ? input.content : "";
  if (!content.trim()) throw new ApiError(400, "Add the subtitle file's text (content): SubRip (.srt) or WebVTT (.vtt).");
  if (content.length > CAPTIONS_MAX_CHARS) throw new ApiError(400, `Subtitle files can be at most ${CAPTIONS_MAX_CHARS.toLocaleString("en-US")} characters here. Add a longer one in YouTube Studio.`);
  // Both formats mark each line's time with an arrow; without one this isn't a subtitle file.
  if (!content.includes("-->")) throw new ApiError(400, "That doesn't look like a subtitle file. Use SubRip (.srt) or WebVTT (.vtt), where each line has a time like 00:00:01,000 --> 00:00:04,000.");
  const channel = await channelFor(deps, caller, input, true);
  await countChange(deps, channel, ADD_WEIGHT);
  const boundary = `postsocial-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify({ snippet: { videoId: id, language: input.language, name, isDraft: false } }),
    `--${boundary}`,
    "Content-Type: application/octet-stream",
    "",
    content,
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const created = await youtube(deps, channel.token, "/captions?part=snippet&uploadType=multipart", { method: "POST", upload: { contentType: `multipart/related; boundary=${boundary}`, bytes: body } });
  const caption = captionOf(created);
  await audit(deps, caller, channel, "youtube.captions_added", `Added ${input.language} subtitles to a YouTube video`, { video_id: id, caption_id: caption.id, language: input.language });
  return { caption };
}

export async function deleteYouTubeCaptions(deps: YouTubeDeps, caller: Caller, input: Record<string, unknown>) {
  if (typeof input.caption_id !== "string" || !CAPTION_ID.test(input.caption_id)) throw new ApiError(400, "caption_id is missing or not a subtitle track's id (from list_youtube_captions).");
  const channel = await channelFor(deps, caller, input, true);
  await countChange(deps, channel);
  await youtube(deps, channel.token, `/captions?id=${encodeURIComponent(input.caption_id)}`, { method: "DELETE", what: "subtitle track" });
  await audit(deps, caller, channel, "youtube.captions_deleted", "Deleted a subtitle track from a YouTube video", { caption_id: input.caption_id });
  return { caption_id: input.caption_id, deleted: true };
}
