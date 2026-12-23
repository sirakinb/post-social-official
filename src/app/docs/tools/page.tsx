import Link from "next/link";
import { PageHeader, Section } from "@/components/docs/parts";
import { documentedOperations } from "@/lib/api-docs";
import { SITE } from "@/lib/site";

export const metadata = {
  alternates: { canonical: `${SITE}/docs/tools` },
  title: "Docs: tools · Post Social",
  description: "Every action available over MCP, REST and the command line.",
};

export default function ToolsPage() {
  const ops = documentedOperations();
  const count = (level: string) => ops.filter((op) => op.access === level).length;
  return (
    <div>
      <PageHeader label="Post Social / Docs / API and CLI reference" title="Tools">
        <p>The same {ops.length} actions everywhere: MCP tool name, REST endpoint and CLI command.</p>
      </PageHeader>

      <Section id="access-levels" title="Read, write and sensitive write">
        <p>Every tool has one of three levels, shown beside its name. AI apps use them to decide when to ask you first.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><span className="text-ink">Read</span> ({count("read")} tools). Looks things up and changes nothing.</li>
          <li><span className="text-ink">Write</span> ({count("write")} tools). Changes something inside your workspace: a draft, your media library, a profile, a setting. Nothing leaves Post Social.</li>
          <li><span className="text-ink">Sensitive write</span> ({count("sensitive write")} tools). Sends or changes something other people see, or that can&apos;t be taken back: publishing or scheduling a post, changing what a scheduled post says or when it goes out, replying to a comment, sending a DM, hiding or deleting someone&apos;s comment, starting or changing an automation that sends DMs, disconnecting a social account, and raising a monthly spending limit. An AI app should ask you every time.</li>
        </ul>
        <p>A tool that can do both, such as create_post (a draft, or a post that goes out), takes the higher level. An app you connected as read only is offered the read tools and nothing else: see <Link href="/docs/safety" className="text-accent hover:underline">permissions and safety</Link>.</p>
        <p>What a tool sends back, what happens when it fails and how often you can call it: <Link href="/docs/api" className="text-accent hover:underline">REST API</Link>, <Link href="/docs/troubleshooting" className="text-accent hover:underline">troubleshooting</Link> and <Link href="/docs/limits" className="text-accent hover:underline">rate limits</Link>.</p>
      </Section>
      <div className="mt-6 divide-y divide-border rounded-xl border border-border bg-surface">
        {ops.map((op) => (
          <details key={op.name} className="group px-5 py-3">
            <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono text-sm text-ink">{op.name}</span>
              <span className="text-xs text-ink-subtle">{op.title} · {op.access}</span>
            </summary>
            <p className="mt-2 text-sm text-ink-muted">{op.description}</p>
            <p className="mt-2 break-words font-mono text-xs text-ink-subtle">{op.method} {op.path} · {op.cli}</p>
            {op.options.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-ink-muted">
                {op.options.map((o) => (
                  <li key={o.name}><span className="font-mono text-ink">{o.name}</span> <span className="text-ink-subtle">{o.type}{o.required ? ", required" : ""}</span>{o.description ? `: ${o.description}` : ""}</li>
                ))}
              </ul>
            )}
          </details>
        ))}
      </div>
    </div>
  );
}
