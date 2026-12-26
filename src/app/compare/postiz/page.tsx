import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { BlogShell, JsonLd } from "@/components/blog/blog-parts";
import { H2, Questions, Source, StartBand, pageJsonLd } from "@/components/compare/parts";
import { RelatedPages, comparisonRelated } from "@/components/related-pages";
import { SchedulerLogo, SchedulerLogos } from "@/components/scheduler-logo";
import { NETWORKS, POSTIZ_CHECKED, POSTIZ_MCP, POSTIZ_PLANS, POSTIZ_PRICING, POSTIZ_QUESTIONS, ourPrice, postizPlan } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, xPriceText } from "@/lib/pricing";
import { SITE } from "@/lib/site";

const PATH = "/compare/postiz";
const NAME = "Post Social vs Postiz";

export const metadata: Metadata = {
  title: "Post Social vs Postiz: prices, AI agent tools and networks",
  alternates: { canonical: `${SITE}${PATH}`, types: { "text/markdown": `${SITE}/markdown/compare/postiz` } },
  description: "What the same accounts cost each month on Post Social and Postiz, what your AI agent can do on each, and the networks, self-hosting, REST API and MCP server side by side.",
};

const OURS = "www.postsocial.xyz/pricing";
const QUESTIONS = [POSTIZ_QUESTIONS.cheaper, POSTIZ_QUESTIONS.agent, POSTIZ_QUESTIONS.networks, POSTIZ_QUESTIONS.switching, POSTIZ_QUESTIONS.selfHost];

type Row = readonly [label: string, postSocial: ReactNode, postiz: ReactNode];

// One side-by-side table. The first column names what is compared.
function Versus({ first, caption, rows }: { first: string; caption: string; rows: readonly Row[] }) {
  return (
    <div className="mt-5 overflow-x-auto">
      {/* On a phone all three columns fit the screen, so Postiz's side is never off to the right. */}
      <table className="w-full table-fixed text-left text-[13px] leading-relaxed sm:min-w-[34rem] sm:table-auto sm:text-base">
        <caption className="pb-4 text-left text-[#FAF6F0]/75">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-[26%] py-3 pr-3 sm:w-auto sm:pr-4">{first}</th>
            {(["Post Social", "Postiz"] as const).map((name) => <th key={name} scope="col" className="py-3 pr-3 sm:pr-4"><SchedulerLogo name={name} className="mr-1.5 size-5 rounded-md align-middle sm:mr-2 sm:size-6" />{name}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, postSocial, postiz]) => (
            <tr key={label} className="border-t border-white/15 align-top">
              <th scope="row" className="py-4 pr-3">{label}</th>
              <td className="py-4 pr-3 sm:w-2/5 sm:pr-5">{postSocial}</td>
              <td className="py-4 sm:w-2/5">{postiz}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const onPlan = (accounts: number) => <>${postizPlan(accounts).price}/month on {postizPlan(accounts).name} <Source url={POSTIZ_PRICING} /></>;
const notListed = <>Not among its agent tools. <Source url={POSTIZ_MCP} /></>;

export default function PostizComparison() {
  const [, team, pro] = POSTIZ_PLANS;
  const cost: Row[] = [
    ["Free plan", <>Your first {FREE_ACCOUNTS} accounts stay free, with unlimited scheduled posts. <Source url={OURS} /></>, <>A 7-day trial. <Source url={POSTIZ_PRICING} /> No free plan is listed.</>],
    ["Two accounts", <>$0 <Source url={OURS} /></>, onPlan(2)],
    ["Five accounts", <>{ourPrice(5)}/month <Source url={OURS} /></>, onPlan(5)],
    ["Eight accounts", <>{ourPrice(8)}/month <Source url={OURS} /></>, onPlan(8)],
  ];
  const agent: Row[] = [
    ["Schedule and publish posts", "Yes", <>Yes <Source url={POSTIZ_MCP} /></>],
    ["Read how posts did", "Yes", <>Yes <Source url={POSTIZ_MCP} /></>],
    ["Answer comments", "Yes, on Instagram, Facebook Pages and Threads.", notListed],
    ["Read and answer DMs", "Yes, on Instagram and Facebook Pages.", notListed],
    ["Comment-to-DM automations", <>Yes. Free for the first {AUTOMATION_PRICES.freePeople} people each month. <Link href="/docs/automations" className="text-xs text-[#cbb4ff] underline underline-offset-4">How they work</Link></>, notListed],
    ["Send collected emails to your newsletter tool", "Yes, to beehiiv or Mailchimp.", notListed],
  ];
  const basics: Row[] = [
    ["Networks", `${NETWORKS}.`, <>Those eight and more than 20 others, including Reddit, Pinterest and Discord. <Source url={POSTIZ_MCP} /></>],
    ["Self-hosting", "Post Social runs it for you, so there is nothing to install or update. No self-hosted edition is offered.", <>Postiz Cloud, or your own server. Postiz says the hosted platform gets agent features first. <Source url={POSTIZ_PRICING} /></>],
    ["REST API", "Included on the free tier and for paying customers.", <>Included on every plan. <Source url={POSTIZ_PRICING} /></>],
    ["MCP server", "Included on the free tier and for paying customers.", <>Included on every plan. <Source url={POSTIZ_PRICING} /></>],
  ];

  return (
    <BlogShell>
      <main className="mx-auto max-w-4xl px-5 py-16 leading-relaxed sm:px-8">
        <JsonLd data={pageJsonLd({ path: PATH, name: NAME, crumbs: [{ name: "Comparisons", path: "/compare" }], questions: QUESTIONS })} />
        <Link href="/compare" className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All comparisons</Link>
        <SchedulerLogos names={["Post Social", "Postiz"]} className="size-11 rounded-[11px]" />
        <h1 className="lp-h2 mt-5">Post Social vs <span className="lp-display lp-ink">Postiz</span></h1>
        <p className="mt-5 max-w-2xl">Both let Claude, ChatGPT or any AI agent schedule your posts. Post Social is free for your first two accounts and charges by the account after that, and its agent tools also cover comments, DMs and automations. Postiz sells plans from ${POSTIZ_PLANS[0].price}/month and reaches more networks.</p>
        <p className="mt-3 max-w-2xl text-sm text-[#FAF6F0]/65">How we checked: every Postiz figure was read from Postiz&apos;s own site on {POSTIZ_CHECKED}, and the page it came from is linked beside it.</p>

        <h2 className={H2}>What you pay each month</h2>
        <Versus first="Accounts" caption="Hosted plans in USD, billed monthly for accounts connected all month. Prices exclude usage fees." rows={cost} />
        <p className="mt-4">Posting to X through Post Social needs a card. Posts cost {xPriceText()}. <Source url={OURS} /></p>

        <h2 className={H2}>What your AI agent can do</h2>
        <Versus first="Task" caption="Postiz's column follows the table of agent tools on its MCP page." rows={agent} />
        <StartBand heading="See it on your own accounts">Connect an account, add Post Social to Claude or ChatGPT and ask for your first post.</StartBand>

        <h2 className={H2}>Networks, hosting and access</h2>
        <Versus first="Feature" caption="Where each one posts, where it runs and how your own code reaches it." rows={basics} />

        <h2 className={H2}>When Postiz is the better pick</h2>
        <p className="mt-3">Choose Postiz if you publish to Reddit, Pinterest or Discord, need the scheduler on your own server, or want your AI agent to make images and videos. <Source url={POSTIZ_MCP} /> It also costs less for a long account list: ten accounts are ${team.price}/month on {team.name} against {ourPrice(10)} here, and {pro.name} covers {pro.channels} accounts for ${pro.price}/month. <Source url={POSTIZ_PRICING} /></p>

        <h2 className={H2}>Moving from Postiz</h2>
        <p className="mt-3">Connecting an account takes a few minutes. The steps are in <Link href="/alternatives/postiz#move" className="underline">how to move from Postiz to Post Social</Link>. Still comparing? See <Link href="/alternatives/postiz" className="underline">seven Postiz alternatives</Link>.</p>

        <Questions items={QUESTIONS} />
        <RelatedPages links={comparisonRelated(PATH)} />
        <StartBand heading="Try Post Social with your AI agent">It takes a few minutes to connect an account and schedule your first post.</StartBand>
      </main>
    </BlogShell>
  );
}
