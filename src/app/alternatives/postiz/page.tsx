import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { BlogShell } from "@/components/blog/blog-parts";
import { SchedulerLogo, SchedulerLogos, type Scheduler } from "@/components/scheduler-logo";
import { SITE } from "@/lib/site";
import { monthlyBill, FREE_ACCOUNTS, xPriceText } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Postiz alternatives: 7 schedulers compared · Post Social",
  alternates: { canonical: `${SITE}/alternatives/postiz`, types: { "text/markdown": `${SITE}/markdown/alternatives/postiz` } },
  description: "Seven schedulers to consider instead of Postiz, with what each is best for and what five accounts cost, linked to each tool's own pricing page.",
};

// Every competitor figure on this page was read from the page it links to on December 20, 2026.
function Source({ url }: { url: string }) {
  return <a className="text-xs text-[#cbb4ff] underline underline-offset-4 [overflow-wrap:anywhere]" href={`https://${url}`}>{url}</a>;
}

const OURS = "www.postsocial.xyz/pricing";

type Alternative = { name: Scheduler; bestFor: string; price: ReactNode; free: ReactNode; about: ReactNode };

export default function PostizAlternatives() {
  const alternatives: Alternative[] = [
    {
      name: "Post Social",
      bestFor: "Running your accounts from Claude, ChatGPT or any AI agent",
      price: <>${monthlyBill(5).total}/month <Source url={OURS} /></>,
      free: <>Your first {FREE_ACCOUNTS} accounts stay free. <Source url={OURS} /> Unlimited scheduled posts.</>,
      about: <>Your AI agent schedules, publishes and reads results on Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X. The free tier includes unlimited scheduled posts, the REST API and the MCP server, and you pay per connected account instead of choosing a plan. There is no self-hosted edition. Posting to X needs a card and costs {xPriceText()}.</>,
    },
    {
      name: "Buffer",
      bestFor: "A free plan and a simple queue",
      price: <>$30/month on Essentials <Source url="buffer.com/pricing" /></>,
      free: <>Up to 3 channels, with 10 scheduled posts per channel. <Source url="buffer.com/pricing" /></>,
      about: <>Buffer bills per channel: $6 a month each for the first ten on Essentials. Its API and MCP server are included on every plan, the free one too. <Source url="buffer.com/mcp" /> It also publishes to Pinterest, Mastodon and Google Business Profile.</>,
    },
    {
      name: "Zernio",
      bestFor: "Developers building on an API",
      price: <>$18/month <Source url="zernio.com/pricing" /></>,
      free: <>Your first 2 accounts are free. <Source url="zernio.com/pricing" /></>,
      about: <>Zernio has no plans. Accounts three to ten cost $6 a month each and every account gets the full API. Zernio says it is built for developers, so expect to write code. Inbox messages and automation runs are billed on top once you pass the free amounts.</>,
    },
    {
      name: "Metricool",
      bestFor: "Analytics and reports",
      price: <>From $25/month on Starter, for up to 5 brands <Source url="metricool.com/pricing" /></>,
      free: <>1 brand and 20 posts a month, without LinkedIn or X. <Source url="metricool.com/pricing" /></>,
      about: <>Metricool counts brands, not accounts. A brand holds one profile on each network. Its MCP is on every plan, with limits on Free and Starter. API access starts on Advanced, from $67 a month, and each X account is a $10 a month add-on.</>,
    },
    {
      name: "Mixpost",
      bestFor: "Hosting it yourself for a one-time price",
      price: <>$299 once for Pro on your own server <Source url="mixpost.app/self-hosted" />, or $29/month on Cloud for 11 channels <Source url="mixpost.app/pricing" /></>,
      free: <>Lite is free and open source. It publishes to Facebook Pages, Mastodon and X only. <Source url="mixpost.app/self-hosted" /></>,
      about: <>The closest match if you came to Postiz to run your own server. Pro has no limit on accounts or users and includes the MCP and API, with one year of updates. On Cloud, the MCP and API start on Momentum at $49 a month.</>,
    },
    {
      name: "Later",
      bestFor: "Brands that also post to Snapchat",
      price: <>$18.75/month on Starter, billed yearly <Source url="later.com/pricing" /></>,
      free: <>A 14-day trial. <Source url="later.com/pricing" /></>,
      about: <>Later sells social sets: one profile each on Instagram, Facebook, TikTok, Threads, YouTube, Pinterest, LinkedIn and Snapchat. Starter covers one set, one user and 30 posts per profile a month. Its pricing page lists no API or MCP server, so it suits people who schedule by hand.</>,
    },
    {
      name: "Hootsuite",
      bestFor: "Larger teams",
      price: <>$99/month on Essentials <Source url="www.hootsuite.com/plans" /></>,
      free: <>A 14-day trial. <Source url="www.hootsuite.com/plans" /></>,
      about: <>Hootsuite is sold per user. Essentials covers one user and up to five accounts, and drops to $69 a month when billed yearly. Professional, at $299 per user a month, covers unlimited accounts. MCP connectors are listed on every plan.</>,
    },
  ];

  return (
    <BlogShell>
      <main className="mx-auto max-w-4xl px-5 py-16 leading-relaxed sm:px-8">
        <Link href="/alternatives" className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All alternatives</Link>
        <SchedulerLogos names={["Postiz"]} className="size-11 rounded-[11px]" />
        <h1 className="lp-h2 mt-5">7 Postiz <span className="lp-display lp-ink">alternatives</span></h1>
        <p className="mt-5 max-w-2xl">Postiz is a scheduler you can run on your own server or use as Postiz Cloud. The hosted service has a 7-day trial and starts at $29/month. <Source url="postiz.com/pricing" /> If you want an ongoing free tier, a smaller bill for a few accounts or no server to look after, these seven are worth a look.</p>
        <div className="mt-10 overflow-x-auto">
          <table className="w-full text-left text-sm leading-relaxed sm:min-w-[40rem] sm:text-base">
            <caption className="pb-4 text-left text-[#FAF6F0]/75">Prices in USD, billed monthly unless a row says otherwise, before usage fees. Checked on December 20, 2026.</caption>
            <thead>
              <tr>{["Scheduler", "Best for", "Five accounts", "Free option"].map((name) => <th key={name} scope="col" className={name === "Best for" ? "hidden py-3 pr-4 sm:table-cell" : "py-3 pr-4"}>{name}</th>)}</tr>
            </thead>
            <tbody>
              {alternatives.map(({ name, bestFor, price, free }) => (
                <tr key={name} className="border-t border-white/15 align-top">
                  <th scope="row" className="py-4 pr-4"><span className="flex items-center gap-2.5"><SchedulerLogo name={name} className="size-6 rounded-md" />{name}</span></th>
                  <td className="hidden py-4 pr-5 sm:table-cell">{bestFor}</td>
                  <td className="py-4 pr-4 sm:w-1/4 sm:pr-5">{price}</td>
                  <td className="py-4 sm:w-1/4">{free}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-6">
          {alternatives.map(({ name, bestFor, about }, index) => (
            <section key={name}>
              <h2 className="mt-10 flex items-center gap-3 text-2xl font-semibold"><SchedulerLogo name={name} className="size-8 rounded-lg" />{index + 1}. {name}</h2>
              <p className="mt-2 text-sm text-[#FFC48A]">Best for: {bestFor.charAt(0).toLowerCase() + bestFor.slice(1)}</p>
              <p className="mt-3">{about}</p>
            </section>
          ))}
        </div>
        <h2 className="mt-12 text-2xl font-semibold">When to stay with Postiz</h2>
        <p className="mt-3">Stay with Postiz if you publish to a Reddit community or a Discord server from the same calendar, or if you want one flat price for a whole team. Its Team plan is $39/month with unlimited team members. <Source url="postiz.com/pricing" /></p>
        <p className="mt-6">See <Link href="/compare/postiz" className="underline">Post Social and Postiz side by side</Link>, or <a href="/docs" className="underline">connect your AI agent</a>.</p>
      </main>
    </BlogShell>
  );
}
