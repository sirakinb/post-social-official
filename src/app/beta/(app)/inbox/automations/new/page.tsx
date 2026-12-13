import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/beta/ui";
import { callServer, loadViewer } from "@/lib/beta/workspace";
import { pageReadsViaApi } from "@/lib/sign-in/rules";
import { AutomationForm } from "../automation-form";
import type { AccountOption } from "../types";
import type { IntegrationRow } from "../../../integrations/types";

export const metadata = { title: "New automation · Post Social" };

export default async function NewAutomationPage({ searchParams }: { searchParams: Promise<{ workspace?: string }> }) {
  const params = await searchParams;
  const { workspace, client } = await loadViewer("/beta/inbox/automations/new", params.workspace);
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;
  const status = await callServer<{ enabled: boolean }>("inbox_status", { workspace_id: workspace.id });
  if (!status?.enabled || workspace.role === "reviewer") notFound();
  // Automations run on Instagram, Facebook Pages and Threads (the Inbox also lists LinkedIn
  // and YouTube, where a person answers each comment).
  const accounts = pageReadsViaApi()
    ? ((await callServer<{ accounts: Array<AccountOption & { external_account_id?: string }> }>("inbox_accounts", { workspace_id: workspace.id }))?.accounts ?? [])
        .filter((a) => ["instagram", "facebook", "threads"].includes(String(a.platform)))
        .map(({ external_account_id: _, ...a }) => a as AccountOption)
    : (((await client.database.from("connected_accounts").select("id, platform, handle, display_name").eq("workspace_id", workspace.id).in("platform", ["instagram", "facebook", "threads"]).neq("health", "disconnected").order("display_name")).data ?? []) as AccountOption[]);
  const integrations = (await callServer<{ integrations: IntegrationRow[] }>("integrations", { workspace_id: workspace.id }))?.integrations ?? [];
  const back = `/beta/inbox/automations${params.workspace ? `?workspace=${encodeURIComponent(params.workspace)}` : ""}`;

  return (
    <div className="flex w-full max-w-[1180px] flex-col px-4 sm:px-8 pb-12 pt-6">
      <Link href={back} className="text-xs text-ps-subtle hover:text-ps-text">← Automations</Link>
      <h1 className="m-0 mt-2 text-lg font-medium">New automation</h1>
      <p className="mt-1 text-ps-muted">Someone comments your keyword, and they get your DM.</p>
      {accounts.length ? (
        <AutomationForm workspaceId={workspace.id} accounts={accounts} backHref={back} integrations={integrations} />
      ) : (
        <Card className="mt-6 p-8 text-center">
          <p className="m-0 text-[15px] font-medium">Connect an Instagram, Facebook or Threads account first</p>
          <p className="mt-1 text-ps-muted">Automations answer comments on Instagram Business and Creator accounts, Facebook Pages and Threads. On YouTube, you answer comments yourself in the Inbox.</p>
          <Link href="/beta/accounts" className="mt-3 inline-flex h-9 items-center rounded-lg bg-ps-plum px-3.5 text-[13px] font-medium text-ps-ground">Go to Accounts</Link>
        </Card>
      )}
    </div>
  );
}
