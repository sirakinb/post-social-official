import { callServer, loadViewer } from "@/lib/beta/workspace";
import { pageReadsViaApi } from "@/lib/sign-in/rules";
import type { ComposerAccount, ComposerMedia, ComposerProfile, Cover, Platform, PlatformChoice } from "@/lib/beta/composer-model";
import { getMediaLinks } from "./actions";
import { Composer, type EditingPost } from "./composer";

export const metadata = { title: "Create · Post Social" };

const PLATFORMS: Platform[] = ["instagram", "facebook", "threads", "youtube", "tiktok", "linkedin", "bluesky", "x"];
const EDITABLE = ["draft", "awaiting_approval", "approved", "scheduled"];

type MediaRow = { id: string; display_name: string | null; file_name: string; media_type: "image" | "video"; width: number | null; height: number | null; duration_seconds: number | null };

export default async function CreatePage({ searchParams }: { searchParams: Promise<{ post?: string; media?: string }> }) {
  const { post: postId, media: startMedia } = await searchParams;
  const { workspace, client } = await loadViewer("/beta/create");
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;
  if (workspace.role === "reviewer") return <p className="p-8 text-ps-muted">Reviewers can see posts but not create them.</p>;

  const UUID = /^[0-9a-f-]{36}$/i;
  type AccountRow = { id: string; platform: string; handle: string; display_name: string; avatar_url: string | null; capabilities: { caption_max_chars?: number; video_max_seconds?: number } | null; profile_id?: string | null; youtube_manage?: boolean | null };
  type PostRow = { id: string; status: string; caption: string; scheduled_at: string | null; destinations: Array<{ connected_account_id: string; platform: Platform; options: Record<string, unknown> }>; post_media: Array<{ position: number; media_asset_id: string }> };
  type PendingRow = { id: string; display_name: string | null; file_name: string };
  // Everything the composer starts from, through our API in one read. Null while the pages
  // still read straight from the database with the person's InsForge session (below).
  const viaApi = pageReadsViaApi()
    ? ((await callServer<{ accounts: AccountRow[]; media: MediaRow[]; profiles: ComposerProfile[]; post: PostRow | null; pending_media: PendingRow | null }>("composer_page", {
        workspace_id: workspace.id,
        ...(postId && UUID.test(postId) ? { post_id: postId } : {}),
        ...(startMedia && UUID.test(startMedia) ? { media_id: startMedia } : {}),
      })) ?? { accounts: [], media: [], profiles: [], post: null, pending_media: null })
    : null;
  const fromDatabase = async () => {
    const ACCOUNT_COLUMNS = "id, platform, handle, display_name, avatar_url, health, capabilities";
    const accountsQuery = (columns: string) => client.database.from("connected_accounts").select(columns).eq("workspace_id", workspace.id).neq("health", "disconnected").order("platform");
    const [withProfiles, { data: mediaRows }, profilesResult] = await Promise.all([
      accountsQuery(`${ACCOUNT_COLUMNS}, profile_id`),
      client.database
        .from("media_assets")
        .select("id, display_name, file_name, media_type, width, height, duration_seconds")
        .eq("workspace_id", workspace.id)
        .eq("status", "ready")
        .is("hidden_from_library_at", null)
        .order("created_at", { ascending: false })
        .limit(48),
      client.database.from("profiles").select("id, name, color").eq("workspace_id", workspace.id),
    ]);
    // Before the profiles migration reaches an environment, read accounts without them.
    const { data: accountRows } = profilesResult.error || withProfiles.error ? await accountsQuery(ACCOUNT_COLUMNS) : withProfiles;
    const profiles = ((profilesResult.error ? [] : profilesResult.data ?? []) as ComposerProfile[]).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    return { accountRows: (accountRows ?? []) as unknown as AccountRow[], mediaRows: (mediaRows ?? []) as MediaRow[], profiles };
  };
  const { accountRows, mediaRows, profiles } = viaApi
    ? { accountRows: viaApi.accounts, mediaRows: viaApi.media, profiles: [...viaApi.profiles].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })) }
    : await fromDatabase();

  const accounts: ComposerAccount[] = accountRows
    .filter((a) => PLATFORMS.includes(a.platform as Platform))
    .map((a) => ({
      id: a.id,
      platform: a.platform as Platform,
      name: a.display_name,
      handle: a.handle,
      avatarUrl: a.avatar_url,
      captionMax: a.capabilities?.caption_max_chars ?? null,
      videoMaxSeconds: a.capabilities?.video_max_seconds ?? null,
      profileId: a.profile_id ?? null,
      youtubeManage: a.youtube_manage === true,
    }));

  // Editing an existing post (from Calendar or Home).
  let editing: EditingPost | null = null;
  if (postId && UUID.test(postId)) {
    const row = viaApi
      ? viaApi.post
      : ((
          await client.database
            .from("posts")
            .select("id, status, caption, scheduled_at, destinations(connected_account_id, platform, options), post_media(position, media_asset_id)")
            .eq("id", postId)
            .eq("workspace_id", workspace.id)
            .maybeSingle()
        ).data as PostRow | null);
    if (row && EDITABLE.includes(row.status)) {
      editing = {
        id: row.id,
        status: row.status,
        caption: row.caption,
        scheduledAt: row.scheduled_at,
        mediaIds: [...row.post_media].sort((a, b) => a.position - b.position).map((m) => m.media_asset_id),
        accounts: row.destinations.map((d) => ({ accountId: d.connected_account_id, choice: choiceFromOptions(d.platform, d.options) })),
        cover: coverFromOptions(row.destinations.map((d) => d.options)),
      };
    }
  }

  const library = mediaRows.map(toComposerMedia);
  const coverId = editing?.cover?.kind === "image" ? editing.cover.mediaId : null;
  const missing = editing ? [...editing.mediaIds, ...(coverId ? [coverId] : [])].filter((id) => !library.some((m) => m.id === id)) : [];
  if (missing.length) {
    const rows = viaApi
      ? ((await callServer<{ media: MediaRow[] }>("media_by_ids", { workspace_id: workspace.id, ids: missing }))?.media ?? [])
      : (((await client.database.from("media_assets").select("id, display_name, file_name, media_type, width, height, duration_seconds").in("id", missing)).data ?? []) as MediaRow[]);
    library.push(...rows.map(toComposerMedia));
  }
  const { links, posters } = await getMediaLinks(workspace.id, library.map((m) => m.id));
  for (const m of library) {
    m.url = links[m.id] ?? null;
    m.poster = posters[m.id] ?? null;
  }

  const initialMedia = !editing && startMedia && UUID.test(startMedia) && library.some((m) => m.id === startMedia) ? [startMedia] : [];
  // A file still being checked (just sent from the iPhone Shortcut): Create waits for it.
  let waitFor: { id: string; name: string } | null = null;
  if (!editing && startMedia && UUID.test(startMedia) && !initialMedia.length) {
    const row = viaApi
      ? viaApi.pending_media
      : ((await client.database.from("media_assets").select("id, display_name, file_name, status").eq("id", startMedia).eq("workspace_id", workspace.id).in("status", ["uploading", "processing"]).maybeSingle()).data as PendingRow | null);
    if (row) waitFor = { id: row.id, name: row.display_name ?? row.file_name };
  }
  return <Composer workspaceId={workspace.id} accounts={accounts} profiles={profiles} library={library} editing={editing} initialMedia={initialMedia} waitFor={waitFor} />;
}

function toComposerMedia(m: MediaRow): ComposerMedia {
  return { id: m.id, name: m.display_name ?? m.file_name, type: m.media_type, width: m.width, height: m.height, duration: m.duration_seconds === null ? null : Number(m.duration_seconds), url: null, poster: null };
}

function choiceFromOptions(platform: Platform, o: Record<string, unknown>): PlatformChoice {
  const str = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : undefined);
  switch (platform) {
    case "instagram":
      return { mediaType: str("media_type"), caption: str("caption"), trialReel: str("trial_reel") === "manual" || str("trial_reel") === "auto" ? (str("trial_reel") as "manual" | "auto") : undefined, aiGenerated: o.ai_generated === true ? true : undefined };
    case "facebook":
      return { mediaType: str("media_type"), caption: str("message"), link: str("link"), title: str("title"), aiGenerated: o.ai_generated === true ? true : undefined };
    case "threads":
      return { mediaType: str("media_type"), caption: str("text"), aiGenerated: o.ai_generated === true ? true : undefined };
    case "linkedin":
      return { caption: str("text"), title: str("title") };
    case "bluesky":
    case "x":
      return { caption: str("text") };
    case "youtube":
      return {
        mediaType: str("media_type"),
        title: str("title"),
        caption: str("description"),
        privacy: (str("privacy_status") as PlatformChoice["privacy"]) ?? "public",
        tags: Array.isArray(o.tags) ? o.tags.filter((t) => typeof t === "string").join(", ") : undefined,
        category: str("category"),
        madeForKids: o.made_for_kids === true ? true : undefined,
        notifySubscribers: o.notify_subscribers === false ? false : undefined,
        playlistId: str("playlist_id"),
        publishAt: str("publish_at"),
        syntheticMedia: o.contains_synthetic_media === true ? true : undefined,
        paidPromotion: o.paid_promotion === true ? true : undefined,
      };
    case "tiktok":
      return {
        tiktok: {
          mode: o.delivery_mode === "direct" ? "direct" : "inbox",
          privacyLevel: str("privacy_level") ?? "",
          comments: o.comments_enabled === true,
          duet: o.duet_enabled === true,
          stitch: o.stitch_enabled === true,
          disclose: o.disclose_your_brand === true || o.disclose_branded_content === true,
          yourBrand: o.disclose_your_brand === true,
          brandedContent: o.disclose_branded_content === true,
          aiGenerated: o.ai_generated === true,
          title: str("title") ?? "",
        },
      };
  }
}

// The post's cover, from whichever destination carries it (the composer sets the same cover
// on every destination that supports it).
function coverFromOptions(all: Array<Record<string, unknown>>): Cover {
  for (const o of all) {
    if (typeof o.cover_media_id === "string") return { kind: "image", mediaId: o.cover_media_id };
    if (typeof o.cover_time_ms === "number") return { kind: "frame", ms: o.cover_time_ms };
  }
  return { kind: "default" };
}
