import Link from "next/link";
import { Code, PageHeader } from "@/components/docs/parts";
import { SITE } from "@/lib/site";

export const metadata = {
  alternates: { canonical: `${SITE}/docs/cli` },
  title: "Docs: command line · Post Social",
  description: "Use Post Social from a terminal, script or agent without MCP. JSON in, JSON out.",
};

const link = "text-accent hover:underline";
const mono = "font-mono text-ink";

export default function CliPage() {
  return (
    <div>
      <PageHeader label="Post Social / Docs / API and CLI reference" title="Command line">
        <p>For terminals, scripts and agents without MCP. JSON in, JSON out; add <code className={mono}>--pretty</code> to read it yourself.</p>
      </PageHeader>
      <p className="mb-3 mt-4 text-sm">There is nothing to install: <code className={mono}>npx</code> fetches the <a href="https://www.npmjs.com/package/postsocial" className={link}>postsocial</a> package from npm and runs it. It needs Node.js 20 or newer. To keep it on your computer, run <code className={mono}>npm install -g postsocial</code> and leave out <code className={mono}>npx</code>.</p>
      <Code>{`npx postsocial login                     # sign in through your browser
npx postsocial list-social-accounts --pretty
npx postsocial upload --file ./launch.mp4   # prints the media id when it's ready
npx postsocial create-post --caption "We're live!" \\
  --media-ids <media id> \\
  --destinations '[{"account_id":"<id>","options":{"media_type":"reel"}}]' \\
  --scheduled-at 2027-01-15T15:00:00Z
npx postsocial help                         # every command
npx postsocial create-post --help           # every option for a command`}</Code>
      <p className="mt-3 text-sm">Every command is one of the <Link href="/docs/tools" className={link}>tools your AI agent gets</Link>, with dashes in place of underscores: <code className={mono}>create_post</code> is <code className={mono}>create-post</code>. The list is read from Post Social each time, so new tools appear without an update.</p>
      <p className="mt-3 text-sm"><code className={mono}>login</code> opens Post Social in your browser, where you choose what the tool may do, the same way an AI app signs in. The sign-in is saved in <code className={mono}>~/.config/postsocial</code>, readable only by you. <code className={mono}>npx postsocial logout</code> removes it.</p>
      <p className="mt-3 text-xs text-ink-subtle">On a server or in CI, use <code className="font-mono">--key ps_live_...</code> or set <code className="font-mono">POSTSOCIAL_API_KEY</code>. Test keys (<code className="font-mono">ps_test_...</code>) can&apos;t publish, message anyone or change automations.</p>
    </div>
  );
}
