// Video covers: a JPEG copy of a library image (turned upright, inside 1080×1920, at most
// 2 MB, YouTube's thumbnail limit), or a still frame of the video at a given moment.
// Platforms that fetch by link (Instagram) get a short-lived signed link to the copy.
import type { R2 } from "../../../backend/lib/media/r2";
import { stillFrame } from "../ffmpeg";
import { fitJpeg } from "./tiktok-photos";
import type { PublishMedia } from "./types";

const MAX_BYTES = 2 * 1024 * 1024;
const LINK_SECONDS = 2 * 3600;

export const coverKey = (storageKey: string) => storageKey.replace(/\/[^/]*$/, "/cover.jpg");

export function coverImage(deps: { r2: R2; http?: typeof fetch }, cover: PublishMedia) {
  const http = deps.http ?? fetch;
  return async () => {
    const key = coverKey(cover.storage_key);
    let bytes: Uint8Array<ArrayBuffer>;
    const stored = await deps.r2.head(key);
    if (stored) {
      const r = await http(await deps.r2.presignGet(key, 600));
      bytes = new Uint8Array(await r.arrayBuffer());
    } else {
      const source = await http(cover.url);
      if (!source.ok) throw new Error(`The cover image ${cover.name} could not be read (${source.status}).`);
      bytes = await fitJpeg(new Uint8Array(await source.arrayBuffer()), MAX_BYTES);
      await deps.r2.put(key, bytes, "image/jpeg");
    }
    return { bytes, link: await deps.r2.presignGet(key, LINK_SECONDS) };
  };
}

// A full-size still of the video at `ms`, as JPEG (≤ 2 MB).
export function videoFrame(videoUrl: string, run = ffmpegStill) {
  return async (ms: number) => {
    for (const q of [2, 4, 7]) {
      const jpeg = await run(videoUrl, ms / 1000, q);
      if (jpeg.byteLength <= MAX_BYTES) return jpeg;
    }
    throw new Error("The cover frame is too detailed to fit the 2 MB thumbnail limit.");
  };
}

const ffmpegStill = (url: string, atSeconds: number, quality: number) => stillFrame(url, atSeconds, 1080, quality, 90_000);
