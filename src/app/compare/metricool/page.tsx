import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell, JsonLd } from "@/components/blog/blog-parts";
import { H2, Questions, Source, StartBand, pageJsonLd } from "@/components/compare/parts";
import { Versus, type Row } from "@/components/compare/versus";
import { RelatedPages, comparisonRelated } from "@/components/related-pages";
import { SchedulerLogos } from "@/components/scheduler-logo";
import { OUR_LIMITS } from "@/lib/buffer-facts";
import { METRICOOL_ADDONS, METRICOOL_API_PLAN, METRICOOL_CHECKED, METRICOOL_EXTRA_NETWORKS, METRICOOL_FREE, METRICOOL_QUESTIONS, METRICOOL_SOURCES, metricoolPlan } from "@/lib/metricool-facts";
import { NETWORKS, ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, xPriceText } from "@/lib/pricing";
import { SITE } from "@/lib/site";

const PATH = "/compare/metricool";
const NAME = "Post Social vs Metricool";

export const metadata: Metadata = {
  title: "Post Social vs Metricool: prices, free plans and AI agent tools",
  alternates: { canonical: `${SITE}${PATH}`, types: { "text/markdown": `${SITE}/markdown/compare/metricool` } },
  description: "What the same accounts cost each month on Post Social and Metricool, which bills by brand, how the free plans differ, and what your AI agent can do on each, with a source for every price.",
};

const OURS = "www.postsocial.xyz/pricing";
const OUR_LIMIT_DOCS = "www.postsocial.xyz/docs/limits";
const { pricing, free, mcp, mcpLimits, api } = METRICOOL_SOURCES;
const QUESTIONS = [METRICOOL_QUESTIONS.cheaper, METRICOOL_QUESTIONS.free, METRICOOL_QUESTIONS.networks, METRICOOL_QUESTIONS.agent];

const count = (n: number) => n.toLocaleString("en-US");
const ours = (accounts: number) => <>{ourPrice(accounts)}{accounts > FREE_ACCOUNTS ? "/month" : ""} <Source url={OURS} /></>;
// Metricool's monthly price for this many brands: "$25/month on Starter".
const onPlan = (brands: number) => `$${metricoolPlan(brands).monthly}/month on ${metricoolPlan(brands).name}`;
const notInMcp = <>Not available through its MCP server. <Source url={mcpLimits} /></>;

export default function MetricoolComparison() {
  const [starter5, starter10] = [metricoolPlan(5), metricoolPlan(10)];
  const cost: Row[] = [
    ["Free plan or trial", <>A free plan, not a trial: your first {FREE_ACCOUNTS} accounts stay free, with no limit on scheduled posts. <Source url={OURS} /></>, <>A free plan too, with no end date: {METRICOOL_FREE.brands} brand, up to {METRICOOL_FREE.postsPerMonth} posts a month, without LinkedIn or X. <Source url={free} /></>],
    ["Two accounts", ours(2), <>$0 on Free as one brand, or {onPlan(2)} as two. <Source url={pricing} /></>],
    ["Five accounts", ours(5), <>$0 on Free as one brand, or {onPlan(5)} as two to five. <Source url={pricing} /></>],
    ["Ten accounts", ours(10), <>{onPlan(5)} as up to five brands, or ${starter10.monthly}/month as six to ten. <Source url={pricing} /></>],
    ["Twenty-five accounts", ours(25), <>From {onPlan(5)} as up to five brands to {onPlan(25)} as twenty-five. <Source url={pricing} /></>],
  ];
  const agent: Row[] = [
    ["Schedule and publish posts", "Yes", <>Yes <Source url={mcp} /></>],
    ["Read how posts did", "Yes", <>Yes, and competitors&apos; posts and ad campaigns too. <Source url={mcp} /></>],
    ["Answer comments", "Yes, on Instagram, Facebook Pages and Threads.", <>You reply in Metricool&apos;s own inbox. <Source url={pricing} /> {notInMcp}</>],
    ["Read and answer DMs", "Yes, on Instagram and Facebook Pages.", notInMcp],
    ["Comment-to-DM automations", <>Yes. Free for the first {AUTOMATION_PRICES.freePeople} people each month. <Link href="/docs/automations" className="text-xs text-[#cbb4ff] underline underline-offset-4">How they work</Link></>, <>Set up in Metricool&apos;s app as Flows, an add-on to a paid plan: ${METRICOOL_ADDONS.flows} a month for {count(METRICOOL_ADDONS.flowRuns)} runs. <Source url={pricing} /> Not among its agent tools. <Source url={mcp} /></>],
  ];
  const basics: Row[] = [
    ["Networks", `${NETWORKS}.`, <>Those eight, with LinkedIn on paid plans and X as an add-on, and {METRICOOL_EXTRA_NETWORKS}. It also tracks Twitch. <Source url={pricing} /></>],
    ["Posts", <>No limit on posts waiting in the queue. Up to {count(OUR_LIMITS.postsPerMonth)} published a month. <Source url={OUR_LIMIT_DOCS} /></>, <>Free: {METRICOOL_FREE.postsPerMonth} a month. Paid: unlimited, under a fair use policy. <Source url={pricing} /></>],
    ["Self-hosting", "Post Social runs it for you. No self-hosted edition is offered.", <>Hosted by Metricool; no self-hosted edition is listed. <Source url={pricing} /></>],
    ["REST API", <>Included on the free tier and for paying customers: {count(OUR_LIMITS.apiCallsPerDayFree)} calls a day free, {count(OUR_LIMITS.apiCallsPerDayPaid)} with a card. <Source url={OUR_LIMIT_DOCS} /></>, <>An HTTP API called with a token, on the Advanced and Custom plans only. <Source url={api} /> Advanced starts at ${METRICOOL_API_PLAN.monthly}/month. <Source url={pricing} /></>],
    ["MCP server", "Included on the free tier and for paying customers.", <>Included on every plan, Free too, within that plan&apos;s limits. <Source url={mcpLimits} /></>],
  ];

  return (
    <BlogShell>
      <main className="mx-auto max-w-4xl px-5 py-16 leading-relaxed sm:px-8">
        <JsonLd data={pageJsonLd({ path: PATH, name: NAME, crumbs: [{ name: "Comparisons", path: "/compare" }], questions: QUESTIONS })} />
        <Link href="/compare" className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All comparisons</Link>
        <SchedulerLogos names={["Post Social", "Metricool"]} className="size-11 rounded-[11px]" />
        <h1 className="lp-h2 mt-5">Post Social vs <span className="lp-display lp-ink">Metricool</span></h1>
        <p className="mt-5 max-w-2xl">Both have a free plan and let Claude, ChatGPT or any AI agent schedule your posts and read the results. Post Social charges by the connected account, and its agent tools also cover comments, DMs and automations. Metricool charges by the brand, which holds one profile on each network, and goes further on reports, competitors and ads.</p>
        <p className="mt-3 max-w-2xl text-sm text-[#FAF6F0]/65">How we checked: every Metricool figure was read from Metricool&apos;s own site on {METRICOOL_CHECKED}, and the page it came from is linked beside it.</p>

        <h2 className={H2}>What you pay each month</h2>
        <Versus other="Metricool" first="Accounts" caption="Prices in USD before tax, billed monthly, for accounts connected all month. Metricool's price depends on how many brands the accounts make up." rows={cost} />
        <p className="mt-4">Billed yearly, Starter is ${starter5.yearly} a month for up to five brands and ${starter10.yearly} for up to ten. <Source url={pricing} /></p>
        <p className="mt-3">Posting to X through Post Social needs a card. Posts cost {xPriceText()}. <Source url={OURS} /> On Metricool, X is an add-on to a paid plan: ${METRICOOL_ADDONS.xPerAccount} a month for each connected X account. <Source url={pricing} /></p>

        <h2 className={H2}>What your AI agent can do</h2>
        <Versus other="Metricool" first="Task" caption="Metricool's column follows its MCP page and its help center." rows={agent} />
        <StartBand heading="See it on your own accounts">Connect an account, add Post Social to Claude or ChatGPT and ask for your first post.</StartBand>

        <h2 className={H2}>Networks, hosting and access</h2>
        <Versus other="Metricool" first="Feature" caption="Where each one posts, where it runs and how your own code reaches it." rows={basics} />

        <h2 className={H2}>When Metricool is the better pick</h2>
        <p className="mt-3">Choose Metricool if reports are the job: it tracks competitors, exports PDF and PowerPoint reports and shows Meta, Google and TikTok ad campaigns beside your posts <Source url={pricing} />, and its agent tools read them too. <Source url={mcp} /> It is also good value when each brand is on many networks: five brands with five profiles each, 25 accounts, are {onPlan(5)} against {ourPrice(25)} here. Pick it too for {METRICOOL_EXTRA_NETWORKS.replace(" and ", " or ")}, for frequent posts to X at a flat ${METRICOOL_ADDONS.xPerAccount} a month, or for client access, roles and post approvals, which come with Advanced. <Source url={pricing} /></p>

        <h2 className={H2}>Moving from Metricool</h2>
        <p className="mt-3">Connecting an account takes a few minutes. The steps are in <Link href="/alternatives/metricool#move" className="underline">how to move from Metricool to Post Social</Link>. Still comparing? See <Link href="/alternatives/metricool" className="underline">six Metricool alternatives</Link>.</p>

        <Questions items={QUESTIONS} />
        <RelatedPages links={comparisonRelated(PATH)} />
        <StartBand heading="Try Post Social with your AI agent">It takes a few minutes to connect an account and schedule your first post.</StartBand>
      </main>
    </BlogShell>
  );
}
