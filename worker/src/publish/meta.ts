// Instagram (Instagram Login) and Threads: both publish through single-use media
// containers. A container can only be published once, and its status turns PUBLISHED when
// it was, so a retry after a crash can always tell what happened.
import { captionFor } from "../../../backend/lib/publishing/validate";
import { PublishError, platformJson, type Adapter, type PublishMedia, type StepContext } from "./types";

type Flavor = {
  name: "Instagram" | "Threads";
  base: string; // API root including version
  containerPath: (userId: string) => string;
  publishPath: (userId: string) => string;
  listPath: (userId: string) => string;
  statusFields: string;
};

const IG: Flavor = {
  name: "Instagram",
  base: "https://graph.instagram.com/v25.0",
  containerPath: (id) => `/${id}/media`,
  publishPath: (id) => `/${id}/media_publish`,
  listPath: (id) => `/${id}/media`,
  statusFields: "status_code,status",
};

const THREADS: Flavor = {
  name: "Threads",
  base: "https://graph.threads.net/v1.0",
  containerPath: (id) => `/${id}/threads`,
  publishPath: (id) => `/${id}/threads_publish`,
  listPath: (id) => `/${id}/threads`,
  statusFields: "status,error_message",
};

async function call(ctx: StepContext, flavor: Flavor, method: "GET" | "POST", path: string, params: Record<string, string>, what: string) {
  const token = await ctx.token();
  const url = new URL(flavor.base + path);
  if (method === "GET") {
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set("access_token", token);
    return platformJson(await ctx.http(url), what);
  }
  return platformJson(await ctx.http(url, { method: "POST", body: new URLSearchParams({ ...params, access_token: token }) }), what);
}

// FINISHED, PUBLISHED, IN_PROGRESS, ERROR or EXPIRED (Instagram uses status_code).
async function containerStatus(ctx: StepContext, flavor: Flavor, id: string) {
  const body = await call(ctx, flavor, "GET", `/${id}`, { fields: flavor.statusFields }, `Checking the ${flavor.name} upload`);
  const status = String(body.status_code ?? body.status ?? "").toUpperCase();
  const detail = String(body.error_message ?? body.status ?? "");
  return { status, detail };
}

async function mediaParams(ctx: StepContext, flavor: Flavor, item: PublishMedia, child: boolean): Promise<Record<string, string>> {
  if (flavor.name === "Instagram") {
    if (item.media_type === "video") return child ? { media_type: "VIDEO", video_url: item.url, is_carousel_item: "true" } : { media_type: "REELS", video_url: item.url, share_to_feed: "true" };
    // Photos outside Instagram's shape or format get a fitted copy (instagram-photos.ts).
    const url = ctx.instagramPhotoLink ? await ctx.instagramPhotoLink(item) : item.url;
    return child ? { image_url: url, is_carousel_item: "true" } : { image_url: url };
  }
  const base: Record<string, string> = item.media_type === "video" ? { media_type: "VIDEO", video_url: item.url } : { media_type: "IMAGE", image_url: item.url };
  return child ? { ...base, is_carousel_item: "true" } : base;
}

// A Reel's cover: a library image (Instagram fetches it by link; JPEG, ≤ 8 MB) or a frame of
// the video. If the image can't be prepared, the Reel still goes out with its first frame.
async function reelCover(ctx: StepContext): Promise<Record<string, string>> {
  const { options } = ctx.bundle;
  if (options.cover_media_id && ctx.cover?.image) {
    try {
      return { cover_url: (await ctx.cover.image()).link };
    } catch (error) {
      ctx.notes.push(`The cover image couldn't be prepared (${error instanceof Error ? error.message : "unknown error"}), so Instagram used the first frame.`);
      return {};
    }
  }
  return options.cover_time_ms !== undefined ? { thumb_offset: String(options.cover_time_ms) } : {};
}

// The person's own "made with AI" disclosure, which makes Meta show its AI info label. Each
// API has its own name for it. It goes on the post's container only: on a carousel's parent,
// never on its items (Meta refuses it there).
function aiLabel(ctx: StepContext, flavor: Flavor): Record<string, string> {
  const { options } = ctx.bundle;
  if (!((options.kind === "instagram" || options.kind === "threads") && options.ai_generated)) return {};
  return flavor.name === "Instagram" ? { is_ai_generated: "true" } : { is_made_with_ai: "true" };
}

async function createContainer(ctx: StepContext, flavor: Flavor) {
  const { bundle } = ctx;
  const userId = bundle.account.externalId;
  const caption = captionFor(bundle.options, bundle.caption);
  const textKey = flavor.name === "Instagram" ? "caption" : "text";
  const kind = bundle.options.kind === "instagram" || bundle.options.kind === "threads" ? bundle.options.media_type : "text";

  if (kind === "carousel") {
    // Children first; saved one by one so a retry continues instead of starting over.
    const children = Array.isArray(ctx.checkpoint.children) ? [...(ctx.checkpoint.children as string[])] : [];
    for (let i = children.length; i < bundle.media.length; i++) {
      const child = await call(ctx, flavor, "POST", flavor.containerPath(userId), await mediaParams(ctx, flavor, bundle.media[i], true), `Uploading carousel item ${i + 1} to ${flavor.name}`);
      children.push(String(child.id));
      await ctx.save({ children });
    }
    for (const [i, id] of children.entries()) {
      const { status, detail } = await containerStatus(ctx, flavor, id);
      if (status === "ERROR" || status === "EXPIRED") throw new PublishError("container_failed", `${flavor.name} could not process carousel item ${i + 1}: ${detail || status.toLowerCase()}.`);
      if (status !== "FINISHED") return false;
    }
    const parent = await call(ctx, flavor, "POST", flavor.containerPath(userId), { media_type: "CAROUSEL", children: children.join(","), [textKey]: caption, ...aiLabel(ctx, flavor) }, `Preparing the ${flavor.name} carousel`);
    await ctx.save({ container_id: String(parent.id) });
    return true;
  }

  const params: Record<string, string> = kind === "text" ? { media_type: "TEXT" } : await mediaParams(ctx, flavor, bundle.media[0], false);
  if (caption) params[textKey] = caption;
  Object.assign(params, aiLabel(ctx, flavor));
  if (flavor.name === "Instagram" && kind === "reel") {
    Object.assign(params, await reelCover(ctx));
    // A trial reel goes to non-followers first, so it isn't shared to the feed.
    const trial = bundle.options.kind === "instagram" ? bundle.options.trial_reel : undefined;
    if (trial) {
      params.trial_params = JSON.stringify({ graduation_strategy: trial === "auto" ? "SS_PERFORMANCE" : "MANUAL" });
      delete params.share_to_feed;
    }
  }
  const container = await call(ctx, flavor, "POST", flavor.containerPath(userId), params, `Uploading to ${flavor.name}`).catch((error: unknown) => {
    // Instagram limits trial reels to accounts with enough followers and refuses with a
    // permission error (code 10). Its wording comes in the account's language (it has arrived
    // in Russian), so the code decides, with the English wording as a backstop.
    if (params.trial_params && error instanceof PublishError && (error.code === "meta_10" || /trial reel/i.test(error.message))) {
      throw new PublishError("trial_reel_not_eligible", "This Instagram account can't post trial reels yet: Instagram only allows them for accounts with enough followers. Turn off Trial reel and post it as a normal Reel instead.");
    }
    throw error;
  });
  await ctx.save({ container_id: String(container.id) });
  return true;
}

async function findPublished(ctx: StepContext, flavor: Flavor, publishedId?: string) {
  if (publishedId) {
    const media = await call(ctx, flavor, "GET", `/${publishedId}`, { fields: "permalink" }, `Reading the ${flavor.name} post`).catch(() => ({}) as Record<string, unknown>);
    return { kind: "published" as const, platformId: publishedId, liveUrl: typeof media.permalink === "string" ? media.permalink : undefined };
  }
  // Resuming after a crash: the container says PUBLISHED but the post id was not saved.
  // Take the newest post made since the publish call started.
  const startedAt = Date.parse(String(ctx.checkpoint.publish_started_at)) - 5 * 60_000;
  const list = await call(ctx, flavor, "GET", flavor.listPath(ctx.bundle.account.externalId), { fields: "id,permalink,timestamp", limit: "10" }, `Finding the ${flavor.name} post`);
  const match = (list.data as Array<{ id: string; permalink?: string; timestamp?: string }> | undefined)?.find((m) => !m.timestamp || Date.parse(m.timestamp) >= startedAt);
  return { kind: "published" as const, platformId: match?.id, liveUrl: match?.permalink, note: match ? undefined : `Published on ${flavor.name}; the link could not be found.` };
}

// Waits before each new publish try after "not ready for publishing" (Meta error 9007,
// usually subcode 2207027); after the last one the post fails.
const NOT_READY_WAITS_MS = [15_000, 30_000, 60_000, 120_000, 240_000];
const NOT_READY_TOTAL_MINUTES = Math.round(NOT_READY_WAITS_MS.reduce((a, b) => a + b, 0) / 60_000);

// The code decides; the wording can come in the account's language, so English is only a backstop.
function notReadyYet(error: unknown): error is PublishError {
  return error instanceof PublishError && (error.code === "meta_9007" || /not ready for publishing/i.test(error.message));
}

function containerAdapter(flavor: Flavor): Adapter {
  return async (ctx) => {
    const { bundle } = ctx;
    if (!ctx.checkpoint.container_id) {
      if (flavor.name === "Instagram") await ctx.reserve("media_publish", 100, 24 * 3600);
      else await ctx.reserve("threads_publish", 250, 24 * 3600);
      const ready = await createContainer(ctx, flavor);
      if (!ready) return { kind: "wait", afterMs: 10_000, message: `${flavor.name} is processing the carousel videos.` };
    }
    const containerId = String(ctx.checkpoint.container_id);
    const { status, detail } = await containerStatus(ctx, flavor, containerId).catch((error) => {
      // Threads text containers are not always readable; give them a moment, then publish.
      if (flavor.name === "Threads" && bundle.options.kind === "threads" && bundle.options.media_type === "text") return { status: "FINISHED", detail: "" };
      throw error;
    });

    if (status === "PUBLISHED") return findPublished(ctx, flavor, ctx.checkpoint.published_id as string | undefined);
    if (status === "ERROR") throw new PublishError("container_failed", `${flavor.name} could not process the media: ${detail || "unknown error"}.`);
    if (status === "EXPIRED") {
      // The container expired before publishing; nothing was posted. Start over.
      await ctx.save({ container_id: null, children: null, publish_started_at: null });
      throw new PublishError("container_expired", `${flavor.name} discarded the upload before it was published; trying again.`, true);
    }
    if (status !== "FINISHED") return { kind: "wait", afterMs: 10_000, message: `${flavor.name} is processing the media.` };

    // A container can be published only once, so this call is safe to repeat.
    await ctx.save({ publish_started_at: new Date(ctx.now()).toISOString() });
    let published: Record<string, unknown>;
    try {
      published = await call(ctx, flavor, "POST", flavor.publishPath(bundle.account.externalId), { creation_id: containerId }, `Publishing to ${flavor.name}`);
    } catch (error) {
      if (!notReadyYet(error)) throw error;
      // Instagram sometimes says the media isn't ready (9007) just after the container turned
      // FINISHED. Nothing was posted: wait a little longer each time and try the same container
      // again. The next step re-reads its status first, so a container that did publish is
      // found rather than posted twice.
      const tries = Number(ctx.checkpoint.not_ready_tries ?? 0);
      if (tries >= NOT_READY_WAITS_MS.length) {
        throw new PublishError(error.code, `${flavor.name} still said the media wasn't ready to publish after waiting about ${NOT_READY_TOTAL_MINUTES} minutes, so nothing was posted.`);
      }
      await ctx.save({ not_ready_tries: tries + 1 });
      return { kind: "wait", afterMs: NOT_READY_WAITS_MS[tries], message: `${flavor.name} is getting the media ready to publish.` };
    }
    await ctx.save({ published_id: String(published.id) });
    return findPublished(ctx, flavor, String(published.id));
  };
}

export const publishInstagram = containerAdapter(IG);
export const publishThreads = containerAdapter(THREADS);
