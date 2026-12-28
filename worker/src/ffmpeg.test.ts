// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MOV_FORMATS, VIDEO_FORMATS, copyToMp4, inputLimits, runFfmpeg, stillFrame } from "./ffmpeg";

const JPEG = [0xff, 0xd8, 0xff];

describe("what ffmpeg may open", () => {
  it("is https, video containers and everyday codecs only", () => {
    const [, protocols, , formats, , codecs] = inputLimits();
    expect(protocols).toBe("https,tls,tcp");
    expect(formats).toBe(VIDEO_FORMATS);
    expect(formats).not.toMatch(/hls|concat|avi/);
    expect(codecs.split(",")).toEqual(expect.arrayContaining(["h264", "hevc", "vp9", "libdav1d", "prores", "aac"]));
    expect(codecs.split(",")).not.toEqual(expect.arrayContaining(["cfhd"]));
    expect(codecs.split(",")).not.toEqual(expect.arrayContaining(["magicyuv"]));
  });
});

// The real program (in the worker image, and on a machine that has it), with the same limits
// as production except that it reads files made here instead of https links.
const encoders = spawnSync("ffmpeg", ["-hide_banner", "-encoders"]).stdout?.toString() ?? "";
// Checks sets this inside the worker's image: there, a missing ffmpeg must fail, not skip.
const has = (encoder: string) => process.env.REQUIRE_FFMPEG === "1" || new RegExp(`\\s${encoder}\\s`).test(encoders);

describe.skipIf(!has("libx264"))("the real ffmpeg", () => {
  let dir = "";
  const file = (name: string) => path.join(dir, name);
  const make = (name: string, video: string[], audio = ["-c:a", "aac"]) => {
    const made = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=30", "-f", "lavfi", "-i", "sine=f=440", "-t", "2", ...video, ...audio, file(name)]);
    expect(made.status, made.stderr.toString()).toBe(0);
    return file(name);
  };
  const local = (formats = VIDEO_FORMATS) => inputLimits(formats, "file");

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "ffmpeg-test-"));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const everyday: Array<[string, string, string[], string[]?]> = [
    ["libx264", "h264.mp4", ["-c:v", "libx264", "-pix_fmt", "yuv420p"]],
    ["libx265", "hevc.mov", ["-c:v", "libx265", "-tag:v", "hvc1", "-x265-params", "log-level=none"]],
    ["libvpx-vp9", "vp9.webm", ["-c:v", "libvpx-vp9"], ["-c:a", "libopus"]],
    ["libsvtav1", "av1.mp4", ["-c:v", "libsvtav1", "-svtav1-params", "progress=0"]],
    ["prores_ks", "prores.mov", ["-c:v", "prores_ks"], ["-c:a", "pcm_s16le"]],
    ["dnxhd", "dnxhr.mov", ["-c:v", "dnxhd", "-profile:v", "dnxhr_sq", "-pix_fmt", "yuv422p"], ["-c:a", "pcm_s16le"]],
    ["mpeg2video", "mpeg2.mov", ["-c:v", "mpeg2video"], ["-c:a", "pcm_s16le"]],
    ["dvvideo", "dv.mov", ["-s", "720x480", "-r", "30000/1001", "-pix_fmt", "yuv411p", "-c:v", "dvvideo"], ["-c:a", "pcm_s16le"]],
    ["qtrle", "animation.mov", ["-c:v", "qtrle"], ["-c:a", "pcm_s16le"]],
    ["mpeg4", "mpeg4.mp4", ["-c:v", "mpeg4"]],
    ["mjpeg", "mjpeg.mov", ["-c:v", "mjpeg", "-pix_fmt", "yuvj420p"], ["-c:a", "pcm_s16le"]],
  ];
  for (const [encoder, name, video, audio] of everyday) {
    it.skipIf(!has(encoder))(`takes a still from ${name}`, async () => {
      const jpeg = await stillFrame(make(name, video, audio), 1, 720, 4, 30_000, local());
      expect([...jpeg.slice(0, 3)]).toEqual(JPEG);
    });
  }

  it("copies a phone's MOV to MP4", async () => {
    const mov = make("phone.mov", ["-c:v", "libx264", "-pix_fmt", "yuv420p"]);
    await copyToMp4(mov, file("phone.mp4"), "AVC", 30_000, local(MOV_FORMATS));
    expect(statSync(file("phone.mp4")).size).toBeGreaterThan(1000);
  });

  it.skipIf(!has("cfhd"))("refuses a codec that isn't on the list", async () => {
    const mov = make("other.mov", ["-c:v", "cfhd"]);
    await expect(stillFrame(mov, 0, 720, 4, 30_000, local())).rejects.toThrow();
    // Proof it is the list that stops it: the same file opens without one.
    const open = await stillFrame(mov, 0, 720, 4, 30_000, []);
    expect([...open.slice(0, 3)]).toEqual(JPEG);
  });

  it("refuses a local file, as production does", async () => {
    const mp4 = make("local.mp4", ["-c:v", "libx264", "-pix_fmt", "yuv420p"]);
    await expect(stillFrame(mp4, 0, 720, 4, 30_000)).rejects.toThrow(/whitelist/i);
  });

  it("stops a run that takes too long", async () => {
    await expect(runFfmpeg(["-re", "-f", "lavfi", "-i", "testsrc", "-t", "30", "-f", "null", "-"], 300)).rejects.toThrow();
  });
});
