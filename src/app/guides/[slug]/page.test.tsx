import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { pricingName, pricingPath } from "@/components/compare/pricing-article";
import { PRICING_CONTENT } from "@/content/pricing-guides";
import { CHEAPER_FROM as BUFFER_CHEAPER_FROM, EXAMPLE_ACCOUNTS as BUFFER_ACCOUNTS, FIRST_PAID, LONG_LIST, MIXED, PLAN_CHANNELS, TEAM_EXTRA, bufferPricing } from "@/content/pricing-guides/buffer";
import { CHEAPER_FROM, EXAMPLE_ACCOUNTS, EXAMPLE_USERS, hootsuitePricing } from "@/content/pricing-guides/hootsuite";
import { EXAMPLE_PEOPLE, manychatPricing, proOnPostSocial } from "@/content/pricing-guides/manychat";
import { AGENCY, EXAMPLE_ACCOUNTS as METRICOOL_ACCOUNTS, PER_BRAND, X_BREAK_EVEN, agencyBill, metricoolPricing } from "@/content/pricing-guides/metricool";
import { BUFFER_SOURCES, bufferBill, bufferCheaperFrom, bufferTeamBill, bufferYearly } from "@/lib/buffer-facts";
import { HOOTSUITE_PLANS, hootsuiteCheaperFrom } from "@/lib/hootsuite-facts";
import { MANYCHAT_PLANS, manychatBill } from "@/lib/manychat-facts";
import { METRICOOL_SOURCES, metricoolBill } from "@/lib/metricool-facts";
import { PRICING_GUIDES } from "@/lib/pricing-guides";
import { X_PRICES, automationBill, monthlyBill } from "@/lib/pricing";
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

it("gives each guide questions and a search title of its own", () => {
  const questions = PRICING_CONTENT.flatMap(({ questions }) => questions.map(({ q }) => q));
  expect(new Set(questions).size).toBe(questions.length);
  for (const field of ["title", "description", "intro"] as const) expect(new Set(PRICING_CONTENT.map((content) => content[field])).size, field).toBe(PRICING_CONTENT.length);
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

// /guides/hootsuite-pricing, the same way: the figures it prints today.
describe("Hootsuite pricing, in figures", () => {
  it("prints Hootsuite's plans as its plans page does", () => {
    expect(hootsuitePricing.plans.table.rows).toEqual([
      ["Essentials", "$99", "$69 a month ($828 a year)", "5", "1"],
      ["Standard", "$149", "$99 a month ($1,188 a year)", "10", "1 or more"],
      ["Professional", "$299", "$199 a month ($2,388 a year)", "Unlimited", "1 or more"],
      ["Advanced", "$499", "$399 a month ($4,788 a year)", "Unlimited", "1 or more"],
      ["Enterprise", "On request", "On request", "Unlimited", "On request"],
    ]);
    expect(hootsuitePricing.plans.text.text).toBe("Essentials is one price for one user. Standard, Professional and Advanced are charged per user, so the prices below are for each person.");
    expect(hootsuitePricing.free.facts[1].text).toContain("publish 10 to 20 posts a day");
  });

  it("works out what seats and monthly billing add", () => {
    expect(EXAMPLE_USERS).toBe(3);
    expect(hootsuitePricing.fees[0].text).toBe("Each teammate is another seat. An example: 3 people on Standard are $447 a month, or $297 a month billed yearly. Essentials cannot add a second user.");
    expect(hootsuitePricing.fees[1].text).toBe("Paying month by month costs more: $30 a month more on Essentials, $50 a month more on Standard, $100 a month more on Professional and $100 a month more on Advanced.");
    expect(hootsuitePricing.fees.at(-1)).toEqual({ text: "One thing takes money off: registered charities can apply for up to 60% off plans billed yearly, which makes Essentials $27 a month.", source: "www.hootsuite.com/about/hootgiving" });
  });

  it("prices the same accounts on Post Social from its own price list", () => {
    expect(hootsuitePricing.ours.text.text).toBe("Post Social has no plans and no price per user. You pay for each connected account: 2 are free, the third to the tenth are $5 a month each, the 11th to the 100th are $2.50 and the rest $1.");
    expect(hootsuitePricing.ours.table.rows).toEqual([
      ["5 (Essentials)", "$99", "$69", "$15"],
      ["10 (Standard)", "$149", "$99", "$40"],
      ["25 (Professional)", "$299", "$199", "$77.50"],
      ["50 (Professional)", "$299", "$199", "$140"],
      ["100 (Professional)", "$299", "$199", "$265"],
    ]);
    expect(EXAMPLE_ACCOUNTS.map((accounts) => monthlyBill(accounts).total)).toEqual([15, 40, 77.5, 140, 265]);
    expect(hootsuitePricing.ours.facts[0].text).toContain("5 cents each, 25 cents with a link");
    // Hootsuite's MCP connectors are said plainly, with nothing claimed about what they cannot do.
    expect(hootsuitePricing.ours.facts.at(-1)).toEqual({ text: "Hootsuite has MCP connectors for ChatGPT, Claude, Gemini and Copilot too, on every plan.", source: "www.hootsuite.com/plans" });
  });

  it("says where Hootsuite costs less", () => {
    // A long list of accounts with one user: Hootsuite billed yearly is the cheaper one, and the page says from where.
    expect(CHEAPER_FROM).toBe(hootsuiteCheaperFrom("yearly"));
    expect(hootsuitePricing.ours.note!.text).toBe("Every price is for one month, and Hootsuite's is for one user. From 74 accounts, Professional billed yearly costs less than Post Social.");
    expect(hootsuitePricing.better[1].text).toContain("unlimited accounts for $199 a month billed yearly, which is less than Post Social from 74 accounts");
    for (const { name } of HOOTSUITE_PLANS.slice(1)) expect(JSON.stringify(hootsuitePricing.better), name).toContain(name);
  });

  it("answers the questions people search for", () => {
    const answer = (q: string) => hootsuitePricing.questions.find((item) => item.q === q)!.a;
    expect(answer("Is Hootsuite free?")).toBe("Its plans page lists no free plan. Each of the four priced plans has a 14-day free trial, and Hootsuite charges on the first day after it unless you cancel.");
    expect(answer("How much does Hootsuite cost a month?")).toBe("Billed monthly, Essentials is $99, and Standard is $149, Professional is $299 and Advanced is $499 per user. Billed yearly they work out to $69, $99, $199 and $399 a month, before tax. Enterprise is priced on request.");
    expect(answer("Does Hootsuite charge per user?")).toContain("moving to Standard with two seats, $198 a month billed yearly");
    expect(answer("Does Hootsuite have a nonprofit discount?")).toContain("$27 a month on Essentials, and $39, $79 and $159 per user on Standard, Professional and Advanced");
  });
});

// /guides/metricool-pricing, the same way: the figures it prints today.
describe("Metricool pricing, in figures", () => {
  it("prints Metricool's plans as its pricing page does", () => {
    expect(metricoolPricing.plans.table.rows).toEqual([
      ["Free, 1 brand", "$0", "$0"],
      ["Starter, up to 5 brands", "$25", "$20 a month"],
      ["Starter, up to 10 brands", "$45", "$36 a month"],
      ["Advanced, up to 15 brands", "$67", "$53 a month"],
      ["Advanced, up to 25 brands", "$107", "$85 a month"],
      ["Advanced, up to 50 brands", "$210", "$159 a month"],
      ["Custom, more than 50 brands", "On request", "On request"],
    ]);
    // Every row has a name of its own, though two plans share "Starter" and three "Advanced".
    expect(new Set(metricoolPricing.plans.table.rows.map(([name]) => name)).size).toBe(7);
    expect(metricoolPricing.free.facts[0].text).toBe("The free plan has no end date and needs no card. It covers 1 brand and publishes up to 20 posts a month.");
    // The trial's length is not on Metricool's pages, and the page says so instead of guessing.
    expect(metricoolPricing.free.facts[2].text).toContain("The length of the trial is not listed.");
  });

  it("works out what the add-ons put on top", () => {
    expect(metricoolPricing.fees[0]).toEqual({ text: "X is not part of any plan. On a paid plan it is $10 a month for each connected X account, or $120 a year on a yearly plan.", source: METRICOOL_SOURCES.x });
    expect(metricoolPricing.fees[1].text).toBe("Flows, its comment and DM automations, is $12 a month for 2,500 runs on a paid plan. If you let it run past the pack, each extra run is 1 cent, charged from 100 extra runs in a month.");
    expect(AGENCY).toEqual({ brands: 10, xAccounts: 4, flowsPacks: 1 });
    expect(agencyBill()).toBe(97);
    expect(metricoolPricing.fees[3].text).toBe("An example: 10 client brands, 4 X accounts and one Flows pack are $45 plus $40 plus $12, or $97 a month billed monthly.");
    expect(metricoolPricing.fees[4]).toEqual({ text: "A first purchase can be refunded in full within 15 calendar days. Renewals are not, and a cancelled yearly plan runs to the end of its year with no part paid back.", source: METRICOOL_SOURCES.refunds });
  });

  it("prices the same accounts on Post Social, grouped both ways on Metricool", () => {
    expect(metricoolPricing.ours.table.columns).toEqual(["Social accounts", "Metricool, one account per brand", "Metricool, 5 accounts per brand", "Post Social"]);
    expect(metricoolPricing.ours.table.rows).toEqual([
      ["5", "$25", "$0 (Free)", "$15"],
      ["10", "$45", "$25", "$40"],
      ["15", "$67", "$25", "$52.50"],
      ["25", "$107", "$25", "$77.50"],
      ["50", "$210", "$45", "$140"],
    ]);
    expect(METRICOOL_ACCOUNTS.map((accounts) => monthlyBill(accounts).total)).toEqual([15, 40, 52.5, 77.5, 140]);
    // The note under the table says who costs less in each column, so it has to hold in every row.
    expect(metricoolPricing.ours.note!.text).toBe("Prices are for one month, billed monthly, before X. With one account per brand, Post Social costs less in every row. With 5 per brand, Metricool does.");
    for (const accounts of METRICOOL_ACCOUNTS) {
      expect(Number.isInteger(accounts / PER_BRAND), String(accounts)).toBe(true);
      expect(monthlyBill(accounts).total, String(accounts)).toBeLessThan(metricoolBill(accounts));
      expect(metricoolBill(accounts / PER_BRAND), String(accounts)).toBeLessThan(monthlyBill(accounts).total);
    }
    expect(metricoolPricing.ours.facts[0].text).toContain("5 cents each, 25 cents with a link");
    // Metricool's MCP server is said plainly, with nothing claimed about what it cannot do.
    expect(metricoolPricing.ours.facts.at(-1)).toEqual({ text: "Metricool has an MCP server on every plan too, the free one included, inside that plan's limits.", source: METRICOOL_SOURCES.mcpLimits });
  });

  it("says where Metricool costs less", () => {
    expect(metricoolPricing.better[0].text).toBe("Each brand is on many networks. 5 brands with 5 profiles each are 25 accounts: $25 a month on Starter against $77.50 on Post Social.");
    // The X add-on against posts billed one by one: the same money at this many posts a month.
    expect(X_BREAK_EVEN).toEqual({ plain: 200, withLink: 40 });
    expect(X_BREAK_EVEN.plain * X_PRICES.post).toBeCloseTo(10);
    expect(X_BREAK_EVEN.withLink * X_PRICES.postWithLink).toBeCloseTo(10);
    expect(metricoolPricing.better[2].text).toBe("You post to X many times a day. The add-on is a flat $10 a month, which costs less than Post Social past 200 posts a month to one account, or 40 with links.");
    expect(metricoolPricing.better).toHaveLength(4);
  });

  it("answers the questions people search for", () => {
    const answer = (q: string) => metricoolPricing.questions.find((item) => item.q === q)!.a;
    expect(answer("Is Metricool free?")).toBe("Yes. The free plan has no end date and needs no card: 1 brand and 20 published posts a month, without LinkedIn or X.");
    expect(answer("How much does Metricool cost a month?")).toBe("Billed monthly, Starter is $25 or $45 for up to 5 or 10 brands, and Advanced is $67, $107 or $210 for up to 15, 25 or 50. Billed yearly they work out to $20, $36, $53, $85 and $159 a month, before VAT.");
    expect(answer("Does Metricool charge extra for X (Twitter)?")).toContain("$10 a month for each connected X account, or $120 a year on a yearly plan");
    expect(answer("Can I get a refund from Metricool?")).toContain("Within 15 calendar days of a first purchase, yes, in full.");
    expect(metricoolPricing.fees.at(-1)).toEqual({ text: "Paid plans publish without a set limit, under a fair use threshold of 600 posts a brand a month.", source: METRICOOL_SOURCES.terms });
  });
});

// /guides/buffer-pricing, the same way: the figures it prints today.
describe("Buffer pricing, in figures", () => {
  it("prints Buffer's totals as its pricing page does", () => {
    // Buffer's own example table: 1, 3, 5, 10, 25 and 50 channels on both plans and both billing periods.
    expect(PLAN_CHANNELS).toEqual([1, 3, 5, 10, 25, 50]);
    expect(bufferPricing.plans.table.rows).toEqual([
      ["1", "$6", "$5", "$12", "$10"],
      ["3", "$18", "$15", "$36", "$30"],
      ["5", "$30", "$25", "$60", "$50"],
      ["10", "$60", "$50", "$120", "$100"],
      ["25", "$120", "$100", "$180", "$150"],
      ["50", "$195", "$163", "$255", "$213"],
    ]);
    expect(MIXED).toBe(12);
    expect(bufferPricing.plans.text).toEqual({ text: "Essentials is $6, $4, $3 and $1 a channel a month for channels 1 to 10, 11 to 25, 26 to 50 and past 50. Team is $12, $4, $3 and $2. Each rate covers only the channels in its range, so 12 channels on Essentials are $68.", source: BUFFER_SOURCES.rates });
    expect(bufferPricing.plans.note!.text).toBe("Every price is for one month. Yearly billing takes 2 months off: one channel for a year is $60 on Essentials and $120 on Team.");
  });

  it("says what the Free plan and the trial cover", () => {
    expect(bufferPricing.free.facts[0].text).toBe("The Free plan has no end date. It covers 3 channels and 1 user, and each channel holds 10 scheduled posts at a time. When one is published, its place opens again.");
    expect(bufferPricing.free.facts[2].text).toBe("Both paid plans have a 14-day free trial. If you add no payment details, the account moves to Free when it ends and channels past the third are locked.");
    expect(bufferPricing.free.facts[3]).toEqual({ text: "The API and the MCP server come with Free too: 1,000 requests a month for each channel, up to 3,000.", source: BUFFER_SOURCES.pricing });
  });

  it("works out what upgrading and the Team plan add", () => {
    expect(FIRST_PAID).toBe(4);
    expect(bufferPricing.fees[1].text).toBe("A paid plan bills every channel, the 3 free ones included. 3 channels cost $0 on Free, and 4 cost $24 a month on Essentials.");
    expect(TEAM_EXTRA).toBe(60);
    for (const channels of [10, 25, 50]) expect(bufferTeamBill(channels) - bufferBill(channels), String(channels)).toBe(TEAM_EXTRA);
    expect(bufferPricing.fees[2].text).toBe("Team is $60 a month more than Essentials from 10 channels to 50. Users are not charged: Essentials has 1, Team has no limit.");
    expect(bufferPricing.fees[3].text).toBe("Requests from the API and the MCP server are capped: 3,000 a month for each channel on Essentials, up to 30,000, and 10,000 on Team, up to 100,000. A price for more is not listed.");
    expect(bufferPricing.fees[4].text).toContain("a fair use cap of 5,000 posts a channel");
    expect(bufferPricing.fees.at(-1)!.text).toBe("One thing takes money off: nonprofits and charities get 50% off paid plans.");
  });

  it("prices the same accounts on Post Social from its own price list", () => {
    expect(bufferPricing.ours.text.text).toBe("Post Social also charges by the connected account, and has no plans. 2 accounts are free, the third to the tenth are $5 a month each, the 11th to the 100th are $2.50 and the rest $1.");
    expect(bufferPricing.ours.table.rows).toEqual([
      ["3", "$0 on Free, $18 on Essentials", "$15", "$5"],
      ["5", "$30", "$25", "$15"],
      ["10", "$60", "$50", "$40"],
      ["25", "$120", "$100", "$77.50"],
      ["50", "$195", "$163", "$140"],
    ]);
    expect(BUFFER_ACCOUNTS.map((accounts) => monthlyBill(accounts).total)).toEqual([5, 15, 40, 77.5, 140]);
    // Buffer prints a yearly price for every count in the table, so none of them is worked out here.
    for (const accounts of BUFFER_ACCOUNTS) expect(PLAN_CHANNELS, String(accounts)).toContain(accounts);
    // The note under the table says who costs less, so it has to hold in every row.
    expect(bufferPricing.ours.note!.text).toBe("Every price is for one month, before posts to X. Past 3 accounts, Post Social costs less in each row. From 87 accounts, Essentials billed monthly costs less, and billed yearly sooner.");
    for (const accounts of BUFFER_ACCOUNTS.filter((accounts) => accounts > 3)) {
      expect(monthlyBill(accounts).total, String(accounts)).toBeLessThan(bufferYearly(accounts));
      expect(bufferYearly(accounts), String(accounts)).toBeLessThan(bufferBill(accounts));
    }
    expect(bufferPricing.ours.facts[1].text).toBe("Posts to X are billed by use on top: 5 cents each, 25 cents with a link.");
    expect(bufferPricing.ours.facts[3].text).toBe("The free tier allows 5,000 API calls a day, and 50,000 with a card on file.");
    // Buffer's MCP server is said plainly, with nothing claimed about what it cannot do.
    expect(bufferPricing.ours.facts.at(-1)).toEqual({ text: "Buffer has an MCP server on every plan too, Free included, inside that plan's request limits.", source: BUFFER_SOURCES.mcp });
  });

  it("says where Buffer costs less", () => {
    expect(BUFFER_CHEAPER_FROM).toBe(bufferCheaperFrom());
    expect(BUFFER_CHEAPER_FROM).toBe(87);
    expect(bufferPricing.better[0].text).toBe("You have exactly 3 channels, and 10 waiting posts on each is enough. That is $0 on Buffer's Free plan against $5 a month on Post Social.");
    expect(LONG_LIST).toBeGreaterThanOrEqual(BUFFER_CHEAPER_FROM);
    expect(bufferPricing.better[1].text).toBe("You run a very long list of accounts. 100 channels are $245 a month on Essentials against $265 on Post Social.");
    expect(bufferPricing.better).toHaveLength(5);
  });

  it("answers the questions people search for", () => {
    const answer = (q: string) => bufferPricing.questions.find((item) => item.q === q)!.a;
    expect(answer("Is Buffer free?")).toBe("Yes. The Free plan has no end date: 3 channels, 1 user and 10 scheduled posts waiting on each channel at a time.");
    expect(answer("How much does Buffer cost a month?")).toBe("Billed monthly, Essentials is $6 a channel for the first ten, so one channel is $6, five are $30 and ten are $60. Team is $12 a channel. Billed yearly they work out to $5 and $10 a channel a month, before tax.");
    expect(answer("What happens to my free channels when I upgrade Buffer?")).toContain("going from 3 channels to 4 on Essentials costs $24 a month, not $6");
    expect(answer("What is the difference between Buffer Essentials and Team?")).toContain("$12 a channel for the first ten instead of $6, which comes to $60 a month more from 10 channels to 50");
    expect(answer("How long is Buffer's free trial?")).toContain("14 days, on either paid plan.");
  });
});
