import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, PRICE_BANDS, X_PRICES, automationBill, automationPriceText, monthlyBill, xPriceText } from "@/lib/pricing";
import PricingPage, { metadata } from "./page";
import { ACCOUNT_COUNTS, BILL_ROWS, EXTRAS, FREE_ITEMS, PRICING_QUESTIONS, STEPS_LINE, billRow, pricingJsonLd } from "./pricing-facts";

vi.mock("../fonts", () => ({ Fraunces: { variable: "font-fraunces" }, GeistPixelGrid: { variable: "font-pixel" } }));
vi.mock("../waitlist-action", () => ({ joinWaitlist: vi.fn(async () => ({ ok: true })) }));

describe("PricingPage", () => {
  it("shows the single plan with the account ladder and a start call to action", () => {
    render(<PricingPage />);
    expect(screen.getByRole("heading", { level: 1, name: /Start free\. Pay only for what you use\./ })).toBeInTheDocument();
    const ladder = screen.getByRole("list", { name: "Price per account" });
    expect(within(ladder).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["1–2Free", "3–10$5/mo", "11–100$2.50/mo", "101+$1/mo"]);
    expect(screen.getByText("2 accounts free to start, no card needed")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Join the waitlist|Start for free/ }).length + screen.queryAllByRole("link", { name: "Start for free" }).length).toBeGreaterThan(0);
  });

  it("says what comment-to-DM automations cost, in the intro, the calculator and the plan card", () => {
    render(<PricingPage />);
    expect(screen.getByText(/Comment-to-DM automations are free for the first 100 people they message each month, then 2¢ a person\./)).toBeInTheDocument();
    expect(screen.getByLabelText("People your automations DM each month")).toBeInTheDocument();
    expect(screen.getByText(/The first 100 people a month are free, then 2¢ a person up to 1,000 and ½¢ after\s+that\. A person counts once a month, however many DMs they get\./)).toBeInTheDocument();
    expect(screen.getByText("Comment-to-DM automations: first 100 people a month free, then 2¢ a person, under a monthly limit you set")).toBeInTheDocument();
    expect(screen.getByText("Pay per account. Card only after 2 accounts, past 100 automated DMs, or for X.")).toBeInTheDocument();
  });

  it("drops the X posts bullet and the agencies card", () => {
    render(<PricingPage />);
    expect(document.body.textContent).not.toMatch(/X posts at X|Agencies|Hundreds of accounts|Talk to us/);
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it("links the header Pricing item to this page", () => {
    render(<PricingPage />);
    const nav = screen.getByRole("navigation", { name: "Landing page" });
    expect(within(nav).getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/pricing");
    expect(within(nav).getByRole("link", { name: "FAQ" })).toHaveAttribute("href", "/#faq");
  });

  it("keeps the calculator first and the new sections under it, in order, with sentence-case headings", () => {
    render(<PricingPage />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["What it costs for your accounts", "What is free", "What costs extra", "Questions and answers"]);
    const slider = screen.getByLabelText("Number of connected accounts");
    const first = screen.getByRole("heading", { level: 2, name: "What it costs for your accounts" });
    expect(slider.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("lists the monthly bill for each account count in a table, straight from the bill's own sums", () => {
    render(<PricingPage />);
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Connected accounts", "Monthly bill", "How it adds up"]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(ACCOUNT_COUNTS).toEqual([1, 2, 3, 5, 10, 25, 50, 100]);
    expect(rows).toHaveLength(ACCOUNT_COUNTS.length);
    ACCOUNT_COUNTS.forEach((accounts, i) => {
      const total = monthlyBill(accounts).total;
      const price = total === 0 ? "Free" : `$${Number.isInteger(total) ? total : total.toFixed(2)}`;
      expect(within(rows[i]).getByRole("rowheader").textContent).toBe(`${accounts} account${accounts === 1 ? "" : "s"}`);
      expect(within(rows[i]).getAllByRole("cell").map((td) => td.textContent)).toEqual([price, BILL_ROWS[i].sum]);
    });
    // Today's prices, so a change to them is noticed here as well as on the page.
    expect(BILL_ROWS.map((row) => row.price)).toEqual(["Free", "Free", "$5", "$15", "$40", "$77.50", "$140", "$265"]);
    expect(screen.getByText(STEPS_LINE)).toBeInTheDocument();
    expect(STEPS_LINE).toBe("Each price applies only to the accounts inside its step: accounts 1 to 2 are free, 3 to 10 are $5 a month each, 11 to 100 are $2.50 each and 101 and up are $1 each.");
  });

  it("spells out each row's sum so that it adds up to the bill", () => {
    for (const accounts of [...ACCOUNT_COUNTS, 11, 101, 150]) {
      const { sum } = billRow(accounts);
      const [free, ...paid] = sum.split(" + ");
      expect(free).toBe(`${Math.min(accounts, FREE_ACCOUNTS)} free`);
      const parts = paid.map((part) => part.match(/^(\d+) × \$([\d.]+)$/)!.slice(1).map(Number));
      expect(parts.reduce((total, [units, each]) => total + units * each, 0)).toBeCloseTo(monthlyBill(accounts).total, 2);
      expect(parts.reduce((total, [units]) => total + units, 0)).toBe(Math.max(0, accounts - FREE_ACCOUNTS));
      for (const [, each] of parts) expect(PRICE_BANDS.map((band) => band.perAccount)).toContain(each);
    }
    expect(billRow(25).sum).toBe("2 free + 8 × $5 + 15 × $2.50");
  });

  it("says what the free plan includes, with its limits", () => {
    render(<PricingPage />);
    const free = screen.getByRole("region", { name: "What is free" });
    expect(within(free).getAllByRole("listitem").map((li) => li.textContent)).toEqual(FREE_ITEMS);
    const text = FREE_ITEMS.join(" ");
    expect(text).toContain(`Your first ${FREE_ACCOUNTS} accounts are free`);
    expect(text).toContain("No limit on scheduled posts");
    expect(text).toContain("up to 3,000 posts a month");
    expect(text).toContain("Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X");
    expect(text).toContain("The MCP server, the REST API");
    expect(text).toContain("Up to 5,000 API calls a day");
    expect(text).toContain("Analytics");
    expect(text).toContain(`first ${AUTOMATION_PRICES.freePeople} people they message each month`);
    expect(within(free).getByRole("link", { name: "limits docs" })).toHaveAttribute("href", "/docs/limits");
  });

  it("says what costs extra: automated DMs and posts to X, with the real prices and that they need a card", () => {
    render(<PricingPage />);
    const extra = screen.getByRole("region", { name: "What costs extra" });
    expect(within(extra).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Automated DMs", "Posts to X"]);
    for (const { text } of EXTRAS) expect(within(extra).getByText(text)).toBeInTheDocument();
    const [dms, x] = EXTRAS.map(({ text }) => text);
    expect(dms).toContain(automationPriceText());
    expect(dms).toContain(`500 people in a month cost $${automationBill(500)}`);
    expect(dms).toContain(`2,500 people in a month cost $${automationBill(2500).toFixed(2)}`);
    expect(dms).toContain(`Past the free ${AUTOMATION_PRICES.freePeople} you need a card`);
    expect(dms).toContain(`($${AUTOMATION_PRICES.defaultMonthlyCap} to start)`);
    expect(x).toContain(xPriceText());
    expect(x).toContain("They need a card");
    expect(x).toContain(`($${X_PRICES.defaultMonthlyCap} to start)`);
    expect(within(extra).getByRole("link", { name: "billing docs" })).toHaveAttribute("href", "/docs/billing");
  });

  it("answers the pricing questions in two or three sentences each", () => {
    render(<PricingPage />);
    const questions = screen.getByRole("region", { name: "Questions and answers" });
    expect(within(questions).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Is there a free plan?",
      "What happens when I add a third account?",
      "Do I pay for scheduled posts?",
      "Why do X posts cost money?",
      "How are automated DMs billed?",
      "Can I set a spending limit?",
      "How do I cancel?",
      "Are annual plans offered?",
    ]);
    for (const { q, a } of PRICING_QUESTIONS) {
      expect(within(questions).getByText(a)).toBeInTheDocument();
      // Sentence ends, leaving out the dots inside prices ("$2.50").
      const sentences = a.split(/[.?!](?:\s|$)/).filter(Boolean).length;
      expect(sentences, q).toBeGreaterThanOrEqual(2);
      expect(sentences, q).toBeLessThanOrEqual(3);
    }
    const answer = (q: string) => PRICING_QUESTIONS.find((item) => item.q === q)!.a;
    expect(answer("Is there a free plan?")).toContain("not a trial");
    expect(answer("What happens when I add a third account?")).toContain(`three accounts cost $${monthlyBill(3).total} a month`);
    expect(answer("Why do X posts cost money?")).toContain(xPriceText());
    expect(answer("How are automated DMs billed?")).toContain("The first 100 people a month are free, then 2 cents a person up to 1,000 and half a cent after that.");
    expect(answer("Can I set a spending limit?")).toContain(`X posts ($${X_PRICES.defaultMonthlyCap} to start) and automated DMs ($${AUTOMATION_PRICES.defaultMonthlyCap} to start)`);
    expect(answer("Are annual plans offered?")).toMatch(/^No\. Billing is monthly only/);
  });

  it("keeps to the writing rules in everything it adds", () => {
    const { container } = render(<PricingPage />);
    const added = [STEPS_LINE, ...FREE_ITEMS, ...EXTRAS.flatMap(({ title, text }) => [title, text]), ...PRICING_QUESTIONS.flatMap(({ q, a }) => [q, a]), String(metadata.description)].join("\n");
    expect(added).not.toMatch(/\bship(s|ped|ping)?\b/i);
    expect(added).not.toMatch(/by the day|per day|daily|pro-?rat/i);
    expect(added).not.toMatch(/\b(cheapest|best|lowest)\b/i);
    // "AI" only ever as "AI agent".
    expect(added.replace(/AI agents?/g, "")).not.toMatch(/\bAI\b/);
    expect(added).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(added).not.toMatch(/Buffer|Postiz|Hootsuite|Later\b|Metricool|Zernio|Sprout|Publer|Mixpost/);
    // The free accounts line is said once in the new sections, where the free plan is explained.
    const below = container.querySelector("main")!.textContent!.split("What it costs for your accounts")[1];
    expect(below.match(new RegExp(`first ${FREE_ACCOUNTS} accounts are free`, "g"))).toHaveLength(1);
  });

  it("has a title in the site's pattern and a description that fits a search result", () => {
    expect(metadata.title).toBe("Pricing · Post Social");
    const description = String(metadata.description);
    expect(description).toBe("Start free with 2 connected accounts and no limit on scheduled posts. Then pay per account: $5 a month, $2.50 from account 11 and $1 from account 101.");
    expect(description.length).toBeLessThan(160);
    expect(description.length).toBeGreaterThanOrEqual(110);
  });

  it("carries structured data: breadcrumbs, the questions, and the app with an offer per price step", () => {
    const { container } = render(<PricingPage />);
    const scripts = container.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts).toHaveLength(1);
    const data = JSON.parse(scripts[0].textContent!);
    expect(data).toEqual(JSON.parse(JSON.stringify(pricingJsonLd())));
    expect(data["@context"]).toBe("https://schema.org");
    const graph: Record<string, any>[] = data["@graph"]; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(graph.map((node) => node["@type"])).toEqual(["BreadcrumbList", "FAQPage", "SoftwareApplication"]);

    const [crumbs, faq, app] = graph;
    expect(crumbs.itemListElement.map((item: { position: number; name: string; item: string }) => [item.position, item.name, item.item])).toEqual([
      [1, "Post Social", "https://www.postsocial.xyz"],
      [2, "Pricing", "https://www.postsocial.xyz/pricing"],
    ]);
    expect(faq.mainEntity.map((item: { "@type": string; name: string; acceptedAnswer: { "@type": string; text: string } }) => ({ q: item.name, a: item.acceptedAnswer.text }))).toEqual(PRICING_QUESTIONS);
    expect(faq.mainEntity.every((item: { "@type": string; acceptedAnswer: { "@type": string } }) => item["@type"] === "Question" && item.acceptedAnswer["@type"] === "Answer")).toBe(true);

    expect(app.name).toBe("Post Social");
    expect(app.offers).toHaveLength(1 + PRICE_BANDS.length);
    for (const offer of app.offers) {
      expect(offer["@type"]).toBe("Offer");
      expect(offer.priceCurrency).toBe("USD");
      expect(offer.url).toBe("https://www.postsocial.xyz/pricing");
      expect(offer.price).toMatch(/^\d+(\.\d{2})?$/);
    }
    expect(app.offers.map((offer: { price: string }) => Number(offer.price))).toEqual([0, ...PRICE_BANDS.map((band) => band.perAccount)]);
    expect(app.offers.map((offer: { name: string }) => offer.name)).toEqual(["Free", "Accounts 3 to 10", "Accounts 11 to 100", "Accounts 101 and up"]);
    expect(app.offers.map((offer: { eligibleQuantity: { minValue: number; maxValue?: number } }) => [offer.eligibleQuantity.minValue, offer.eligibleQuantity.maxValue])).toEqual([[1, FREE_ACCOUNTS], [FREE_ACCOUNTS + 1, 10], [11, 100], [101, undefined]]);
    expect(app.offers[1].priceSpecification).toMatchObject({ "@type": "UnitPriceSpecification", price: "5.00", priceCurrency: "USD", billingDuration: "P1M" });
    // No ratings or review counts, anywhere.
    expect(scripts[0].textContent).not.toMatch(/aggregateRating|ratingValue|reviewCount|"review"/);
  });
});
