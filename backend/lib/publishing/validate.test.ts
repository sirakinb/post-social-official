import { describe, expect, it } from "vitest";
import { chapterProblem, destinationProblems, normalizeOptions, youtubeMediaType, youtubePublishAt, type Capabilities, type DestinationOptions, type MediaFacts } from "./validate";

const media = (overrides: Partial<MediaFacts> = {}): MediaFacts => ({
  id: "m1", name: "clip.mp4", status: "ready", media_type: "video", mime_type: "video/mp4",
  size_bytes: 1_000_000, width: 1080, height: 1920, duration_seconds: 30, ...overrides,
});
const image = (overrides: Partial<MediaFacts> = {}) => media({ name: "photo.jpg", media_type: "image", mime_type: "image/jpeg", duration_seconds: null, width: 1080, height: 1350, ...overrides });
const check = (options: DestinationOptions, files: MediaFacts[], caption = "Hello", capabilities?: Capabilities) =>
  destinationProblems({ options, caption, media: files, capabilities });

describe("normalizeOptions", () => {
  it("requires a post type and defaults TikTok interactions off", () => {
    expect(normalizeOptions("instagram", {}).problems).toEqual(["Choose an Instagram post type: image, reel or carousel."]);
    expect(normalizeOptions("youtube", { title: "x" }).problems[0]).toMatch(/public, unlisted or private/);
    const tiktok = normalizeOptions("tiktok", { privacy_level: "SELF_ONLY" }).options;
    expect(tiktok).toEqual({
      kind: "tiktok", delivery_mode: "direct", privacy_level: "SELF_ONLY", comments_enabled: false, duet_enabled: false,
      stitch_enabled: false, disclose_your_brand: false, disclose_branded_content: false, ai_generated: false,
    });
  });
});

describe("unknown settings", () => {
  it("refuses a setting the platform doesn't take instead of dropping it", () => {
    expect(normalizeOptions("tiktok", { privacy_level: "SELF_ONLY", unknown: 1 }).problems[0]).toMatch(/^TikTok doesn't take "unknown"\. Settings it takes: delivery_mode/);
    expect(normalizeOptions("instagram", { media_type: "reel", trial: "manual" }).problems[0]).toMatch(/^Instagram doesn't take "trial"/);
    expect(normalizeOptions("x", { text: "hi", privacy_status: "public" }).problems[0]).toMatch(/^X doesn't take "privacy_status"/);
  });
  it("still accepts stored options, covers and left-out values", () => {
    expect(normalizeOptions("instagram", { kind: "instagram", media_type: "reel", trial_reel: "auto", cover_time_ms: 0, caption: undefined }).problems).toEqual([]);
  });
});

describe("the AI label on Instagram, Threads and Facebook", () => {
  it("is on only when the person says so, and left out otherwise", () => {
    expect(normalizeOptions("instagram", { media_type: "image", ai_generated: true }).options).toMatchObject({ kind: "instagram", ai_generated: true });
    expect(normalizeOptions("instagram", { media_type: "carousel", ai_generated: true }).options).toMatchObject({ ai_generated: true });
    expect(normalizeOptions("threads", { media_type: "text", ai_generated: true }).options).toMatchObject({ kind: "threads", ai_generated: true });
    expect(normalizeOptions("facebook", { media_type: "reel", ai_generated: true }).options).toMatchObject({ kind: "facebook", ai_generated: true });
    for (const off of [false, null, undefined]) {
      expect(normalizeOptions("instagram", { media_type: "reel", ai_generated: off })).toMatchObject({ problems: [] });
      expect(normalizeOptions("instagram", { media_type: "reel", ai_generated: off }).options).not.toHaveProperty("ai_generated");
      expect(normalizeOptions("threads", { media_type: "text", ai_generated: off }).options).not.toHaveProperty("ai_generated");
      expect(normalizeOptions("facebook", { media_type: "image", ai_generated: off }).options).not.toHaveProperty("ai_generated");
    }
  });
  it("refuses a value that isn't yes or no rather than guessing", () => {
    for (const platform of ["instagram", "threads"] as const) {
      expect(normalizeOptions(platform, { media_type: "image", ai_generated: "yes" }).problems).toEqual(["ai_generated must be true or false."]);
    }
    expect(normalizeOptions("facebook", { media_type: "reel", ai_generated: 1 }).problems).toEqual(["ai_generated must be true or false."]);
  });
  it("refuses it on Facebook posts that aren't Reels, which Facebook can't label", () => {
    for (const media_type of ["text", "link", "image", "video"]) {
      expect(normalizeOptions("facebook", { media_type, ai_generated: true }).problems).toEqual(["Facebook only takes the AI label on Reels. Leave ai_generated out for other Facebook posts."]);
    }
  });
  it("is still refused where the platform has no such setting", () => {
    expect(normalizeOptions("linkedin", { ai_generated: true }).problems[0]).toMatch(/^LinkedIn doesn't take "ai_generated"/);
    expect(normalizeOptions("x", { ai_generated: true }).problems[0]).toMatch(/^X doesn't take "ai_generated"/);
  });
});

describe("Instagram trial reels", () => {
  it("keeps manual or auto on a Reel and leaves it out otherwise", () => {
    expect(normalizeOptions("instagram", { media_type: "reel", trial_reel: "manual" }).options).toMatchObject({ kind: "instagram", media_type: "reel", trial_reel: "manual" });
    expect(normalizeOptions("instagram", { media_type: "reel", trial_reel: "auto" }).options).toMatchObject({ trial_reel: "auto" });
    expect(normalizeOptions("instagram", { media_type: "reel" }).options).not.toHaveProperty("trial_reel");
  });
  it("refuses a trial on a photo or carousel, and unknown values", () => {
    expect(normalizeOptions("instagram", { media_type: "image", trial_reel: "manual" }).problems).toEqual(["Trial reels apply to Instagram Reels only."]);
    expect(normalizeOptions("instagram", { media_type: "carousel", trial_reel: "auto" }).problems).toEqual(["Trial reels apply to Instagram Reels only."]);
    expect(normalizeOptions("instagram", { media_type: "reel", trial_reel: "yes" }).problems).toEqual(["trial_reel must be manual or auto, or left out for a normal Reel."]);
  });
});

describe("Instagram", () => {
  it("accepts a JPEG image, a Reel and a carousel", () => {
    expect(check({ kind: "instagram", media_type: "image" }, [image()])).toEqual([]);
    expect(check({ kind: "instagram", media_type: "reel" }, [media()])).toEqual([]);
    expect(check({ kind: "instagram", media_type: "carousel" }, [image(), media({ id: "m2" })])).toEqual([]);
  });

  it("takes photos of any shape and format, since they are fitted before sending", () => {
    expect(check({ kind: "instagram", media_type: "image" }, [image({ width: 3024, height: 4032 })])).toEqual([]);
    expect(check({ kind: "instagram", media_type: "image" }, [image({ mime_type: "image/png" })])).toEqual([]);
    expect(check({ kind: "instagram", media_type: "carousel" }, [image({ mime_type: "image/webp", width: 4000, height: 1000 }), media({ id: "m2" })])).toEqual([]);
  });

  it("explains each problem", () => {
    expect(check({ kind: "instagram", media_type: "reel" }, [media({ duration_seconds: 1000 })])).toEqual(["Instagram Reels can be at most 15 minutes; clip.mp4 is 16 min 40 s."]);
    expect(check({ kind: "instagram", media_type: "carousel" }, [image()])).toEqual(["An Instagram carousel needs 2 to 10 files; this post has 1 file."]);
    expect(check({ kind: "instagram", media_type: "image" }, [image()], "x".repeat(2201))[0]).toMatch(/2,200 characters; this one is 2,201/);
  });
});

describe("Facebook", () => {
  it("checks Reels for length, format and 9:16", () => {
    expect(check({ kind: "facebook", media_type: "reel" }, [media()])).toEqual([]);
    expect(check({ kind: "facebook", media_type: "reel" }, [media({ duration_seconds: 120 })])).toEqual(["Facebook Reels can be at most 1 min 30 s; clip.mp4 is 2 minutes."]);
    expect(check({ kind: "facebook", media_type: "reel" }, [media({ width: 1920, height: 1080 })])).toEqual(["Facebook Reels must be vertical 9:16; clip.mp4 is 1920×1080."]);
    expect(check({ kind: "facebook", media_type: "reel" }, [media({ mime_type: "video/quicktime" })])).toEqual(["Facebook Reels must be MP4; clip.mp4 is video/quicktime."]);
  });

  it("requires text, a link, or the right media", () => {
    expect(check({ kind: "facebook", media_type: "text" }, [], "  ")).toEqual(["Write the text for this Facebook post."]);
    expect(check({ kind: "facebook", media_type: "link", link: "nope" }, [])).toEqual(["Add the link to share in this Facebook post (starting with https://)."]);
    expect(check({ kind: "facebook", media_type: "link", link: "https://postsocial.xyz" }, [])).toEqual([]);
    expect(check({ kind: "facebook", media_type: "video" }, [media({ width: 1920, height: 1080, duration_seconds: 600 })])).toEqual([]);
  });
});

describe("Threads", () => {
  it("limits text to 500 characters and carousels to 20 files", () => {
    expect(check({ kind: "threads", media_type: "text" }, [], "x".repeat(501))).toEqual(["Threads posts can be at most 500 characters; this one is 501."]);
    const many = Array.from({ length: 21 }, (_, i) => image({ id: `i${i}` }));
    expect(check({ kind: "threads", media_type: "carousel" }, many)).toEqual(["A Threads carousel needs 2 to 20 files; this post has 21 files."]);
    expect(check({ kind: "threads", media_type: "video" }, [media({ duration_seconds: 301 })])).toEqual(["Threads videos can be at most 5 minutes; clip.mp4 is 5 min 1 s."]);
  });
});

describe("YouTube", () => {
  const wide = media({ width: 1920, height: 1080, duration_seconds: 200 });

  it("a Short needs a title and a vertical video of 3 minutes or less", () => {
    expect(check({ kind: "youtube", title: "Launch", privacy_status: "private" }, [media()])).toEqual([]);
    expect(check({ kind: "youtube", media_type: "short", title: " ", privacy_status: "private" }, [wide])).toEqual([
      "Add a title for the YouTube Short.",
      "YouTube Shorts can be at most 3 minutes; clip.mp4 is 3 min 20 s.",
      "YouTube Shorts must be vertical or square; clip.mp4 is 1920×1080. Post it as a regular video instead (media_type video).",
    ]);
  });

  it("follows the video when no type is chosen: wide or over 3 minutes is a regular video", () => {
    expect(youtubeMediaType({}, [media()])).toBe("short");
    expect(youtubeMediaType({}, [wide])).toBe("video");
    expect(youtubeMediaType({}, [media({ duration_seconds: 181 })])).toBe("video");
    expect(youtubeMediaType({ media_type: "video" }, [media()])).toBe("video");
    expect(check({ kind: "youtube", title: "Launch", privacy_status: "public" }, [wide])).toEqual([]);
    expect(check({ kind: "youtube", title: "", privacy_status: "public" }, [wide])).toEqual(["Add a title for the YouTube video."]);
    expect(check({ kind: "youtube", title: "Long", privacy_status: "public" }, [media({ duration_seconds: 13 * 3600 })])).toEqual(["YouTube videos can be at most 720 minutes; clip.mp4 is 780 minutes."]);
  });

  it("checks tags, angle brackets and the playlist", () => {
    const base = { kind: "youtube", title: "Launch", privacy_status: "public" } as const;
    expect(check({ ...base, tags: ["how to", "posting"], category: "education", made_for_kids: true, notify_subscribers: false }, [media()])).toEqual([]);
    expect(check({ ...base, tags: Array.from({ length: 60 }, (_, i) => `keyword${i}`) }, [media()])).toEqual(["YouTube tags can be at most 500 characters in all; these are 589."]);
    expect(check({ ...base, tags: ["a<b"] }, [media()])).toEqual(["YouTube tags can't contain commas, < or >."]);
    expect(check({ ...base, title: "1 < 2" }, [media()])).toEqual(["YouTube titles and descriptions can't contain < or >."]);
    expect(check({ ...base, description: "see <here>" }, [media()])).toEqual(["YouTube titles and descriptions can't contain < or >."]);
    // A playlist needs the channel to have allowed managing it.
    expect(check({ ...base, playlist_id: "PLabc123" }, [media()], "Hi", { youtube_manage: true })).toEqual([]);
    expect(check({ ...base, playlist_id: "PLabc123" }, [media()], "Hi", { youtube_manage: false })).toEqual([
      "Adding to a playlist needs this YouTube channel to allow managing it. Reconnect YouTube and allow it, or leave the playlist out.",
    ]);
  });

  it("reads the settings, refusing ones it can't use", () => {
    const options = (raw: Record<string, unknown>) => normalizeOptions("youtube", { title: "T", privacy_status: "public", ...raw });
    expect(options({ media_type: "video", tags: "#one, two words ,one", category: "Education", made_for_kids: true, notify_subscribers: false, playlist_id: "PLabc123" }).options).toEqual({
      kind: "youtube", media_type: "video", title: "T", description: undefined, privacy_status: "public", tags: ["one", "two words"], category: "education", made_for_kids: true, notify_subscribers: false, playlist_id: "PLabc123",
    });
    expect(options({}).options).toEqual({ kind: "youtube", title: "T", description: undefined, privacy_status: "public" });
    expect(options({ media_type: "reel" }).problems).toEqual(["Choose a YouTube post type: short or video, or leave it out to follow the video."]);
    expect(options({ category: "cooking" }).problems[0]).toMatch(/^category must be one of: film, autos, music/);
    expect(options({ tags: [1, 2] }).problems).toEqual(["tags must be a list of words or phrases."]);
    expect(options({ made_for_kids: "yes" }).problems).toEqual(["made_for_kids must be true or false."]);
    expect(options({ playlist_id: "not a playlist!" }).problems).toEqual(["playlist_id must be the id of one of the channel's playlists (from list_youtube_playlists)."]);
    expect(options({ privacy_status: "friends" }).problems).toEqual(["Choose who can see the YouTube video: public, unlisted or private."]);
  });
});

describe("TikTok", () => {
  const direct = { kind: "tiktok", delivery_mode: "direct", privacy_level: "SELF_ONLY" } as const;
  it("requires an explicit audience and respects the creator's maximum length", () => {
    expect(check(direct, [media()])).toEqual([]);
    expect(check({ ...direct, privacy_level: undefined }, [media()])).toEqual(["Choose who can see this TikTok: everyone, friends, followers or only you."]);
    expect(check(direct, [media({ duration_seconds: 120 })], "Hi", { video_max_seconds: 60 })).toEqual(["Videos on this TikTok account can be at most 1 minute; clip.mp4 is 2 minutes."]);
  });

  it("does not need an audience for drafts", () => {
    expect(check({ kind: "tiktok", delivery_mode: "inbox" }, [media()])).toEqual([]);
  });

  it("makes images a photo post of 1 to 35 JPEG, PNG or WebP images", () => {
    expect(check(direct, [image(), image({ mime_type: "image/png" }), image({ mime_type: "image/webp" })])).toEqual([]);
    expect(check({ kind: "tiktok", delivery_mode: "inbox", media_type: "photo", title: "Three looks" }, [image()])).toEqual([]);
    expect(check(direct, Array.from({ length: 36 }, () => image()))).toEqual(["TikTok photo posts can have at most 35 images; this one has 36."]);
    expect(check({ ...direct, media_type: "photo" }, [image(), media()])).toEqual(["TikTok photo posts can only contain images; post videos separately."]);
    expect(check({ ...direct, media_type: "photo" }, [])).toEqual(["A TikTok post with photos needs at least 1 image."]);
    expect(check(direct, [image({ mime_type: "image/gif" })])).toEqual(["TikTok photos must be JPEG or PNG or WEBP; photo.jpg is image/gif."]);
    expect(check({ ...direct, title: "x".repeat(91) }, [image()])).toEqual(["TikTok photo titles can be at most 90 characters; this one is 91."]);
    expect(check({ ...direct, duet_enabled: true }, [image()])).toEqual(["Duet and Stitch aren't available for TikTok photo posts; turn them off."]);
    expect(check(direct, [image()], "x".repeat(4001))).toEqual(["TikTok photo captions can be at most 4,000 characters; this one is 4,001."]);
  });

  it("keeps a video post a video post", () => {
    expect(check({ ...direct, media_type: "video" }, [image()])).toEqual(["A TikTok post needs exactly 1 video; this post has 1 file."]);
    expect(check({ ...direct, title: "Hi" }, [media()])).toEqual(["TikTok videos don't have a separate title; put it in the caption."]);
    expect(normalizeOptions("tiktok", { media_type: "gif" }).problems).toEqual(["Choose a TikTok post type: video or photo."]);
  });

  it("blocks private branded content", () => {
    expect(check({ ...direct, disclose_branded_content: true }, [media()])).toEqual([
      "Branded content on TikTok cannot be private; choose a wider audience or turn off branded content.",
    ]);
  });
});

describe("LinkedIn", () => {
  const linkedin = { kind: "linkedin" } as const;
  it("follows the media: text, images or one video", () => {
    expect(check(linkedin, [])).toEqual([]);
    expect(check(linkedin, [], "  ")).toEqual(["Write the text for this LinkedIn post."]);
    expect(check(linkedin, [image(), image({ mime_type: "image/png" }), image({ mime_type: "image/gif" })])).toEqual([]);
    expect(check(linkedin, [media()])).toEqual([]);
    expect(check(linkedin, [media(), image()])).toEqual(["A LinkedIn video post needs exactly 1 video; this post has 2 files."]);
    expect(check({ ...linkedin, media_type: "text" }, [image()])).toEqual(["A LinkedIn text post cannot include media; choose image or video instead."]);
  });

  it("checks limits", () => {
    expect(check(linkedin, [], "x".repeat(3001))).toEqual(["LinkedIn posts can be at most 3,000 characters; this one is 3,001."]);
    expect(check(linkedin, Array.from({ length: 21 }, () => image()))).toEqual(["LinkedIn posts can have at most 20 images; this one has 21."]);
    expect(check(linkedin, [image({ mime_type: "image/webp" })])).toEqual(["LinkedIn images must be JPEG or PNG or GIF; photo.jpg is image/webp."]);
    expect(check(linkedin, [media({ mime_type: "video/quicktime" })])).toEqual(["LinkedIn videos must be MP4; clip.mp4 is video/quicktime."]);
    expect(check(linkedin, [media({ duration_seconds: 2 })])).toEqual(["LinkedIn videos must be at least 3 seconds; clip.mp4 is 2 seconds."]);
    expect(check(linkedin, [media({ size_bytes: 600 * 1024 * 1024 })])).toEqual(["LinkedIn videos can be at most 500 MB; clip.mp4 is 600 MB."]);
  });

  it("uses its own text, defaults to public and refuses unknown values", () => {
    expect(check({ ...linkedin, text: "" }, [])).toEqual(["Write the text for this LinkedIn post."]);
    expect(normalizeOptions("linkedin", {}).options).toEqual({ kind: "linkedin", media_type: undefined, text: undefined, title: undefined, visibility: "PUBLIC" });
    expect(normalizeOptions("linkedin", { visibility: "FRIENDS" }).problems).toEqual(["Choose who can see the LinkedIn post: PUBLIC or CONNECTIONS."]);
    expect(normalizeOptions("linkedin", { media_type: "reel" }).problems).toEqual(["Choose a LinkedIn post type: text, image or video."]);
  });

  it("keeps Company Page posts public", () => {
    expect(check({ ...linkedin, visibility: "CONNECTIONS" }, [], "Hello", { account_kind: "page" })).toEqual(["LinkedIn Company Page posts are always public; choose PUBLIC visibility."]);
    expect(check({ ...linkedin, visibility: "PUBLIC" }, [], "Hello", { account_kind: "page" })).toEqual([]);
    expect(check({ ...linkedin, visibility: "CONNECTIONS" }, [], "Hello", { account_kind: "profile" })).toEqual([]);
  });
});

describe("Bluesky", () => {
  const bluesky = { kind: "bluesky" } as const;
  it("follows the media: text, up to 4 images or one video", () => {
    expect(check(bluesky, [])).toEqual([]);
    expect(check(bluesky, [], " ")).toEqual(["Write the text for this Bluesky post."]);
    expect(check(bluesky, [image(), image({ mime_type: "image/webp" }), image({ mime_type: "image/png" }), image({ mime_type: "image/gif" })])).toEqual([]);
    expect(check(bluesky, Array.from({ length: 5 }, () => image()))).toEqual(["Bluesky posts can have at most 4 images; this one has 5."]);
    expect(check(bluesky, [media()])).toEqual([]);
    expect(check(bluesky, [media({ duration_seconds: 200 })])).toEqual(["Bluesky videos can be at most 3 minutes; clip.mp4 is 3 min 20 s."]);
    expect(check(bluesky, [media({ size_bytes: 150 * 1024 * 1024 })])).toEqual(["Bluesky videos can be at most 100 MB; clip.mp4 is 150 MB."]);
    expect(check({ ...bluesky, cover_time_ms: 0 }, [media()])).toEqual(["Bluesky makes its own video thumbnail."]);
  });

  it("counts characters the way people see them", () => {
    expect(check(bluesky, [], "👩‍👩‍👧".repeat(300))).toEqual([]);
    expect(check(bluesky, [], "x".repeat(301))).toEqual(["Bluesky posts can be at most 300 characters; this one is 301."]);
  });

  it("takes its own text and one description per image", () => {
    expect(normalizeOptions("bluesky", { text: "hi", alt_text: ["a", "b"] }).options).toEqual({ kind: "bluesky", media_type: undefined, text: "hi", alt_text: ["a", "b"] });
    expect(normalizeOptions("bluesky", { alt_text: [1] }).problems[0]).toMatch(/alt_text is a list/);
    expect(normalizeOptions("bluesky", { media_type: "reel" }).problems).toEqual(["Choose a Bluesky post type: text, image or video."]);
  });
});

describe("X", () => {
  const x = { kind: "x" } as const;
  it("follows the media and checks X's limits", () => {
    expect(check(x, [])).toEqual([]);
    expect(check(x, Array.from({ length: 4 }, () => image()))).toEqual([]);
    expect(check(x, Array.from({ length: 5 }, () => image()))).toEqual(["X posts can have at most 4 images; this one has 5."]);
    expect(check(x, [image({ mime_type: "image/gif" }), image()])).toEqual(["An X post with a GIF can have only that one GIF."]);
    expect(check(x, [image({ size_bytes: 6 * 1024 * 1024 })])).toEqual(["X images can be at most 5 MB; photo.jpg is 6.0 MB."]);
    expect(check(x, [media({ duration_seconds: 150 })])).toEqual(["X videos can be at most 2 min 20 s; clip.mp4 is 2 min 30 s."]);
  });

  it("counts links as 23 characters", () => {
    expect(check(x, [], `${"a".repeat(256)} https://example.com/${"p".repeat(100)}`)).toEqual([]);
    expect(check(x, [], "a".repeat(281))).toEqual(["X posts can be at most 280 characters (links count as 23, emoji as 2); this one counts as 281."]);
  });
});

it("refuses media that is not ready", () => {
  expect(check({ kind: "instagram", media_type: "image" }, [image({ status: "processing" })])).toEqual(["photo.jpg is still being checked; only ready media can be posted."]);
});

describe("video covers", () => {
  const coverImg = image({ id: "c1", name: "cover.jpg", height: 1920 });
  const withCover = (options: DestinationOptions, files: MediaFacts[], cover?: MediaFacts) => destinationProblems({ options, caption: "Hi", media: files, cover });
  const reel = { kind: "instagram", media_type: "reel" } as const;
  const tiktokDirect = { kind: "tiktok", delivery_mode: "direct", privacy_level: "SELF_ONLY" } as const;

  it("reads cover_media_id and cover_time_ms, and refuses bad values", () => {
    expect(normalizeOptions("youtube", { privacy_status: "public", cover_time_ms: 4200 }).options).toMatchObject({ kind: "youtube", cover_time_ms: 4200 });
    expect(normalizeOptions("instagram", { media_type: "reel", cover_media_id: "11111111-2222-4333-8444-555555555555" }).options).toMatchObject({ cover_media_id: "11111111-2222-4333-8444-555555555555" });
    expect(normalizeOptions("instagram", { media_type: "reel", cover_media_id: "nope", cover_time_ms: -1 }).problems).toEqual([
      "cover_media_id must be the id of an image in your media library.",
      "cover_time_ms must be a whole number of milliseconds from the start of the video, 0 or more.",
    ]);
  });

  it("lets Instagram Reels and YouTube use an image or a frame", () => {
    expect(withCover({ ...reel, cover_media_id: "c1" }, [media()], coverImg)).toEqual([]);
    expect(withCover({ ...reel, cover_time_ms: 2000 }, [media()])).toEqual([]);
    expect(withCover({ kind: "youtube", title: "T", privacy_status: "public", cover_media_id: "c1" }, [media()], coverImg)).toEqual([]);
    expect(withCover({ kind: "youtube", title: "T", privacy_status: "public", cover_time_ms: 0 }, [media()])).toEqual([]);
  });

  it("explains what each other destination can't do", () => {
    expect(withCover({ ...tiktokDirect, cover_media_id: "c1" }, [media()], coverImg)).toEqual(["TikTok doesn't accept a cover image; pick a frame of the video instead."]);
    expect(withCover({ ...tiktokDirect, cover_time_ms: 1000 }, [media()])).toEqual([]);
    expect(withCover({ kind: "tiktok", delivery_mode: "inbox", cover_time_ms: 1000 }, [media()])).toEqual(["Post Social can't set the cover of a TikTok draft; choose it in TikTok before posting."]);
    expect(withCover({ kind: "facebook", media_type: "reel", cover_time_ms: 1000 }, [media()])).toEqual(["Post Social can't set a Facebook video cover yet; Facebook uses its own thumbnail."]);
    expect(withCover({ kind: "threads", media_type: "video", cover_time_ms: 1000 }, [media()])).toEqual(["Threads doesn't support custom covers."]);
    expect(withCover({ kind: "instagram", media_type: "image", cover_time_ms: 0 }, [image()])).toEqual(["Covers apply to Instagram Reels only."]);
  });

  it("checks the image and the frame time", () => {
    expect(withCover({ ...reel, cover_media_id: "c1", cover_time_ms: 0 }, [media()], coverImg)).toEqual(["Choose a cover image or a cover frame, not both."]);
    expect(withCover({ ...reel, cover_media_id: "c1" }, [media()], media({ id: "c1", name: "other.mp4" }))).toEqual(["The cover must be an image; other.mp4 is a video."]);
    expect(withCover({ ...reel, cover_media_id: "c1" }, [media()], image({ name: "anim.gif", mime_type: "image/gif" }))).toEqual(["The cover image must be JPEG, PNG or WebP; anim.gif is image/gif."]);
    expect(withCover({ ...reel, cover_time_ms: 31_000 }, [media({ duration_seconds: 30 })])).toEqual(["The cover frame is at 31.0s, but the video is 30.0s long."]);
  });
});

describe("files over 1 GB", () => {
  const GB = 1024 * 1024 * 1024;
  const long = media({ name: "episode.mp4", size_bytes: 10 * GB, width: 1920, height: 1080, duration_seconds: 3600 });

  it("go to YouTube as a regular video", () => {
    const youtube = normalizeOptions("youtube", { title: "Episode 12", privacy_status: "private" }).options!;
    expect(check(youtube, [long])).toEqual([]);
  });

  it("are refused by the platforms that stay at 1 GB, by name", () => {
    const reel = normalizeOptions("instagram", { media_type: "reel" }).options!;
    expect(check(reel, [media({ size_bytes: 1.5 * GB })])).toEqual(["Instagram posts take files up to 1 GB here; clip.mp4 is 1.5 GB. Only YouTube takes larger files."]);
    expect(check(reel, [media({ size_bytes: GB })])).toEqual([]);
    for (const [platform, raw, name] of [["facebook", { media_type: "video" }, "Facebook"], ["threads", { media_type: "video" }, "Threads"], ["tiktok", { privacy_level: "SELF_ONLY" }, "TikTok"]] as const) {
      const options = normalizeOptions(platform, raw).options!;
      expect(check(options, [media({ size_bytes: 2 * GB })]).filter((p) => p.includes("up to 1 GB")), platform).toEqual([`${name} posts take files up to 1 GB here; clip.mp4 is 2 GB. Only YouTube takes larger files.`]);
    }
  });

  it("keep the lower limits LinkedIn, Bluesky and X already had, said once", () => {
    const linkedin = normalizeOptions("linkedin", { media_type: "video" }).options;
    if (linkedin) expect(check(linkedin, [media({ size_bytes: 2 * GB })]).filter((p) => /GB|MB/.test(p))).toHaveLength(1);
  });
});

describe("YouTube's own scheduling and extra settings", () => {
  const later = (ms: number) => new Date(Date.now() + ms).toISOString();
  const wide = media({ width: 1920, height: 1080, duration_seconds: 600 });

  it("takes a release time with a time zone that is still to come", () => {
    const now = Date.parse("2027-01-10T12:00:00Z");
    expect(youtubePublishAt("2027-01-15T09:00:00-05:00", now)).toEqual({ at: "2027-01-15T14:00:00.000Z" });
    expect(youtubePublishAt("2027-01-15 09:00", now)).toEqual({ problem: "publish_at must be a time with a time zone, like 2027-01-15T09:00:00-05:00." });
    expect(youtubePublishAt("2027-01-10T12:03:00Z", now)).toMatchObject({ problem: expect.stringContaining("at least 5 minutes from now") });
  });

  it("makes the video private until then, whatever else was said", () => {
    const at = later(86400_000);
    expect(normalizeOptions("youtube", { title: "Episode", publish_at: at }).options).toMatchObject({ privacy_status: "private", publish_at: at });
    expect(normalizeOptions("youtube", { title: "Episode", publish_at: at, privacy_status: "public" }).problems).toEqual(["With publish_at the video is private until YouTube makes it public at that time. Leave privacy_status out, or set it to private."]);
  });

  it("has to come after the post is sent, not only after now", () => {
    const options = normalizeOptions("youtube", { title: "Episode", publish_at: later(2 * 3600_000) }).options!;
    expect(destinationProblems({ options, caption: "Hi", media: [wide] })).toEqual([]);
    // The post itself is scheduled for three hours from now: the release would already have passed.
    expect(destinationProblems({ options, caption: "Hi", media: [wide], sendAt: Date.now() + 3 * 3600_000 })).toEqual([expect.stringContaining("publish_at must be at least 5 minutes from now (or from when the post is sent)")]);
  });

  it("keeps the declarations and settings that differ from YouTube's defaults", () => {
    const { options } = normalizeOptions("youtube", { title: "x", privacy_status: "public", contains_synthetic_media: true, paid_promotion: true, embeddable: false, public_stats_viewable: true, license: "creative_commons", language: "pt-BR", audio_language: "pt-BR", recording_date: "2026-11-30" });
    expect(options).toEqual({ kind: "youtube", title: "x", description: undefined, privacy_status: "public", contains_synthetic_media: true, paid_promotion: true, embeddable: false, license: "creative_commons", language: "pt-BR", audio_language: "pt-BR", recording_date: "2026-11-30" });
    expect(normalizeOptions("youtube", { title: "x", privacy_status: "public", license: "mit" }).problems).toEqual(["license must be youtube or creative_commons."]);
    expect(normalizeOptions("youtube", { title: "x", privacy_status: "public", language: "English" }).problems).toEqual(["language must be a language code like en, es or pt-BR."]);
    expect(normalizeOptions("youtube", { title: "x", privacy_status: "public", paid_promotion: "yes" }).problems).toEqual(["paid_promotion must be true or false."]);
    expect(normalizeOptions("youtube", { title: "x", privacy_status: "public", recording_date: "2026-13-45" }).problems).toEqual(["recording_date must be a date like 2027-01-15."]);
  });
});

describe("chapters in a YouTube description", () => {
  it("are fine with three or more rising timestamps from 0:00, or with none at all", () => {
    expect(chapterProblem("Intro to the show.\n\n0:00 Intro\n1:30 The setup\n12:05 Results\n1:02:00 Wrap up")).toBeNull();
    expect(chapterProblem("No timestamps here, just words and a link.")).toBeNull();
    expect(chapterProblem("Mentioned at 3:00 in the middle of a sentence.")).toBeNull();
  });

  it("says why YouTube won't make chapters from the others", () => {
    expect(chapterProblem("0:30 Intro\n1:30 Setup\n3:00 End")).toBe("These timestamps won't make chapters: the first one has to be 0:00.");
    expect(chapterProblem("0:00 Intro\n1:30 Setup")).toBe("These timestamps won't make chapters: YouTube needs at least three.");
    expect(chapterProblem("0:00 Intro\n2:00 Setup\n1:30 Oops")).toBe("These timestamps won't make chapters: 1:30 isn't after 2:00.");
    expect(chapterProblem("0:00 Intro\n0:05 Quick\n1:30 End")).toBe("These timestamps won't make chapters: 0:00 to 0:05 is under 10 seconds.");
  });
});
