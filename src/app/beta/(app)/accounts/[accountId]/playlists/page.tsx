import type { Metadata } from "next";
import { callServer, loadViewer } from "@/lib/beta/workspace";
import { listPlaylistsInFull } from "../videos/actions";
import { PlaylistsView, type CoverChoice } from "./playlists-view";

export const metadata: Metadata = { title: "Playlists" };

type MediaRow = { id: string; status: string; display_name: string | null; file_name: string; media_type: string; mime_type: string };

// A YouTube channel's playlists: rename one, change who can see it, give it a cover, put its
// videos in order, take one out, or delete the playlist.
export default async function PlaylistsPage({ params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  const { workspace } = await loadViewer(`/beta/accounts/${accountId}/playlists`);
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;
  const channel = { workspaceId: workspace.id, accountId };
  const [playlists, media] = await Promise.all([listPlaylistsInFull(channel), callServer<{ media: MediaRow[] }>("media_page", { workspace_id: workspace.id, hidden: false })]);
  const images: CoverChoice[] = (media?.media ?? [])
    .filter((m) => m.status === "ready" && m.media_type === "image" && ["image/jpeg", "image/png"].includes(m.mime_type))
    .map((m) => ({ id: m.id, name: m.display_name ?? m.file_name }));
  return <PlaylistsView {...channel} initial={playlists.ok ? playlists.data.playlists : []} loadError={playlists.ok ? null : playlists.error} images={images} canEdit={workspace.role !== "reviewer"} />;
}
