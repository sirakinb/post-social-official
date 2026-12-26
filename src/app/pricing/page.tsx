import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/blog/blog-parts";
import { BULLETS, H2, Questions } from "@/components/compare/parts";
import { PricingCalculator } from "@/components/landing/pricing-calculator";
import { Label, PrimaryCta, SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { AUTOMATION_PRICES, automationStartDay } from "@/lib/pricing";
import { Fraunces, GeistPixelGrid } from "../fonts";
import { SITE } from "@/lib/site";
import { BILL_ROWS, EXTRAS, FREE_ITEMS, PRICING_DESCRIPTION, PRICING_QUESTIONS, STEPS_LINE, pricingJsonLd } from "./pricing-facts";

export const metadata: Metadata = {
  alternates: { canonical: `${SITE}/pricing` },
  title: "Pricing · Post Social",
  description: PRICING_DESCRIPTION,
};

const DOC_LINK = "text-[#FFC48A] underline decoration-[#FFC48A]/35 underline-offset-4 transition hover:decoration-[#FFC48A]";

export default function PricingPage() {
  return (
    <div className={`lp ${Fraunces.variable} ${GeistPixelGrid.variable} relative isolate min-h-screen overflow-x-clip bg-[#0B0816] text-[#FAF6F0]`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_60%_at_50%_0%,rgba(155,108,255,0.18),transparent_70%)]" />
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:px-8 md:pb-32 md:pt-20">
        <div className="text-center">
          <Label>Pricing</Label>
          <h1 className="lp-h2 mt-3">
            <span className="lp-display lp-ink">Start free.</span> Pay only for what you use.
          </h1>
          <p className="mx-auto mt-4 max-w-xl leading-relaxed text-[#FAF6F0]/65">
            Your first 2 accounts are free, no card needed. After that it&apos;s usage based: you pay per account you connect.
            {automationStartDay() ? ` Comment-to-DM automations are free for the first ${AUTOMATION_PRICES.freePeople} people they message each month, then ${Math.round(AUTOMATION_PRICES.perPerson * 100)}¢ a person.` : ""} X posts are 5¢ each (25¢ with a link) and need a card.
          </p>
        </div>
        <div className="mt-12">
          <PricingCalculator initial={2} cta={<PrimaryCta />} />
        </div>

        {/* The same prices in words and a table, for people who would rather read than slide, and for search engines and AI answers. */}
        <div className="mt-10 leading-relaxed">
          <JsonLd data={pricingJsonLd()} />

          <section aria-labelledby="cost">
            <h2 id="cost" className={H2}>What it costs for your accounts</h2>
            <p className="mt-3">You pay for each social account you connect. An Instagram account, a Facebook Page and a YouTube channel each count as one.</p>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-[13px] leading-relaxed tabular-nums sm:text-base">
                <caption className="pb-4 text-left text-[#FAF6F0]/75">Prices in USD, billed monthly, for accounts connected all month.</caption>
                <thead>
                  <tr>
                    <th scope="col" className="py-3 pr-3 sm:pr-4">Connected accounts</th>
                    <th scope="col" className="py-3 pr-3 sm:pr-4">Monthly bill</th>
                    <th scope="col" className="py-3">How it adds up</th>
                  </tr>
                </thead>
                <tbody>
                  {BILL_ROWS.map((row) => (
                    <tr key={row.accounts} className="border-t border-white/15 align-top">
                      <th scope="row" className="py-4 pr-3">{row.label}</th>
                      <td className="py-4 pr-3 sm:pr-5">{row.price}</td>
                      <td className="py-4 text-[#FAF6F0]/75">{row.sum}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4">{STEPS_LINE}</p>
          </section>

          <section aria-labelledby="free">
            <h2 id="free" className={H2}>What is free</h2>
            <p className="mt-3">Free is a plan, not a trial. It has no end date and needs no card.</p>
            <ul className={BULLETS}>
              {FREE_ITEMS.map((item) => <li key={item}>{item}</li>)}
            </ul>
            <p className="mt-4 text-sm text-[#FAF6F0]/65">Every limit is listed in the <Link href="/docs/limits" className={DOC_LINK}>limits docs</Link>.</p>
          </section>

          <section aria-labelledby="extra">
            <h2 id="extra" className={H2}>What costs extra</h2>
            <p className="mt-3">{EXTRAS.length === 1 ? "One thing is billed by use. It needs a card" : "Two things are billed by use. Both need a card"}, and adding a card costs nothing by itself.</p>
            <div className="mt-5 space-y-3">
              {EXTRAS.map((extra) => (
                <div key={extra.title} className="lp-card p-5">
                  <h3 className="font-medium text-[#FAF6F0]">{extra.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65">{extra.text}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-sm text-[#FAF6F0]/65">The full rules are in the <Link href="/docs/billing" className={DOC_LINK}>billing docs</Link>.</p>
          </section>

          <Questions items={PRICING_QUESTIONS} />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
