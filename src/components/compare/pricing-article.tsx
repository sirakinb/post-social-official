import Link from "next/link";
import { BlogShell, JsonLd } from "@/components/blog/blog-parts";
import { Bullets, Sourced, type Fact } from "@/components/compare/alternatives-article";
import { H2, Questions, StartBand, pageJsonLd, type Question } from "@/components/compare/parts";
import { RelatedPages, pricingGuideRelated } from "@/components/related-pages";
import { SchedulerLogos, type Scheduler } from "@/components/scheduler-logo";
import { GUIDES_PATH, guidePath } from "@/lib/pricing-guides";

// The layout of a pricing guide (/guides/<tool>-pricing), filled from one content file in
// src/content/pricing-guides. The order: what the tool costs on each plan, what its free plan
// or trial really covers, the fees on top, the same accounts priced on Post Social, when the
// other tool is the better pick, questions.

// A small table: its first column names the row.
export type PriceTable = { caption: string; columns: string[]; rows: string[][] };

export type PricingContent = {
  slug: string; // "manychat-pricing": the address under /guides
  rival: string; // "manychat": the same name /alternatives/<rival> and /compare/<rival> use
  tool: Scheduler;
  title: string; // for search results
  description: string;
  intro: string;
  howChecked: Fact; // the day the figures were read, and from where
  plans: { text: Fact; table: PriceTable; note?: Fact };
  free: { heading: string; facts: Fact[] }; // "What the free plan and the trial cover"
  fees: Fact[];
  ours: { heading: string; text: Fact; table: PriceTable; note?: Fact; facts: Fact[] };
  better: Fact[]; // when the other tool is the better pick
  questions: Question[];
};

export const pricingPath = (content: Pick<PricingContent, "slug">) => guidePath(content.slug);
export const pricingName = (content: Pick<PricingContent, "tool">) => `${content.tool} pricing`;

function Table({ table }: { table: PriceTable }) {
  return (
    <div className="mt-5 overflow-x-auto">
      <table className="w-full text-left text-sm sm:text-base">
        <caption className="sr-only">{table.caption}</caption>
        <thead>
          <tr>{table.columns.map((name) => <th key={name} scope="col" className="py-2 pr-4 align-bottom">{name}</th>)}</tr>
        </thead>
        <tbody>
          {table.rows.map(([label, ...cells]) => (
            <tr key={label} className="border-t border-white/15 align-top">
              <th scope="row" className="py-2.5 pr-4 font-normal">{label}</th>
              {cells.map((cell, i) => <td key={table.columns[i + 1]} className="py-2.5 pr-4">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const NOTE = "mt-3 max-w-2xl text-sm text-[#FAF6F0]/65";

export function PricingArticle({ content }: { content: PricingContent }) {
  const { tool, plans, free, ours } = content;
  const path = pricingPath(content);
  return (
    <BlogShell>
      <main className="mx-auto max-w-4xl px-5 py-16 leading-relaxed sm:px-8">
        <JsonLd data={pageJsonLd({ path, name: pricingName(content), crumbs: [{ name: "Pricing guides", path: GUIDES_PATH }], questions: content.questions })} />
        <Link href={GUIDES_PATH} className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All pricing guides</Link>
        <SchedulerLogos names={[tool]} className="size-11 rounded-[11px]" />
        <h1 className="lp-h2 mt-5">{tool} <span className="lp-display lp-ink">pricing</span></h1>
        <p className="mt-5 max-w-2xl">{content.intro}</p>
        <p className={NOTE}>How we checked: <Sourced fact={content.howChecked} /></p>

        <h2 className={H2}>What {tool} costs</h2>
        <p className="mt-3 max-w-2xl"><Sourced fact={plans.text} /></p>
        <Table table={plans.table} />
        {plans.note && <p className={NOTE}><Sourced fact={plans.note} /></p>}

        <h2 className={H2}>{free.heading}</h2>
        <Bullets facts={free.facts} />

        <h2 className={H2}>Fees on top</h2>
        <Bullets facts={content.fees} />

        <h2 className={H2}>{ours.heading}</h2>
        <p className="mt-3 max-w-2xl"><Sourced fact={ours.text} /></p>
        <Table table={ours.table} />
        {ours.note && <p className={NOTE}><Sourced fact={ours.note} /></p>}
        <Bullets facts={ours.facts} />
        <StartBand heading="See it on your own accounts">Connect an account, add Post Social to Claude or ChatGPT and ask for your first post.</StartBand>

        <h2 className={H2}>When {tool} is the better pick</h2>
        <Bullets facts={content.better} />

        <Questions items={content.questions} />
        <RelatedPages links={pricingGuideRelated(path)} />
        <StartBand heading="Try Post Social with your AI agent">It takes a few minutes to connect an account and schedule your first post.</StartBand>
      </main>
    </BlogShell>
  );
}
