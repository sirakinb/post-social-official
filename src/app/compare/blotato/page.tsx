import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell, JsonLd } from "@/components/blog/blog-parts";
import { H2, Questions, Source, StartBand, pageJsonLd } from "@/components/compare/parts";
import { Versus, type Row } from "@/components/compare/versus";
import { RelatedPages, comparisonRelated } from "@/components/related-pages";
import { SchedulerLogos } from "@/components/scheduler-logo";
import { BLOTATO_PLANS, blotatoCheaperFrom } from "@/content/alternatives/blotato";
import { BLOTATO_AUTOMATIONS, BLOTATO_CHECKED, BLOTATO_EXTRA_NETWORKS, BLOTATO_POSTS_PER_MINUTE, BLOTATO_QUESTIONS, BLOTATO_QUEUE, BLOTATO_SOLO_CREDITS, BLOTATO_SOURCES, BLOTATO_TRIAL, blotatoOption } from "@/lib/blotato-facts";
import { OUR_LIMITS } from "@/lib/buffer-facts";
import { NETWORKS, ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, automationBill, xPriceText } from "@/lib/pricing";
import { SITE } from "@/lib/site";

const PATH = "/compare/blotato";
const NAME = "Post Social vs Blotato";

export const metadata: Metadata = {
  title: "Post Social vs Blotato: prices, free tier and AI agent tools",
  alternates: { canonical: `${SITE}${PATH}`, types: { "text/markdown": `${SITE}/markdown/compare/blotato` } },
  description: "What the same accounts cost each month on Post Social and Blotato, a free tier against a 7-day trial, and what your AI agent can do on each, with a source for every price.",
};

const OURS = "www.postsocial.xyz/pricing";
const OUR_LIMIT_DOCS = "www.postsocial.xyz/docs/limits";
const { pricing, mcp, analytics, limits } = BLOTATO_SOURCES;
const QUESTIONS = [BLOTATO_QUESTIONS.cheaper, BLOTATO_QUESTIONS.free, BLOTATO_QUESTIONS.agent];

const count = (n: number) => n.toLocaleString("en-US");
const ours = (accounts: number) => <>{ourPrice(accounts)}{accounts > FREE_ACCOUNTS ? "/month" : ""} <Source url={OURS} /></>;
// Blotato's cheapest price for this many accounts: "$54/month on Solo: $29 plus 5 extra accounts at $5 each."
const theirs = (accounts: number) => {
  const { plan, extra, total } = blotatoOption(accounts);
  return <>${total}/month on {plan.name}{extra ? `: $${plan.price} plus ${extra} extra accounts at $${plan.extra} each.` : ""} <Source url={pricing} /></>;
};
const bills = (label: string, accounts: number): Row => [label, ours(accounts), theirs(accounts)];
const onMeta = <>Yes, on Instagram and Facebook. <Source url={mcp} /></>;

export default function BlotatoComparison() {
  const [solo, team] = BLOTATO_PLANS;
  const cheaperFrom = blotatoCheaperFrom() ?? 0;
  const cost: Row[] = [
    ["Free plan or trial", <>A free plan, not a trial: your first {FREE_ACCOUNTS} accounts stay free, with no limit on scheduled posts. <Source url={OURS} /></>, <>No free plan. A {BLOTATO_TRIAL.days}-day trial that needs a card and covers up to {BLOTATO_TRIAL.publishedPosts} published posts, without the API or the MCP server. <Source url={pricing} /></>],
    bills("Two accounts", 2),
    bills("Five accounts", 5),
    bills("Ten accounts", 10),
    bills("Twenty-five accounts", 25),
    bills("Fifty accounts", 50),
  ];
  const agent: Row[] = [
    ["Schedule and publish posts", "Yes", <>Yes <Source url={mcp} /></>],
    ["Read how posts did", "Yes, and posts made outside Post Social are counted too.", <>Yes, for posts published through Blotato. <Source url={analytics} /></>],
    ["Answer comments", "Yes, on Instagram, Facebook Pages and Threads.", onMeta],
    ["Read and answer DMs", "Yes, on Instagram and Facebook Pages.", onMeta],
    ["Comment-to-DM automations", <>Yes. Free for the first {AUTOMATION_PRICES.freePeople} people each month. <Link href="/docs/automations" className="text-xs text-[#cbb4ff] underline underline-offset-4">How they work</Link></>, <>Yes, on {BLOTATO_AUTOMATIONS.accounts} accounts, then ${BLOTATO_AUTOMATIONS.extraAccount} a month for each extra one. {solo.name} includes {count(BLOTATO_AUTOMATIONS.soloContacts)} active contacts a month, then ${BLOTATO_AUTOMATIONS.soloExtraContact.toFixed(2)} each. <Source url={pricing} /></>],
    ["Make images and videos", "No. Bring your own.", <>Yes, with AI credits: {count(BLOTATO_SOLO_CREDITS)} a month on {solo.name}. <Source url={pricing} /></>],
  ];
  const basics: Row[] = [
    ["Networks", `${NETWORKS}.`, <>Those eight and {BLOTATO_EXTRA_NETWORKS}. <Source url={mcp} /></>],
    ["Posts", <>No limit on posts waiting in the queue. Up to {count(OUR_LIMITS.postsPerMonth)} published a month. <Source url={OUR_LIMIT_DOCS} /></>, <>The queue holds {BLOTATO_PLANS.map((plan, i) => `${count(BLOTATO_QUEUE[i])} on ${plan.name}`).join(", ")}. <Source url={pricing} /></>],
    ["Self-hosting", "Post Social runs it for you. No self-hosted edition is offered.", <>Hosted by Blotato, and not self-hostable. <Source url={mcp} /></>],
    ["REST API", <>Included on the free tier and for paying customers: {count(OUR_LIMITS.apiCallsPerDayFree)} calls a day free, {count(OUR_LIMITS.apiCallsPerDayPaid)} with a card. <Source url={OUR_LIMIT_DOCS} /></>, <>On paid plans only: creating an API key ends the trial and starts the paid plan. <Source url={pricing} /> Up to {BLOTATO_POSTS_PER_MINUTE} new posts a minute. <Source url={limits} /></>],
    ["MCP server", "Included on the free tier and for paying customers.", <>On paid plans only, with the same tools on each. <Source url={mcp} /></>],
  ];

  return (
    <BlogShell>
      <main className="mx-auto max-w-4xl px-5 py-16 leading-relaxed sm:px-8">
        <JsonLd data={pageJsonLd({ path: PATH, name: NAME, crumbs: [{ name: "Comparisons", path: "/compare" }], questions: QUESTIONS })} />
        <Link href="/compare" className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All comparisons</Link>
        <SchedulerLogos names={["Post Social", "Blotato"]} className="size-11 rounded-[11px]" />
        <h1 className="lp-h2 mt-5">Post Social vs <span className="lp-display lp-ink">Blotato</span></h1>
        <p className="mt-5 max-w-2xl">Both let Claude, ChatGPT or any AI agent schedule your posts, answer comments and DMs and run comment-to-DM automations. Post Social keeps your first two accounts free, agent tools included, then charges by the account. Blotato sells plans from ${solo.price}/month that also make AI images and videos, and its trial leaves out the API and the MCP server.</p>
        <p className="mt-3 max-w-2xl text-sm text-[#FAF6F0]/65">How we checked: every Blotato figure was read from Blotato&apos;s own site on {BLOTATO_CHECKED}, and the page it came from is linked beside it.</p>

        <h2 className={H2}>What you pay each month</h2>
        <Versus other="Blotato" first="Accounts" caption="Prices in USD, billed monthly, for accounts connected all month. Blotato's price is its cheapest plan for that many accounts." rows={cost} />
        <p className="mt-4">Blotato is billed monthly only, with no yearly price. An extra account slot is billed whether or not an account is connected to it. <Source url={pricing} /></p>
        <p className="mt-3">Posting to X through Post Social needs a card. Posts cost {xPriceText()}. <Source url={OURS} /> Blotato charges no per-post fees. <Source url={pricing} /></p>

        <h2 className={H2}>What your AI agent can do</h2>
        <Versus other="Blotato" first="Task" caption="Blotato's column follows its own pages, linked in each row." rows={agent} />
        <StartBand heading="See it on your own accounts">Connect an account, add Post Social to Claude or ChatGPT and ask for your first post.</StartBand>

        <h2 className={H2}>Networks, hosting and access</h2>
        <Versus other="Blotato" first="Feature" caption="Where each one posts, where it runs and how your own code reaches it." rows={basics} />

        <h2 className={H2}>When Blotato is the better pick</h2>
        <p className="mt-3">Choose Blotato if you want the content made too: its plans come with credits for AI images and videos. <Source url={pricing} /> Pick it as well if you publish to {BLOTATO_EXTRA_NETWORKS.replace(" and ", " or ")}. <Source url={mcp} /> It suits frequent posting to X, since it charges no per-post fees, and automations that reach thousands of people: {solo.name} includes {count(BLOTATO_AUTOMATIONS.soloContacts)} active contacts, while {count(BLOTATO_AUTOMATIONS.soloContacts)} people here are ${automationBill(BLOTATO_AUTOMATIONS.soloContacts)} a month on top of accounts. And it costs less for a long account list: from {cheaperFrom} accounts {team.name} covers up to {team.accounts} for ${team.price}/month, against {ourPrice(team.accounts)} here for {team.accounts}. <Source url={pricing} /></p>

        <h2 className={H2}>Moving from Blotato</h2>
        <p className="mt-3">Connecting an account takes a few minutes. The steps are in <Link href="/alternatives/blotato#move" className="underline">how to move from Blotato to Post Social</Link>. Still comparing? See <Link href="/alternatives/blotato" className="underline">six Blotato alternatives</Link>.</p>

        <Questions items={QUESTIONS} />
        <RelatedPages links={comparisonRelated(PATH)} />
        <StartBand heading="Try Post Social with your AI agent">It takes a few minutes to connect an account and schedule your first post.</StartBand>
      </main>
    </BlogShell>
  );
}
