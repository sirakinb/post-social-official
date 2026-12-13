import type { Metadata } from "next";
import Link from "next/link";
import { callServer, loadViewer } from "@/lib/beta/workspace";
import { getVideo, listPlaylists } from "../actions";
import { VideoEditor, type ThumbnailChoice } from "./video-editor";

export const metadata: Metadata = { title: "Edit video" };

type MediaRow = { id: string; status: string; display_name: string | null; file_name: string; media_type: string; mime_type: string; size_bytes: string | number };

// One YouTube video, with everything about it that an app may change.
export default async function VideoPage({ params }: { params: Promise<{ accountId: string; videoId: string }> }) {
  const { accountId, videoId } = await params;
  const { workspace } = await loadViewer(`/beta/accounts/${accountId}/videos/${videoId}`);
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;
  const target = { workspaceId: workspace.id, accountId, videoId };
  const [video, playlists, media] = await Promise.all([
    getVideo(target),
    listPlaylists(target),
    callServer<{ media: MediaRow[] }>("media_page", { workspace_id: workspace.id, hidden: false }),
  ]);
  if (!video.ok) {
    return (
      <div className="flex flex-col gap-3 px-4 pt-5 sm:px-8">
        <Link href={`/beta/accounts/${accountId}/videos`} className="text-xs text-ps-muted hover:text-ps-text">← Videos</Link>
        <p role="alert" className="m-0 rounded-lg border border-ps-failed/30 bg-ps-failed/[0.08] px-3 py-2 text-ps-failed-text">{video.error}</p>
      </div>
    );
  }
  // A thumbnail has to be a JPEG or PNG of at most 10 MB.
  const images: ThumbnailChoice[] = (media?.media ?? [])
    .filter((m) => m.status === "ready" && m.media_type === "image" && ["image/jpeg", "image/png"].includes(m.mime_type) && Number(m.size_bytes) <= 10 * 1024 * 1024)
    .map((m) => ({ id: m.id, name: m.display_name ?? m.file_name }));
  return <VideoEditor {...target} video={video.data.video} playlists={playlists.ok ? playlists.data.playlists : null} images={images} canEdit={workspace.role !== "reviewer"} />;
}
