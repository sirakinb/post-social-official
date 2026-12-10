// YouTube Shorts and regular videos via the resumable upload protocol, streamed from storage
// in chunks so the worker never holds the whole file. If the worker stops mid-upload, the next
// run asks YouTube how many bytes it has and continues; if the upload already finished,
// YouTube returns the video instead, so it is never uploaded twice. Once the video is up, its
// custom thumbnail is set and it is added to the chosen playlist; neither can fail the post.
import { captionFor, youtubeMediaType, youtubePublishAt, YOUTUBE_CATEGORIES, YOUTUBE_LICENSES, type YouTubeOptions } from "../../../backend/lib/publishing/validate";
import { PublishError, type Adapter, type StepContext, type StepResult } from "./types";

const CHUNK = 32 * 256 * 1024 * 4; // 32 MiB, a multiple of 256 KiB as YouTube requires
// Uploads have their own allowance at Google since June 2026 (100 a day for the whole of Post
// Social, apart from the 10,000 daily units everything else shares), so one channel may take
// ten of them a day.
const UPLOADS_PER_DAY = 10;

function nextMidnightPacific(now: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const elapsed = ((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000;
  return new Date(now + (24 * 3600_000 - elapsed) + 60_000);
}

async function failure(response: Response, what: string, now: number): Promise<never> {
  const text = await response.text();
  if (response.status === 401) throw new PublishError("access_expired", "YouTube refused the account's access. Reconnect YouTube and try again.", false, undefined, true);
  if (text.includes("quotaExceeded") || text.includes("uploadLimitExceeded")) {
    throw new PublishError("youtube_quota", "YouTube's daily upload limit is used up. Post Social will try again after it resets at midnight Pacific time.", true, nextMidnightPacific(now));
  }
  const message = text.match(/"message":\s*"([^"]+)"/)?.[1];
  throw new PublishError(`http_${response.status}`, `${what} failed${message ? `: ${message}` : ` (${response.status})`}.`, response.status >= 500 || response.status === 429);
}

function withShortsTag(title: string) {
  if (/#shorts/i.test(title)) return title;
  const tagged = `${title} #Shorts`;
  return tagged.length <= 100 ? tagged : title;
}

const isShort = (ctx: StepContext) => youtubeMediaType(ctx.bundle.options as YouTubeOptions, ctx.bundle.media) === "short";

type Uploaded = { id: string; snippet?: { channelTitle?: string } };

// The finished video names its channel, which is how the account learns its real name.
const finished = async (ctx: StepContext, response: Response) => published(ctx, (await response.json()) as Uploaded);

function published(ctx: StepContext, video: Uploaded) {
  const channel = video.snippet?.channelTitle?.trim();
  return {
    kind: "published" as const,
    platformId: video.id,
    liveUrl: isShort(ctx) ? `https://www.youtube.com/shorts/${video.id}` : `https://www.youtube.com/watch?v=${video.id}`,
    ...(channel ? { profile: { displayName: channel.slice(0, 200) } } : {}),
  };
}

// Asks YouTube how much of the upload it has. Returns the next byte to send, or the
// finished video.
async function uploadStatus(ctx: StepContext, uploadUrl: string, size: number) {
  const response = await ctx.http(uploadUrl, { method: "PUT", headers: { "Content-Range": `bytes */${size}`, Authorization: `Bearer ${await ctx.token()}` } });
  if (response.status === 200 || response.status === 201) return { done: await finished(ctx, response) };
  if (response.status === 308) {
    const range = response.headers.get("range");
    return { offset: range ? Number(range.split("-")[1]) + 1 : 0 };
  }
  if (response.status === 404 || response.status === 410) return { expired: true };
  return failure(response, "Checking the YouTube upload", ctx.now());
}

// A custom thumbnail (cover image, or a frame of the video). The video is already up, so a
// refusal never fails the post; it becomes a note. YouTube only allows custom thumbnails on
// channels that have unlocked them (usually by phone verification).
async function setThumbnail(ctx: StepContext, result: StepResult): Promise<StepResult> {
  if (result.kind !== "published" || !result.platformId || !ctx.cover) return result;
  const options = ctx.bundle.options;
  if (!options.cover_media_id && options.cover_time_ms === undefined) return result;
  try {
    const jpeg = options.cover_media_id && ctx.cover.image ? (await ctx.cover.image()).bytes : await ctx.cover.frame(options.cover_time_ms ?? 0);
    const r = await ctx.http(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(result.platformId)}&uploadType=media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await ctx.token()}`, "Content-Type": "image/jpeg", "Content-Length": String(jpeg.byteLength) },
      body: jpeg,
    });
    if (!r.ok) {
      const text = await r.text();
      const message = text.match(/"message":\s*"([^"]+)"/)?.[1];
      ctx.notes.push(r.status === 403
        ? "Posted, but YouTube didn't accept the custom thumbnail: this channel can't use custom thumbnails yet (YouTube unlocks them after phone verification)."
        : `Posted, but YouTube didn't accept the custom thumbnail${message ? `: ${message}` : ""}.`);
    }
  } catch (error) {
    ctx.notes.push(`Posted, but the custom thumbnail couldn't be prepared: ${error instanceof Error ? error.message : "unknown error"}.`);
  }
  return result;
}

// Adds the video to the chosen playlist. Like the thumbnail, a refusal becomes a note: the
// video is already up. Remembered once done, so a step that runs again never adds it twice.
async function addToPlaylist(ctx: StepContext, result: StepResult): Promise<StepResult> {
  const playlistId = (ctx.bundle.options as YouTubeOptions).playlist_id;
  if (result.kind !== "published" || !result.platformId || !playlistId || ctx.checkpoint.playlist_added) return result;
  try {
    const r = await ctx.http("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet", {
      method: "POST",
      headers: { Authorization: `Bearer ${await ctx.token()}`, "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ snippet: { playlistId, resourceId: { kind: "youtube#video", videoId: result.platformId } } }),
    });
    if (r.ok) {
      // Losing the note of it is harmless here: the job is over once this step returns.
      await ctx.save({ playlist_added: true }).catch(() => {});
    } else {
      const text = await r.text();
      const message = text.match(/"message":\s*"([^"]+)"/)?.[1];
      ctx.notes.push(
        text.includes("insufficientPermissions") || text.includes("ACCESS_TOKEN_SCOPE_INSUFFICIENT")
          ? "Posted, but it wasn't added to the playlist: this YouTube connection can't manage playlists yet. Reconnect YouTube and allow it, then add the video to the playlist."
          : r.status === 404
            ? "Posted, but it wasn't added to the playlist: YouTube couldn't find that playlist on this channel."
            : `Posted, but YouTube didn't add it to the playlist${message ? `: ${message}` : ""}.`,
      );
    }
  } catch (error) {
    ctx.notes.push(`Posted, but it couldn't be added to the playlist: ${error instanceof Error ? error.message : "unknown error"}.`);
  }
  return result;
}

// Sends the bytes from Cloudflare, where the file is stored, instead of from here: it
// charges nothing for data going out, and this side does. Each call copies for a while and
// says how far YouTube has it. Whatever the relay can't do (it is down, a chunk is refused)
// is left to the loop in upload(), from the position YouTube itself confirms, so a real
// refusal is still reported the usual way.
async function viaRelay(ctx: StepContext, uploadUrl: string, sourceUrl: string, size: number, from: number): Promise<{ done: StepResult } | { offset: number }> {
  let offset = from;
  try {
    while (offset < size) {
      const leg = await ctx.relay!({ sourceUrl, uploadUrl, size, offset, authorization: `Bearer ${await ctx.token()}` });
      if (leg.status === "done" && (leg.response as Uploaded | null)?.id) return { done: published(ctx, leg.response as Uploaded) };
      if (leg.status !== "copied" || leg.offset <= offset) break;
      offset = leg.offset;
      await ctx.save({ uploaded_bytes: offset, relayed_bytes: offset });
      await ctx.renewLease();
    }
  } catch (error) {
    if (error instanceof PublishError) throw error; // lost the job, or access expired
  }
  if (offset >= size) return { offset };
  // The relay stopped part-way: ask YouTube where the upload really stands.
  const status = await uploadStatus(ctx, uploadUrl, size);
  if ("done" in status && status.done) return { done: status.done };
  if ("expired" in status) {
    await ctx.save({ upload_url: null, publish_started_at: null });
    throw new PublishError("youtube_session_expired", "The YouTube upload session expired; starting again.", true);
  }
  return { offset: status.offset ?? 0 };
}

// Says so when the video is up but waiting for its time: "published" would read as public.
function withReleaseNote(ctx: StepContext, result: StepResult): StepResult {
  const at = (ctx.bundle.options as YouTubeOptions).publish_at;
  if (result.kind === "published" && at && Date.parse(at) > ctx.now()) {
    ctx.notes.push(`The video is on YouTube as private. YouTube makes it public on ${new Date(at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC. Until then you can add an end screen and cards in YouTube Studio.`);
  }
  return result;
}

export const publishYouTube: Adapter = async (ctx) => withReleaseNote(ctx, await addToPlaylist(ctx, await setThumbnail(ctx, await upload(ctx))));

const upload: Adapter = async (ctx) => {
  const options = ctx.bundle.options as YouTubeOptions;
  const video = ctx.bundle.media[0];
  const size = video.size_bytes;

  if (!ctx.checkpoint.upload_url) {
    await ctx.reserve("video_upload", UPLOADS_PER_DAY, 24 * 3600);
    const short = isShort(ctx);
    const category = YOUTUBE_CATEGORIES[options.category ?? "people"] ?? YOUTUBE_CATEGORIES.people;
    // YouTube's own scheduling: the video goes up private and YouTube makes it public at the
    // time. A time that has passed would publish it at once, so that is refused instead.
    const release = options.publish_at ? youtubePublishAt(options.publish_at, ctx.now()) : null;
    if (release && "problem" in release) throw new PublishError("invalid", release.problem);
    const parts = ["snippet", "status", ...(options.recording_date ? ["recordingDetails"] : []), ...(options.paid_promotion ? ["paidProductPlacementDetails"] : [])];
    const init = await ctx.http(`https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=${parts.join(",")}${options.notify_subscribers === false ? "&notifySubscribers=false" : ""}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await ctx.token()}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(size),
        "X-Upload-Content-Type": video.mime_type,
      },
      body: JSON.stringify({
        snippet: {
          title: short ? withShortsTag(options.title.trim()) : options.title.trim(),
          description: captionFor(options, ctx.bundle.caption),
          categoryId: category.id,
          ...(options.tags?.length ? { tags: options.tags } : {}),
          ...(options.language ? { defaultLanguage: options.language } : {}),
          ...(options.audio_language ? { defaultAudioLanguage: options.audio_language } : {}),
        },
        status: {
          privacyStatus: release ? "private" : options.privacy_status,
          selfDeclaredMadeForKids: options.made_for_kids === true,
          ...(release ? { publishAt: release.at } : {}),
          ...(options.contains_synthetic_media ? { containsSyntheticMedia: true } : {}),
          ...(options.embeddable === false ? { embeddable: false } : {}),
          ...(options.public_stats_viewable === false ? { publicStatsViewable: false } : {}),
          ...(options.license === "creative_commons" ? { license: YOUTUBE_LICENSES.creative_commons } : {}),
        },
        ...(options.recording_date ? { recordingDetails: { recordingDate: `${options.recording_date}T00:00:00.000Z` } } : {}),
        ...(options.paid_promotion ? { paidProductPlacementDetails: { hasPaidProductPlacement: true } } : {}),
      }),
    });
    if (!init.ok) await failure(init, "Starting the YouTube upload", ctx.now());
    const uploadUrl = init.headers.get("location");
    if (!uploadUrl) throw new PublishError("youtube_no_session", "YouTube did not start the upload.", true);
    // Creating the session publishes nothing; the video exists only once all bytes arrive.
    await ctx.save({ upload_url: uploadUrl, publish_started_at: new Date(ctx.now()).toISOString() });
  }

  const uploadUrl = String(ctx.checkpoint.upload_url);
  const status = await uploadStatus(ctx, uploadUrl, size);
  if ("done" in status && status.done) return status.done;
  if ("expired" in status) {
    // The session expired before finishing, so no video was created. Start a new one.
    await ctx.save({ upload_url: null, publish_started_at: null });
    throw new PublishError("youtube_session_expired", "The YouTube upload session expired; starting again.", true);
  }

  let offset = status.offset ?? 0;
  if (ctx.relay && offset < size) {
    const relayed = await viaRelay(ctx, uploadUrl, video.url, size, offset);
    if ("done" in relayed) return relayed.done;
    offset = relayed.offset;
  }
  while (offset < size) {
    const end = Math.min(offset + CHUNK, size) - 1;
    const source = await ctx.http(video.url, { headers: { Range: `bytes=${offset}-${end}` } });
    if (source.status !== 206 && !(source.status === 200 && offset === 0 && end === size - 1)) {
      throw new PublishError("media_unavailable", "The stored video could not be read.", true);
    }
    const bytes = new Uint8Array(await source.arrayBuffer());
    const put = await ctx.http(uploadUrl, {
      method: "PUT",
      headers: { Authorization: `Bearer ${await ctx.token()}`, "Content-Length": String(bytes.byteLength), "Content-Range": `bytes ${offset}-${offset + bytes.byteLength - 1}/${size}` },
      body: bytes,
    });
    if (put.status === 200 || put.status === 201) return finished(ctx, put);
    if (put.status !== 308) await failure(put, "Uploading to YouTube", ctx.now());
    const range = put.headers.get("range");
    offset = range ? Number(range.split("-")[1]) + 1 : offset;
    await ctx.save({ uploaded_bytes: offset });
    await ctx.renewLease();
  }
  // All bytes sent but no final response: ask once more.
  const last = await uploadStatus(ctx, uploadUrl, size);
  if ("done" in last && last.done) return last.done;
  return { kind: "wait", afterMs: 10_000, message: "Waiting for YouTube to confirm the upload." };
};
