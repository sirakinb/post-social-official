import { cookies } from "next/headers";
import { GetStartedPanel } from "@/components/beta/get-started";
import { GET_STARTED_HIDDEN_COOKIE, loadGetStarted, stepsDone } from "@/lib/beta/get-started";
import { ACCOUNT_ERRORS, ACCOUNT_NOTICES, FLASH_COOKIE, noticeText, readFlash } from "@/lib/beta/flash";
import { callServer, loadViewer } from "@/lib/beta/workspace";
import { hideGetStarted } from "./actions";
import { reconnectGains } from "../../../../../backend/lib/connections/upgrades";
import { canManageYouTube } from "../../../../../backend/lib/connections/youtube-access";
import { ConnectionsView, type Profile, type SocialAccount } from "./connections-view";

export const metadata = { title: "Accounts · Post Social" };

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ connected?: string; message?: string; error?: string; connect?: string; profile?: string }> }) {
  const params = await searchParams;
  const { workspace } = await loadViewer("/beta/accounts");
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;

  // The get-started steps: for people who can post, until all three are done or hidden.
  const jar = await cookies();
  const showSteps = workspace.role !== "reviewer" && !jar.get(GET_STARTED_HIDDEN_COOKIE);
  // Only known codes from the address are shown, in our own words (see lib/beta/flash).
  const flash = jar.get(FLASH_COOKIE)?.value;
  const error = noticeText(ACCOUNT_ERRORS, params.error, readFlash(flash, "error"));
  const notice = error ? null : noticeText(ACCOUNT_NOTICES, params.message, readFlash(flash, "notice"));
  type AccountRow = { id: string; platform: string; handle: string; display_name: string; avatar_url: string | null; health: string; health_reason: string | null; capabilities: { post_types?: string[]; account_kind?: "profile" | "page" } | null; created_at: string; profile_id?: string | null; scopes?: string[] | null; last_connected_at?: string | null };
  const [page, steps] = await Promise.all([
    callServer<{ accounts: Array<AccountRow & { tiktok_delivery: "direct" | "inbox" }>; last_posted: Array<{ connected_account_id: string; updated_at: string }>; profiles: Profile[] }>("accounts_page", { workspace_id: workspace.id }),
    showSteps ? loadGetStarted(workspace.id) : null,
  ]);
  const accountRows = page?.accounts ?? [];
  const profiles = [...(page?.profiles ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  const lastPosted = new Map<string, string>();
  for (const d of page?.last_posted ?? []) if (!lastPosted.has(d.connected_account_id)) lastPosted.set(d.connected_account_id, d.updated_at);

  const accounts: SocialAccount[] = accountRows.map((a) => ({
    id: a.id,
    platform: a.platform,
    handle: a.handle,
    name: a.display_name,
    avatarUrl: a.avatar_url,
    health: a.health,
    reason: a.health_reason,
    postTypes: a.capabilities?.post_types ?? [],
    accountKind: a.capabilities?.account_kind ?? null,
    connectedAt: a.created_at,
    lastPostedAt: lastPosted.get(a.id) ?? null,
    profileId: a.profile_id ?? null,
    tiktokDelivery: a.platform === "tiktok" ? a.tiktok_delivery : null,
    // What a reconnect would turn on (Inbox, official stats); unknown before the migration.
    // A YouTube channel that allowed managing it gets a Videos page.
    youtubeManage: a.platform === "youtube" && canManageYouTube(a.scopes ?? null),
    gains: a.last_connected_at === undefined ? null : reconnectGains({ platform: a.platform, health: a.health, scopes: a.scopes ?? null, lastConnectedAt: a.last_connected_at }),
  }));


  return (
    <ConnectionsView
      workspaceId={workspace.id}
      workspaceSlug={workspace.slug}
      role={workspace.role}
      accounts={accounts}
      profiles={profiles}
      profilesReady
      filter={params.profile ?? null}
      connectProfile={params.connect ? (params.profile ?? null) : null}
      loadError={!page}
      notice={notice}
      error={error}
      requested={params.connect ?? null}
      getStarted={steps && stepsDone(steps) < 3 ? <GetStartedPanel steps={steps} hide={hideGetStarted} /> : null}
    />
  );
}
