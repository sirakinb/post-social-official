// `postsocial upload --file ./video.mp4`: sends a local file straight to storage in parts
// (up to your plan's file size and storage), then waits until Post Social has checked it.
// Upload links last an hour; a file that takes longer gets fresh ones along the way.
import { open, stat } from "node:fs/promises";
import path from "node:path";
import type { Credentials } from "./auth";
import { callOperation, type Operation } from "./api";

const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".mp4": "video/mp4", ".mov": "video/quicktime" };

export function mimeFor(file: string) {
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type) throw new Error(`Post Social takes JPEG, PNG, WebP, MP4 and MOV files; ${path.basename(file)} is not one of them.`);
  return type;
}

type UploadStart = { media_id: string; part_size: number; parts: Array<{ part_number: number; url: string }>; uploaded?: Array<{ part_number: number; etag: string }>; expires_in_seconds?: number };
// How much of a link's life is used before asking for new ones.
const LINK_LIFE_USED = 0.8;
type Media = { id: string; status: string; failure_reason?: string | null };

export async function uploadFile(
  credentials: Credentials,
  ops: Operation[],
  file: string,
  // resume: the media id of an upload of this same file that stopped part-way; only the parts
  // not stored yet are sent. started: told the media id as soon as it is known.
  options: { name?: string; wait?: boolean; resume?: string; started?: (mediaId: string) => void; progress?: (sent: number, total: number) => void; http?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => number } = {},
) {
  const http = options.http ?? fetch;
  const now = options.now ?? Date.now;
  const op = (id: string) => {
    const found = ops.find((o) => o.operationId === id);
    if (!found) throw new Error(`This Post Social server has no ${id} command.`);
    return found;
  };
  const size = (await stat(file)).size;
  const started = options.resume
    ? ((await callOperation(credentials, op("renew_media_upload"), { media_id: options.resume }, { http })) as UploadStart)
    : ((await callOperation(credentials, op("start_media_upload"), { file_name: options.name ?? path.basename(file), mime_type: mimeFor(file), size_bytes: size }, { http })) as UploadStart);
  options.started?.(started.media_id);

  const handle = await open(file, "r");
  // Parts stored before a resumed upload stopped count as sent.
  const parts: Array<{ part_number: number; etag: string }> = [...(started.uploaded ?? [])];
  let sent = parts.reduce((bytes, p) => bytes + Math.min(started.part_size, size - (p.part_number - 1) * started.part_size), 0);
  if (parts.length) options.progress?.(sent, size);
  const urls = new Map(started.parts.map((p) => [p.part_number, p.url]));
  let linksAt = now();
  const linkLife = (started.expires_in_seconds ?? 3600) * 1000 * LINK_LIFE_USED;
  const renew = ops.find((o) => o.operationId === "renew_media_upload");
  try {
    for (const part of started.parts) {
      const offset = (part.part_number - 1) * started.part_size;
      const length = Math.min(started.part_size, size - offset);
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, offset);
      // A large file outlasts its links: swap them for new ones before they run out.
      if (renew && now() - linksAt > linkLife) {
        const renewed = (await callOperation(credentials, renew, { media_id: started.media_id }, { http })) as UploadStart;
        for (const p of renewed.parts) urls.set(p.part_number, p.url);
        linksAt = now();
      }
      // The link is signed for this part's exact size; fetch sends it from the buffer.
      const response = await http(urls.get(part.part_number) ?? part.url, { method: "PUT", body: buffer });
      if (!response.ok) throw new Error(`Uploading part ${part.part_number} failed (${response.status}). Try again.`);
      parts.push({ part_number: part.part_number, etag: response.headers.get("etag") ?? "" });
      sent += length;
      options.progress?.(sent, size);
    }
  } finally {
    await handle.close();
  }
  parts.sort((a, b) => a.part_number - b.part_number);
  let media = (await callOperation(credentials, op("finish_media_upload"), { media_id: started.media_id, parts }, { http })) as Media;
  if (options.wait === false) return media;
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  for (let i = 0; i < 120 && media.status === "processing"; i++) {
    await sleep(2000);
    media = (await callOperation(credentials, op("get_media"), { media_id: media.id }, { http })) as Media;
  }
  return media;
}
