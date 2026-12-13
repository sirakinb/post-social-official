import { Label, PlatformMark } from "@/components/beta/ui";
import type { Trigger } from "../../../../../../backend/lib/inbox/match";
import { TRIGGER_UI } from "./triggers";

// The follower's side of an automation, step by step: their comment (or the DM, story reply
// or story mention that starts it), the DM they get (with its
// link buttons), and the public reply under their comment. Threads and YouTube have no DMs for apps, so
// there it's the comment and the reply. With steps, the first DM carries one button, and the
// follow ask, the email question and the last message (with the links) follow the tap.
export type PreviewSteps = { requireFollow: boolean; collectEmail: boolean; openingButton: string; followMessage: string; followButton: string; emailPrompt: string; rewardMessage: string };

export function AutomationPreview(props: {
  platform: string;
  account: string;
  trigger?: Trigger;
  keyword: string;
  dm: string;
  buttons: Array<{ label: string; url: string }>;
  reply: string;
  publicOnly: boolean;
  steps?: PreviewSteps;
}) {
  // {username} is filled in per person; the preview shows where it lands.
  const who = props.platform === "facebook" ? "their name" : "@their_handle";
  const filled = (text: string) =>
    text.split(/(\{username\})/g).map((part, i) =>
      part === "{username}" ? <span key={i} className="rounded bg-ps-plum/[0.14] px-1 text-ps-plum-soft">{who}</span> : part,
    );
  const buttons = props.buttons.filter((b) => b.label.trim());
  const flow = props.publicOnly ? undefined : props.steps;
  const start = TRIGGER_UI[props.trigger ?? "comment"];
  const bubble = (text: React.ReactNode, under: string[] = []) => (
    <div className="flex flex-col gap-1.5">
      <div className="rounded-2xl rounded-tl-md bg-ps-segment px-3 py-2 text-[13px] leading-snug whitespace-pre-wrap break-words">{text}</div>
      {under.map((label, i) => (
        <div key={i} className="rounded-xl border border-ps-line-strong px-3 py-2 text-center text-[13px] font-medium text-ps-plum">{label}</div>
      ))}
    </div>
  );
  const steps: Array<{ title: string; body: React.ReactNode }> = [
    {
      title: start.previewTitle,
      body: (
        <div className="flex items-start gap-2.5">
          <span aria-hidden="true" className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-ps-segment text-ps-subtle">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-4 0-7 2-7 4.5V20h14v-1.5C19 16 16 14 12 14Z" /></svg>
          </span>
          <div className="min-w-0 text-[13px] leading-snug">
            <p className="m-0 text-xs text-ps-subtle">{start.previewWho}</p>
            <p className="m-0 mt-0.5 break-words">{props.keyword ? props.keyword : <span className="text-ps-subtle">{start.any}</span>}</p>
          </div>
        </div>
      ),
    },
    ...(props.publicOnly
      ? []
      : [
          {
            title: "They get your DM",
            body: bubble(props.dm.trim() ? filled(props.dm) : <span className="text-ps-subtle">Your message</span>, flow ? [flow.openingButton] : buttons.map((b) => b.label)),
          },
          ...(flow?.requireFollow ? [{ title: "If they don’t follow you yet", body: bubble(filled(flow.followMessage), [flow.followButton]) }] : []),
          ...(flow?.collectEmail ? [{ title: "They’re asked for their email", body: bubble(filled(flow.emailPrompt)) }] : []),
          ...(flow ? [{ title: "They get the links", body: bubble(filled(flow.rewardMessage), buttons.map((b) => b.label)) }] : []),
        ]),
    ...(props.reply.trim()
      ? [
          {
            title: "You reply under their comment",
            body: (
              <div className="flex items-start gap-2.5">
                <PlatformMark platform={props.platform} size={28} className="rounded-full" />
                <div className="min-w-0 text-[13px] leading-snug">
                  <p className="m-0 truncate text-xs text-ps-subtle">{props.account}</p>
                  <p className="m-0 mt-0.5 break-words">{filled(props.reply)}</p>
                </div>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {steps.map((step, i) => (
        <li key={step.title} className="relative flex gap-3 pb-5 last:pb-0">
          {i < steps.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[9px] top-5 w-px bg-ps-line" />}
          <span className="flex h-[19px] w-[19px] flex-none items-center justify-center rounded-full border border-ps-line-strong bg-ps-surface font-mono text-[10px] text-ps-muted">{i + 1}</span>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Label className="pt-[3px]">{step.title}</Label>
            {step.body}
          </div>
        </li>
      ))}
    </ol>
  );
}
