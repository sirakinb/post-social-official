import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell, Rich } from "@/components/blog/blog-parts";
import { Label } from "@/components/landing/site-chrome";
import { SERVER_URL } from "@/content/mcp/shared";
import { MCP_DESCRIPTION, MCP_PAGES, MCP_PATH, MCP_TITLE, mcpName, mcpPath } from "@/lib/mcp-pages";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";

const title = `${MCP_TITLE} · Post Social`;
const url = `${SITE}${MCP_PATH}`;

export const metadata: Metadata = {
  title,
  description: MCP_DESCRIPTION,
  alternates: { canonical: url, types: { "text/markdown": `${SITE}${markdownPath(MCP_PATH)}` } },
  openGraph: { title, description: MCP_DESCRIPTION, siteName: "Post Social", type: "website", url },
  twitter: { card: "summary_large_image", title, description: MCP_DESCRIPTION },
};

// What the one MCP server does on each network, built from the same list as the pages
// (src/lib/mcp-pages.ts). The server's own address is /mcp, so these pages live here.
export default function McpServersPage() {
  return (
    <BlogShell>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:px-8 md:pb-32 md:pt-20">
        <Label>MCP server</Label>
        <h1 className="lp-h2 mt-3">{MCP_TITLE}</h1>
        <p className="mt-4 max-w-xl leading-relaxed text-[#FAF6F0]/65">
          <Rich text={`Post Social is one MCP server. Add its address, \`${SERVER_URL}\`, to Claude, ChatGPT or another AI agent once, and the agent can post, schedule and read results on every account you connect. Each page below says what that server does on one network, and what it can't do.`} />
        </p>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2">
          {MCP_PAGES.map((page) => (
            <li key={page.slug}>
              <article className="lp-card relative h-full p-6 transition hover:bg-white/[0.06]">
                <h2 className="text-lg font-medium tracking-[-0.02em]">
                  <Link href={mcpPath(page.slug)} className="after:absolute after:inset-0 after:rounded-[18px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[#FFC48A]">{mcpName(page)}</Link>
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65">{page.description}</p>
              </article>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-[#FAF6F0]/65">The same server also posts to Threads and Bluesky. Their post types and limits are in the <Link href="/docs/platforms" className="underline">platform docs</Link>.</p>
        <p className="mt-3 text-[#FAF6F0]/65">Ready to add it? <Link href="/docs/connect" className="underline">Setup steps for every AI app</Link>, and <Link href="/docs/tools" className="underline">every tool the server offers</Link>.</p>
      </main>
    </BlogShell>
  );
}
