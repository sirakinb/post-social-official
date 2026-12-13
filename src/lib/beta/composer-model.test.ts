import { describe, expect, it } from "vitest";
import { normalizeOptions } from "../../../backend/lib/publishing/validate";
import { captionLimits, coverNotes, defaultMediaType, defaultTitle, destinationOptions, hasAiLabel, NEW_TIKTOK, tiktokLabel, tiktokProblems, type ComposerAccount, type ComposerMedia } from "./composer-model";

const video: ComposerMedia = { id: "v", name: "clip.mp4", type: "video", width: 1080, height: 1920, duration: 42, url: null };
const image: ComposerMedia = { id: "i", name: "a.jpg", type: "image", width: 1080, height: 1350, duration: null, url: null };
const account = (platform: ComposerAccount["platform"], captionMax: number | null = null): ComposerAccount => ({ id: platform, platform, name: platform, handle: platform, avatarUrl: null, captionMax, videoMaxSeconds: null });

describe("composer defaults", () => {
  it("picks the post type that fits the media", () => {
    expect(defaultMediaType("instagram", [video])).toBe("reel");
    expect(defaultMediaType("instagram", [image, image])).toBe("carousel");
    expect(defaultMediaType("facebook", [])).toBe("text");
    expect(defaultMediaType("threads", [image])).toBe("image");
  });

  it("titles YouTube Shorts from the caption's first line", () => {
    expect(defaultTitle("\nDay 2 of 7: the prompt\nmore")).toBe("Day 2 of 7: the prompt");
    expect(defaultTitle("x".repeat(150))).toHaveLength(100);
  });

  it("sends per-platform caption overrides in each platform's own field", () => {
    expect(destinationOptions(account("instagram"), { caption: "IG only" }, "Shared", [image])).toEqual({ media_type: "image", caption: "IG only" });
    expect(destinationOptions(account("threads"), { caption: "Short" }, "Shared", [])).toEqual({ media_type: "text", text: "Short" });
    expect(destinationOptions(account("youtube"), {}, "Hello\nworld", [video])).toEqual({ media_type: "short", title: "Hello", privacy_status: "public" });
    expect(destinationOptions(account("facebook"), { mediaType: "link" }, "Read https://x.example/a now", [])).toEqual({ media_type: "link", link: "https://x.example/a" });
  });

  it("posts a wide or long YouTube video as a regular video, with its tags, category and playlist", () => {
    const wide: ComposerMedia = { ...video, width: 1920, height: 1080, duration: 600 };
    expect(defaultMediaType("youtube", [video])).toBe("short");
    expect(defaultMediaType("youtube", [wide])).toBe("video");
    expect(defaultMediaType("youtube", [{ ...video, duration: 200 }])).toBe("video");
    const choice = { title: "How to post", tags: "#how to, posting,posting", category: "education", madeForKids: true, notifySubscribers: false, playlistId: "PLabc123" };
    const options = destinationOptions({ ...account("youtube"), youtubeManage: true }, choice, "Shared", [wide]);
    expect(options).toEqual({ media_type: "video", title: "How to post", privacy_status: "public", tags: ["how to", "posting"], category: "education", made_for_kids: true, notify_subscribers: false, playlist_id: "PLabc123" });
    expect(normalizeOptions("youtube", options).problems).toEqual([]);
    // YouTube's own scheduling: private until YouTube makes it public, whatever visibility was picked before.
    const at = new Date(Date.now() + 86400_000).toISOString();
    const planned = destinationOptions(account("youtube"), { title: "Episode", privacy: "public", publishAt: at, syntheticMedia: true, paidPromotion: true }, "Shared", [wide]);
    expect(planned).toEqual({ media_type: "video", title: "Episode", privacy_status: "private", publish_at: at, contains_synthetic_media: true, paid_promotion: true });
    expect(normalizeOptions("youtube", planned).problems).toEqual([]);
    // A channel that hasn't allowed managing it can't use a playlist: the choice isn't sent.
    expect(destinationOptions(account("youtube"), choice, "Shared", [wide])).not.toHaveProperty("playlist_id");
    // The person's own choice wins over what the video suggests.
    expect(destinationOptions(account("youtube"), { mediaType: "short" }, "Shared", [wide])).toMatchObject({ media_type: "short" });
  });

  it("counts characters per platform", () => {
    const limits = captionLimits([account("threads", 500), account("instagram", 2200)], {}, "x".repeat(534));
    expect(limits.map((l) => [l.label, l.over])).toEqual([["Threads", true], ["IG", false]]);
  });
});

describe("composer settings are all ones the server takes", () => {
  it("never sends a setting the server would refuse as unknown", () => {
    const clip = { id: "v", name: "v.mp4", type: "video" as const, width: 1080, height: 1920, duration: 10, url: null };
    const full = { mediaType: undefined, caption: "c", link: "https://x.example", title: "t", privacy: "unlisted" as const, trialReel: "auto" as const, aiGenerated: true, tiktok: { ...NEW_TIKTOK, privacyLevel: "SELF_ONLY", title: "t", comments: true, disclose: true, yourBrand: true, brandedContent: true, aiGenerated: true } };
    for (const platform of ["instagram", "facebook", "threads", "youtube", "tiktok", "linkedin", "bluesky", "x"] as const) {
      for (const media of [[clip], []]) {
        const options = destinationOptions(account(platform), full, "Shared https://x.example", media, { kind: "frame", ms: 1000 });
        const unknown = normalizeOptions(platform, options).problems.filter((p) => p.includes("doesn't take"));
        expect(unknown, `${platform}: ${JSON.stringify(options)}`).toEqual([]);
      }
    }
  });
});

describe("Instagram trial reels", () => {
  const acct = account("instagram");
  const clip = { id: "v", name: "v.mp4", type: "video" as const, width: 1080, height: 1920, duration: 10, url: null };
  it("sends trial_reel only for a Reel", () => {
    expect(destinationOptions(acct, { trialReel: "auto" }, "Hi", [clip])).toEqual({ media_type: "reel", trial_reel: "auto" });
    expect(destinationOptions(acct, { trialReel: "manual", mediaType: "image" }, "Hi", [clip])).toEqual({ media_type: "image" });
    expect(destinationOptions(acct, {}, "Hi", [clip])).toEqual({ media_type: "reel" });
  });
});

describe("AI label on Instagram, Threads and Facebook", () => {
  const clip = { id: "v", name: "v.mp4", type: "video" as const, width: 1080, height: 1920, duration: 10, url: null };
  const photo = { id: "i", name: "i.jpg", type: "image" as const, width: 1080, height: 1350, duration: null, url: null };
  it("is sent only when ticked", () => {
    expect(destinationOptions(account("instagram"), { aiGenerated: true }, "Hi", [photo])).toEqual({ media_type: "image", ai_generated: true });
    expect(destinationOptions(account("instagram"), {}, "Hi", [photo])).toEqual({ media_type: "image" });
    expect(destinationOptions(account("threads"), { aiGenerated: true }, "Hi", [])).toEqual({ media_type: "text", ai_generated: true });
    expect(destinationOptions(account("threads"), { aiGenerated: false }, "Hi", [])).toEqual({ media_type: "text" });
  });
  it("goes to Facebook only for a Reel, the one post Facebook can label", () => {
    expect(destinationOptions(account("facebook"), { aiGenerated: true, mediaType: "reel" }, "Hi", [clip])).toMatchObject({ media_type: "reel", ai_generated: true });
    expect(destinationOptions(account("facebook"), { aiGenerated: true, mediaType: "video" }, "Hi", [clip])).not.toHaveProperty("ai_generated");
    expect(destinationOptions(account("facebook"), { aiGenerated: true, mediaType: "image" }, "Hi", [photo])).not.toHaveProperty("ai_generated");
  });
  it("is offered where Meta takes it", () => {
    expect(hasAiLabel("instagram", "image")).toBe(true);
    expect(hasAiLabel("threads", "text")).toBe(true);
    expect(hasAiLabel("facebook", "reel")).toBe(true);
    expect(hasAiLabel("facebook", "video")).toBe(false);
    expect(hasAiLabel("linkedin", undefined)).toBe(false);
  });
});

describe("TikTok guideline rules", () => {
  const info = { privacy_level_options: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"], can_post: true, max_video_post_duration_sec: 60 };

  const inbox = { ...NEW_TIKTOK, mode: "inbox" as const };

  it("posts directly by default, with no audience picked for the person", () => {
    expect(NEW_TIKTOK).toMatchObject({ mode: "direct", privacyLevel: "" });
    expect(tiktokProblems(NEW_TIKTOK, null, [video])).toEqual(["Loading this TikTok account's settings…"]);
  });

  it("sends inbox posts without any posting choices", () => {
    expect(destinationOptions(account("tiktok"), { tiktok: inbox }, "Hi", [video])).toEqual({ delivery_mode: "inbox", media_type: "video", ai_generated: false });
    expect(tiktokProblems(inbox, null, [video])).toEqual([]);
  });

  it("requires a privacy choice with no default, and blocks incomplete disclosure", () => {
    const direct = { ...NEW_TIKTOK, mode: "direct" as const };
    expect(tiktokProblems(direct, info, [video])).toEqual([]);
    expect(tiktokProblems({ ...direct, privacyLevel: "PUBLIC_TO_EVERYONE", disclose: true }, info, [video])).toEqual(["You turned on content disclosure: choose Your brand, Branded content, or both."]);
    expect(tiktokProblems({ ...direct, privacyLevel: "SELF_ONLY", disclose: true, brandedContent: true }, info, [video])).toEqual(["Branded content can't be private on TikTok. Choose a wider audience."]);
    expect(tiktokProblems({ ...direct, privacyLevel: "PUBLIC_TO_EVERYONE" }, info, [{ ...video, duration: 75 }])[0]).toMatch(/up to 60 seconds/);
  });

  it("turns images into a photo post with an optional title and no Duet or Stitch", () => {
    const photo: ComposerMedia = { ...video, id: "p1", type: "image", duration: null };
    const direct = { ...NEW_TIKTOK, mode: "direct" as const, privacyLevel: "SELF_ONLY", comments: true, duet: true, stitch: true, title: " Three looks " };
    expect(destinationOptions(account("tiktok"), { tiktok: direct }, "Hi", [photo, { ...photo, id: "p2" }])).toMatchObject({
      delivery_mode: "direct", media_type: "photo", title: "Three looks", comments_enabled: true, duet_enabled: false, stitch_enabled: false,
    });
    expect(destinationOptions(account("tiktok"), { tiktok: { ...inbox, title: "Kept for photos only" } }, "Hi", [video])).toEqual({ delivery_mode: "inbox", media_type: "video", ai_generated: false });
    expect(tiktokProblems(direct, info, Array.from({ length: 36 }, (_, i) => ({ ...photo, id: `p${i}` })))).toEqual(["TikTok photo posts can have at most 35 images; this one has 36."]);
    expect(tiktokLabel({ ...direct, disclose: true, yourBrand: true }, true)).toBe("Your photo will be labeled “Promotional content”.");
  });

  it("tells the person how TikTok will label the post", () => {
    const d = { ...NEW_TIKTOK, mode: "direct" as const, disclose: true };
    expect(tiktokLabel({ ...d, yourBrand: true })).toBe("Your video will be labeled “Promotional content”.");
    expect(tiktokLabel({ ...d, yourBrand: true, brandedContent: true })).toBe("Your video will be labeled “Paid partnership”.");
    expect(tiktokLabel(NEW_TIKTOK)).toBeNull();
    expect(tiktokLabel({ ...d, mode: "inbox", yourBrand: true })).toBeNull();
  });
});

describe("covers", () => {
  const image: ComposerMedia = { ...video, id: "img", type: "image", duration: null };
  const ig = { ...account("instagram") };
  const tt = { ...account("tiktok"), id: "tt" };
  const yt = { ...account("youtube"), id: "yt" };
  const fb = { ...account("facebook"), id: "fb" };

  it("adds the cover only where the platform supports it", () => {
    const pick = { kind: "image", mediaId: "img" } as const;
    expect(destinationOptions(ig, { mediaType: "reel" }, "Hi", [video], pick)).toMatchObject({ cover_media_id: "img" });
    expect(destinationOptions(yt, {}, "Hi", [video], pick)).toMatchObject({ cover_media_id: "img" });
    expect(destinationOptions(tt, { tiktok: { ...NEW_TIKTOK, mode: "direct" } }, "Hi", [video], pick)).not.toHaveProperty("cover_media_id");
    expect(destinationOptions(tt, { tiktok: { ...NEW_TIKTOK, mode: "direct" } }, "Hi", [video], { kind: "frame", ms: 3000 })).toMatchObject({ cover_time_ms: 3000 });
    expect(destinationOptions(tt, { tiktok: { ...NEW_TIKTOK, mode: "inbox" } }, "Hi", [video], { kind: "frame", ms: 3000 })).not.toHaveProperty("cover_time_ms");
    expect(destinationOptions(fb, { mediaType: "reel" }, "Hi", [video], { kind: "frame", ms: 3000 })).not.toHaveProperty("cover_time_ms");
    expect(destinationOptions(ig, { mediaType: "image" }, "Hi", [image], pick)).not.toHaveProperty("cover_media_id");
  });

  it("says what each account will get", () => {
    const choices: Record<string, object> = { [ig.id]: { mediaType: "reel" }, tt: { tiktok: { ...NEW_TIKTOK, mode: "direct" } }, fb: { mediaType: "reel" } };
    const notes = coverNotes([ig, tt, yt, fb], (id) => choices[id] ?? {}, "Hi", [video], { kind: "image", mediaId: "img" });
    expect(notes.map((n) => n.text)).toEqual([
      "Your cover image",
      "A frame, not an image: the first frame. TikTok doesn't accept a cover image; pick a frame of the video instead.",
      "Your cover image",
      "Its own default. Post Social can't set a Facebook video cover yet; Facebook uses its own thumbnail.",
    ]);
    expect(coverNotes([yt], () => ({}), "Hi", [video], { kind: "default" })[0].text).toBe("YouTube's automatic thumbnail");
    expect(coverNotes([ig], () => ({ mediaType: "reel" }), "Hi", [video], { kind: "frame", ms: 65_000 })[0].text).toBe("The frame at 1:05");
  });
});
