import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell, JsonLd } from "@/components/blog/blog-parts";
import { H2, Questions, Source, StartBand, pageJsonLd } from "@/components/compare/parts";
import { Versus, type Row } from "@/components/compare/versus";
import { RelatedPages, comparisonRelated } from "@/components/related-pages";
import { SchedulerLogos } from "@/components/scheduler-logo";
import { OUR_LIMITS } from "@/lib/buffer-facts";
import { NETWORKS, ourPrice } from "@/lib/postiz-facts";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, X_PRICES, xPriceText } from "@/lib/pricing";
import { SITE } from "@/lib/site";
import { ZERNIO_CHECKED, ZERNIO_EXTRA_NETWORKS, ZERNIO_FREE_ACCOUNTS, ZERNIO_QUESTIONS, ZERNIO_SOURCES, ZERNIO_USAGE, zernioPrice } from "@/lib/zernio-facts";

const PATH = "/compare/zernio";
const NAME = "Post Social vs Zernio";

export const metadata: Metadata = {
  title: "Post Social vs Zernio: prices, usage fees and networks",
  alternates: { canonical: `${SITE}${PATH}`, types: { "text/markdown": `${SITE}/markdown/compare/zernio` } },
  description: "What the same accounts cost each month on Post Social and Zernio, what each bills on top, and the networks, self-hosting, REST API and MCP server side by side.",
};

const OURS = "www.postsocial.xyz/pricing";
const OUR_BILLING = "www.postsocial.xyz/docs/billing";
const OUR_LIMIT_DOCS = "www.postsocial.xyz/docs/limits";
const { pricing, x, platforms, limits, mcp, mcpSetup, home } = ZERNIO_SOURCES;
const QUESTIONS = [ZERNIO_QUESTIONS.cheaper, ZERNIO_QUESTIONS.networks, ZERNIO_QUESTIONS.code, ZERNIO_QUESTIONS.selfHost];

const count = (n: number) => n.toLocaleString("en-US");
const bills = (label: string, accounts: number): Row => [label, <>{ourPrice(accounts)}/month <Source url={OURS} /></>, <>{zernioPrice(accounts)}/month <Source url={pricing} /></>];

export default function ZernioComparison() {
  const cost: Row[] = [
    ["Free tier or trial", <>A free tier, not a trial: your first {FREE_ACCOUNTS} accounts stay free, with no card. <Source url={OURS} /></>, <>A free tier too: the first {ZERNIO_FREE_ACCOUNTS} accounts are free, with no card. <Source url={pricing} /></>],
    ["Two accounts", <>$0 <Source url={OURS} /></>, <>$0 <Source url={pricing} /></>],
    bills("Five accounts", 5),
    bills("Ten accounts", 10),
    bills("Twenty accounts", 20),
  ];
  const usage: Row[] = [
    ["Posts to X", <>{xPriceText()}. Needs a card. <Source url={OURS} /></>, <>{ZERNIO_USAGE.xPostCents} cents each, {ZERNIO_USAGE.xPostWithLinkCents} cents with a link: X&apos;s own rates with no markup, paid from a prepaid balance. <Source url={x} /></>],
    ["Comment-to-DM automations", <>Free for the first {AUTOMATION_PRICES.freePeople} people each month, then {Math.round(AUTOMATION_PRICES.perPerson * 100)} cents a person. <Source url={OURS} /></>, <>Free for the first {count(ZERNIO_USAGE.freeRuns)} runs each month, then ${ZERNIO_USAGE.dollarsPerThousandRuns} per 1,000. <Source url={pricing} /></>],
    ["Messages you send", <>Replies you type in the inbox are not billed. <Source url={OUR_BILLING} /></>, <>Free for the first {count(ZERNIO_USAGE.freeMessages)} each month, then ${ZERNIO_USAGE.dollarsPerTenThousandMessages} per 10,000. <Source url={pricing} /></>],
    ["Posts each month", <>Up to {count(OUR_LIMITS.postsPerMonth)} published posts. <Source url={OUR_LIMIT_DOCS} /></>, <>Unlimited. <Source url={pricing} /></>],
  ];
  const basics: Row[] = [
    ["Networks", `${NETWORKS}.`, <>Those eight and others, including {ZERNIO_EXTRA_NETWORKS}. <Source url={platforms} /></>],
    ["Self-hosting", "Post Social runs it for you. No self-hosted edition is offered.", <>Hosted by Zernio; no self-hosted edition is listed. <Source url={pricing} /> Its MCP server can also run on your own machine. <Source url={mcpSetup} /></>],
    ["REST API", <>Included on the free tier and for paying customers: {count(OUR_LIMITS.apiCallsPerDayFree)} calls a day free, {count(OUR_LIMITS.apiCallsPerDayPaid)} with a card. <Source url={OUR_LIMIT_DOCS} /></>, <>Included on every account. <Source url={pricing} /> {ZERNIO_USAGE.requestsPerMinuteFree} requests a minute with up to {ZERNIO_FREE_ACCOUNTS} accounts, {ZERNIO_USAGE.requestsPerMinutePaid} from {ZERNIO_FREE_ACCOUNTS + 1}. <Source url={limits} /></>],
    ["MCP server", "Included on the free tier and for paying customers.", <>Included at no extra cost. <Source url={mcp} /></>],
  ];

  return (
    <BlogShell>
      <main className="mx-auto max-w-4xl px-5 py-16 leading-relaxed sm:px-8">
        <JsonLd data={pageJsonLd({ path: PATH, name: NAME, crumbs: [{ name: "Comparisons", path: "/compare" }], questions: QUESTIONS })} />
        <Link href="/compare" className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All comparisons</Link>
        <SchedulerLogos names={["Post Social", "Zernio"]} className="size-11 rounded-[11px]" />
        <h1 className="lp-h2 mt-5">Post Social vs <span className="lp-display lp-ink">Zernio</span></h1>
        <p className="mt-5 max-w-2xl">Both charge by the connected account, keep your first two accounts free and let Claude, ChatGPT or any AI agent post for you. Post Social costs less for the same accounts and needs no code. Zernio reaches more networks and adds ads, WhatsApp, SMS and calls.</p>
        <p className="mt-3 max-w-2xl text-sm text-[#FAF6F0]/65">How we checked: every Zernio figure was read from Zernio&apos;s own site on {ZERNIO_CHECKED}, and the page it came from is linked beside it.</p>

        <h2 className={H2}>What you pay each month</h2>
        <Versus other="Zernio" first="Accounts" caption="Prices in USD, billed monthly, for accounts connected all month. Usage fees are in the next table." rows={cost} />

        <h2 className={H2}>What is billed on top</h2>
        <Versus other="Zernio" first="Usage" caption="Fees and limits that sit outside the price per account. The two count automations differently: by person here, by run on Zernio." rows={usage} />

        <h2 className={H2}>Who each one is made for</h2>
        <p className="mt-3">Zernio says it is &ldquo;built for developers and teams with technical resources&rdquo;, and that it also connects to n8n, Make and Zapier. <Source url={pricing} /> Post Social is made for the person who runs the accounts. Connect one, add Post Social to Claude or ChatGPT and ask for a post in your own words. The web app has a calendar, analytics and an inbox for the days you would rather do it by hand.</p>
        <StartBand heading="See it on your own accounts">Connect an account, add Post Social to Claude or ChatGPT and ask for your first post.</StartBand>

        <h2 className={H2}>Networks, hosting and access</h2>
        <Versus other="Zernio" first="Feature" caption="Where each one posts, where it runs and how your own code reaches it." rows={basics} />

        <h2 className={H2}>When Zernio is the better pick</h2>
        <p className="mt-3">Choose Zernio if you are building a product and want your own users to connect their accounts under your brand <Source url={home} />, if you publish to {ZERNIO_EXTRA_NETWORKS.replace(" and ", " or ")} <Source url={platforms} />, or if you want ads, WhatsApp, SMS and calls in the same tool. It also suits heavy posting to X, at {ZERNIO_USAGE.xPostCents} cents a post against {Math.round(X_PRICES.post * 100)} cents here <Source url={x} />, and busy automations, with {count(ZERNIO_USAGE.freeRuns)} free runs a month. <Source url={pricing} /></p>

        <h2 className={H2}>Moving from Zernio</h2>
        <p className="mt-3">Connecting an account takes a few minutes: sign in with the network once. Posts already scheduled in Zernio do not move over by themselves, so ask your AI agent to schedule them again in Post Social.</p>

        <Questions items={QUESTIONS} />
        <RelatedPages links={comparisonRelated(PATH)} />
        <StartBand heading="Try Post Social with your AI agent">It takes a few minutes to connect an account and schedule your first post.</StartBand>
      </main>
    </BlogShell>
  );
}
