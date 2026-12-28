// The one place the worker starts ffmpeg. Every file it opens came from a person or an AI, so
// each run is held to: reading over https only, real video containers only (never a playlist
// that could point it at other files), the codecs phones, cameras and editing apps really
// save, a time limit, and none of the worker's own settings in its environment.
import { spawn } from "node:child_process";

export const MOV_FORMATS = "mov,mp4,m4a,3gp,3g2,mj2";
export const VIDEO_FORMATS = `${MOV_FORMATS},matroska,webm`;

// ffmpeg's names for the decoders it may use. A video in anything else gets no still frame
// and no MP4 copy; the file itself stays as it was uploaded.
export const DECODERS = [
  // Video: H.264, HEVC, VP8, VP9, AV1; ProRes and DNxHR (iPhone Pro, Final Cut, Resolve, Avid);
  // broadcast, DV and older cameras and phones; QuickTime Animation and PNG (screen graphics).
  "h264", "hevc", "vp8", "libvpx", "vp9", "libvpx-vp9", "av1", "libdav1d", "libaom-av1", "prores", "dnxhd",
  "mpeg2video", "dvvideo", "mpeg4", "h263", "mjpeg", "qtrle", "png",
  // Sound.
  "aac", "aac_fixed", "mp3", "mp3float", "opus", "libopus", "vorbis", "alac", "flac", "ac3", "eac3", "amrnb", "amrwb",
  "pcm_s16le", "pcm_s16be", "pcm_s24le", "pcm_s24be", "pcm_s32le", "pcm_s32be", "pcm_f32le", "pcm_f32be", "pcm_s8", "pcm_u8",
];

// Options that go before `-i`: what ffmpeg may open.
export const inputLimits = (formats = VIDEO_FORMATS, protocols = "https,tls,tcp") => [
  "-protocol_whitelist", protocols,
  "-format_whitelist", formats,
  "-codec_whitelist", DECODERS.join(","),
];

// Runs ffmpeg and resolves with what it wrote to its standard output (empty when it writes to
// a file). Rejects with the start of its own message when it fails or takes too long.
export function runFfmpeg(args: string[], timeoutMs: number): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args], {
      stdio: ["ignore", "pipe", "pipe"],
      // Not the worker's environment: that holds the database password and the token key.
      env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
    });
    const chunks: Buffer[] = [];
    let error = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (c: Buffer) => chunks.push(c));
    child.stderr.on("data", (c: Buffer) => {
      if (error.length < 4000) error += c.toString();
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(new Uint8Array(Buffer.concat(chunks)));
      else reject(new Error(error.trim().slice(0, 300) || `ffmpeg exited with ${code}`));
    });
  });
}

// One frame of the video at `url` as a JPEG, at most `maxWidth` wide.
export async function stillFrame(url: string, atSeconds: number, maxWidth: number, quality: number, timeoutMs: number, limits = inputLimits()) {
  const jpeg = await runFfmpeg(
    [...limits, "-ss", String(atSeconds), "-i", url, "-frames:v", "1", "-vf", `scale='min(${maxWidth},iw)':-2`, "-q:v", String(quality), "-f", "image2", "pipe:1"],
    timeoutMs,
  );
  if (!jpeg.length) throw new Error("ffmpeg returned no picture");
  return jpeg;
}

// The same video and first sound track, copied into an MP4 (nothing re-encoded). iPhones add
// metadata tracks MP4 can't hold, so only those two are kept. HEVC needs the hvc1 tag in MP4
// or Apple devices and some platforms won't play it.
export async function copyToMp4(url: string, outFile: string, videoFormat: string | undefined, timeoutMs: number, limits = inputLimits(MOV_FORMATS)) {
  const tag = /hevc/i.test(videoFormat ?? "") ? ["-tag:v", "hvc1"] : [];
  await runFfmpeg([...limits, "-i", url, "-map", "0:v:0", "-map", "0:a:0?", "-c", "copy", ...tag, "-movflags", "+faststart", "-f", "mp4", "-y", outFile], timeoutMs);
}
