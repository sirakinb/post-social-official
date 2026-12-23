import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BlogShell, JsonLd, Rich } from "@/components/blog/blog-parts";
import { BULLETS, H2, Questions, StartBand, pageJsonLd } from "@/components/compare/parts";
import { CONNECT_GUIDES, CONNECT_PATH, connectGuide, connectName, connectPath } from "@/lib/connect-guides";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";

// A guide to connecting one AI app to one network. Every guide in src/lib/connect-guides.ts
// gets this page; anything else is a 404.
export const dynamicParams = false;
export const generateStaticParams = () => CONNECT_GUIDES.map(({ slug }) => ({ slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = connectGuide((await params).slug);
  if (!guide) return {};
  const url = `${SITE}${connectPath(guide.slug)}`;
  const title = `${guide.title} · Post Social`;
  return {
    title,
    description: guide.description,
    alternates: { canonical: url, types: { "text/markdown": `${SITE}${markdownPath(connectPath(guide.slug))}` } },
    openGraph: { title, description: guide.description, siteName: "Post Social", type: "article", url },
    twitter: { card: "summary_large_image", title, description: guide.description },
  };
}

export default async function ConnectGuidePage({ params }: Props) {
  const guide = connectGuide((await params).slug);
  if (!guide) notFound();
  const { app, network } = guide;
  const list = (items: string[]) => <ul className={BULLETS}>{items.map((item) => <li key={item}><Rich text={item} /></li>)}</ul>;

  return (
    <BlogShell>
      <main className="mx-auto max-w-3xl px-5 py-16 leading-relaxed sm:px-8">
        <JsonLd data={pageJsonLd({ path: connectPath(guide.slug), name: connectName(guide), crumbs: [{ name: "Connect your AI", path: CONNECT_PATH }], questions: guide.questions })} />
        <Link href={CONNECT_PATH} className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All guides</Link>
        <h1 className="lp-h2">Connect {app} to <span className="lp-display lp-ink">{network}</span></h1>
        <p className="mt-5 text-lg text-[#FAF6F0]/80">{guide.answer}</p>

        <h2 className={H2}>What you need</h2>
        {list(guide.need)}

        <h2 className={H2}>Set it up</h2>
        <ol className="mt-5 space-y-3">
          {guide.steps.map((step, i) => (
            <li key={step.title} className="lp-card flex gap-4 p-5">
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full border border-[#FFC48A]/40 text-sm text-[#FFC48A]">{i + 1}</span>
              <div className="min-w-0">
                <h3 className="font-medium text-[#FAF6F0]">{step.title}</h3>
                <p className="mt-1.5 text-[15px] text-[#FAF6F0]/72"><Rich text={step.text} /></p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-[#FAF6F0]/65">Can&apos;t find Post Social in {app}? <Link href={`/docs/connect#${app.toLowerCase()}`} className="underline">Add it by hand</Link>.</p>

        <h2 className={H2}>Things to ask {app}</h2>
        <div className="mt-5 space-y-5">
          {guide.asks.map(({ say, then }) => (
            <div key={say}>
              <blockquote className="border-l-2 border-[#9B6CFF] pl-4 text-[#FAF6F0]">&ldquo;{say}&rdquo;</blockquote>
              <p className="mt-2 pl-[18px] text-[15px] text-[#FAF6F0]/65">{then}</p>
            </div>
          ))}
        </div>

        <h2 className={H2}>What {app} can do on {network}</h2>
        {list(guide.can)}
        <h2 className={H2}>What it can&apos;t do</h2>
        {list(guide.cannot)}
        <h2 className={H2}>How you stay in control</h2>
        {list(guide.control)}
        <p className="mt-4"><Link href="/docs/safety" className="underline">More on permissions and safety</Link></p>
        <h2 className={H2}>What it costs</h2>
        <p className="mt-3">{guide.cost} <Link href="/pricing" className="underline">See pricing</Link>.</p>

        <Questions items={guide.questions} />

        <h2 className={H2}>More guides</h2>
        <ul className={BULLETS}>
          {CONNECT_GUIDES.filter(({ slug }) => slug !== guide.slug).map((other) => <li key={other.slug}><Link href={connectPath(other.slug)} className="underline">{connectName(other)}</Link></li>)}
          <li><Link href="/docs/connect" className="underline">Claude Code, Codex, Grok and other AI apps</Link></li>
          {network === "Instagram" && <li><Link href="/alternatives/manychat" className="underline">Tools for comment-to-DM automation, compared</Link></li>}
        </ul>
        <StartBand heading={`Try it with your own ${network} account`}>Connect the account, add Post Social to {app} and ask for your first post.</StartBand>
      </main>
    </BlogShell>
  );
}
