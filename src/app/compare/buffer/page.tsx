import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell, JsonLd } from "@/components/blog/blog-parts";
import { H2, Questions, Source, StartBand, pageJsonLd } from "@/components/compare/parts";
import { Versus, type Row } from "@/components/compare/versus";
import { RelatedPages, comparisonRelated } from "@/components/related-pages";
import { SchedulerLogos } from "@/components/scheduler-logo";
import { BUFFER_API_LIMITS, BUFFER_CHECKED, BUFFER_EXTRA_NETWORKS, BUFFER_FAIR_USE_POSTS, BUFFER_FREE, BUFFER_QUESTIONS, BUFFER_SOURCES, BUFFER_TEAM_PER_CHANNEL, BUFFER_TRIAL_DAYS, BUFFER_YEARLY, OUR_LIMITS, bufferCheaperFrom, bufferPrice } from "@/lib/buffer-facts";
import { NETWORKS, ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, xPriceText } from "@/lib/pricing";
import { SITE } from "@/lib/site";

const PATH = "/compare/buffer";
const NAME = "Post Social vs Buffer";

export const metadata: Metadata = {
  title: "Post Social vs Buffer: prices, free plans and AI agent tools",
  alternates: { canonical: `${SITE}${PATH}`, types: { "text/markdown": `${SITE}/markdown/compare/buffer` } },
  description: "What the same accounts cost each month on Post Social and Buffer, how the free plans differ, and what your AI agent can do on each, with a source for every price.",
};

const OURS = "www.postsocial.xyz/pricing";
const OUR_LIMIT_DOCS = "www.postsocial.xyz/docs/limits";
const { pricing, rates, mcp, tools, restMigration } = BUFFER_SOURCES;
const QUESTIONS = [BUFFER_QUESTIONS.cheaper, BUFFER_QUESTIONS.free, BUFFER_QUESTIONS.networks, BUFFER_QUESTIONS.agent];

const count = (n: number) => n.toLocaleString("en-US");
const bills = (label: string, accounts: number): Row => [label, <>{ourPrice(accounts)}/month <Source url={OURS} /></>, <>{bufferPrice(accounts)}/month on Essentials <Source url={rates} /></>];
// Buffer's Free plan holds this many accounts, so both of its prices are shown.
const freeOrPaid = (label: string, accounts: number): Row => [label, <>{ourPrice(accounts)}{accounts > FREE_ACCOUNTS ? "/month" : ""} <Source url={OURS} /></>, <>$0 on Free <Source url={pricing} />, or {bufferPrice(accounts)}/month on Essentials <Source url={rates} /></>];
const notListed = <>Not among its agent tools. <Source url={tools} /></>;

export default function BufferComparison() {
  const cheaperFrom = bufferCheaperFrom() ?? 0;
  const cost: Row[] = [
    ["Free plan or trial", <>A free plan, not a trial: your first {FREE_ACCOUNTS} accounts stay free, with no limit on scheduled posts. <Source url={OURS} /></>, <>A free plan too: up to {BUFFER_FREE.channels} channels, each holding {BUFFER_FREE.scheduledPerChannel} scheduled posts at a time. Paid plans start with a {BUFFER_TRIAL_DAYS}-day trial. <Source url={pricing} /></>],
    freeOrPaid("Two accounts", 2),
    freeOrPaid("Three accounts", 3),
    bills("Five accounts", 5),
    bills("Ten accounts", 10),
    bills("Twenty-five accounts", 25),
  ];
  const agent: Row[] = [
    ["Schedule and publish posts", "Yes", <>Yes <Source url={tools} /></>],
    ["Read how posts did", "Yes", <>Yes <Source url={tools} /></>],
    ["Answer comments", "Yes, on Instagram, Facebook Pages and Threads.", <>You reply in Buffer&apos;s own inbox. <Source url={pricing} /> {notListed}</>],
    ["Read and answer DMs", "Yes, on Instagram and Facebook Pages.", notListed],
    ["Comment-to-DM automations", <>Yes. Free for the first {AUTOMATION_PRICES.freePeople} people each month. <Link href="/docs/automations" className="text-xs text-[#cbb4ff] underline underline-offset-4">How they work</Link></>, notListed],
  ];
  const basics: Row[] = [
    ["Networks", `${NETWORKS}.`, <>Those eight and {BUFFER_EXTRA_NETWORKS}. <Source url={pricing} /></>],
    ["Posts", <>No limit on posts waiting in the queue. Up to {count(OUR_LIMITS.postsPerMonth)} published a month. <Source url={OUR_LIMIT_DOCS} /></>, <>Free: {BUFFER_FREE.scheduledPerChannel} scheduled per channel at a time. Paid: unlimited, under a fair use cap of {count(BUFFER_FAIR_USE_POSTS)} per channel. <Source url={pricing} /></>],
    ["Self-hosting", "Post Social runs it for you. No self-hosted edition is offered.", <>Hosted by Buffer; no self-hosted edition is listed. <Source url={pricing} /></>],
    ["REST API", <>Included on the free tier and for paying customers: {count(OUR_LIMITS.apiCallsPerDayFree)} calls a day free, {count(OUR_LIMITS.apiCallsPerDayPaid)} with a card. <Source url={OUR_LIMIT_DOCS} /></>, <>Buffer&apos;s API is GraphQL; its guide moves users of the older REST API across. <Source url={restMigration} /> Included on every plan: {count(BUFFER_API_LIMITS.free.perDay)} requests in 24 hours on Free, {count(BUFFER_API_LIMITS.essentials.perDay)} on Essentials, and {count(BUFFER_API_LIMITS.free.perChannelMonth)} or {count(BUFFER_API_LIMITS.essentials.perChannelMonth)} per channel in 30 days. <Source url={pricing} /></>],
    ["MCP server", "Included on the free tier and for paying customers.", <>Included on every plan, Free too. It shares the API&apos;s limits. <Source url={mcp} /></>],
  ];

  return (
    <BlogShell>
      <main className="mx-auto max-w-4xl px-5 py-16 leading-relaxed sm:px-8">
        <JsonLd data={pageJsonLd({ path: PATH, name: NAME, crumbs: [{ name: "Comparisons", path: "/compare" }], questions: QUESTIONS })} />
        <Link href="/compare" className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All comparisons</Link>
        <SchedulerLogos names={["Post Social", "Buffer"]} className="size-11 rounded-[11px]" />
        <h1 className="lp-h2 mt-5">Post Social vs <span className="lp-display lp-ink">Buffer</span></h1>
        <p className="mt-5 max-w-2xl">Both charge by the connected account, have a free plan and let Claude, ChatGPT or any AI agent schedule your posts. Post Social keeps your first two accounts free however many you add, and its agent tools also cover comments, DMs and automations. Buffer&apos;s free plan holds three channels, and it reaches four more networks.</p>
        <p className="mt-3 max-w-2xl text-sm text-[#FAF6F0]/65">How we checked: every Buffer figure was read from Buffer&apos;s own site on {BUFFER_CHECKED}, and the page it came from is linked beside it.</p>

        <h2 className={H2}>What you pay each month</h2>
        <Versus other="Buffer" first="Accounts" caption="Prices in USD, billed monthly, for accounts connected all month. Buffer calls an account a channel." rows={cost} />
        <p className="mt-4">On a paid Buffer plan every channel is billed, the three free ones included. <Source url={pricing} /> Billed yearly, Essentials is ${BUFFER_YEARLY.perChannelMonth} a channel a month (${BUFFER_YEARLY.perChannelYear} a year) for the first ten. <Source url={rates} /></p>
        <p className="mt-3">Posting to X through Post Social needs a card. Posts cost {xPriceText()}. <Source url={OURS} /> Buffer&apos;s pricing page lists no separate fee for posts to X. <Source url={pricing} /></p>

        <h2 className={H2}>What your AI agent can do</h2>
        <Versus other="Buffer" first="Task" caption="Buffer's column follows the list of tools in its MCP server guide, which says the server can only do what those tools do." rows={agent} />
        <StartBand heading="See it on your own accounts">Connect an account, add Post Social to Claude or ChatGPT and ask for your first post.</StartBand>

        <h2 className={H2}>Networks, hosting and access</h2>
        <Versus other="Buffer" first="Feature" caption="Where each one posts, where it runs and how your own code reaches it." rows={basics} />

        <h2 className={H2}>When Buffer is the better pick</h2>
        <p className="mt-3">Choose Buffer if you have exactly three accounts and a queue of {BUFFER_FREE.scheduledPerChannel} posts on each is enough, since its Free plan covers them, or if you publish to {BUFFER_EXTRA_NETWORKS.replace(" and ", " or ")}. It also suits frequent posting to X, with no separate fee listed <Source url={pricing} />, and teams: its Team plan, from ${BUFFER_TEAM_PER_CHANNEL} a channel a month, adds unlimited team members and approval workflows. <Source url={rates} /> For a very long account list it costs less too: from {cheaperFrom} accounts Essentials is below Post Social&apos;s price, and 100 accounts are {bufferPrice(100)}/month against {ourPrice(100)} here. <Source url={rates} /></p>

        <h2 className={H2}>Moving from Buffer</h2>
        <p className="mt-3">Connecting an account takes a few minutes: sign in with the network once. Posts already scheduled in Buffer do not move over by themselves, so ask your AI agent to schedule them again in Post Social.</p>

        <Questions items={QUESTIONS} />
        <RelatedPages links={comparisonRelated(PATH)} />
        <StartBand heading="Try Post Social with your AI agent">It takes a few minutes to connect an account and schedule your first post.</StartBand>
      </main>
    </BlogShell>
  );
}
