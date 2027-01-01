import { callServer, loadViewer } from "@/lib/beta/workspace";
import { getMediaLinks } from "../create/actions";
import { MediaView, type LibraryItem } from "./media-view";

export const metadata = { title: "Media · Post Social" };

type Row = {
  id: string;
  status: string;
  display_name: string | null;
  file_name: string;
  media_type: "image" | "video";
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  failure_reason: string | null;
  hidden_from_library_at: string | null;
  created_at: string;
  actors: { kind: string; display_name: string } | null;
};

export default async function MediaPage({ searchParams }: { searchParams: Promise<{ hidden?: string; upload?: string }> }) {
  const { hidden, upload } = await searchParams;
  const showHidden = hidden === "1";
  // ?upload=1: the link an AI agent hands over when it can't send a file itself
  // (request_upload_link). The page opens ready for the file, also after signing in.
  const forAgent = upload === "1" && !showHidden;
  const { workspace } = await loadViewer(forAgent ? "/beta/media?upload=1" : "/beta/media");
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;

  const page = await callServer<{ media: Array<Row & { used: number }> }>("media_page", { workspace_id: workspace.id, hidden: showHidden });
  const rows = page?.media ?? [];
  const linkSet = await getMediaLinks(workspace.id, rows.filter((r) => r.status === "ready").map((r) => r.id));

  const items: LibraryItem[] = rows.map((r) => ({
    id: r.id,
    status: r.status,
    name: r.display_name ?? r.file_name,
    type: r.media_type,
    mime: r.mime_type,
    size: Number(r.size_bytes),
    width: r.width,
    height: r.height,
    duration: r.duration_seconds === null ? null : Number(r.duration_seconds),
    failure: r.failure_reason,
    hidden: Boolean(r.hidden_from_library_at),
    createdAt: r.created_at,
    by: r.actors ? { kind: r.actors.kind, name: r.actors.display_name } : null,
    usedIn: r.used,
    url: linkSet.links[r.id] ?? null,
    poster: linkSet.posters[r.id] ?? null,
  }));

  return <MediaView workspaceId={workspace.id} items={items} showHidden={showHidden} loadError={!page} canEdit={workspace.role !== "reviewer"} forAgent={forAgent} />;
}
