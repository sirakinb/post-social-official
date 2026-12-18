import { cookies } from "next/headers";
import { Suspense } from "react";
import { IdentifyViewer } from "@/components/analytics/identify";
import { ChatNudge } from "@/components/beta/chat-nudge";
import { SignupSourceQuestion } from "@/components/beta/signup-source-question";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import { Sidebar } from "@/components/beta/sidebar";
import { ThemeToggle } from "@/components/beta/theme-toggle";
import { GET_STARTED_HIDDEN_COOKIE, loadGetStarted, stepsDone } from "@/lib/beta/get-started";
import { callServer, loadFrame, loadViewer } from "@/lib/beta/workspace";
import { pageReadsViaApi } from "@/lib/sign-in/rules";
import { THEME_COOKIE, parseTheme } from "@/lib/beta/theme";
import { signOut } from "../actions";
import { answerSignupSource } from "./signup-source-action";
import { analyticsEnabled } from "./stats-switch";

// The signed-in app: the sidebar on every page, the page beside it.
export default async function BetaAppLayout({ children }: { children: React.ReactNode }) {
  const { viewer, workspace, client } = await loadViewer("/beta");
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);

  let plan: { name: string; used: number; limit: number; resets: string } | null = null;
  let started: number | null = null;
  let noAccounts = false;
  let inbox = false;
  let waiting = 0;
  // One question for someone new: how they heard about Post Social.
  let askSource = false;
  if (workspace) {
    const showSteps = workspace.role !== "reviewer" && !jar.get(GET_STARTED_HIDDEN_COOKIE);
    // The plan and this month's posts: from our API, or (until every environment has
    // moved) straight from the database with the person's InsForge session.
    const planAndUsage = async (): Promise<{ plan: { name: string; max_posts_per_month: number } | null; used: number; waiting?: number; ask?: boolean }> => {
      if (pageReadsViaApi()) {
        const frame = await loadFrame(workspace.id);
        return { plan: frame?.plan ?? null, used: frame?.posts_published ?? 0, waiting: frame?.waiting ?? 0, ask: frame?.ask_source };
      }
      const [{ data: planRow }, { data: usage }] = await Promise.all([
        client.database.from("workspace_plans").select("plans(name, max_posts_per_month)").eq("workspace_id", workspace.id).maybeSingle(),
        client.database.rpc("workspace_usage", { target_workspace: workspace.id }),
      ]);
      const published = ((usage ?? []) as Array<{ event_type: string; quantity: number }>).find((u) => u.event_type === "post_published");
      return { plan: (planRow as { plans: { name: string; max_posts_per_month: number } | null } | null)?.plans ?? null, used: Number(published?.quantity ?? 0) };
    };
    const [{ plan: p, used, waiting: waitingPosts, ask }, steps, inboxStatus] = await Promise.all([
      planAndUsage(),
      showSteps ? loadGetStarted(client, workspace.id) : null,
      callServer<{ enabled: boolean }>("inbox_status", { workspace_id: workspace.id }),
    ]);
    inbox = Boolean(inboxStatus?.enabled);
    askSource = Boolean(ask);
    waiting = workspace.role === "reviewer" ? 0 : (waitingPosts ?? 0);
    if (steps && stepsDone(steps) < 3) started = stepsDone(steps);
    noAccounts = steps ? !steps.account : false;
    const now = new Date();
    const resets = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    if (p) plan = { name: p.name, used, limit: p.max_posts_per_month, resets };
  }

  return (
    // data-ph-mask: session replays hide this app's text and pictures (instrumentation-client.ts).
    <div data-ph-mask data-theme={theme} className="flex min-h-screen flex-col bg-ps-ground font-sans text-[13px] text-ps-text md:flex-row">
      <IdentifyViewer userId={viewer.id} role={workspace?.role ?? "member"} />
      <RegisterServiceWorker />
      {/* Reads the address (search params), so it sits in its own Suspense boundary. */}
      <Suspense fallback={null}>
        <ChatNudge userId={viewer.id} name={viewer.name} email={viewer.email} noAccounts={noAccounts} />
      </Suspense>
      <Sidebar
        viewer={{ name: viewer.name, email: viewer.email, avatarUrl: viewer.avatarUrl }}
        plan={plan}
        started={started}
        noAccounts={noAccounts}
        signOut={signOut}
        analytics={analyticsEnabled()}
        inbox={inbox}
        waiting={waiting}
      />
      <div className="min-w-0 flex-1">
        {/* The light/dark switch, top right above every page. */}
        <div className="flex justify-end px-4 sm:px-8 pt-4">
          <ThemeToggle initial={theme} />
        </div>
        {children}
      </div>
      {askSource ? <SignupSourceQuestion answer={answerSignupSource} /> : null}
    </div>
  );
}
