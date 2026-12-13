// Lists for API and MCP callers. (The web app reads these through row-level security; keys
// have no database session, so the server reads on their behalf, scoped to the workspace.)
import { ApiError, membership, requireUuid, type Caller, type Sql } from "../access";
import { withHandle } from "../connections/handles";
import { DISPLAY_NAMES, PLATFORMS, currentCapabilities, type Platform } from "../connections/platforms";
import { mediaForPosts } from "../media/links";
import type { R2 } from "../media/r2";
import { publicAsset, type AssetRow } from "../media/service";
import { publishedAtSql } from "../publishing/published";

const POST_STATUSES = ["draft", "awaiting_approval", "approved", "scheduled", "processing", "published", "partially_published", "failed", "cancelled"];

export function page(input: { limit?: unknown; offset?: unknown }, max = 100) {
  const limit = input.limit === undefined ? 25 : Number(input.limit);
  const offset = input.offset === undefined ? 0 : Number(input.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > max) throw new ApiError(400, `limit must be a whole number from 1 to ${max}.`);
  if (!Number.isInteger(offset) || offset < 0 || offset > 100_000) throw new ApiError(400, "offset must be a whole number of 0 or more.");
  return { limit, offset };
}

function platformFilter(value: unknown): Platform | null {
  if (value === undefined || value === null || value === "") return null;
  if (!PLATFORMS.includes(value as Platform)) throw new ApiError(400, `platform must be one of: ${PLATFORMS.join(", ")}.`);
  return value as Platform;
}

// Saved profile pictures are stored as an address on our site (/api/avatars/...); AI apps
// get the full link.
const fullLink = (url: unknown, site?: string) => (typeof url === "string" && url.startsWith("/") ? (site ? `${site.replace(/\/+$/, "")}${url}` : null) : url ?? null);

export async function listAccounts(sql: Sql, caller: Caller, input: { workspace_id: string; platform?: unknown; profile_id?: unknown }, site?: string) {
  await membership(sql, caller, input.workspace_id, false);
  const platform = platformFilter(input.platform);
  // A profile id, or "none" for accounts in no profile.
  const profile = input.profile_id === undefined || input.profile_id === null || input.profile_id === "" ? null : input.profile_id === "none" ? "none" : requireUuid(input.profile_id, "Profile");
  const rows = await sql<Record<string, unknown> & { platform: Platform; policy: string }>(
    `SELECT a.id, a.platform, a.handle, a.display_name, a.avatar_url, a.health, a.health_reason, a.capabilities,
            coalesce(a.approval_policy_override, w.default_approval_policy) AS policy, a.created_at, a.tiktok_delivery,
            a.profile_id, pr.name AS profile_name
     FROM public.connected_accounts a JOIN public.workspaces w ON w.id = a.workspace_id
     LEFT JOIN public.profiles pr ON pr.id = a.profile_id
     WHERE a.workspace_id = $1 AND ($2::text IS NULL OR a.platform = $2)
       AND ($3::text IS NULL OR ($3 = 'none' AND a.profile_id IS NULL) OR a.profile_id::text = $3)
     ORDER BY a.platform, a.display_name`,
    [input.workspace_id, platform, profile],
  );
  return {
    accounts: rows.map(({ policy, tiktok_delivery, ...row }) => ({
      ...row,
      // How AI posts reach a TikTok account: direct, or the TikTok inbox first.
      ...(row.platform === "tiktok" ? { tiktok_delivery } : {}),
      capabilities: currentCapabilities(row.platform, row.capabilities as Record<string, unknown> | null),
      avatar_url: fullLink(row.avatar_url, site),
      platform_name: DISPLAY_NAMES[row.platform],
      ...(policy === "autonomous" ? {} : { approval: "AI posts wait for approval in Post Social (this account is set to ask first)" }),
    })),
  };
}

// Each post says when it first went out (published_at: its earliest destination's publish
// time), each destination's live link and publish time, and the post's media with
// temporary view links, so reports need no second lookup.
export async function listPosts(sql: Sql, r2: Pick<R2, "presignGet">, caller: Caller, input: { workspace_id: string; status?: unknown; platform?: unknown; limit?: unknown; offset?: unknown }) {
  await membership(sql, caller, input.workspace_id, false);
  const { limit, offset } = page(input);
  const status = input.status === undefined || input.status === "" ? null : String(input.status);
  if (status && !POST_STATUSES.includes(status)) throw new ApiError(400, `status must be one of: ${POST_STATUSES.join(", ")}.`);
  const platform = platformFilter(input.platform);
  const rows = await sql<Record<string, unknown> & { id: string }>(
    `SELECT p.id, p.status, left(p.caption, 280) AS caption, p.scheduled_at, p.created_at, p.updated_at,
            coalesce(act.display_name, 'Unknown') AS created_by, p.entry_point AS created_via,
            (SELECT min(${publishedAtSql("d")}) FROM public.destinations d WHERE d.post_id = p.id) AS published_at,
            (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'id', d.id, 'account_id', d.connected_account_id, 'account', a.display_name, 'account_handle', a.handle, 'platform', d.platform,
                'status', d.status, 'live_url', d.live_url, 'published_at', ${publishedAtSql("d")},
                'error', d.error_message) ORDER BY d.created_at), '[]'::jsonb)
             FROM public.destinations d JOIN public.connected_accounts a ON a.id = d.connected_account_id
             WHERE d.post_id = p.id) AS destinations
     FROM public.posts p LEFT JOIN public.actors act ON act.id = p.actor_id
     WHERE p.workspace_id = $1 AND ($2::text IS NULL OR p.status = $2)
       AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM public.destinations d WHERE d.post_id = p.id AND d.platform = $3))
     ORDER BY coalesce(p.scheduled_at, p.created_at) DESC, p.id
     LIMIT $4 OFFSET $5`,
    [input.workspace_id, status, platform, limit + 1, offset],
  );
  const posts = rows.slice(0, limit);
  const media = await mediaForPosts(sql, r2, input.workspace_id, posts.map((p) => p.id));
  return {
    posts: posts.map((p) => ({ ...p, destinations: (p.destinations as Array<Record<string, unknown>>).map(withHandle), media: media.get(p.id) ?? [] })),
    has_more: rows.length > limit,
    limit,
    offset,
  };
}

// Per-destination outcomes: one post's, or the most recent across the workspace.
export async function listResults(sql: Sql, caller: Caller, input: { workspace_id: string; post_id?: string; limit?: unknown; offset?: unknown }) {
  await membership(sql, caller, input.workspace_id, false);
  const { limit, offset } = page(input);
  const rows = await sql<Record<string, unknown>>(
    `SELECT d.post_id, d.id AS destination_id, d.platform, a.display_name AS account, a.handle AS account_handle, d.status, d.live_url,
            d.error_code, d.error_message, d.updated_at
     FROM public.destinations d JOIN public.connected_accounts a ON a.id = d.connected_account_id
     WHERE d.workspace_id = $1 AND ($2::uuid IS NULL OR d.post_id = $2)
       AND d.status IN ('published', 'failed', 'processing', 'queued', 'scheduled', 'cancelled')
     ORDER BY d.updated_at DESC, d.id
     LIMIT $3 OFFSET $4`,
    [input.workspace_id, input.post_id ?? null, limit + 1, offset],
  );
  return { results: rows.slice(0, limit).map(withHandle), has_more: rows.length > limit, limit, offset };
}

export async function listMedia(sql: Sql, caller: Caller, input: { workspace_id: string; media_type?: unknown; include_hidden?: unknown; limit?: unknown; offset?: unknown }) {
  await membership(sql, caller, input.workspace_id, false);
  const { limit, offset } = page(input);
  const mediaType = input.media_type === undefined || input.media_type === "" ? null : String(input.media_type);
  if (mediaType && mediaType !== "image" && mediaType !== "video") throw new ApiError(400, "media_type must be image or video.");
  const rows = await sql<AssetRow>(
    `SELECT * FROM public.media_assets
     WHERE workspace_id = $1 AND status <> 'uploading' AND ($2::text IS NULL OR media_type = $2)
       AND ($3::boolean OR hidden_from_library_at IS NULL)
     ORDER BY created_at DESC, id
     LIMIT $4 OFFSET $5`,
    [input.workspace_id, mediaType, input.include_hidden === true || input.include_hidden === "true", limit + 1, offset],
  );
  return { media: rows.slice(0, limit).map(publicAsset), has_more: rows.length > limit, limit, offset };
}
