// Facebook Pages: text, link, image, Reels and Page videos. Text, link, image and video
// posts are a single call, so before making it the start time is saved; if the worker
// crashes, the retry looks for the post on the Page instead of posting again.
import { captionFor, type FacebookOptions } from "../../../backend/lib/publishing/validate";
import { PublishError, platformJson, type Adapter, type StepContext } from "./types";

const GRAPH = "https://graph.facebook.com/v25.0";

async function graph(ctx: StepContext, method: "GET" | "POST", path: string, params: Record<string, string>, what: string) {
  const token = await ctx.token();
  const url = new URL(GRAPH + path);
  if (method === "GET") {
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set("access_token", token);
    return platformJson(await ctx.http(url), what);
  }
  return platformJson(await ctx.http(url, { method: "POST", body: new URLSearchParams({ ...params, access_token: token }) }), what);
}

const sinceParam = (ctx: StepContext) => String(Math.floor(Date.parse(String(ctx.checkpoint.publish_started_at)) / 1000) - 300);

// After a crash during a single-call publish: did it reach the Page?
async function findOnPage(ctx: StepContext, edge: "feed" | "photos" | "videos", text: string) {
  const pageId = ctx.bundle.account.externalId;
  const fields = edge === "feed" ? "id,message,created_time" : edge === "photos" ? "id,name,created_time" : "id,description,created_time";
  const params: Record<string, string> = { fields, limit: "25", since: sinceParam(ctx) };
  if (edge === "photos") params.type = "uploaded";
  const list = await graph(ctx, "GET", `/${pageId}/${edge}`, params, "Checking the Page for the post");
  const items = (list.data ?? []) as Array<Record<string, string>>;
  return items.find((item) => (item.message ?? item.name ?? item.description ?? "") === text);
}

const postUrl = (id: string) => `https://www.facebook.com/${id}`;

async function single(ctx: StepContext, options: FacebookOptions, caption: string): Promise<{ id: string; videoId?: string } | "recheck"> {
  const pageId = ctx.bundle.account.externalId;
  if (ctx.checkpoint.publish_started_at && !ctx.checkpoint.post_id) {
    const edge = options.media_type === "image" ? "photos" : options.media_type === "video" ? "videos" : "feed";
    const found = await findOnPage(ctx, edge, caption);
    if (found) {
      await ctx.save({ post_id: found.id });
      return { id: found.id, videoId: edge === "videos" ? found.id : undefined };
    }
    // Not on the Page. A new post can take a moment to appear in the Page's lists, so keep
    // looking for two minutes before concluding the earlier call never posted. Videos can
    // take much longer to appear, so for them we cannot be sure at all.
    if (options.media_type === "video") {
      throw new PublishError("unconfirmed", "The video upload was interrupted and it is not on the Page yet. Check the Page before posting it again.");
    }
    if (ctx.now() - Date.parse(String(ctx.checkpoint.publish_started_at)) < 2 * 60_000) return "recheck";
  }
  await ctx.reserve("page_publish", 180, 3600);
  await ctx.save({ publish_started_at: new Date(ctx.now()).toISOString() });
  if (options.media_type === "image") {
    const result = await graph(ctx, "POST", `/${pageId}/photos`, { url: ctx.bundle.media[0].url, caption, published: "true" }, "Posting the photo to Facebook");
    const id = String(result.post_id ?? result.id);
    await ctx.save({ post_id: id });
    return { id };
  }
  if (options.media_type === "video") {
    const params: Record<string, string> = { file_url: ctx.bundle.media[0].url, description: caption };
    if (options.title) params.title = options.title;
    const result = await graph(ctx, "POST", `/${pageId}/videos`, params, "Uploading the video to Facebook");
    await ctx.save({ post_id: String(result.id), video_id: String(result.id) });
    return { id: String(result.id), videoId: String(result.id) };
  }
  const params: Record<string, string> = { message: caption };
  if (options.media_type === "link" && options.link) params.link = options.link;
  const result = await graph(ctx, "POST", `/${pageId}/feed`, params, "Posting to Facebook");
  await ctx.save({ post_id: String(result.id) });
  return { id: String(result.id) };
}

// Right after a Reel or video is published, Facebook can briefly answer "Object ... does not
// exist" (error 100) when asked about it, though the post is fine and goes live (2026-10-29).
// For the first ten minutes after publishing, that answer means "not ready yet", not failed.
export const NOT_FOUND_GRACE_MS = 10 * 60_000;

function notFoundYet(ctx: StepContext, error: unknown) {
  if (!(error instanceof PublishError) || error.code !== "meta_100") return false;
  const started = Date.parse(String(ctx.checkpoint.publish_started_at ?? ""));
  return Number.isFinite(started) && ctx.now() - started < NOT_FOUND_GRACE_MS;
}

// Facebook processes videos after upload; wait until it is ready or fails.
async function videoReady(ctx: StepContext, videoId: string, reel: boolean) {
  let body: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    body = await graph(ctx, "GET", `/${videoId}`, { fields: "status" }, "Checking the Facebook video");
  } catch (error) {
    if (notFoundYet(ctx, error)) return false;
    throw error;
  }
  const status = body.status ?? {};
  const video = String(status.video_status ?? "");
  const publishing = String(status.publishing_phase?.status ?? "");
  if (video === "error" || status.processing_phase?.status === "error") {
    const reason = status.processing_phase?.errors?.[0]?.message ?? status.uploading_phase?.errors?.[0]?.message;
    throw new PublishError("video_processing_failed", `Facebook could not process the video${reason ? `: ${reason}` : ""}.`);
  }
  if (reel) return video === "ready" && (publishing === "complete" || publishing === "");
  return video === "ready";
}

// Facebook pulls the file from our link in the background, and can answer the finish call
// with "The video was not uploaded" (error 6000) while it is still doing so; the Reel then
// goes live anyway (2026-11-07). So that answer means "not ready yet": the ready check waits
// for it, and fails with Facebook's own reason if the upload really failed.
async function finishReel(ctx: StepContext, videoId: string, caption: string) {
  // The person's own "made with AI" disclosure: Facebook shows its AI info label on the Reel.
  const aiLabel: Record<string, string> = (ctx.bundle.options as FacebookOptions).ai_generated ? { is_ai_generated: "true" } : {};
  try {
    await graph(ctx, "POST", `/${ctx.bundle.account.externalId}/video_reels`, { upload_phase: "finish", video_id: videoId, video_state: "PUBLISHED", description: caption, ...aiLabel }, "Publishing the Facebook Reel");
  } catch (error) {
    if (!(error instanceof PublishError && error.code === "meta_6000")) throw error;
  }
}

async function reel(ctx: StepContext, caption: string) {
  const pageId = ctx.bundle.account.externalId;
  if (!ctx.checkpoint.video_id) {
    await ctx.reserve("page_publish", 180, 3600);
    const started = await graph(ctx, "POST", `/${pageId}/video_reels`, { upload_phase: "start" }, "Starting the Facebook Reel upload");
    await ctx.save({ video_id: String(started.video_id) });
  }
  const videoId = String(ctx.checkpoint.video_id);
  if (!ctx.checkpoint.uploaded) {
    // Facebook pulls the file from our signed link.
    const token = await ctx.token();
    const response = await ctx.http(`https://rupload.facebook.com/video-upload/v25.0/${videoId}`, {
      method: "POST",
      headers: { Authorization: `OAuth ${token}`, file_url: ctx.bundle.media[0].url },
    });
    const body = await platformJson(response, "Uploading the Facebook Reel");
    if (body.success === false) throw new PublishError("upload_failed", "Facebook did not accept the Reel upload.", true);
    await ctx.save({ uploaded: true });
  }
  if (!ctx.checkpoint.publish_started_at) {
    await ctx.save({ publish_started_at: new Date(ctx.now()).toISOString() });
    await finishReel(ctx, videoId, caption);
  } else {
    // Resuming: if the finish call never landed, the publishing phase has not started. A
    // brief "does not exist" just after publishing is left to the ready check to wait out.
    const body = await graph(ctx, "GET", `/${videoId}`, { fields: "status" }, "Checking the Facebook Reel").catch((error) => {
      if (notFoundYet(ctx, error)) return { status: { publishing_phase: { status: "in_progress" } } };
      throw error;
    });
    if (String(body.status?.publishing_phase?.status ?? "not_started") === "not_started") {
      await finishReel(ctx, videoId, caption);
    }
  }
  return videoId;
}

export const publishFacebook: Adapter = async (ctx) => {
  const options = ctx.bundle.options as FacebookOptions;
  const caption = captionFor(options, ctx.bundle.caption);

  if (options.media_type === "reel") {
    const videoId = await reel(ctx, caption);
    if (!(await videoReady(ctx, videoId, true))) return { kind: "wait", afterMs: 15_000, message: "Facebook is processing the Reel." };
    return { kind: "published", platformId: videoId, liveUrl: `https://www.facebook.com/reel/${videoId}` };
  }

  const post = ctx.checkpoint.post_id
    ? { id: String(ctx.checkpoint.post_id), videoId: ctx.checkpoint.video_id as string | undefined }
    : await single(ctx, options, caption);
  if (post === "recheck") return { kind: "wait", afterMs: 20_000, message: "Checking whether the interrupted post reached the Page." };
  if (options.media_type === "video" && post.videoId) {
    if (!(await videoReady(ctx, post.videoId, false))) return { kind: "wait", afterMs: 15_000, message: "Facebook is processing the video." };
    return { kind: "published", platformId: post.videoId, liveUrl: `https://www.facebook.com/${ctx.bundle.account.externalId}/videos/${post.videoId}` };
  }
  return { kind: "published", platformId: post.id, liveUrl: postUrl(post.id) };
};
