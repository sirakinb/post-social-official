import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell } from "@/components/blog/blog-parts";
import { SchedulerLogo, SchedulerLogos } from "@/components/scheduler-logo";
import { SITE } from "@/lib/site";
import { monthlyBill, FREE_ACCOUNTS, xPriceText } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Post Social vs Postiz",
  alternates: { canonical: `${SITE}/compare/postiz`, types: { "text/markdown": `${SITE}/markdown/compare/postiz` } },
  description: "Compare monthly costs for the same accounts, free access, supported networks, self-hosting, REST APIs and MCP servers.",
};

function Source({ postiz = false }: { postiz?: boolean }) {
  const url = postiz ? "postiz.com/pricing" : "www.postsocial.xyz/pricing";
  return <a className="text-xs text-[#cbb4ff] underline underline-offset-4 [overflow-wrap:anywhere]" href={`https://${url}`}>{url}</a>;
}

export default function PostizComparison() {
  const rows = [
    ["Free tier", <>Your first {FREE_ACCOUNTS} accounts stay free. <Source /></>, <>The hosted service offers a 7-day trial. <Source postiz /> No ongoing free hosted plan is listed.</>],
    ["Five accounts", <>${monthlyBill(5).total}/month <Source /></>, <>Standard costs $29/month <Source postiz /></>],
    ["Ten accounts", <>${monthlyBill(10).total}/month <Source /></>, <>Team costs $39/month. <Source postiz /> Unlimited team members are included.</>],
    ["Networks", "Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X.", "All the networks listed for Post Social, plus Pinterest, Reddit, Discord, Mastodon and others."],
    ["Self-hosting", "Post Social runs the service for you. No self-hosted edition is offered.", "Run it on your own server or use Postiz Cloud. The hosted version gets new agent features first."],
    ["REST API", "Included on the free tier and for paying customers.", "Included on every plan."],
    ["MCP server", "Included on the free tier and for paying customers.", "Included on every plan."],
  ] as const;

  return (
    <BlogShell>
      <main className="mx-auto max-w-4xl px-5 py-16 leading-relaxed sm:px-8">
        <Link href="/compare" className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All comparisons</Link>
        <SchedulerLogos names={["Post Social", "Postiz"]} className="size-11 rounded-[11px]" />
        <h1 className="lp-h2 mt-5">Post Social vs <span className="lp-display lp-ink">Postiz</span></h1>
        <p className="mt-5 max-w-2xl">You can use Claude or ChatGPT to schedule posts on Instagram and LinkedIn for free with Post Social. As you add accounts, Post Social charges by the account. Postiz bundles accounts into plans and supports more networks, including Reddit and Pinterest.</p>
        <div className="mt-10 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm leading-relaxed sm:text-base">
            <caption className="pb-4 text-left text-[#FAF6F0]/75">Hosted plans in USD, billed monthly for accounts connected all month. Prices exclude usage fees.</caption>
            <thead>
              <tr>{(["Feature", "Post Social", "Postiz"] as const).map((name) => <th key={name} scope="col" className="py-3 pr-4">{name !== "Feature" && <SchedulerLogo name={name} className="mr-2 size-6 rounded-md align-middle" />}{name}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(([label, social, postiz]) => (
                <tr key={label} className="border-t border-white/15 align-top">
                  <th scope="row" className="py-4 pr-3">{label}</th>
                  <td className="w-2/5 py-4 pr-5">{social}</td>
                  <td className="w-2/5 py-4">{postiz}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4">Posting to X through Post Social requires a card. Posts cost {xPriceText()}. <Source /></p>
        <h2 className="mt-10 text-2xl font-semibold">When Postiz is the better pick</h2>
        <p className="mt-3">Choose Postiz if you need to host the scheduler yourself or publish to a Reddit community and a Pinterest board from the same calendar.</p>
        <p className="mt-6">For a smaller account list, <a href="/pricing" className="underline">check your Post Social monthly cost</a> or <a href="/docs" className="underline">connect your AI assistant</a>.</p>
        <p className="mt-4">Still looking? See <Link href="/alternatives/postiz" className="underline">seven Postiz alternatives</Link>.</p>
      </main>
    </BlogShell>
  );
}
