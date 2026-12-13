import { Card } from "@/components/beta/ui";
import { callServer, loadViewer } from "@/lib/beta/workspace";
import { AddWebhook, ConnectBeehiiv, ConnectMailchimp } from "./connect";
import { IntegrationList } from "./integration-list";
import type { IntegrationRow } from "./types";

export const metadata = { title: "Integrations · Post Social" };

// Settings → Integrations: the tools this workspace sends the emails its automations collect to.
// What the Integrations page says when the person comes back from Mailchimp
// (src/app/oauth/mailchimp/callback/route.ts).
const MAILCHIMP_RESULT: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Mailchimp is connected. Open an automation, turn on “Ask for their email” and choose it." },
  cancelled: { ok: false, text: "Mailchimp wasn’t connected. Press Connect Mailchimp to try again." },
  expired: { ok: false, text: "That Mailchimp sign-in ran out of time, or the account has no audience yet. Press Connect Mailchimp to try again." },
  failed: { ok: false, text: "Mailchimp couldn’t be connected just now. Try again, and if it keeps happening, contact support." },
};

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ workspace?: string; mailchimp?: string }> }) {
  const params = await searchParams;
  const { workspace } = await loadViewer("/beta/integrations", params.workspace);
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;
  const data = await callServer<{ integrations: IntegrationRow[]; available?: { mailchimp?: boolean } }>("integrations", { workspace_id: workspace.id });
  const result = params.mailchimp ? MAILCHIMP_RESULT[params.mailchimp] : undefined;
  const integrations = data?.integrations ?? [];
  const canEdit = workspace.role !== "reviewer";

  return (
    <div className="flex w-full max-w-[880px] flex-col px-4 sm:px-8 pb-12 pt-6">
      <h1 className="m-0 text-lg font-medium">Integrations</h1>
      <p className="mt-1 text-ps-muted">Send the emails your automations collect to the tools you already use.</p>

      {result && <p role={result.ok ? "status" : "alert"} className={result.ok ? "mt-5 rounded-lg border border-ps-line-strong px-4 py-3 text-sm text-ps-text" : "mt-5 rounded-lg border border-ps-failed/40 px-4 py-3 text-sm text-ps-failed-text"}>{result.text}</p>}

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
              {data.available?.mailchimp && <ConnectMailchimp workspaceId={workspace.id} />}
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
