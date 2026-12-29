import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { pricingName, pricingPath } from "@/components/compare/pricing-article";
import { PRICING_CONTENT } from "@/content/pricing-guides";
import { EXAMPLE_PEOPLE, manychatPricing, proOnPostSocial } from "@/content/pricing-guides/manychat";
import { MANYCHAT_PLANS, manychatBill } from "@/lib/manychat-facts";
import { PRICING_GUIDES } from "@/lib/pricing-guides";
import { automationBill } from "@/lib/pricing";
import { PUBLIC_PATHS } from "@/lib/public-pages";
import PricingGuidePage, { generateMetadata, generateStaticParams } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const props = (slug: string) => ({ params: Promise.resolve({ slug }) });

it("has a card, a sitemap entry and a page for the same tools", () => {
  const paths = PRICING_CONTENT.map(pricingPath);
  expect(PRICING_GUIDES.map(({ href }) => href)).toEqual(paths);
  expect(PRICING_GUIDES.map(({ rival }) => rival)).toEqual(PRICING_CONTENT.map(({ rival }) => rival));
  expect(PUBLIC_PATHS).toEqual(expect.arrayContaining(paths));
  expect(generateStaticParams()).toEqual(PRICING_CONTENT.map(({ slug }) => ({ slug })));
  for (const content of PRICING_CONTENT) expect(content.slug).toBe(`${content.rival}-pricing`);
});

describe.each(PRICING_CONTENT.map((content) => [content.tool, content] as const))("%s pricing", (tool, content) => {
  it("follows the order of a pricing guide", async () => {
    render(await PricingGuidePage(props(content.slug)));
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { level: 1 })).toHaveTextContent(pricingName(content));
    expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      `What ${tool} costs`,
      content.free.heading,
      "Fees on top",
      content.ours.heading,
      `When ${tool} is the better pick`,
      "Questions and answers",
      "Related pages",
    ]);
    expect(main.getByRole("link", { name: "All pricing guides" })).toHaveAttribute("href", "/guides");
    const data = JSON.parse(screen.getByRole("main").querySelector('script[type="application/ld+json"]')!.textContent!)["@graph"];
    expect(data[0].itemListElement.map((item: { name: string }) => item.name)).toEqual(["Pricing guides", pricingName(content)]);
    expect(data[1].mainEntity).toHaveLength(content.questions.length);
  });

  it("prints both tables whole, with a column for every cell", async () => {
    render(await PricingGuidePage(props(content.slug)));
    const tables = within(screen.getByRole("main")).getAllByRole("table");
    expect(tables).toHaveLength(2);
    for (const table of [content.plans.table, content.ours.table]) {
      expect(table.rows.length).toBeGreaterThan(1);
      for (const row of table.rows) expect(row, row[0]).toHaveLength(table.columns.length);
    }
    expect(within(tables[0]).getAllByRole("row")).toHaveLength(content.plans.table.rows.length + 1);
    expect(within(tables[1]).getAllByRole("row")).toHaveLength(content.ours.table.rows.length + 1);
    // Post Social's price is the last column of the second table, beside the other tool's.
    expect(content.ours.table.columns.at(-1)).toBe("Post Social");
  });

  it("says where every figure about the tool was read, and on which day", () => {
    expect(content.howChecked.source).toBeTruthy();
    expect(content.howChecked.text).toMatch(/(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}/);
    expect(content.plans.text.source).toBeTruthy();
    for (const fact of [...content.free.facts, ...content.fees, ...content.better]) expect(fact.source, fact.text).toBeTruthy();
    // Post Social's own figures name its pricing or billing page.
    expect(content.ours.text.source).toMatch(/^www\.postsocial\.xyz\//);
    for (const fact of content.ours.facts) if (/\$\d/.test(fact.text)) expect(fact.source, fact.text).toMatch(/^www\.postsocial\.xyz\//);
    expect(content.better.length).toBeGreaterThanOrEqual(2);
  });

  it("is short, plain and fair", async () => {
    const { container } = render(await PricingGuidePage(props(content.slug)));
    const main = container.querySelector("main")!.cloneNode(true) as HTMLElement;
    // The writing and the tables: not the button bands, the related links or the source addresses.
    for (const node of main.querySelectorAll("script, aside, [aria-labelledby='related-pages'], a[href^='https://']")) node.remove();
    const words = main.textContent!.split(/\s+/).filter(Boolean).length;
    expect(words).toBeLessThan(900);
    const text = JSON.stringify(content);
    expect(text).not.toMatch(/this one is ours|we make post social|—|\bship(ped|ping|s)?\b/i);
    // "AI" only as "AI agent", or inside another product's own name ("Manychat AI").
    expect(text.replace(/AI agents?/g, "").replace(/Manychat AI/g, "")).not.toMatch(/\bAI\b/);
    expect(text).not.toMatch(/first 2 accounts are free/i);
  });

  it("tells search engines its name and main address", async () => {
    const meta = await generateMetadata(props(content.slug));
    expect(meta.alternates?.canonical).toBe(`https://www.postsocial.xyz${pricingPath(content)}`);
    expect(meta.alternates?.types).toEqual({ "text/markdown": `https://www.postsocial.xyz/markdown${pricingPath(content)}` });
    expect(content.description.length).toBeLessThanOrEqual(165);
    expect(content.title.length).toBeLessThanOrEqual(60);
    expect(content.title.startsWith(pricingName(content))).toBe(true);
    expect(new Set(content.questions.map(({ q }) => q)).size).toBe(content.questions.length);
  });
});

it("gives an address that is not a guide no page", async () => {
  expect(await generateMetadata(props("nope-pricing"))).toEqual({});
});

// The sentences on /guides/manychat-pricing are worked out from the two price lists, so a change
// to either has to be read against the page: these are the figures it prints today.
describe("ManyChat pricing, in figures", () => {
  const cell = (table: { rows: string[][] }, column: number) => table.rows.map((row) => row[column]);

  it("prints ManyChat's plans as its pricing page does", () => {
    expect(manychatPricing.plans.table.rows).toEqual([
      ["Free", "$0", "$0", "25"],
      ["Essential", "$17", "$14 a month ($168 a year)", "250"],
      ["Pro", "$39", "$29 a month ($348 a year)", "2,500"],
      ["Business", "$99", "$69 a month ($828 a year)", "7,500"],
      ["Advanced", "$199", "$139 a month ($1,668 a year)", "25,000"],
    ]);
    expect(manychatPricing.fees[0].text).toBe("A contact past the allowance costs $0.10 on Essential, $0.05 on Pro, $0.025 on Business and $0.004 on Advanced when the plan is billed monthly. Billed yearly, the rates are $0.082, $0.038, $0.018 and $0.0028.");
  });

  it("prices the same people on Post Social from its own price list", () => {
    expect(cell(manychatPricing.ours.table, 0)).toEqual(["25 (Free)", "250 (Essential)", "2,500 (Pro)", "7,500 (Business)", "25,000 (Advanced)"]);
    expect(cell(manychatPricing.ours.table, 3)).toEqual(["$0", "$3", "$25.50", "$50.50", "$138"]);
    expect(MANYCHAT_PLANS.map(({ contacts }) => automationBill(contacts))).toEqual([0, 3, 25.5, 50.5, 138]);
  });

  it("works its example out, and says where ManyChat costs less", () => {
    expect(manychatBill("Essential", EXAMPLE_PEOPLE)).toBe(92);
    expect(manychatPricing.fees[2].text).toBe("An example: one post brings 1,000 people in a month on Essential. That is $17 plus 750 extra contacts at $0.10, or $92. Moving to Pro that month costs $39 instead.");
    expect(manychatPricing.ours.facts[0].text).toContain("The 1,000 people in the example above cost $18.");
    // Three channels and 2,500 people: ManyChat billed yearly is the cheaper one, and the page says so.
    expect(proOnPostSocial()).toBe(30.5);
    expect(manychatPricing.ours.note!.text).toContain("come to $30.50 against $29 on ManyChat billed yearly");
    expect(manychatPricing.better.at(-1)!.text).toContain("Advanced works out to $139 a month against $138");
  });

  it("answers the questions people search for", () => {
    const answer = (q: string) => manychatPricing.questions.find((item) => item.q === q)!.a;
    expect(answer("Is ManyChat free?")).toContain("25 active contacts a month, 2 channels and up to 4 live automations");
    expect(answer("How much does ManyChat cost a month?")).toBe("Billed monthly, Essential is $17, Pro is $39, Business is $99 and Advanced is $199. Billed yearly they work out to $14, $29, $69 and $139 a month, before tax.");
    expect(answer("Is ManyChat's yearly billing worth it?")).toContain("18% off Essential, 25% off Pro and 30% off Business and Advanced");
  });
});
