// Shared shapes for publishing. Each platform adapter is a resumable step function: it reads
// the job's checkpoint to see how far it got, does the next step, saves progress BEFORE any
// call that cannot be undone, and returns either "published" or "check again later".
import type { RelayCopy } from "./relay";
import { parseJson } from "../json";
import type { Platform } from "../../../backend/lib/connections/platforms";
import type { DestinationOptions, MediaFacts } from "../../../backend/lib/publishing/validate";

export class PublishError extends Error {
  constructor(
    public code: string,
    message: string,
    public retryable = false,
    public retryAt?: Date,
    // The account's access was rejected: flag it so the person reconnects.
    public reconnect = false,
  ) {
    super(message);
  }
}

// Saving null removes a key.
export type Checkpoint = Record<string, unknown> & { publish_started_at?: string | null };

export type PublishMedia = MediaFacts & { storage_key: string; url: string };

export type Bundle = {
  jobId: string;
  workspaceId: string;
  postId: string;
  destinationId: string;
  platform: Platform;
  options: DestinationOptions;
  caption: string;
  account: { id: string; externalId: string; handle: string; displayName: string; scopes: string[]; capabilities: Record<string, unknown> };
  media: PublishMedia[];
  // The library image chosen as the video cover (options.cover_media_id), when it still exists.
  cover?: PublishMedia;
  // Notes found while loading (e.g. the cover image was removed).
  notes?: string[];
};

export type StepResult =
  // profile: account details the platform revealed while posting (e.g. YouTube's channel
  // name, which the upload-only permission cannot read at sign-in).
  // drafted: handed to the person's drafts on the platform (TikTok inbox), not yet public.
  | { kind: "published"; platformId?: string; liveUrl?: string; note?: string; drafted?: boolean; profile?: { displayName: string } }
  | { kind: "wait"; afterMs: number; message?: string };

export type StepContext = {
  bundle: Bundle;
  checkpoint: Checkpoint;
  // Saves progress; merged into the checkpoint. Throws if this worker lost the job.
  save: (patch: Checkpoint) => Promise<void>;
  token: () => Promise<string>;
  // Everything saved for the account, renewed if needed (Bluesky needs its DPoP key and server).
  session?: () => Promise<Record<string, unknown> & { accessToken: string }>;
  http: typeof fetch;
  // Counts one call against a platform limit; throws a retryable PublishError when full.
  reserve: (operation: string, limit: number, windowSeconds: number) => Promise<void>;
  // X only: charges the post to the workspace against its monthly X cap; throws when the
  // cap is reached. release() undoes it when X refused the post.
  chargeX?: { reserve: (withLink: boolean) => Promise<void>; release: () => Promise<void> };
  // Keeps the job's lease alive during long uploads.
  renewLease: () => Promise<void>;
  // Copies a stored file into an upload session from Cloudflare instead of from here
  // (relay.ts). Absent when the relay isn't set up.
  relay?: RelayCopy;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  // TikTok photo posts: makes each photo's TikTok-ready copy and returns the links TikTok
  // fetches them from (worker/src/publish/tiktok-photos.ts).
  tiktokPhotoLinks?: (photos: PublishMedia[], onEach?: () => Promise<void>) => Promise<string[]>;
  // Instagram photos: the link Instagram fetches each from, a fitted JPEG copy when the
  // photo is outside Instagram's shape or format (worker/src/publish/instagram-photos.ts).
  instagramPhotoLink?: (photo: PublishMedia) => Promise<string>;
  // Video covers (covers.ts): the cover image as a JPEG (bytes + signed link), and a still of
  // the video at a moment. Absent when not applicable.
  cover?: { image?: () => Promise<{ bytes: Uint8Array<ArrayBuffer>; link: string }>; frame: (ms: number) => Promise<Uint8Array<ArrayBuffer>> };
  // Plain-language notes added to the result (e.g. a cover the platform didn't accept).
  notes: string[];
};

export type Adapter = (ctx: StepContext) => Promise<StepResult>;

const TRANSIENT_META_CODES = new Set([1, 2, 4, 17, 32, 341, 368, 613, 80001, 80002]);

// Reads a platform JSON response and turns errors into PublishErrors with the right
// retry behaviour.
export async function platformJson(response: Response, what: string): Promise<Record<string, any>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const text = await response.text();
  let body: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    body = text ? (parseJson(text) as typeof body) : {};
  } catch {
    // keep empty
  }
  const error = body.error as { code?: number | string; message?: string; error_user_msg?: string; is_transient?: boolean } | undefined;
  const failed = !response.ok || (error && error.code !== "ok");
  if (!failed) return body;
  const code = typeof error?.code === "number" ? error.code : undefined;
  const message = error?.error_user_msg ?? error?.message ?? `${what} failed (${response.status}).`;
  if (response.status === 401 || code === 190 || error?.code === "access_token_invalid") {
    throw new PublishError("access_expired", `${what} was refused because the account's access expired. Reconnect the account and try again.`, false, undefined, true);
  }
  const transient = response.status === 429 || response.status >= 500 || error?.is_transient === true || (code !== undefined && TRANSIENT_META_CODES.has(code)) || error?.code === "rate_limit_exceeded";
  throw new PublishError(code !== undefined ? `meta_${code}` : typeof error?.code === "string" ? error.code : `http_${response.status}`, `${what} failed: ${message}`, transient);
}

export const MINUTE = 60_000;
