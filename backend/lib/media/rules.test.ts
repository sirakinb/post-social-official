import { describe, expect, it } from "vitest";
import { MAX_MEDIA_BYTES, STANDARD_FILE_BYTES, sizeLabel, importUrlProblem, isPrivateAddress, linkMimeType, mediaTypeFor, mimeTypeFromName, planParts, safeFileName, storageKey, uploadProblem } from "./rules";

describe("isPrivateAddress", () => {
  it.each([
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254",
    "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "192.0.0.1", "198.18.0.1",
    "::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "::ffff:127.0.0.1",
    "::ffff:10.0.0.1", "0:0:0:0:0:ffff:7f00:1", "64:ff9b::a00:1", "2002:7f00:1::", "[::1]",
  ])("blocks %s", (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(["8.8.8.8", "1.1.1.1", "172.32.0.1", "100.128.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])("allows %s", (address) => {
    expect(isPrivateAddress(address)).toBe(false);
  });

  it("treats hostnames as not-an-address (they are checked after DNS)", () => {
    expect(isPrivateAddress("example.com")).toBe(false);
  });
});

describe("importUrlProblem", () => {
  it("accepts ordinary https links", () => {
    expect(importUrlProblem("https://cdn.example.com/video.mp4?sig=1")).toBeNull();
  });

  it.each([
    ["http://example.com/a.mp4", /Only https/],
    ["ftp://example.com/a.mp4", /Only https/],
    ["https://user@example.com/a.mp4", /username or password/],
    ["https://example.com:8443/a.mp4", /standard https port/],
    ["https://localhost/a.mp4", /private or local/],
    ["https://printer.local/a.mp4", /private or local/],
    ["https://metadata.google.internal/x", /private or local/],
    ["https://intranet/a.mp4", /private or local/],
    ["https://2130706433/a.mp4", /private or local/], // 127.0.0.1 written as a number
    ["https://0x7f.1/a.mp4", /private or local/],
    ["https://[::1]/a.mp4", /private or local/],
    ["https://[::ffff:169.254.169.254]/", /private or local/],
    ["nonsense", /not a valid link/],
  ])("rejects %s", (url, reason) => {
    expect(importUrlProblem(url)).toMatch(reason);
  });
});

describe("uploads", () => {
  it("knows which files are supported", () => {
    expect(mediaTypeFor("video/mp4")).toBe("video");
    expect(mediaTypeFor("VIDEO/QuickTime; codecs=x")).toBe("video");
    expect(mediaTypeFor("image/webp")).toBe("image");
    expect(mediaTypeFor("image/gif")).toBeNull();
  });

  it("explains problems in plain language", () => {
    expect(uploadProblem({ fileName: "a.mp4", mimeType: "video/mp4", sizeBytes: 10 })).toBeNull();
    expect(uploadProblem({ fileName: "", mimeType: "video/mp4", sizeBytes: 10 })).toMatch(/Choose a file/);
    expect(uploadProblem({ fileName: "a.gif", mimeType: "image/gif", sizeBytes: 10 })).toMatch(/not supported/);
    expect(uploadProblem({ fileName: "a.mp4", mimeType: "video/mp4", sizeBytes: 0 })).toMatch(/empty/);
    expect(uploadProblem({ fileName: "a.mp4", mimeType: "video/mp4", sizeBytes: MAX_MEDIA_BYTES + 1 })).toBe("Files can be at most 20 GB.");
    expect(uploadProblem({ fileName: "a.mp4", mimeType: "video/mp4", sizeBytes: MAX_MEDIA_BYTES })).toBeNull();
  });

  it("keeps a file sent in one request to 1 GB", () => {
    const big = { fileName: "a.mp4", mimeType: "video/mp4", sizeBytes: STANDARD_FILE_BYTES + 1 };
    expect(uploadProblem(big)).toBeNull();
    expect(uploadProblem({ ...big, singlePart: true })).toBe("Files sent in one request can be at most 1 GB. Send a larger file in parts.");
    expect(uploadProblem({ ...big, sizeBytes: STANDARD_FILE_BYTES, singlePart: true })).toBeNull();
  });

  it("lets only videos go past 1 GB", () => {
    expect(uploadProblem({ fileName: "a.png", mimeType: "image/png", sizeBytes: STANDARD_FILE_BYTES + 1 })).toBe("Images can be at most 1 GB.");
    expect(uploadProblem({ fileName: "a.png", mimeType: "image/png", sizeBytes: STANDARD_FILE_BYTES })).toBeNull();
  });

  it("says sizes the way people do", () => {
    expect(sizeLabel(MAX_MEDIA_BYTES)).toBe("20 GB");
    expect(sizeLabel(STANDARD_FILE_BYTES)).toBe("1 GB");
    expect(sizeLabel(1.5 * STANDARD_FILE_BYTES)).toBe("1.5 GB");
    expect(sizeLabel(300 * 1024 * 1024)).toBe("300 MB");
  });

  it("splits files into parts R2 accepts", () => {
    expect(planParts(1000)).toEqual({ partSize: 8 * 1024 * 1024, partCount: 1 });
    expect(planParts(300 * 1024 * 1024, true)).toEqual({ partSize: 300 * 1024 * 1024, partCount: 1 });
    const gig = planParts(STANDARD_FILE_BYTES);
    expect(gig).toEqual({ partSize: 16 * 1024 * 1024, partCount: 64 });
    // A very large file gets more parts, not larger ones: one that fails is cheap to send again.
    expect(planParts(MAX_MEDIA_BYTES)).toEqual({ partSize: 64 * 1024 * 1024, partCount: 320 });
    expect(planParts(10 * STANDARD_FILE_BYTES + 5)).toEqual({ partSize: 64 * 1024 * 1024, partCount: 161 });
    expect(() => planParts(0)).toThrow();
  });

  it("keeps storage keys inside the workspace folder whatever the file is called", () => {
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("C:\\Users\\me\\Clip Final (2).MOV")).toBe("Clip-Final-2-.MOV");
    expect(safeFileName("...")).toBe("file");
    expect(storageKey("ws", "m1", "../x.mp4")).toBe("workspaces/ws/media/m1/x.mp4");
  });
});

describe("mimeTypeFromName", () => {
  it("guesses the type from the extension, for callers that can't say", () => {
    expect(mimeTypeFromName("IMG_0001.MOV")).toBe("video/quicktime");
    expect(mimeTypeFromName("clip.mp4")).toBe("video/mp4");
    expect(mimeTypeFromName("photo.JPG")).toBe("image/jpeg");
    expect(mimeTypeFromName("photo.heic")).toBe("");
    expect(mimeTypeFromName("noextension")).toBe("");
  });

  it("lets a single-part upload leave the size for later", () => {
    expect(uploadProblem({ fileName: "a.mov", mimeType: "video/quicktime", sizeBytes: null })).toBeNull();
    expect(uploadProblem({ fileName: "a.mov", mimeType: "video/quicktime", sizeBytes: 0 })).toBe("The file is empty.");
  });
});

describe("long file names (ReDoS)", () => {
  it("cleans a huge name of dashes quickly and keeps the usual result", () => {
    const started = performance.now();
    expect(safeFileName(`a${"-".repeat(500_000)}a`)).toBe(`${"-".repeat(119)}a`);
    expect(safeFileName(`photo${"-".repeat(200_000)}`)).toBe("photo");
    expect(performance.now() - started).toBeLessThan(500);
    expect(safeFileName("my--photo--.jpg--")).toBe("my--photo--.jpg");
  });

  it("refuses names longer than 255 characters before anything else", () => {
    expect(uploadProblem({ fileName: `${"a".repeat(256)}.png`, mimeType: "image/png", sizeBytes: 10 })).toMatch(/at most 255 characters/);
    expect(uploadProblem({ fileName: `${"a".repeat(200)}.png`, mimeType: "image/png", sizeBytes: 10 })).toBeNull();
  });
});

describe("linkMimeType", () => {
  const github = "https://raw.githubusercontent.com/someone/videos/main/clip.mp4?token=ABC.DEF";

  it("goes by the name when the website only says it is some file, as GitHub does for videos", () => {
    expect(linkMimeType("application/octet-stream", "clip.mp4", github)).toBe("video/mp4");
    expect(linkMimeType("binary/octet-stream; charset=binary", "IMG_0001.MOV", "https://example.com/1")).toBe("video/quicktime");
    expect(linkMimeType("", "photo.png", "https://example.com/1")).toBe("image/png");
  });

  it("uses the link's own ending when the file was given a name without one", () => {
    expect(linkMimeType("application/octet-stream", "Monday-video", github)).toBe("video/mp4");
  });

  it("believes a website that does say what the file is", () => {
    expect(linkMimeType("video/webm", "clip.mp4", github)).toBe("video/webm");
    expect(linkMimeType("text/html; charset=utf-8", "clip.mp4", github)).toBe("text/html");
  });

  it("stays unknown when nothing says what the file is", () => {
    expect(mediaTypeFor(linkMimeType("application/octet-stream", "report.zip", "https://example.com/report.zip"))).toBeNull();
    expect(mediaTypeFor(linkMimeType("", "imported-file", "https://example.com/"))).toBeNull();
  });
});
