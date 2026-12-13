// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { DestinationOptions } from "../../../backend/lib/publishing/validate";
import { publishFacebook } from "./facebook";
import { linkedinCommentary, publishLinkedIn } from "./linkedin";
import { publishInstagram, publishThreads } from "./meta";
import { failureMessage } from "./support";
import { chunkPlan, publishTikTok } from "./tiktok";
import { PublishError, type Bundle, type Checkpoint, type StepContext } from "./types";
import { publishYouTube } from "./youtube";

type Route = (url: URL, init: RequestInit) => Response | Promise<Response> | undefined;
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });

function harness(platform: Bundle["platform"], options: DestinationOptions, routes: Route[], opts: { checkpoint?: Checkpoint; media?: Partial<Bundle["media"][number]>[] } = {}) {
  const calls: string[] = [];
  const checkpoint: Checkpoint = { ...(opts.checkpoint ?? {}) };
  const http = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    calls.push(`${init.method ?? "GET"} ${url.origin}${url.pathname}`);
    for (const route of routes) {
      const response = await route(url, init);
      if (response) return response;
    }
    throw new Error(`no stand-in for ${init.method ?? "GET"} ${url}`);
  }) as typeof fetch;
  const ctx: StepContext = {
    bundle: {
      jobId: "j", workspaceId: "w", postId: "p", destinationId: "d", platform, options, caption: "Hello world",
      account: { id: "a", externalId: "acct-1", handle: "aki", displayName: "Aki", scopes: ["video.upload"], capabilities: {} },
      media: (opts.media ?? [{}]).map((m, i) => ({
        id: `m${i}`, name: `f${i}`, status: "ready", media_type: "image", mime_type: "image/jpeg", size_bytes: 1000, width: 1080, height: 1920,
        duration_seconds: null, storage_key: `k${i}`, url: `https://r2.example/f${i}?sig=1`, ...m,
      })),
    },
    checkpoint,
    save: async (patch) => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete checkpoint[k];
        else checkpoint[k] = v;
      }
    },
    token: async () => "tok",
    http,
    reserve: async () => undefined,
    renewLease: async () => undefined,
    now: () => Date.parse("2026-10-05T12:00:00Z"),
    sleep: async () => undefined,
    notes: [],
  };
  return { ctx, calls, checkpoint };
}

const method = (init: RequestInit) => init.method ?? "GET";

// Cover helpers that record what was asked for (the real ones read storage and run ffmpeg).
function withCoverHelpers(h: ReturnType<typeof harness>, opts: { imageFails?: boolean } = {}) {
  const asked: string[] = [];
  h.ctx.cover = {
    image: async () => {
      asked.push("image");
      if (opts.imageFails) throw new Error("bad file");
      return { bytes: new Uint8Array([1, 2, 3]), link: "https://store.example/cover.jpg?sig=1" };
    },
    frame: async (ms) => { asked.push(`frame ${ms}`); return new Uint8Array([4, 5]); },
  };
  return asked;
}


describe("Instagram", () => {
  it("creates a container, waits for it, publishes once and returns the permalink", async () => {
    let status = "IN_PROGRESS";
    const h = harness("instagram", { kind: "instagram", media_type: "reel" }, [
      (u, i) => (method(i) === "POST" && u.pathname.endsWith("/acct-1/media") ? json({ id: "c1" }) : undefined),
      (u) => (u.pathname.endsWith("/c1") ? json({ status_code: status }) : undefined),
      (u, i) => (method(i) === "POST" && u.pathname.endsWith("/media_publish") ? json({ id: "ig-post" }) : undefined),
      (u) => (u.pathname.endsWith("/ig-post") ? json({ permalink: "https://instagram.com/p/x" }) : undefined),
    ], { media: [{ media_type: "video", mime_type: "video/mp4", duration_seconds: 10 }] });

    expect(await publishInstagram(h.ctx)).toMatchObject({ kind: "wait" });
    status = "FINISHED";
    expect(await publishInstagram(h.ctx)).toEqual({ kind: "published", platformId: "ig-post", liveUrl: "https://instagram.com/p/x" });
    expect(h.calls.filter((c) => c.includes("media_publish"))).toHaveLength(1);
    expect(h.calls.filter((c) => c === "POST https://graph.instagram.com/v25.0/acct-1/media")).toHaveLength(1);
  });

  describe("Trial reels", () => {
    const reelMedia = { media: [{ media_type: "video" as const, mime_type: "video/mp4", duration_seconds: 10 }] };
    const creating = (sent: Record<string, string>[]) => (u: URL, i: RequestInit) =>
      method(i) === "POST" && u.pathname.endsWith("/acct-1/media") ? (sent.push(Object.fromEntries(new URLSearchParams(String(i.body)))), json({ id: "c1" })) : undefined;
    const pending = (u: URL) => (u.pathname.endsWith("/c1") ? json({ status_code: "IN_PROGRESS" }) : undefined);

    it("sends trial_params and leaves out share_to_feed", async () => {
      for (const [trial, strategy] of [["manual", "MANUAL"], ["auto", "SS_PERFORMANCE"]] as const) {
        const sent: Record<string, string>[] = [];
        const h = harness("instagram", { kind: "instagram", media_type: "reel", trial_reel: trial }, [creating(sent), pending], reelMedia);
        await publishInstagram(h.ctx);
        expect(sent[0]).toMatchObject({ media_type: "REELS" });
        expect(JSON.parse(sent[0].trial_params)).toEqual({ graduation_strategy: strategy });
        expect(sent[0]).not.toHaveProperty("share_to_feed");
      }
    });

    it("says plainly when the account can't post trial reels", async () => {
      const refuse = (u: URL, i: RequestInit) =>
        method(i) === "POST" && u.pathname.endsWith("/acct-1/media")
          ? new Response(JSON.stringify({ error: { code: 10, message: "The instagram account does not meet the trial reel follower requirement to create trial reels." } }), { status: 400 })
          : undefined;
      const h = harness("instagram", { kind: "instagram", media_type: "reel", trial_reel: "manual" }, [refuse], reelMedia);
      const error = await publishInstagram(h.ctx).catch((e: unknown) => e);
      expect(error).toMatchObject({ code: "trial_reel_not_eligible", retryable: false });
      expect(failureMessage(error as PublishError)).toBe("This Instagram account can't post trial reels yet: Instagram only allows them for accounts with enough followers. Turn off Trial reel and post it as a normal Reel instead.");
    });

    it("recognizes the trial reel refusal by its code when Instagram words it in another language", async () => {
      const refuse = (u: URL, i: RequestInit) =>
        method(i) === "POST" && u.pathname.endsWith("/acct-1/media")
          ? new Response(JSON.stringify({ error: { code: 10, message: "Аккаунт Instagram не соответствует требованию к числу подписчиков для создания пробных видео Reels." } }), { status: 400 })
          : undefined;
      const h = harness("instagram", { kind: "instagram", media_type: "reel", trial_reel: "auto" }, [refuse], reelMedia);
      const error = await publishInstagram(h.ctx).catch((e: unknown) => e);
      expect(error).toMatchObject({ code: "trial_reel_not_eligible", retryable: false });
      expect(failureMessage(error as PublishError)).not.toMatch(/Контакт|Аккаунт|Contact support/);
    });

    it("sends a normal Reel without trial_params", async () => {
      const sent: Record<string, string>[] = [];
      const h = harness("instagram", { kind: "instagram", media_type: "reel" }, [creating(sent), pending], reelMedia);
      await publishInstagram(h.ctx);
      expect(sent[0]).toMatchObject({ media_type: "REELS", share_to_feed: "true" });
      expect(sent[0]).not.toHaveProperty("trial_params");
    });
  });

  describe("Reel covers", () => {
    const reelMedia = { media: [{ media_type: "video" as const, mime_type: "video/mp4", duration_seconds: 10 }] };
    const creating = (sent: Record<string, string>[]) => (u: URL, i: RequestInit) =>
      method(i) === "POST" && u.pathname.endsWith("/acct-1/media") ? (sent.push(Object.fromEntries(new URLSearchParams(String(i.body)))), json({ id: "c1" })) : undefined;

    it("sends the cover image's link", async () => {
      const sent: Record<string, string>[] = [];
      const h = harness("instagram", { kind: "instagram", media_type: "reel", cover_media_id: "img-1" }, [creating(sent), (u) => (u.pathname.endsWith("/c1") ? json({ status_code: "IN_PROGRESS" }) : undefined)], reelMedia);
      withCoverHelpers(h);
      await publishInstagram(h.ctx);
      expect(sent[0]).toMatchObject({ media_type: "REELS", cover_url: "https://store.example/cover.jpg?sig=1" });
      expect(sent[0]).not.toHaveProperty("thumb_offset");
    });

    it("sends a frame as thumb_offset", async () => {
      const sent: Record<string, string>[] = [];
      const h = harness("instagram", { kind: "instagram", media_type: "reel", cover_time_ms: 4200 }, [creating(sent), (u) => (u.pathname.endsWith("/c1") ? json({ status_code: "IN_PROGRESS" }) : undefined)], reelMedia);
      withCoverHelpers(h);
      await publishInstagram(h.ctx);
      expect(sent[0]).toMatchObject({ thumb_offset: "4200" });
    });

    it("still posts with the first frame when the cover image can't be prepared", async () => {
      const sent: Record<string, string>[] = [];
      const h = harness("instagram", { kind: "instagram", media_type: "reel", cover_media_id: "img-1" }, [creating(sent), (u) => (u.pathname.endsWith("/c1") ? json({ status_code: "IN_PROGRESS" }) : undefined)], reelMedia);
      withCoverHelpers(h, { imageFails: true });
      await publishInstagram(h.ctx);
      expect(sent[0]).not.toHaveProperty("cover_url");
      expect(h.ctx.notes).toEqual(["The cover image couldn't be prepared (bad file), so Instagram used the first frame."]);
    });
  });

  describe("AI label", () => {
    const sentTo = (sent: Record<string, string>[], id: () => string) => (u: URL, i: RequestInit) =>
      method(i) === "POST" && u.pathname.endsWith("/acct-1/media") ? (sent.push(Object.fromEntries(new URLSearchParams(String(i.body)))), json({ id: id() })) : undefined;
    const waiting = (u: URL) => (/\/c\d+$/.test(u.pathname) ? json({ status_code: "IN_PROGRESS" }) : undefined);

    it("tells Instagram the post was made with AI, on a photo and on a Reel", async () => {
      for (const [media_type, media] of [["image", [{}]], ["reel", [{ media_type: "video" as const, mime_type: "video/mp4", duration_seconds: 10 }]]] as const) {
        const sent: Record<string, string>[] = [];
        const h = harness("instagram", { kind: "instagram", media_type, ai_generated: true }, [sentTo(sent, () => "c1"), waiting], { media: [...media] });
        await publishInstagram(h.ctx);
        expect(sent[0], media_type).toMatchObject({ is_ai_generated: "true" });
      }
    });

    it("says nothing about AI unless the person ticked it", async () => {
      const sent: Record<string, string>[] = [];
      const h = harness("instagram", { kind: "instagram", media_type: "image" }, [sentTo(sent, () => "c1"), waiting]);
      await publishInstagram(h.ctx);
      expect(sent[0]).not.toHaveProperty("is_ai_generated");
    });

    it("labels a carousel on the carousel itself, never on its items (Instagram refuses that)", async () => {
      const sent: Record<string, string>[] = [];
      let n = 0;
      const h = harness("instagram", { kind: "instagram", media_type: "carousel", ai_generated: true }, [
        sentTo(sent, () => `c${++n}`),
        (u) => (/\/c\d+$/.test(u.pathname) ? json({ status_code: u.pathname.endsWith("/c3") ? "IN_PROGRESS" : "FINISHED" }) : undefined),
      ], { media: [{}, {}] });
      await publishInstagram(h.ctx);
      expect(sent).toHaveLength(3);
      expect(sent[0]).not.toHaveProperty("is_ai_generated");
      expect(sent[1]).not.toHaveProperty("is_ai_generated");
      expect(sent[2]).toMatchObject({ media_type: "CAROUSEL", is_ai_generated: "true" });
    });
  });

  it("after a crash right after publishing, finds the post instead of publishing again", async () => {
    const h = harness("instagram", { kind: "instagram", media_type: "image" }, [
      (u) => (u.pathname.endsWith("/c1") ? json({ status_code: "PUBLISHED" }) : undefined),
      (u, i) => (method(i) === "GET" && u.pathname.endsWith("/acct-1/media") ? json({ data: [{ id: "ig-9", permalink: "https://instagram.com/p/9", timestamp: "2026-10-05T12:00:05+0000" }] }) : undefined),
    ], { checkpoint: { container_id: "c1", publish_started_at: "2026-10-05T12:00:00Z" } });
    expect(await publishInstagram(h.ctx)).toMatchObject({ kind: "published", platformId: "ig-9", liveUrl: "https://instagram.com/p/9" });
    expect(h.calls.some((c) => c.includes("media_publish"))).toBe(false);
  });

  it("builds carousels child by child and resumes from the saved children", async () => {
    let n = 0;
    const h = harness("instagram", { kind: "instagram", media_type: "carousel" }, [
      (u, i) => {
        if (method(i) !== "POST" || !u.pathname.endsWith("/acct-1/media")) return undefined;
        const body = new URLSearchParams(String(i.body));
        return json({ id: body.get("media_type") === "CAROUSEL" ? "parent" : `child-${++n}` });
      },
      (u) => (/child-|parent/.test(u.pathname) ? json({ status_code: "FINISHED" }) : undefined),
      (u, i) => (method(i) === "POST" && u.pathname.endsWith("/media_publish") ? json({ id: "ig-c" }) : undefined),
      (u) => (u.pathname.endsWith("/ig-c") ? json({ permalink: "https://instagram.com/p/c" }) : undefined),
    ], { media: [{}, {}, {}], checkpoint: { children: ["child-0"] } });
    expect(await publishInstagram(h.ctx)).toMatchObject({ kind: "published", platformId: "ig-c" });
    expect(h.checkpoint.children).toEqual(["child-0", "child-1", "child-2"]);
  });

  it("explains a container that failed to process", async () => {
    const h = harness("instagram", { kind: "instagram", media_type: "image" }, [
      (u) => (u.pathname.endsWith("/c1") ? json({ status_code: "ERROR", status: "Image aspect ratio unsupported" }) : undefined),
    ], { checkpoint: { container_id: "c1" } });
    await expect(publishInstagram(h.ctx)).rejects.toThrow("Instagram could not process the media: Image aspect ratio unsupported.");
  });

  describe("media not ready for publishing (9007)", () => {
    // What Instagram sent on Dec 9, 2026 for a Reel whose container already said FINISHED.
    const notReady = (message = "The media is not ready for publishing, please wait for a moment.") =>
      json({ error: { message, type: "OAuthException", code: 9007, error_subcode: 2207027, is_transient: false, error_user_title: "Media ID is not available", error_user_msg: message } }, 400);

    function reel(replies: Array<() => Response>, status: () => string = () => "FINISHED") {
      const published: string[] = [];
      const h = harness("instagram", { kind: "instagram", media_type: "reel" }, [
        (u) => (u.pathname.endsWith("/c1") ? json({ status_code: status() }) : undefined),
        (u, i) => {
          if (method(i) !== "POST" || !u.pathname.endsWith("/media_publish")) return undefined;
          published.push(String(new URLSearchParams(String(i.body)).get("creation_id")));
          return (replies.shift() ?? (() => json({ id: "ig-r" })))();
        },
        (u) => (u.pathname.endsWith("/ig-r") ? json({ permalink: "https://instagram.com/reel/r" }) : undefined),
      ], { checkpoint: { container_id: "c1" }, media: [{ media_type: "video", mime_type: "video/mp4", duration_seconds: 20 }] });
      return { h, published };
    }

    it("waits, longer each time, and publishes the same container once it is ready", async () => {
      const { h, published } = reel([notReady, notReady]);
      expect(await publishInstagram(h.ctx)).toEqual({ kind: "wait", afterMs: 15_000, message: "Instagram is getting the media ready to publish." });
      expect(await publishInstagram(h.ctx)).toMatchObject({ kind: "wait", afterMs: 30_000 });
      expect(await publishInstagram(h.ctx)).toEqual({ kind: "published", platformId: "ig-r", liveUrl: "https://instagram.com/reel/r" });
      // The same container every time; no new upload.
      expect(published).toEqual(["c1", "c1", "c1"]);
      expect(h.calls.filter((c) => c.endsWith("/acct-1/media") && c.startsWith("POST"))).toHaveLength(0);
      expect(h.checkpoint).toMatchObject({ container_id: "c1", published_id: "ig-r", not_ready_tries: 2 });
    });

    it("finds the post instead of publishing again when the container published after all", async () => {
      let status = "FINISHED";
      const { h, published } = reel([() => { status = "PUBLISHED"; return notReady(); }], () => status);
      h.ctx.http = ((orig) => (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/acct-1/media") && (init?.method ?? "GET") === "GET") return json({ data: [{ id: "ig-late", permalink: "https://instagram.com/reel/late", timestamp: "2026-10-05T12:00:20+0000" }] });
        return orig(input, init);
      }) as typeof fetch)(h.ctx.http);
      expect(await publishInstagram(h.ctx)).toMatchObject({ kind: "wait" });
      expect(await publishInstagram(h.ctx)).toMatchObject({ kind: "published", platformId: "ig-late" });
      expect(published).toEqual(["c1"]);
    });

    it("recognises the code whatever language the wording comes in", async () => {
      const { h } = reel([() => notReady("Медиафайл ещё не готов к публикации.")]);
      expect(await publishInstagram(h.ctx)).toMatchObject({ kind: "wait", afterMs: 15_000 });
    });

    it("fails, without retrying the job, after the last wait", async () => {
      const { h, published } = reel(Array.from({ length: 6 }, () => notReady));
      const waits: number[] = [];
      for (let i = 0; i < 5; i++) {
        const step = await publishInstagram(h.ctx);
        expect(step.kind).toBe("wait");
        if (step.kind === "wait") waits.push(step.afterMs);
      }
      expect(waits).toEqual([15_000, 30_000, 60_000, 120_000, 240_000]);
      const error = await publishInstagram(h.ctx).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PublishError);
      expect(error).toMatchObject({ code: "meta_9007", retryable: false });
      expect((error as PublishError).message).toBe("Instagram still said the media wasn't ready to publish after waiting about 8 minutes, so nothing was posted.");
      expect(published).toHaveLength(6);
    });

    it("leaves other publish errors as they were", async () => {
      const { h } = reel([() => json({ error: { message: "Invalid parameter", code: 100 } }, 400)]);
      await expect(publishInstagram(h.ctx)).rejects.toMatchObject({ code: "meta_100" });
      expect(h.checkpoint).not.toHaveProperty("not_ready_tries");
    });
  });
});

describe("Threads", () => {
  it("publishes a text post", async () => {
    const h = harness("threads", { kind: "threads", media_type: "text" }, [
      (u, i) => (method(i) === "POST" && u.pathname.endsWith("/acct-1/threads") ? json({ id: "t1" }) : undefined),
      (u) => (u.pathname.endsWith("/t1") ? json({ status: "FINISHED" }) : undefined),
      (u, i) => (method(i) === "POST" && u.pathname.endsWith("/threads_publish") ? json({ id: "th-1" }) : undefined),
      (u) => (u.pathname.endsWith("/th-1") ? json({ permalink: "https://threads.net/@aki/post/1" }) : undefined),
    ], { media: [] });
    expect(await publishThreads(h.ctx)).toEqual({ kind: "published", platformId: "th-1", liveUrl: "https://threads.net/@aki/post/1" });
  });

  it("tells Threads the post was made with AI, under Threads' own name for it, and only when ticked", async () => {
    for (const ai of [true, false]) {
      const sent: Record<string, string>[] = [];
      const h = harness("threads", { kind: "threads", media_type: "text", ...(ai ? { ai_generated: true } : {}) }, [
        (u, i) => (method(i) === "POST" && u.pathname.endsWith("/acct-1/threads") ? (sent.push(Object.fromEntries(new URLSearchParams(String(i.body)))), json({ id: "t1" })) : undefined),
        (u) => (u.pathname.endsWith("/t1") ? json({ status: "IN_PROGRESS" }) : undefined),
      ], { media: [] });
      await publishThreads(h.ctx);
      expect(sent[0]).not.toHaveProperty("is_ai_generated");
      if (ai) expect(sent[0]).toMatchObject({ media_type: "TEXT", is_made_with_ai: "true" });
      else expect(sent[0]).not.toHaveProperty("is_made_with_ai");
    }
  });

  it("labels a Threads carousel on the carousel itself, never on its items", async () => {
    const sent: Record<string, string>[] = [];
    let n = 0;
    const h = harness("threads", { kind: "threads", media_type: "carousel", ai_generated: true }, [
      (u, i) => (method(i) === "POST" && u.pathname.endsWith("/acct-1/threads") ? (sent.push(Object.fromEntries(new URLSearchParams(String(i.body)))), json({ id: `t${++n}` })) : undefined),
      (u) => (/\/t\d+$/.test(u.pathname) ? json({ status: u.pathname.endsWith("/t3") ? "IN_PROGRESS" : "FINISHED" }) : undefined),
    ], { media: [{}, {}] });
    await publishThreads(h.ctx);
    expect(sent.map((s) => s.is_made_with_ai)).toEqual([undefined, undefined, "true"]);
  });
});

describe("Facebook", () => {
  it("posts text once and returns the post link", async () => {
    const h = harness("facebook", { kind: "facebook", media_type: "text" }, [
      (u, i) => (method(i) === "POST" && u.pathname.endsWith("/acct-1/feed") ? json({ id: "page_1" }) : undefined),
    ], { media: [] });
    expect(await publishFacebook(h.ctx)).toEqual({ kind: "published", platformId: "page_1", liveUrl: "https://www.facebook.com/page_1" });
  });

  it("after a crash during posting, finds the post on the Page instead of posting again", async () => {
    const h = harness("facebook", { kind: "facebook", media_type: "text" }, [
      (u, i) => (method(i) === "GET" && u.pathname.endsWith("/acct-1/feed") ? json({ data: [{ id: "page_7", message: "Hello world" }] }) : undefined),
    ], { media: [], checkpoint: { publish_started_at: "2026-10-05T12:00:00Z" } });
    expect(await publishFacebook(h.ctx)).toMatchObject({ kind: "published", platformId: "page_7" });
    expect(h.calls.some((c) => c.startsWith("POST"))).toBe(false);
  });

  it("keeps looking for an interrupted post for two minutes before posting again", async () => {
    let feed: Array<{ id: string; message: string }> = [];
    const h = harness("facebook", { kind: "facebook", media_type: "text" }, [
      (u, i) => (method(i) === "GET" && u.pathname.endsWith("/acct-1/feed") ? json({ data: feed }) : undefined),
    ], { media: [], checkpoint: { publish_started_at: "2026-10-05T11:59:30Z" } });
    expect(await publishFacebook(h.ctx)).toMatchObject({ kind: "wait" });
    feed = [{ id: "page_8", message: "Hello world" }];
    expect(await publishFacebook(h.ctx)).toMatchObject({ kind: "published", platformId: "page_8" });
    expect(h.calls.some((c) => c.startsWith("POST"))).toBe(false);
  });

  it("publishes a Reel: start, upload by URL, finish, then waits until ready", async () => {
    let ready = false;
    const h = harness("facebook", { kind: "facebook", media_type: "reel" }, [
      (u, i) => {
        if (method(i) !== "POST" || !u.pathname.endsWith("/acct-1/video_reels")) return undefined;
        return new URLSearchParams(String(i.body)).get("upload_phase") === "start" ? json({ video_id: "v1" }) : json({ success: true });
      },
      (u, i) => (u.host === "rupload.facebook.com" && (i.headers as Record<string, string>).file_url ? json({ success: true }) : undefined),
      (u) => (u.pathname.endsWith("/v1") ? json({ status: { video_status: ready ? "ready" : "processing", publishing_phase: { status: ready ? "complete" : "in_progress" } } }) : undefined),
    ], { media: [{ media_type: "video", mime_type: "video/mp4" }] });
    expect(await publishFacebook(h.ctx)).toMatchObject({ kind: "wait" });
    ready = true;
    expect(await publishFacebook(h.ctx)).toEqual({ kind: "published", platformId: "v1", liveUrl: "https://www.facebook.com/reel/v1" });
    expect(h.calls.filter((c) => c.includes("video_reels"))).toHaveLength(2); // start + finish, each once
  });

  it("tells Facebook a Reel was made with AI when it is published, and only when ticked", async () => {
    for (const ai of [true, false]) {
      const sent: Record<string, string>[] = [];
      const h = harness("facebook", { kind: "facebook", media_type: "reel", ...(ai ? { ai_generated: true } : {}) }, [
        (u, i) => {
          if (method(i) !== "POST" || !u.pathname.endsWith("/acct-1/video_reels")) return undefined;
          const body = Object.fromEntries(new URLSearchParams(String(i.body)));
          sent.push(body);
          return body.upload_phase === "start" ? json({ video_id: "v1" }) : json({ success: true });
        },
        (u, i) => (u.host === "rupload.facebook.com" && (i.headers as Record<string, string>).file_url ? json({ success: true }) : undefined),
        (u) => (u.pathname.endsWith("/v1") ? json({ status: { video_status: "processing", publishing_phase: { status: "in_progress" } } }) : undefined),
      ], { media: [{ media_type: "video", mime_type: "video/mp4" }] });
      await publishFacebook(h.ctx);
      const [start, finish] = sent;
      expect(start).not.toHaveProperty("is_ai_generated");
      expect(finish).toMatchObject({ upload_phase: "finish", video_state: "PUBLISHED" });
      if (ai) expect(finish).toMatchObject({ is_ai_generated: "true" });
      else expect(finish).not.toHaveProperty("is_ai_generated");
    }
  });

  it("waits out Facebook briefly saying a just-published Reel doesn't exist, then publishes it", async () => {
    let found = false;
    const h = harness("facebook", { kind: "facebook", media_type: "reel" }, [
      (u, i) => {
        if (method(i) !== "POST" || !u.pathname.endsWith("/acct-1/video_reels")) return undefined;
        return new URLSearchParams(String(i.body)).get("upload_phase") === "start" ? json({ video_id: "v2" }) : json({ success: true });
      },
      (u, i) => (u.host === "rupload.facebook.com" && (i.headers as Record<string, string>).file_url ? json({ success: true }) : undefined),
      (u) => (u.pathname.endsWith("/v2")
        ? found
          ? json({ status: { video_status: "ready", publishing_phase: { status: "complete" } } })
          : json({ error: { code: 100, message: "Unsupported get request. Object with ID 'v2' does not exist" } }, 400)
        : undefined),
    ], { media: [{ media_type: "video", mime_type: "video/mp4" }] });
    expect(await publishFacebook(h.ctx)).toMatchObject({ kind: "wait" });
    expect(await publishFacebook(h.ctx)).toMatchObject({ kind: "wait" }); // resuming: no second finish call
    expect(h.calls.filter((c) => c.includes("video_reels"))).toHaveLength(2);
    found = true;
    expect(await publishFacebook(h.ctx)).toEqual({ kind: "published", platformId: "v2", liveUrl: "https://www.facebook.com/reel/v2" });
  });

  it("waits when Facebook says a Reel 'was not uploaded' while it is still fetching the file", async () => {
    let video = "upload_in_progress";
    const h = harness("facebook", { kind: "facebook", media_type: "reel" }, [
      (u, i) => {
        if (method(i) !== "POST" || !u.pathname.endsWith("/acct-1/video_reels")) return undefined;
        return new URLSearchParams(String(i.body)).get("upload_phase") === "start"
          ? json({ video_id: "v4" })
          : json({ error: { code: 6000, message: "The video was not uploaded." } }, 400);
      },
      (u, i) => (u.host === "rupload.facebook.com" && (i.headers as Record<string, string>).file_url ? json({ success: true }) : undefined),
      (u) => (u.pathname.endsWith("/v4")
        ? json({ status: { video_status: video, publishing_phase: { status: video === "ready" ? "complete" : "in_progress" } } })
        : undefined),
    ], { media: [{ media_type: "video", mime_type: "video/mp4" }] });
    expect(await publishFacebook(h.ctx)).toMatchObject({ kind: "wait" });
    expect(await publishFacebook(h.ctx)).toMatchObject({ kind: "wait" });
    video = "ready";
    expect(await publishFacebook(h.ctx)).toEqual({ kind: "published", platformId: "v4", liveUrl: "https://www.facebook.com/reel/v4" });
    expect(h.calls.filter((c) => c.includes("video_reels"))).toHaveLength(2); // the finish call isn't repeated once publishing started
  });

  it("fails with Facebook's reason if the Reel upload really failed", async () => {
    const h = harness("facebook", { kind: "facebook", media_type: "reel" }, [
      (u, i) => (method(i) === "POST" && u.pathname.endsWith("/acct-1/video_reels") ? json({ error: { code: 6000, message: "The video was not uploaded." } }, 400) : undefined),
      (u) => (u.pathname.endsWith("/v5")
        ? json({ status: { video_status: "error", uploading_phase: { status: "error", errors: [{ message: "The file could not be downloaded" }] } } })
        : undefined),
    ], { media: [{ media_type: "video", mime_type: "video/mp4" }], checkpoint: { video_id: "v5", uploaded: true } });
    const error = (await publishFacebook(h.ctx).catch((e) => e)) as PublishError;
    expect(error).toMatchObject({ code: "video_processing_failed", message: "Facebook could not process the video: The file could not be downloaded." });
  });

  it("still fails if Facebook can't find the Reel ten minutes after publishing", async () => {
    const h = harness("facebook", { kind: "facebook", media_type: "reel" }, [
      (u) => (u.pathname.endsWith("/v3") ? json({ error: { code: 100, message: "Object with ID 'v3' does not exist" } }, 400) : undefined),
    ], { media: [{ media_type: "video", mime_type: "video/mp4" }], checkpoint: { video_id: "v3", uploaded: true, publish_started_at: "2026-10-05T11:49:00Z" } });
    const error = (await publishFacebook(h.ctx).catch((e) => e)) as PublishError;
    expect(error).toBeInstanceOf(PublishError);
    expect(error.code).toBe("meta_100");
  });

  it("asks the person to reconnect when the token is rejected", async () => {
    const h = harness("facebook", { kind: "facebook", media_type: "text" }, [
      () => json({ error: { code: 190, message: "Session expired" } }, 400),
    ], { media: [] });
    const error = (await publishFacebook(h.ctx).catch((e) => e)) as PublishError;
    expect(error).toBeInstanceOf(PublishError);
    expect(error).toMatchObject({ code: "access_expired", reconnect: true, retryable: false });
  });
});

describe("YouTube", () => {
  const video = { media_type: "video" as const, mime_type: "video/mp4", size_bytes: 1000, duration_seconds: 20 };

  it("starts a resumable upload, sends the file and returns the Short", async () => {
    const h = harness("youtube", { kind: "youtube", title: "Launch", privacy_status: "private" }, [
      (u, i) => (u.pathname === "/upload/youtube/v3/videos" ? (JSON.parse(String(i.body)).snippet.title === "Launch #Shorts" ? new Response(null, { status: 200, headers: { location: "https://up.example/s1" } }) : undefined) : undefined),
      (u, i) => (u.host === "up.example" && (i.headers as Record<string, string>)["Content-Range"] === "bytes */1000" ? new Response(null, { status: 308 }) : undefined),
      (u) => (u.host === "r2.example" ? new Response(new Uint8Array(1000), { status: 206 }) : undefined),
      (u, i) => (u.host === "up.example" && method(i) === "PUT" ? json({ id: "yt-1", snippet: { channelTitle: "Aki Builds" } }, 201) : undefined),
    ], { media: [video] });
    expect(await publishYouTube(h.ctx)).toEqual({ kind: "published", platformId: "yt-1", liveUrl: "https://www.youtube.com/shorts/yt-1", profile: { displayName: "Aki Builds" } });
  });

  it("does not upload again when the previous run already finished", async () => {
    const h = harness("youtube", { kind: "youtube", title: "Launch", privacy_status: "private" }, [
      (u) => (u.host === "up.example" ? json({ id: "yt-2" }, 200) : undefined),
    ], { media: [video], checkpoint: { upload_url: "https://up.example/s1", publish_started_at: "x" } });
    expect(await publishYouTube(h.ctx)).toMatchObject({ kind: "published", platformId: "yt-2" });
    expect(h.calls).toEqual(["PUT https://up.example/s1"]);
  });

  it("uploads as private with YouTube's release time and the declarations, and says when it goes public", async () => {
    let started: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    let part = "";
    const at = "2026-10-06T15:00:00.000Z"; // the harness's clock reads 2026-10-05T12:00Z
    const h = harness("youtube", { kind: "youtube", title: "Episode 12", privacy_status: "private", publish_at: at, contains_synthetic_media: true, paid_promotion: true, embeddable: false, license: "creative_commons", audio_language: "pt-BR", recording_date: "2026-10-01" }, [
      (u, i) => (u.pathname === "/upload/youtube/v3/videos" ? ((started = JSON.parse(String(i.body))), (part = u.searchParams.get("part") ?? ""), new Response(null, { status: 200, headers: { location: "https://up.example/s1" } })) : undefined),
      (u, i) => (u.host === "up.example" && (i.headers as Record<string, string>)["Content-Range"] === "bytes */1000" ? new Response(null, { status: 308 }) : undefined),
      (u) => (u.host === "r2.example" ? new Response(new Uint8Array(1000), { status: 206 }) : undefined),
      (u, i) => (u.host === "up.example" && method(i) === "PUT" ? json({ id: "yt-7" }, 200) : undefined),
    ], { media: [{ ...video, width: 1920, height: 1080 }] });
    expect(await publishYouTube(h.ctx)).toMatchObject({ kind: "published", platformId: "yt-7" });
    expect(part).toBe("snippet,status,recordingDetails,paidProductPlacementDetails");
    expect(started.status).toEqual({ privacyStatus: "private", selfDeclaredMadeForKids: false, publishAt: at, containsSyntheticMedia: true, embeddable: false, license: "creativeCommon" });
    expect(started.snippet.defaultAudioLanguage).toBe("pt-BR");
    expect(started.recordingDetails).toEqual({ recordingDate: "2026-10-01T00:00:00.000Z" });
    expect(started.paidProductPlacementDetails).toEqual({ hasPaidProductPlacement: true });
    expect(h.ctx.notes).toEqual([expect.stringContaining("The video is on YouTube as private. YouTube makes it public on Oct 6, 2026")]);
  });

  it("refuses a release time that has passed instead of letting YouTube publish at once", async () => {
    const h = harness("youtube", { kind: "youtube", title: "Episode 12", privacy_status: "private", publish_at: "2026-10-05T11:00:00.000Z" }, [], { media: [{ ...video, width: 1920, height: 1080 }] });
    await expect(publishYouTube(h.ctx)).rejects.toMatchObject({ code: "invalid" });
    expect(h.calls).toEqual([]);
  });

  describe("with the media relay on Cloudflare", () => {
    const options = { kind: "youtube" as const, title: "Episode 12", privacy_status: "private" as const };
    const resumed = { media: [{ ...video, size_bytes: 5000, width: 1920, height: 1080 }], checkpoint: { upload_url: "https://up.example/s1", publish_started_at: "x" } };
    const status = (at: number | null) => (u: URL, i: RequestInit) =>
      u.host === "up.example" && (i.headers as Record<string, string>)["Content-Range"] === "bytes */5000" ? new Response(null, { status: 308, headers: at ? { range: `bytes=0-${at - 1}` } : {} }) : undefined;

    it("lets the relay send the bytes, leg by leg, and never reads the file itself", async () => {
      const h = harness("youtube", options, [status(null)], resumed);
      const asked: Array<Record<string, unknown>> = [];
      h.ctx.relay = async (input) => {
        asked.push(input);
        return input.offset === 0 ? { status: "copied", offset: 3000 } : { status: "done", offset: 5000, response: { id: "yt-9", snippet: { channelTitle: "Aki Builds" } } };
      };
      expect(await publishYouTube(h.ctx)).toMatchObject({ kind: "published", platformId: "yt-9", liveUrl: "https://www.youtube.com/watch?v=yt-9", profile: { displayName: "Aki Builds" } });
      expect(asked).toEqual([
        { sourceUrl: "https://r2.example/f0?sig=1", uploadUrl: "https://up.example/s1", size: 5000, offset: 0, authorization: "Bearer tok" },
        { sourceUrl: "https://r2.example/f0?sig=1", uploadUrl: "https://up.example/s1", size: 5000, offset: 3000, authorization: "Bearer tok" },
      ]);
      expect(h.calls.some((c) => c.includes("r2.example"))).toBe(false);
      expect(h.checkpoint).toMatchObject({ uploaded_bytes: 3000, relayed_bytes: 3000 });
    });

    it("sends the rest itself when the relay can't be reached, from where YouTube has it", async () => {
      let statusAsked = 0;
      const sent: string[] = [];
      const h = harness("youtube", options, [
        (u, i) => {
          if (u.host !== "up.example" || (i.headers as Record<string, string>)["Content-Range"] !== "bytes */5000") return undefined;
          return new Response(null, { status: 308, headers: statusAsked++ ? { range: "bytes=0-2999" } : {} });
        },
        (u, i) => (u.host === "r2.example" ? (sent.push((i.headers as Record<string, string>).Range), new Response(new Uint8Array(2000), { status: 206 })) : undefined),
        (u, i) => (u.host === "up.example" && method(i) === "PUT" ? json({ id: "yt-10" }, 200) : undefined),
      ], resumed);
      let calls = 0;
      h.ctx.relay = async () => {
        if (calls++) throw new Error("The media relay answered 502.");
        return { status: "copied", offset: 3000 };
      };
      expect(await publishYouTube(h.ctx)).toMatchObject({ kind: "published", platformId: "yt-10" });
      expect(sent).toEqual(["bytes=3000-4999"]);
    });

    it("leaves a refusal to the usual path, so the person gets YouTube's own reason", async () => {
      const h = harness("youtube", options, [
        status(null),
        (u) => (u.host === "r2.example" ? new Response(new Uint8Array(5000), { status: 206 }) : undefined),
        (u, i) => (u.host === "up.example" && method(i) === "PUT" ? json({ error: { message: "The user has exceeded the number of videos they may upload.", errors: [{ reason: "uploadLimitExceeded" }] } }, 400) : undefined),
      ], resumed);
      h.ctx.relay = async () => ({ status: "failed", offset: 0, at: "destination", http: 400, message: "uploadLimitExceeded" });
      await expect(publishYouTube(h.ctx)).rejects.toMatchObject({ code: "youtube_quota" });
    });
  });

  describe("thumbnails", () => {
    const done = (u: URL) => (u.host === "up.example" ? json({ id: "yt-3" }, 200) : undefined);
    const resumed = { media: [video], checkpoint: { upload_url: "https://up.example/s1", publish_started_at: "x" } };

    it("sets the cover image as the thumbnail once the video exists", async () => {
      let body: Uint8Array | null = null;
      const h = harness("youtube", { kind: "youtube", title: "Launch", privacy_status: "private", cover_media_id: "img-1" }, [
        done,
        (u, i) => (u.pathname === "/upload/youtube/v3/thumbnails/set" && u.searchParams.get("videoId") === "yt-3" ? ((body = i.body as Uint8Array), json({ items: [] })) : undefined),
      ], resumed);
      const asked = withCoverHelpers(h);
      expect(await publishYouTube(h.ctx)).toMatchObject({ kind: "published", platformId: "yt-3" });
      expect(asked).toEqual(["image"]);
      expect([...body!]).toEqual([1, 2, 3]);
      expect(h.ctx.notes).toEqual([]);
    });

    it("uses the chosen frame, and keeps the post when YouTube refuses custom thumbnails", async () => {
      const h = harness("youtube", { kind: "youtube", title: "Launch", privacy_status: "private", cover_time_ms: 2500 }, [
        done,
        (u) => (u.pathname === "/upload/youtube/v3/thumbnails/set" ? json({ error: { message: "forbidden" } }, 403) : undefined),
      ], resumed);
      const asked = withCoverHelpers(h);
      expect(await publishYouTube(h.ctx)).toMatchObject({ kind: "published", platformId: "yt-3" });
      expect(asked).toEqual(["frame 2500"]);
      expect(h.ctx.notes[0]).toMatch(/can't use custom thumbnails yet/);
    });

    it("leaves the thumbnail alone when no cover was chosen", async () => {
      const h = harness("youtube", { kind: "youtube", title: "Launch", privacy_status: "private" }, [done], resumed);
      withCoverHelpers(h);
      await publishYouTube(h.ctx);
      expect(h.calls.some((c) => c.includes("thumbnails"))).toBe(false);
    });
  });

  it("posts a wide or long video as a regular video, with its tags, category and audience", async () => {
    let started: { url: URL; body: Record<string, Record<string, unknown>> } | null = null;
    const h = harness("youtube", { kind: "youtube", title: "How to post", privacy_status: "public", tags: ["how to", "posting"], category: "education", made_for_kids: true, notify_subscribers: false }, [
      (u, i) => (u.pathname === "/upload/youtube/v3/videos" ? ((started = { url: u, body: JSON.parse(String(i.body)) }), new Response(null, { status: 200, headers: { location: "https://up.example/s1" } })) : undefined),
      (u, i) => (u.host === "up.example" && (i.headers as Record<string, string>)["Content-Range"] === "bytes */1000" ? new Response(null, { status: 308 }) : undefined),
      (u) => (u.host === "r2.example" ? new Response(new Uint8Array(1000), { status: 206 }) : undefined),
      (u, i) => (u.host === "up.example" && method(i) === "PUT" ? json({ id: "yt-9" }, 201) : undefined),
    ], { media: [{ ...video, width: 1920, height: 1080, duration_seconds: 600 }] });
    expect(await publishYouTube(h.ctx)).toEqual({ kind: "published", platformId: "yt-9", liveUrl: "https://www.youtube.com/watch?v=yt-9" });
    expect(started!.url.searchParams.get("notifySubscribers")).toBe("false");
    expect(started!.body.snippet).toEqual({ title: "How to post", description: "Hello world", categoryId: "27", tags: ["how to", "posting"] });
    expect(started!.body.status).toEqual({ privacyStatus: "public", selfDeclaredMadeForKids: true });
  });

  describe("playlists", () => {
    const done = (u: URL) => (u.host === "up.example" ? json({ id: "yt-4" }, 200) : undefined);
    const resumed = () => ({ media: [video], checkpoint: { upload_url: "https://up.example/s1", publish_started_at: "x" } as Record<string, unknown> });
    const options = { kind: "youtube", title: "Launch", privacy_status: "private", playlist_id: "PLabc123" } as const;

    it("adds the video to the chosen playlist once it is up, and never twice", async () => {
      let body: unknown = null;
      const h = harness("youtube", options, [done, (u, i) => (u.pathname === "/youtube/v3/playlistItems" && method(i) === "POST" ? ((body = JSON.parse(String(i.body))), json({ id: "item-1" })) : undefined)], resumed());
      expect(await publishYouTube(h.ctx)).toMatchObject({ kind: "published", platformId: "yt-4" });
      expect(body).toEqual({ snippet: { playlistId: "PLabc123", resourceId: { kind: "youtube#video", videoId: "yt-4" } } });
      expect(h.ctx.notes).toEqual([]);
      expect(h.checkpoint.playlist_added).toBe(true);
      // The step runs again (say the worker stopped before the result was saved): no second add.
      await publishYouTube(h.ctx);
      expect(h.calls.filter((c) => c.includes("playlistItems"))).toHaveLength(1);
    });

    it("keeps the post and says why when YouTube won't add it", async () => {
      const refuse = (response: Response) => harness("youtube", options, [done, (u) => (u.pathname === "/youtube/v3/playlistItems" ? response : undefined)], resumed());
      const old = refuse(json({ error: { message: "Insufficient Permission", errors: [{ reason: "insufficientPermissions" }] } }, 403));
      expect(await publishYouTube(old.ctx)).toMatchObject({ kind: "published", platformId: "yt-4" });
      expect(old.ctx.notes[0]).toMatch(/can't manage playlists yet\. Reconnect YouTube/);
      const missing = refuse(json({ error: { message: "Playlist not found." } }, 404));
      await publishYouTube(missing.ctx);
      expect(missing.ctx.notes[0]).toMatch(/couldn't find that playlist/);
    });
  });

  it("waits until the daily quota resets", async () => {
    const h = harness("youtube", { kind: "youtube", title: "Launch", privacy_status: "private" }, [
      () => new Response('{"error":{"errors":[{"reason":"quotaExceeded"}]}}', { status: 403 }),
    ], { media: [video] });
    const error = (await publishYouTube(h.ctx).catch((e) => e)) as PublishError;
    expect(error).toMatchObject({ code: "youtube_quota", retryable: true });
    expect(error.retryAt!.getTime()).toBeGreaterThan(Date.parse("2026-10-05T12:00:00Z"));
  });
});

describe("TikTok", () => {
  const video = { media_type: "video" as const, mime_type: "video/mp4", size_bytes: 3000, duration_seconds: 20 };
  const direct: DestinationOptions = { kind: "tiktok", delivery_mode: "direct", privacy_level: "SELF_ONLY" };

  it("checks the creator, uploads in chunks, then polls until published", async () => {
    let status = "PROCESSING_DOWNLOAD";
    const h = harness("tiktok", direct, [
      (u) => (u.pathname.endsWith("/creator_info/query/") ? json({ data: { can_post: true, privacy_level_options: ["SELF_ONLY"], max_video_post_duration_sec: 600 }, error: { code: "ok" } }) : undefined),
      (u, i) => (u.pathname.endsWith("/video/init/") ? (JSON.parse(String(i.body)).post_info.disable_comment === true ? json({ data: { publish_id: "pub-1", upload_url: "https://upload.tiktok.example/u" }, error: { code: "ok" } }) : undefined) : undefined),
      (u) => (u.host === "r2.example" ? new Response(new Uint8Array(3000), { status: 206 }) : undefined),
      (u) => (u.host === "upload.tiktok.example" ? new Response(null, { status: 201 }) : undefined),
      (u) => (u.pathname.endsWith("/status/fetch/") ? json({ data: { status, publicaly_available_post_id: status === "PUBLISH_COMPLETE" ? ["777"] : [] }, error: { code: "ok" } }) : undefined),
    ], { media: [video] });
    expect(await publishTikTok(h.ctx)).toMatchObject({ kind: "wait" });
    expect(await publishTikTok(h.ctx)).toMatchObject({ kind: "wait" });
    status = "PUBLISH_COMPLETE";
    expect(await publishTikTok(h.ctx)).toEqual({ kind: "published", platformId: "777", liveUrl: "https://www.tiktok.com/@aki/video/777", note: undefined });
    expect(h.calls.filter((c) => c.includes("/video/init/"))).toHaveLength(1);
  });

  it("keeps TikTok's 19-digit post id exact (TikTok sends it as a bare number)", async () => {
    const h = harness("tiktok", direct, [
      (u) => (u.pathname.endsWith("/status/fetch/") ? new Response('{"data":{"status":"PUBLISH_COMPLETE","publicaly_available_post_id":[7698502021669784846]},"error":{"code":"ok"}}') : undefined),
    ], { media: [video], checkpoint: { publish_id: "pub-1", uploaded: true } });
    expect(await publishTikTok(h.ctx)).toMatchObject({ platformId: "7698502021669784846", liveUrl: "https://www.tiktok.com/@aki/video/7698502021669784846" });
  });

  it("sends the chosen cover frame with a direct video post", async () => {
    let postInfo: Record<string, unknown> = {};
    const h = harness("tiktok", { ...direct, cover_time_ms: 3300 }, [
      (u) => (u.pathname.endsWith("/creator_info/query/") ? json({ data: { can_post: true, privacy_level_options: ["SELF_ONLY"], max_video_post_duration_sec: 600 }, error: { code: "ok" } }) : undefined),
      (u, i) => (u.pathname.endsWith("/video/init/") ? ((postInfo = JSON.parse(String(i.body)).post_info), json({ data: { publish_id: "p", upload_url: "https://upload.tiktok.example/u" }, error: { code: "ok" } })) : undefined),
      (u) => (u.host === "r2.example" ? new Response(new Uint8Array(3000), { status: 206 }) : undefined),
      (u) => (u.host === "upload.tiktok.example" ? new Response(null, { status: 201 }) : undefined),
    ], { media: [video] });
    await publishTikTok(h.ctx);
    expect(postInfo.video_cover_timestamp_ms).toBe(3300);
  });

  it("refuses an audience the account does not allow", async () => {
    const h = harness("tiktok", { ...direct, privacy_level: "PUBLIC_TO_EVERYONE" }, [
      (u) => (u.pathname.endsWith("/creator_info/query/") ? json({ data: { can_post: true, privacy_level_options: ["SELF_ONLY"] }, error: { code: "ok" } }) : undefined),
    ], { media: [video] });
    await expect(publishTikTok(h.ctx)).rejects.toThrow("This TikTok account can't post with that audience. Choose one of: SELF_ONLY.");
  });

  it("explains TikTok's pre-audit private-accounts rule in plain language", async () => {
    const h = harness("tiktok", direct, [
      (u) => (u.pathname.endsWith("/creator_info/query/") ? json({ data: { can_post: true, privacy_level_options: ["SELF_ONLY"] }, error: { code: "ok" } }) : undefined),
      (u) => (u.pathname.endsWith("/video/init/") ? json({ error: { code: "unaudited_client_can_only_post_to_private_accounts", message: "Please review our integration guidelines" } }, 403) : undefined),
    ], { media: [video] });
    const error = (await publishTikTok(h.ctx).catch((e) => e)) as PublishError;
    expect(error).toMatchObject({ code: "unaudited_client_can_only_post_to_private_accounts", retryable: false });
    expect(error.message).toMatch(/can only post to TikTok accounts set to Private/);
  });

  describe("photo posts", () => {
    const creator = (u: URL) => (u.pathname.endsWith("/creator_info/query/") ? json({ data: { can_post: true, privacy_level_options: ["SELF_ONLY"], max_video_post_duration_sec: 600 }, error: { code: "ok" } }) : undefined);
    const photos = [{}, {}, {}];
    const withLinks = (h: ReturnType<typeof harness>, prepared: string[][]) => {
      h.ctx.tiktokPhotoLinks = async (media) => {
        prepared.push(media.map((m) => m.id));
        return media.map((m) => `https://www.postsocial.example/tiktok-media/${m.id}.jpg`);
      };
    };

    it("hands TikTok the photo links in order as one direct post, then polls", async () => {
      let sent: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
      let status = "PROCESSING_DOWNLOAD";
      const h = harness("tiktok", { ...direct, title: "Three looks", comments_enabled: true, disclose_your_brand: true }, [
        creator,
        (u, i) => (u.pathname.endsWith("/content/init/") ? ((sent = JSON.parse(String(i.body))), json({ data: { publish_id: "pub-p" }, error: { code: "ok" } })) : undefined),
        (u) => (u.pathname.endsWith("/status/fetch/") ? json({ data: { status, publicaly_available_post_id: status === "PUBLISH_COMPLETE" ? ["888"] : [] }, error: { code: "ok" } }) : undefined),
      ], { media: photos });
      const prepared: string[][] = [];
      withLinks(h, prepared);

      expect(await publishTikTok(h.ctx)).toMatchObject({ kind: "wait", message: "TikTok is processing the photos." });
      expect(prepared).toEqual([["m0", "m1", "m2"]]);
      expect(sent).toEqual({
        post_info: { title: "Three looks", description: "Hello world", privacy_level: "SELF_ONLY", disable_comment: false, brand_content_toggle: false, brand_organic_toggle: true },
        source_info: { source: "PULL_FROM_URL", photo_images: ["m0", "m1", "m2"].map((id) => `https://www.postsocial.example/tiktok-media/${id}.jpg`), photo_cover_index: 0 },
        post_mode: "DIRECT_POST",
        media_type: "PHOTO",
      });
      expect(h.checkpoint).toMatchObject({ publish_id: "pub-p", uploaded: true });
      // While TikTok is still downloading, the message says so (it becomes the job's last message).
      expect(await publishTikTok(h.ctx)).toMatchObject({ kind: "wait", message: "TikTok is still fetching the photos." });
      status = "PROCESSING_UPLOAD";
      expect(await publishTikTok(h.ctx)).toMatchObject({ kind: "wait", message: "TikTok is processing the photos." });
      status = "PUBLISH_COMPLETE";
      expect(await publishTikTok(h.ctx)).toMatchObject({ kind: "published", platformId: "888", liveUrl: "https://www.tiktok.com/@aki/photo/888" });
      expect(h.calls.filter((c) => c.includes("/content/init/"))).toHaveLength(1);
      expect(h.calls.some((c) => c.includes("/video/init/"))).toBe(false);
    });

    it("sends photos to the inbox with only the title and caption", async () => {
      let sent: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
      const h = harness("tiktok", { kind: "tiktok", delivery_mode: "inbox", media_type: "photo" }, [
        creator,
        (u, i) => (u.pathname.endsWith("/content/init/") ? ((sent = JSON.parse(String(i.body))), json({ data: { publish_id: "pub-i" }, error: { code: "ok" } })) : undefined),
      ], { media: photos });
      withLinks(h, []);
      await publishTikTok(h.ctx);
      expect(sent.post_mode).toBe("MEDIA_UPLOAD");
      expect(sent.post_info).toEqual({ description: "Hello world" });
    });

    it("never posts twice when an earlier attempt may have reached TikTok", async () => {
      const h = harness("tiktok", direct, [creator], { media: photos, checkpoint: { photo_post_sent_at: "2026-10-05T11:59:00Z" } });
      withLinks(h, []);
      const error = (await publishTikTok(h.ctx).catch((e) => e)) as PublishError;
      expect(error).toMatchObject({ code: "unconfirmed", retryable: false });
      expect(h.calls.some((c) => c.includes("/content/init/"))).toBe(false);
    });

    it("allows a retry when TikTok answered with an error", async () => {
      const h = harness("tiktok", direct, [
        creator,
        (u) => (u.pathname.endsWith("/content/init/") ? json({ error: { code: "url_ownership_unverified", message: "nope" } }, 403) : undefined),
      ], { media: photos });
      withLinks(h, []);
      const error = (await publishTikTok(h.ctx).catch((e) => e)) as PublishError;
      expect(error.message).toMatch(/isn't verified with TikTok/);
      expect(h.checkpoint.photo_post_sent_at).toBeUndefined();
    });
  });

  it("explains TikTok's limit on drafts waiting in the inbox", async () => {
    const h = harness("tiktok", { kind: "tiktok", delivery_mode: "inbox" }, [
      (u) => (u.pathname.endsWith("/creator_info/query/") ? json({ data: { can_post: true }, error: { code: "ok" } }) : undefined),
      (u) => (u.pathname.endsWith("/inbox/video/init/") ? json({ error: { code: "spam_risk_too_many_pending_share", message: "" } }, 403) : undefined),
    ], { media: [video] });
    const error = (await publishTikTok(h.ctx).catch((e) => e)) as PublishError;
    expect(error).toMatchObject({ code: "spam_risk_too_many_pending_share", retryable: false });
    expect(error.message).toBe("TikTok has several Post Social drafts waiting in this account's inbox. Open TikTok to post or delete them, then try again.");
  });

  it("reports an inbox post as drafted, not live", async () => {
    const h = harness("tiktok", { kind: "tiktok", delivery_mode: "inbox" }, [
      (u) => (u.pathname.endsWith("/status/fetch/") ? json({ data: { status: "SEND_TO_USER_INBOX" }, error: { code: "ok" } }) : undefined),
    ], { media: [video], checkpoint: { uploaded: true, publish_id: "v_inbox_1" } });
    expect(await publishTikTok(h.ctx)).toMatchObject({ kind: "published", drafted: true, platformId: "v_inbox_1" });
  });

  it("splits videos the way TikTok counts chunks (rounded down, remainder in the last)", () => {
    const MB = 1024 * 1024;
    for (const size of [3 * MB, 20 * MB, 64 * MB, 64 * MB + 1, 120_110_993, 128 * MB - 1, 128 * MB, 150 * MB, 1000 * MB]) {
      const { chunkSize, ranges } = chunkPlan(size);
      // What TikTok checks: the count, sizes, and that the chunks cover the file exactly.
      expect(ranges).toHaveLength(Math.floor(size / chunkSize));
      expect(chunkSize).toBeLessThanOrEqual(64 * MB);
      if (size > 64 * MB) expect(ranges.length).toBeGreaterThanOrEqual(2);
      if (size > 64 * MB) expect(chunkSize).toBeGreaterThanOrEqual(5 * MB);
      expect(ranges[0].start).toBe(0);
      ranges.forEach((r, i) => {
        if (i > 0) expect(r.start).toBe(ranges[i - 1].end + 1);
        expect(r.end - r.start + 1).toBeLessThanOrEqual(i === ranges.length - 1 ? 128 * MB : chunkSize);
      });
      expect(ranges.at(-1)!.end).toBe(size - 1);
    }
    expect(chunkPlan(120_110_993).ranges).toHaveLength(2); // the 101-second video that failed
  });
});

describe("LinkedIn", () => {
  const li = (path: string) => (u: URL) => u.origin === "https://api.linkedin.com" && u.pathname === `/rest${path}`;
  const bodyOf = (init: RequestInit) => JSON.parse(String(init.body));

  it("posts text as the member, escaping LinkedIn's reserved characters", async () => {
    let posted: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    let headers: Headers = new Headers();
    const h = harness("linkedin", { kind: "linkedin", visibility: "CONNECTIONS" }, [
      (u, i) => {
        if (!li("/posts")(u)) return undefined;
        posted = bodyOf(i);
        headers = new Headers(i.headers);
        return new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:123" } });
      },
    ], { media: [] });
    h.ctx.bundle.caption = "Launch (beta) #PostSocial";
    expect(await publishLinkedIn(h.ctx)).toEqual({ kind: "published", platformId: "urn:li:share:123", liveUrl: "https://www.linkedin.com/feed/update/urn:li:share:123/" });
    expect(posted).toMatchObject({ author: "urn:li:person:acct-1", visibility: "CONNECTIONS", lifecycleState: "PUBLISHED", commentary: "Launch \\(beta\\) {hashtag|\\#|PostSocial}" });
    expect(posted.content).toBeUndefined();
    expect(headers.get("linkedin-version")).toMatch(/^\d{6}$/);
    expect(headers.get("x-restli-protocol-version")).toBe("2.0.0");
    expect(h.checkpoint.post_id).toBe("urn:li:share:123");
  });

  it("posts as a Company Page, always public, with the Page owning its images", async () => {
    let posted: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    let owner = "";
    const h = harness("linkedin", { kind: "linkedin", visibility: "CONNECTIONS" }, [
      (u, i) => (li("/images")(u) && method(i) === "POST" ? ((owner = bodyOf(i).initializeUploadRequest.owner), json({ value: { uploadUrl: "https://www.linkedin.com/img", image: "urn:li:image:P1" } })) : undefined),
      (u) => (u.hostname === "r2.example" ? new Response(new Uint8Array([1])) : undefined),
      (u, i) => (u.hostname === "www.linkedin.com" && method(i) === "PUT" ? new Response(null, { status: 201 }) : undefined),
      (u) => (u.pathname.startsWith("/rest/images/") ? json({ status: "AVAILABLE" }) : undefined),
      (u, i) => (li("/posts")(u) ? ((posted = bodyOf(i)), new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:77" } })) : undefined),
    ], { media: [{}] });
    h.ctx.bundle.account.externalId = "organization:101";
    expect(await publishLinkedIn(h.ctx)).toMatchObject({ kind: "published", platformId: "urn:li:share:77" });
    expect(owner).toBe("urn:li:organization:101");
    expect(posted).toMatchObject({ author: "urn:li:organization:101", visibility: "PUBLIC" });
  });

  it("escapes text and turns hashtags into LinkedIn hashtags", () => {
    expect(linkedinCommentary("a_b @me [x] <y> #one #two_three C#")).toBe("a\\_b \\@me \\[x\\] \\<y\\> {hashtag|\\#|one} {hashtag|\\#|two\\_three} C\\#");
    expect(linkedinCommentary("#start")).toBe("{hashtag|\\#|start}");
  });

  it("uploads images, waits until LinkedIn has them, then posts a gallery", async () => {
    let n = 0;
    let ready = false;
    let posted: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    const h = harness("linkedin", { kind: "linkedin" }, [
      (u, i) => (li("/images")(u) && u.searchParams.get("action") === "initializeUpload" && method(i) === "POST" ? json({ value: { uploadUrl: `https://www.linkedin.com/img${++n}`, image: `urn:li:image:I${n}` } }) : undefined),
      (u) => (u.hostname === "r2.example" ? new Response(new Uint8Array([1, 2, 3])) : undefined),
      (u, i) => (u.hostname === "www.linkedin.com" && method(i) === "PUT" ? new Response(null, { status: 201 }) : undefined),
      (u) => (u.pathname.startsWith("/rest/images/") ? json({ status: ready ? "AVAILABLE" : "PROCESSING" }) : undefined),
      (u, i) => (li("/posts")(u) ? ((posted = bodyOf(i)), new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:9" } })) : undefined),
    ], { media: [{}, {}] });
    expect(await publishLinkedIn(h.ctx)).toMatchObject({ kind: "wait" });
    expect(h.checkpoint.images).toEqual(["urn:li:image:I1", "urn:li:image:I2"]);
    ready = true;
    expect(await publishLinkedIn(h.ctx)).toMatchObject({ kind: "published", platformId: "urn:li:share:9" });
    expect(n).toBe(2); // not uploaded again
    expect(posted.content).toEqual({ multiImage: { images: [{ id: "urn:li:image:I1" }, { id: "urn:li:image:I2" }] } });
  });

  it("uploads a video in LinkedIn's parts with a cover, finishes it, waits, then posts", async () => {
    const puts: string[] = [];
    let finalize: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    let init: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    let status = "PROCESSING";
    let posted: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    const h = harness("linkedin", { kind: "linkedin", title: "Clip", cover_time_ms: 1500 }, [
      (u, i) => (li("/videos")(u) && u.searchParams.get("action") === "initializeUpload" ? ((init = bodyOf(i)), json({ value: {
        video: "urn:li:video:V1", uploadToken: "tok-1", thumbnailUploadUrl: "https://www.linkedin.com/thumb",
        uploadInstructions: [{ uploadUrl: "https://www.linkedin.com/p1", firstByte: 0, lastByte: 5 }, { uploadUrl: "https://www.linkedin.com/p2", firstByte: 6, lastByte: 9 }],
      } })) : undefined),
      (u, i) => (u.hostname === "r2.example" ? (puts.push(`read ${new Headers(i.headers).get("range")}`), new Response(new Uint8Array(4), { status: 206 })) : undefined),
      (u, i) => (u.hostname === "www.linkedin.com" && method(i) === "PUT" ? (puts.push(u.pathname), new Response(null, { status: 200, headers: { etag: `etag-${u.pathname.slice(1)}` } })) : undefined),
      (u, i) => (li("/videos")(u) && u.searchParams.get("action") === "finalizeUpload" ? ((finalize = bodyOf(i)), new Response(null, { status: 200 })) : undefined),
      (u) => (u.pathname === "/rest/videos/urn%3Ali%3Avideo%3AV1" ? json({ status }) : undefined),
      (u, i) => (li("/posts")(u) ? ((posted = bodyOf(i)), new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:ugcPost:7" } })) : undefined),
    ], { media: [{ media_type: "video", mime_type: "video/mp4", size_bytes: 10, duration_seconds: 10 }] });
    const asked = withCoverHelpers(h);

    expect(await publishLinkedIn(h.ctx)).toMatchObject({ kind: "wait" });
    expect(init.initializeUploadRequest).toEqual({ owner: "urn:li:person:acct-1", fileSizeBytes: 10, uploadCaptions: false, uploadThumbnail: true });
    expect(puts).toEqual(["read bytes=0-5", "/p1", "read bytes=6-9", "/p2", "/thumb"]);
    expect(asked).toEqual(["frame 1500"]);
    expect(finalize.finalizeUploadRequest).toEqual({ video: "urn:li:video:V1", uploadToken: "tok-1", uploadedPartIds: ["etag-p1", "etag-p2"] });

    status = "AVAILABLE";
    expect(await publishLinkedIn(h.ctx)).toMatchObject({ kind: "published", platformId: "urn:li:ugcPost:7" });
    expect(puts).toHaveLength(5); // nothing uploaded twice
    expect(posted.content).toEqual({ media: { id: "urn:li:video:V1", title: "Clip" } });
  });

  it("doesn't post twice after an interruption, and asks to reconnect when access is refused", async () => {
    const interrupted = harness("linkedin", { kind: "linkedin" }, [], { media: [], checkpoint: { publish_started_at: "2026-10-05T11:59:00Z" } });
    await expect(publishLinkedIn(interrupted.ctx)).rejects.toMatchObject({ code: "unconfirmed" });

    const refused = harness("linkedin", { kind: "linkedin" }, [(u) => (li("/posts")(u) ? json({ status: 401, message: "Expired" }, 401) : undefined)], { media: [] });
    await expect(publishLinkedIn(refused.ctx)).rejects.toMatchObject({ code: "access_expired", reconnect: true });

    const elsewhere = harness("linkedin", { kind: "linkedin" }, [
      (u) => (li("/images")(u) ? json({ value: { uploadUrl: "https://evil.example/up", image: "urn:li:image:X" } }) : undefined),
      (u) => (u.hostname === "r2.example" ? new Response(new Uint8Array([1])) : undefined),
    ]);
    await expect(publishLinkedIn(elsewhere.ctx)).rejects.toMatchObject({ code: "linkedin_bad_upload_url" });

    const failed = harness("linkedin", { kind: "linkedin" }, [(u) => (li("/posts")(u) ? json({ status: 422, message: "Content is a duplicate" }, 422) : undefined)], { media: [] });
    const error = await publishLinkedIn(failed.ctx).catch((e: PublishError) => e);
    expect(error).toMatchObject({ code: "http_422", retryable: false, message: "Posting to LinkedIn failed: Content is a duplicate." });
  });
});
