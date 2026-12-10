import type { Metadata } from "next";
import { callServer, loadViewer } from "@/lib/beta/workspace";
import { listVideos } from "./actions";
import { VideosView } from "./videos-view";

export const metadata: Metadata = { title: "Videos" };

// Every video on a connected YouTube channel, whatever its age and wherever it was uploaded.
// Opened from the channel on the Accounts page; a video opens its editor.
export default async function VideosPage({ params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  const { workspace } = await loadViewer(`/beta/accounts/${accountId}/videos`);
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;
  const channel = { workspaceId: workspace.id, accountId };
  const [first, page] = await Promise.all([
    listVideos(channel),
    callServer<{ accounts: Array<{ id: string; display_name: string }> }>("accounts_page", { workspace_id: workspace.id }),
  ]);
  const name = page?.accounts.find((a) => a.id === accountId)?.display_name ?? "YouTube channel";
  return (
    <VideosView
      {...channel}
      channelName={name}
      initial={first.ok ? first.data.videos : []}
      nextCursor={first.ok ? first.data.next_cursor : null}
      loadError={first.ok ? null : first.error}
      canEdit={workspace.role !== "reviewer"}
    />
  );
}
