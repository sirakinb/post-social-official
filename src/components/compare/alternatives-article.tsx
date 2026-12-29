import Link from "next/link";
import { BlogShell, JsonLd, Rich } from "@/components/blog/blog-parts";
import { BULLETS, H2, Questions, Source, StartBand, pageJsonLd, type Question } from "@/components/compare/parts";
import { RelatedPages, alternativesRelated } from "@/components/related-pages";
import { SchedulerLogo, SchedulerLogos, type Scheduler } from "@/components/scheduler-logo";
import { COMPARISONS } from "@/lib/comparisons";

// The layout of an alternatives page (/alternatives/<slug>), filled from one content file in
// src/content/alternatives. The order is the one /alternatives/postiz set: the tool the reader
// uses now, what it does well, why people leave, what Post Social does about each reason, the
// list, how to move, when to stay, questions.

// A sentence or two and the page its figures were read from. Text may use [links](address).
export type Fact = { text: string; source?: string };

export type Alternative = { name: Scheduler; bestFor: string; price: Fact; free: Fact; about: Fact[] };

export type AlternativesContent = {
  slug: string;
  tool: Scheduler; // the one people are moving away from
  title: string; // for search results
  description: string;
  intro: string;
  howChecked: string;
  short: { text: Fact; caption: string; columns: string[]; rows: string[][]; note?: Fact };
  good: Fact[];
  reasons: Fact[];
  answers: Fact[]; // one for each reason, in the same order
  priceColumn: string;
  priceCaption: string;
  alternatives: Alternative[]; // Post Social first
  move: string[];
  stay: Fact[];
  questions: Question[];
};

export const alternativesPath = (slug: string) => `/alternatives/${slug}`;
export const alternativesName = (content: AlternativesContent) => `${content.alternatives.length} best ${content.tool} alternatives`;

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

export function Sourced({ fact }: { fact: Fact }) {
  return <><Rich text={fact.text} />{fact.source && <> <Source url={fact.source} /></>}</>;
}

export function Bullets({ facts }: { facts: Fact[] }) {
  return <ul className={BULLETS}>{facts.map((fact) => <li key={fact.text}><Sourced fact={fact} /></li>)}</ul>;
}

export function AlternativesArticle({ content }: { content: AlternativesContent }) {
  const { tool, short, alternatives } = content;
  const path = alternativesPath(content.slug);
  const comparison = COMPARISONS.find(({ href }) => href === `/compare/${content.slug}`);
  return (
    <BlogShell>
      <main className="mx-auto max-w-4xl px-5 py-16 leading-relaxed sm:px-8">
        <JsonLd data={pageJsonLd({ path, name: alternativesName(content), crumbs: [{ name: "Alternatives", path: "/alternatives" }], questions: content.questions, ranked: alternatives.map(({ name }) => name) })} />
        <Link href="/alternatives" className="mb-5 inline-block text-sm text-[#FFC48A] hover:underline"><span aria-hidden="true">← </span>All alternatives</Link>
        <SchedulerLogos names={[tool]} className="size-11 rounded-[11px]" />
        <h1 className="lp-h2 mt-5">{alternatives.length} best {tool} <span className="lp-display lp-ink">alternatives</span></h1>
        <p className="mt-5 max-w-2xl">{content.intro}</p>
        <p className="mt-3 max-w-2xl text-sm text-[#FAF6F0]/65">How we checked: {content.howChecked}</p>

        <h2 className={H2}>{tool} in short</h2>
        <p className="mt-3 max-w-2xl"><Sourced fact={short.text} /></p>
        <div className="mt-5 overflow-x-auto">
          <table className="w-full max-w-2xl text-left text-sm sm:text-base">
            <caption className="sr-only">{short.caption}</caption>
            <thead>
              <tr>{short.columns.map((name) => <th key={name} scope="col" className="py-2 pr-4 align-bottom">{name}</th>)}</tr>
            </thead>
            <tbody>
              {short.rows.map(([label, ...cells]) => (
                <tr key={label} className="border-t border-white/15">
                  <th scope="row" className="py-2.5 pr-4 font-normal">{label}</th>
                  {cells.map((cell, i) => <td key={short.columns[i + 1]} className="py-2.5 pr-4">{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {short.note && <p className="mt-3 max-w-2xl text-sm text-[#FAF6F0]/65"><Sourced fact={short.note} /></p>}

        <h2 className={H2}>What {tool} does well</h2>
        <Bullets facts={content.good} />
        <h2 className={H2}>Why people look for something else</h2>
        <Bullets facts={content.reasons} />
        <h2 className={H2}>What changes with Post Social</h2>
        <Bullets facts={content.answers} />
        <StartBand heading="See it on your own accounts">Connect an account, add Post Social to Claude or ChatGPT and ask for your first post.</StartBand>

        <h2 className={H2}>The {NUMBERS[alternatives.length] ?? alternatives.length} at a glance</h2>
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm leading-relaxed sm:min-w-[40rem] sm:text-base">
            <caption className="pb-4 text-left text-[#FAF6F0]/75">{content.priceCaption}</caption>
            <thead>
              <tr>{["Tool", "Best for", content.priceColumn, "Free option"].map((name) => <th key={name} scope="col" className={name === "Best for" ? "hidden py-3 pr-4 sm:table-cell" : "py-3 pr-4"}>{name}</th>)}</tr>
            </thead>
            <tbody>
              {alternatives.map(({ name, bestFor, price, free }) => (
                <tr key={name} className="border-t border-white/15 align-top">
                  <th scope="row" className="py-4 pr-4"><span className="flex items-center gap-2.5"><SchedulerLogo name={name} className="size-6 rounded-md" />{name}</span></th>
                  <td className="hidden py-4 pr-5 sm:table-cell">{bestFor}</td>
                  <td className="py-4 pr-4 sm:w-1/4 sm:pr-5"><Sourced fact={price} /></td>
                  <td className="py-4 sm:w-1/4"><Sourced fact={free} /></td>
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
              {about.map((fact) => <p key={fact.text} className="mt-3"><Sourced fact={fact} /></p>)}
            </section>
          ))}
        </div>
        {comparison && <p className="mt-6">See <Link href={comparison.href} className="underline">Post Social and {tool} side by side</Link>.</p>}

        <h2 id="move" className={`${H2} scroll-mt-8`}>How to move from {tool} to Post Social</h2>
        <ol className="mt-4 list-decimal space-y-2.5 pl-5 marker:text-[#FFC48A]/80">
          {content.move.map((step) => <li key={step}><Rich text={step} /></li>)}
        </ol>

        <h2 className={H2}>When to stay with {tool}</h2>
        {content.stay.map((fact) => <p key={fact.text} className="mt-3"><Sourced fact={fact} /></p>)}

        <Questions items={content.questions} />
        <RelatedPages links={alternativesRelated(path)} />
        <StartBand heading="Try Post Social with your AI agent">It takes a few minutes to connect an account and schedule your first post.</StartBand>
      </main>
    </BlogShell>
  );
}
