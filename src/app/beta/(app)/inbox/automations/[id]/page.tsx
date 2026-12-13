import Link from "next/link";
import { notFound } from "next/navigation";
import { LocalTime } from "@/components/beta/local-time";
import { Card, Status } from "@/components/beta/ui";
import { callServer, loadViewer } from "@/lib/beta/workspace";
import { accountName, REPLY_ONLY_PLATFORMS } from "../../account-label";
import { AutomationForm } from "../automation-form";
import type { ActivityRow, AutomationRow } from "../types";
import { TRIGGER_UI, triggerOf } from "../triggers";
import type { IntegrationRow } from "../../../integrations/types";
import { AutomationControls } from "./controls";

export const metadata = { title: "Automation · Post Social" };

const count = (n: number) => n.toLocaleString("en-US");

function Tile(props: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-4">
      <p className="m-0 text-xs text-ps-subtle">{props.label}</p>
      <p className="m-0 mt-1 text-xl font-medium tabular-nums">{props.value}</p>
      {props.note && <p className="m-0 mt-0.5 text-xs text-ps-subtle">{props.note}</p>}
    </Card>
  );
}

const outcome: Record<ActivityRow["status"], { tone: "live" | "failed" | "quiet"; label: string }> = {
  sent: { tone: "live", label: "Sent" },
  failed: { tone: "failed", label: "Didn't send" },
  skipped: { tone: "quiet", label: "Skipped" },
};

// The worker claims a comment as "skipped" with the reason "Sending" until the DM goes out
// (worker/src/inbox/runner.ts answerComment).
const sending = (r: ActivityRow) => r.status === "skipped" && r.reason === "Sending";

// Where a person is in an automation's steps (backend/lib/inbox/flow.ts).
const STAGE: Record<NonNullable<ActivityRow["stage"]>, string> = { opened: "Waiting for their tap", follow: "Asked to follow", email: "Asked for their email", done: "Got the links" };

// One automation: its numbers, every comment (or message) it answered, and editing.
export default async function AutomationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ workspace?: string; edit?: string }> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { workspace } = await loadViewer(`/beta/inbox/automations/${id}`, query.workspace);
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;
  const data = await callServer<{ automation: AutomationRow; activity: ActivityRow[] }>("automation", { automation_id: id });
  if (!data) notFound();
  const { automation: a, activity } = data;
  const canEdit = workspace.role !== "reviewer";
  const ws = query.workspace ? `?workspace=${encodeURIComponent(query.workspace)}` : "";
  const back = `/beta/inbox/automations${ws}`;
  const editing = canEdit && query.edit === "1";
  const integrations = editing ? ((await callServer<{ integrations: IntegrationRow[] }>("integrations", { workspace_id: workspace.id }))?.integrations ?? []) : [];
  // Threads has no DMs for apps: there the automation's answer is its public reply.
  const replyOnly = REPLY_ONLY_PLATFORMS.includes(a.account?.platform ?? "");
  const rate = a.sent && a.dm_buttons.length ? `${Math.round((a.people_clicked / a.sent) * 100)}% of people who got the DM` : undefined;
  const steps = !replyOnly && (a.require_follow || a.collect_email);
  const share = (n: number) => (a.sent ? `${Math.round((n / a.sent) * 100)}% of people who got the DM` : undefined);
  // What starts it: a comment, or a message (a DM, a story reply, a story mention), which has no post and no public reply.
  const trigger = triggerOf(a);
  const fromMessage = trigger !== "comment";
  const ui = TRIGGER_UI[trigger];
  const summary = [
    a.account ? accountName(a.account) : null,
    fromMessage ? ui.on : a.platform_post_id ? "One post" : "Every post",
    trigger === "story_mention" ? null : a.keywords.length ? `Keywords: ${a.keywords.map((k) => k.toUpperCase()).join(", ")}` : ui.any,
  ].filter(Boolean).join(" · ");

  return (
    <div className="flex w-full max-w-[1180px] flex-col px-4 sm:px-8 pb-12 pt-6">
      <Link href={back} className="text-xs text-ps-subtle hover:text-ps-text">← Automations</Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 flex items-center gap-2.5 text-lg font-medium">
            {a.name} {a.is_active ? <Status tone="live" label="On" /> : <Status tone="quiet" label="Paused" />}
          </h1>
          <p className="mt-1 text-ps-muted">{summary}</p>
        </div>
        {canEdit && !editing && (
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/beta/inbox/automations/${a.id}${ws ? `${ws}&` : "?"}edit=1`} className="flex h-9 items-center rounded-lg border border-ps-line-strong px-3 text-[13px] hover:border-ps-fg/30">Edit</Link>
            <AutomationControls id={a.id} active={a.is_active} backHref={back} />
          </div>
        )}
      </div>

      {editing ? (
        <AutomationForm workspaceId={workspace.id} accounts={[]} automation={a} backHref={back} integrations={integrations} />
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label={ui.matched} value={count(a.triggered)} />
            <Tile label={replyOnly ? "Replies sent" : "DMs sent"} value={count(a.sent)} note={a.failed ? `${count(a.failed)} didn't send` : undefined} />
            <Tile label="Link clicks" value={a.dm_buttons.length ? count(a.clicks) : "—"} note={a.dm_buttons.length ? undefined : "No link buttons"} />
            <Tile label="People who clicked" value={a.dm_buttons.length ? count(a.people_clicked) : "—"} note={rate} />
          </div>
          {steps && (
            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Tile label="Tapped the button" value={count(a.tapped)} note={share(a.tapped)} />
              {a.require_follow && <Tile label="Following" value={count(a.followed)} note={share(a.followed)} />}
              {a.collect_email && <Tile label="Emails collected" value={count(a.emails)} note={share(a.emails)} />}
              <Tile label="Got the links" value={count(a.completed)} note={share(a.completed)} />
            </div>
          )}

          <Card className="mt-6 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ps-line px-4 py-3">
              <h2 className="m-0 text-[13px] font-medium">Activity</h2>
              {a.collect_email && a.emails > 0 && (
                <a href={`/beta/inbox/contacts/export?${new URLSearchParams({ workspace_id: workspace.id, automation: a.id })}`} download className="text-xs text-ps-plum hover:underline">Download emails (CSV)</a>
              )}
            </div>
            {activity.length === 0 ? (
              <p className="m-0 px-4 py-8 text-center text-ps-muted">Nothing yet. {ui.waiting}</p>
            ) : (
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-ps-line text-xs text-ps-subtle">
                    <th className="px-4 py-2.5 font-normal">When</th>
                    <th className="px-4 py-2.5 font-normal">{ui.column}</th>
                    <th className="px-4 py-2.5 font-normal">{replyOnly ? "Answer" : "DM"}</th>
                    {steps && <th className="px-4 py-2.5 font-normal">Step</th>}
                    {!fromMessage && <th className="px-4 py-2.5 font-normal">Public reply</th>}
                    <th className="px-4 py-2.5 text-right font-normal">Clicks</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.map((r) => (
                    <tr key={r.id} className="border-b border-ps-line align-top last:border-0">
                      <td className="whitespace-nowrap px-4 py-3 text-ps-subtle"><LocalTime iso={r.created_at} /></td>
                      <td className="px-4 py-3">
                        <span className="font-medium">{r.commenter_username ? (a.account?.platform === "facebook" ? r.commenter_username : `@${r.commenter_username}`) : "Someone"}</span>{" "}
                        <span className="text-ps-muted">{r.comment_text || (trigger === "story_mention" ? "mentioned you in their story" : "")}</span>
                      </td>
                      <td className="px-4 py-3">
                        {sending(r) ? (
                          <Status tone="quiet" label="Sending" />
                        ) : (
                          <>
                            <Status tone={outcome[r.status].tone} label={outcome[r.status].label} />
                            {r.reason && r.status !== "sent" && <p className="m-0 mt-1 text-xs text-ps-subtle">{r.reason}</p>}
                          </>
                        )}
                      </td>
                      {steps && (
                        <td className="px-4 py-3 text-ps-muted">
                          {r.stage ? STAGE[r.stage] : "—"}
                          {r.email && <p className="m-0 mt-1 break-all text-xs text-ps-subtle">{r.email}</p>}
                          {(r.deliveries ?? []).map((d, n) => (
                            <p key={n} className={d.status === "failed" ? "m-0 mt-1 text-xs text-ps-failed-text" : "m-0 mt-1 text-xs text-ps-subtle"}>
                              {d.status === "sent" ? `Sent to ${d.integration}` : d.status === "queued" ? `On its way to ${d.integration}` : `Didn’t reach ${d.integration}${d.error ? `: ${d.error}` : ""}`}
                            </p>
                          ))}
                        </td>
                      )}
                      {!fromMessage && <td className="px-4 py-3 text-ps-muted">{r.reply_status === "sent" ? "Posted" : r.reply_status === "failed" ? "Didn't post" : "—"}</td>}
                      <td className="px-4 py-3 text-right tabular-nums">{r.clicks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
