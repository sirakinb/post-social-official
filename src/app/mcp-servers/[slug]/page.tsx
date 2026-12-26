import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Block, BlogShell, JsonLd, Rich } from "@/components/blog/blog-parts";
import { BULLETS, H2, Questions, StartBand, pageJsonLd } from "@/components/compare/parts";
import { SERVER_URL, SETUP } from "@/content/mcp/shared";
import { MCP_PAGES, MCP_PATH, mcpName, mcpPage, mcpPath } from "@/lib/mcp-pages";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";

// What Post Social's one MCP server does on one network. Every page in src/lib/mcp-pages.ts
// gets this page; anything else is a 404.
export const dynamicParams = false;
export const generateStaticParams = () => MCP_PAGES.map(({ slug }) => ({ slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = mcpPage((await params).slug);
  if (!page) return {};
  const url = `${SITE}${mcpPath(page.slug)}`;
  const title = `${page.title} · Post Social`;
  return {
    title,
    description: page.description,
    alternates: { canonical: url, types: { "text/markdown": `${SITE}${markdownPath(mcpPath(page.slug))}` } },
    openGraph: { title, description: page.description, siteName: "Post Social", type: "article", url },
    twitter: { card: "summary_large_image", title, description: page.description },
  };
}

export default async function McpServerPage({ params }: Props) {
  const page = mcpPage((await params).slug);
  if (!page) notFound();
  const { network } = page;
  const list = (items: string[]) => <ul className={BULLETS}>{items.map((item) => <li key={item}><Rich text={item} /></li>)}</ul>;

  return (
    <BlogShell>
      <main className="mx-auto max-w-3xl px-5 py-16 leading-relaxed sm:px-8">
        <JsonLd data={pageJsonLd({ path: mcpPath(page.slug), name: mcpName(page), crumbs: [{ name: "MCP server", path: MCP_PATH }], questions: page.questions })} />
        <Link href={MCP_PATH} className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All networks</Link>
        <h1 className="lp-h2"><span className="lp-display lp-ink">{network}</span> MCP server</h1>
        <p className="mt-5 text-lg text-[#FAF6F0]/80">{page.answer}</p>
        {page.scope && <p className="mt-3 text-[#FAF6F0]/80">{page.scope}</p>}

        <h2 className={H2}>Add the server to your AI agent</h2>
        <p className="mt-3"><Rich text={`There is one server for every network Post Social covers. Its address is \`${SERVER_URL}\`. You add it once, sign in to Post Social and press Allow. There is no key to copy.`} /></p>
        <div className="mt-5 space-y-3">
          {SETUP.map((step) => (
            <div key={step.app} className="lp-card p-5">
              <h3 className="font-medium text-[#FAF6F0]">{step.app}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65"><Rich text={step.text} /></p>
              {step.code && <div className="mt-3"><Block block={{ code: step.code }} /></div>}
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-[#FAF6F0]/65">You also connect your {network} account in Post Social, through its official sign-in. <Link href="/docs/connect" className="underline">Steps for Grok, Gemini CLI and other AI apps</Link>.</p>

        <h2 className={H2}>What your agent can do on {network}</h2>
        <p className="mt-3">These are the tools the server offers that apply to {network}. Your agent picks them when you ask in plain words.</p>
        <ul className={BULLETS}>
          {page.tools.map((tool) => <li key={tool.name}><Rich text={`\`${tool.name}\`: ${tool.does}`} /></li>)}
        </ul>
        <p className="mt-4"><Link href="/docs/tools" className="underline">Every tool, with its options</Link></p>

        <h2 className={H2}>{network} formats and limits</h2>
        {list(page.limits)}
        <p className="mt-4">Post Social checks these before it sends a post. <Link href={`/docs/platforms#${page.slug}`} className="underline">All platforms and their limits</Link></p>

        <h2 className={H2}>What it can&apos;t do</h2>
        {list(page.cannot)}

        <h2 className={H2}>Example prompts</h2>
        <div className="mt-5 space-y-5">
          {page.prompts.map(({ say, then }) => (
            <div key={say}>
              <blockquote className="border-l-2 border-[#9B6CFF] pl-4 text-[#FAF6F0]">&ldquo;{say}&rdquo;</blockquote>
              <p className="mt-2 pl-[18px] text-[15px] text-[#FAF6F0]/65">{then}</p>
            </div>
          ))}
        </div>

        <h2 className={H2}>What it costs</h2>
        <p className="mt-3">{page.cost} <Link href="/pricing" className="underline">See pricing</Link>.</p>

        <Questions items={page.questions} />

        <h2 className={H2}>Related pages</h2>
        <ul className={BULLETS}>
          {page.guides.map((guide) => <li key={guide.href}><Link href={guide.href} className="underline">{guide.label}</Link></li>)}
          {MCP_PAGES.filter(({ slug }) => slug !== page.slug).map((other) => <li key={other.slug}><Link href={mcpPath(other.slug)} className="underline">{mcpName(other)}</Link></li>)}
          <li><Link href="/docs/tools" className="underline">Tools reference</Link></li>
          <li><Link href="/docs/platforms" className="underline">Platforms and limits</Link></li>
        </ul>
        <StartBand heading={`Try it with your own ${network} account`}>Connect the account, add the server to your agent and ask for your first post.</StartBand>
      </main>
    </BlogShell>
  );
}
