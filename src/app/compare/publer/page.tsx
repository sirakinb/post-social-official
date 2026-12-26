import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell, JsonLd } from "@/components/blog/blog-parts";
import { H2, Questions, Source, StartBand, pageJsonLd } from "@/components/compare/parts";
import { Versus, type Row } from "@/components/compare/versus";
import { RelatedPages, comparisonRelated } from "@/components/related-pages";
import { SchedulerLogos } from "@/components/scheduler-logo";
import { OUR_LIMITS } from "@/lib/buffer-facts";
import { NETWORKS, ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, xPriceText } from "@/lib/pricing";
import { PUBLER_API_LIMIT, PUBLER_CHECKED, PUBLER_DAILY, PUBLER_EXTRA_NETWORKS, PUBLER_FREE, PUBLER_FREE_EVERY, PUBLER_PLANS, PUBLER_QUESTIONS, PUBLER_SOURCES, PUBLER_TRIAL_DAYS, PUBLER_YEARLY_PERCENT_OFF, publerCheaperAt, publerPrice } from "@/lib/publer-facts";
import { SITE } from "@/lib/site";

const PATH = "/compare/publer";
const NAME = "Post Social vs Publer";

export const metadata: Metadata = {
  title: "Post Social vs Publer: prices, free plans and AI agent tools",
  alternates: { canonical: `${SITE}${PATH}`, types: { "text/markdown": `${SITE}/markdown/compare/publer` } },
  description: "What the same accounts cost each month on Post Social and on Publer's two paid plans, how the free plans differ, and what your AI agent can do on each, with a source for every price.",
};

const OURS = "www.postsocial.xyz/pricing";
const OUR_LIMIT_DOCS = "www.postsocial.xyz/docs/limits";
const { plans, business: trial, mcp, mcpSetup, api, limits } = PUBLER_SOURCES;
const { professional, business } = PUBLER_PLANS;
const QUESTIONS = [PUBLER_QUESTIONS.cheaper, PUBLER_QUESTIONS.free, PUBLER_QUESTIONS.agent];

const count = (n: number) => n.toLocaleString("en-US");
const ours = (accounts: number) => <>{ourPrice(accounts)}{accounts > FREE_ACCOUNTS ? "/month" : ""} <Source url={OURS} /></>;
// Publer's price on each paid plan: "$20/month on Professional, $35/month on Business".
const paid = (accounts: number) => <>{publerPrice("professional", accounts)}/month on {professional.name}, {publerPrice("business", accounts)}/month on {business.name} <Source url={plans} /></>;
const bills = (label: string, accounts: number): Row => [label, ours(accounts), paid(accounts)];
// Publer's Free plan holds this many accounts, so its free and paid prices are both shown.
const freeOrPaid = (label: string, accounts: number): Row => [label, ours(accounts), <>$0 on Free, or {paid(accounts)}</>];
const notListed = <>Not among the tasks its MCP page lists. <Source url={mcp} /></>;

export default function PublerComparison() {
  const cheaper = publerCheaperAt("professional");
  const [cheaperFrom, cheaperTo] = [cheaper[0], cheaper[cheaper.length - 1]];
  const cost: Row[] = [
    ["Free plan or trial", <>A free plan, not a trial: your first {FREE_ACCOUNTS} accounts stay free, with no limit on scheduled posts. <Source url={OURS} /></>, <>A free plan too: {PUBLER_FREE.accounts} accounts, none on X, each holding {PUBLER_FREE.scheduledPerAccount} scheduled posts at a time. <Source url={plans} /> Paid plans start with a {PUBLER_TRIAL_DAYS}-day trial. <Source url={trial} /></>],
    freeOrPaid("Two accounts", 2),
    freeOrPaid("Three accounts", 3),
    bills("Five accounts", 5),
    bills("Ten accounts", 10),
    bills("Twenty-five accounts", 25),
  ];
  const agent: Row[] = [
    ["Schedule and publish posts", "Yes", <>Yes <Source url={mcp} /></>],
    ["Read how posts did", "Yes", <>Yes, and how competitors did. <Source url={mcp} /></>],
    ["Answer comments", "Yes, on Instagram, Facebook Pages and Threads.", <>{notListed} Publer can schedule a first comment on your own post. <Source url={plans} /></>],
    ["Read and answer DMs", "Yes, on Instagram and Facebook Pages.", notListed],
    ["Comment-to-DM automations", <>Yes. Free for the first {AUTOMATION_PRICES.freePeople} people each month. <Link href="/docs/automations" className="text-xs text-[#cbb4ff] underline underline-offset-4">How they work</Link></>, notListed],
  ];
  const basics: Row[] = [
    ["Networks", `${NETWORKS}.`, <>Those eight and {PUBLER_EXTRA_NETWORKS}. <Source url={plans} /></>],
    ["Posts", <>No limit on posts waiting in the queue. Up to {count(OUR_LIMITS.postsPerMonth)} published a month. <Source url={OUR_LIMIT_DOCS} /></>, <>Free: {PUBLER_FREE.scheduledPerAccount} scheduled per account at a time. <Source url={plans} /> Paid: unlimited, under daily limits such as {PUBLER_DAILY.instagram} Instagram posts per account on {professional.name}. <Source url={limits} /></>],
    ["Self-hosting", "Post Social runs it for you. No self-hosted edition is offered.", <>Hosted by Publer; no self-hosted edition is listed. <Source url={plans} /></>],
    ["REST API", <>Included on the free tier and for paying customers: {count(OUR_LIMITS.apiCallsPerDayFree)} calls a day free, {count(OUR_LIMITS.apiCallsPerDayPaid)} with a card. <Source url={OUR_LIMIT_DOCS} /></>, <>On {business.name} and Enterprise only: up to {PUBLER_API_LIMIT.requests} requests every {PUBLER_API_LIMIT.minutes} minutes. <Source url={api} /></>],
    ["MCP server", "Included on the free tier and for paying customers.", <>On {business.name} and Enterprise only. <Source url={mcpSetup} /></>],
  ];

  return (
    <BlogShell>
      <main className="mx-auto max-w-4xl px-5 py-16 leading-relaxed sm:px-8">
        <JsonLd data={pageJsonLd({ path: PATH, name: NAME, crumbs: [{ name: "Comparisons", path: "/compare" }], questions: QUESTIONS })} />
        <Link href="/compare" className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All comparisons</Link>
        <SchedulerLogos names={["Post Social", "Publer"]} className="size-11 rounded-[11px]" />
        <h1 className="lp-h2 mt-5">Post Social vs <span className="lp-display lp-ink">Publer</span></h1>
        <p className="mt-5 max-w-2xl">Both charge by the connected account, have a free plan and let Claude, ChatGPT or any AI agent schedule your posts. On Post Social the API, the MCP server and analytics come with every account, the free ones too. On Publer they come with {business.name}, the higher-priced of its two paid plans, and Publer reaches five more networks.</p>
        <p className="mt-3 max-w-2xl text-sm text-[#FAF6F0]/65">How we checked: every Publer figure was read from Publer&apos;s own site on {PUBLER_CHECKED}, and the page it came from is linked beside it.</p>

        <h2 className={H2}>What you pay each month</h2>
        <Versus other="Publer" first="Accounts" caption="Prices in USD, billed monthly, for accounts connected all month. Publer's are from the calculator on its pricing page." rows={cost} />
        <p className="mt-4">Publer charges ${professional.one} for one account, ${professional.two} for two and ${professional.each} each from three on {professional.name} (${business.one}, ${business.two} and ${business.each} on {business.name}), and every {PUBLER_FREE_EVERY}th account is free. Billed yearly, both plans are {PUBLER_YEARLY_PERCENT_OFF}% less. VAT is not included. <Source url={plans} /></p>
        <p className="mt-3">Posting to X through Post Social needs a card. Posts cost {xPriceText()}. <Source url={OURS} /> Publer connects X on paid plans only and lists no separate fee for posts to X. <Source url={plans} /></p>

        <h2 className={H2}>What your AI agent can do</h2>
        <Versus other="Publer" first="Task" caption="Publer's column follows the page for its MCP server, which needs the Business plan." rows={agent} />
        <StartBand heading="See it on your own accounts">Connect an account, add Post Social to Claude or ChatGPT and ask for your first post.</StartBand>

        <h2 className={H2}>Networks, hosting and access</h2>
        <Versus other="Publer" first="Feature" caption="Where each one posts, where it runs and how your own code reaches it." rows={basics} />

        <h2 className={H2}>When Publer is the better pick</h2>
        <p className="mt-3">Choose Publer if you publish to {PUBLER_EXTRA_NETWORKS.replace(" and ", " or ")}, or post to X often: it lists no fee per post <Source url={plans} /> and allows {PUBLER_DAILY.x} a day on {professional.name}. <Source url={limits} /> Its Free plan suits three accounts with a short queue. If you need no API or MCP server, {professional.name} costs less from {cheaperFrom} to {cheaperTo} accounts: {cheaperFrom} are {publerPrice("professional", cheaperFrom)}/month against {ourPrice(cheaperFrom)} here. It also brings RSS automations and, on {business.name}, post recycling and competitor analysis. <Source url={plans} /></p>

        <h2 className={H2}>Moving from Publer</h2>
        <p className="mt-3">Connecting an account takes a few minutes: sign in with the network once. Posts already scheduled in Publer do not move over by themselves, so ask your AI agent to schedule them again in Post Social.</p>

        <Questions items={QUESTIONS} />
        <RelatedPages links={comparisonRelated(PATH)} />
        <StartBand heading="Try Post Social with your AI agent">It takes a few minutes to connect an account and schedule your first post.</StartBand>
      </main>
    </BlogShell>
  );
}
