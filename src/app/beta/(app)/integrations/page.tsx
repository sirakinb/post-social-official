import { Card } from "@/components/beta/ui";
import { callServer, loadViewer } from "@/lib/beta/workspace";
import { ConnectBeehiiv, AddWebhook } from "./connect";
import { IntegrationList } from "./integration-list";
import type { IntegrationRow } from "./types";

export const metadata = { title: "Integrations · Post Social" };

// Settings → Integrations: the tools this workspace sends the emails its automations collect to.
export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ workspace?: string }> }) {
  const params = await searchParams;
  const { workspace } = await loadViewer("/beta/integrations", params.workspace);
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;
  const data = await callServer<{ integrations: IntegrationRow[] }>("integrations", { workspace_id: workspace.id });
  const integrations = data?.integrations ?? [];
  const canEdit = workspace.role !== "reviewer";

  return (
    <div className="flex w-full max-w-[880px] flex-col px-4 sm:px-8 pb-12 pt-6">
      <h1 className="m-0 text-lg font-medium">Integrations</h1>
      <p className="mt-1 text-ps-muted">Send the emails your automations collect to the tools you already use.</p>

      {!data ? (
        <Card className="mt-6 p-6">
          <p className="m-0 text-ps-muted">Integrations couldn’t be loaded. Refresh the page, and if it keeps happening, contact support.</p>
        </Card>
      ) : (
        <>
          <IntegrationList integrations={integrations} canEdit={canEdit} />
          {canEdit && (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <ConnectBeehiiv workspaceId={workspace.id} />
              <AddWebhook workspaceId={workspace.id} />
            </div>
          )}
          <p className="mt-6 text-xs leading-relaxed text-ps-subtle">
            To use one, open an automation, turn on “Ask for their email” and choose where each email goes. Emails are always saved in Contacts too.
          </p>
        </>
      )}
    </div>
  );
}
