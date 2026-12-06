import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { myWorkspaces } from "@/lib/beta/workspace";
import { pageReadsViaApi } from "@/lib/sign-in/rules";
import { signedOutPath } from "@/lib/sign-in/session";
import { currentUser, insforgeServerClient } from "@/lib/insforge/server";
import { checkRequest, type AuthorizeParams } from "./actions";
import { ConsentForm } from "./consent-form";

export const metadata = { title: "Connect an app · Post Social" };

type Membership = { role: string; workspace_id: string; workspaces: { name: string } | null };

async function insforgeWorkspaces(userId: string) {
  const client = await insforgeServerClient();
  const { data } = await client.database.from("workspace_members").select("role, workspace_id, workspaces(name)").eq("user_id", userId);
  return ((data ?? []) as unknown as Membership[]).map((m) => ({ id: m.workspace_id, name: m.workspaces?.name ?? "Workspace", role: m.role }));
}

// The consent screen AI apps send people to (OAuth authorization endpoint).
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<AuthorizeParams> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) {
    const here = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => typeof e[1] === "string"));
    redirect(await signedOutPath(`/beta/authorize?${here}`));
  }

  const check = await checkRequest(params);
  if (check.ok && "redirect" in check) redirect(check.redirect);

  const workspaces = pageReadsViaApi() ? (await myWorkspaces()).map((w) => ({ id: w.id, name: w.name, role: w.role })) : await insforgeWorkspaces(user.id);

  return (
    // data-ph-mask: replays hide the email and workspace names shown here.
    <div data-ph-mask className="technical-grid flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <Brand />
        {!check.ok ? (
          <>
            <h1 className="mt-6 text-xl font-semibold text-ink">This sign-in link can&apos;t be used</h1>
            <p role="alert" className="mt-2 text-sm text-ink-muted">{check.error}</p>
          </>
        ) : workspaces.length === 0 ? (
          <p className="mt-6 text-sm text-ink-muted">You are not a member of any workspace yet, so there is nothing to connect.</p>
        ) : (
          <>
            <h1 className="mt-6 text-xl font-semibold tracking-[-0.02em] text-ink">Connect {check.client_name} to Post Social?</h1>
            <p className="mt-2 text-sm text-ink-muted">
              Signed in as <span className="text-ink">{user.email}</span>. After you allow it, you&apos;ll go back to <span className="text-ink">{check.redirect_host}</span>.
            </p>
            <ConsentForm params={params} clientName={check.client_name} readOnlyAsked={check.read_only === true} readOnlyOffered={typeof check.read_only === "boolean"} workspaces={workspaces} />
          </>
        )}
      </div>
    </div>
  );
}
