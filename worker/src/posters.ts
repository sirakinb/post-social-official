// A still frame for each ready video, so the web app can show videos as pictures. ffmpeg
// reads about a second in (the very start is often black), scales it down and saves a
// JPEG next to the video in storage.
import type { Sql } from "../../backend/lib/access";
import type { R2 } from "../../backend/lib/media/r2";
import { stillFrame } from "./ffmpeg";

export type ExtractFrame = (url: string, atSeconds: number) => Promise<Uint8Array<ArrayBuffer>>;

export const posterKey = (storageKey: string) => storageKey.replace(/\/[^/]*$/, "/poster.jpg");

export const ffmpegFrame: ExtractFrame = (url, atSeconds) => stillFrame(url, atSeconds, 720, 4, 60_000);

type Video = { id: string; storage_key: string; duration_seconds: string | null };

// Makes posters for up to `max` videos that don't have one yet (each video is tried once a
// day at most, so a broken file never loops). Returns how many were made.
export async function makePosters(sql: Sql, r2: R2, extract: ExtractFrame = ffmpegFrame, max = 5) {
  const due = await sql<Video>(
    `UPDATE public.media_assets SET poster_attempted_at = now()
     WHERE id IN (
       SELECT id FROM public.media_assets
       WHERE media_type = 'video' AND status = 'ready' AND poster_key IS NULL
         AND (poster_attempted_at IS NULL OR poster_attempted_at < now() - interval '1 day')
       ORDER BY created_at DESC LIMIT $1
       FOR UPDATE SKIP LOCKED
     )
     RETURNING id, storage_key, duration_seconds`,
    [max],
  );
  let made = 0;
  for (const video of due) {
    try {
      const url = await r2.presignGet(video.storage_key, 600);
      const at = Number(video.duration_seconds) > 2 ? 1 : 0;
      const jpeg = await extract(url, at);
      const key = posterKey(video.storage_key);
      await r2.put(key, jpeg, "image/jpeg");
      await sql(`UPDATE public.media_assets SET poster_key = $2 WHERE id = $1 AND status = 'ready'`, [video.id, key]);
      made++;
    } catch {
      // Tried again tomorrow; the video itself is fine to post.
    }
  }
  return made;
}
