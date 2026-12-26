import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { alternativesName, alternativesPath } from "@/components/compare/alternatives-article";
import { ALTERNATIVES_CONTENT } from "@/content/alternatives";
import { BLOTATO_PLANS, blotatoBill, blotatoCheaperFrom } from "@/content/alternatives/blotato";
import { MANYCHAT_PLANS, forPeople } from "@/content/alternatives/manychat";
import { ALTERNATIVES } from "@/lib/alternatives";
import { COMPARISONS } from "@/lib/comparisons";
import { monthlyBill } from "@/lib/pricing";
import { PUBLIC_PATHS } from "@/lib/public-pages";
import AlternativesToPage, { generateMetadata, generateStaticParams } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const props = (slug: string) => ({ params: Promise.resolve({ slug }) });

it("has a card, a sitemap entry and a page for the same tools", () => {
  const paths = ALTERNATIVES_CONTENT.map(({ slug }) => alternativesPath(slug));
  expect(ALTERNATIVES.map(({ href }) => href)).toEqual(["/alternatives/postiz", ...paths]);
  expect(PUBLIC_PATHS).toEqual(expect.arrayContaining(paths));
  expect(generateStaticParams()).toEqual(ALTERNATIVES_CONTENT.map(({ slug }) => ({ slug })));
});

describe.each(ALTERNATIVES_CONTENT.map((content) => [content.tool, content] as const))("%s alternatives", (tool, content) => {
  it("follows the order the Postiz page set", async () => {
    render(await AlternativesToPage(props(content.slug)));
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { level: 1 })).toHaveTextContent(alternativesName(content));
    expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      `${tool} in short`,
      `What ${tool} does well`,
      "Why people look for something else",
      "What changes with Post Social",
      expect.stringMatching(/^The (six|seven) at a glance$/),
      ...content.alternatives.map(({ name }, i) => `${i + 1}. ${name}`),
      `How to move from ${tool} to Post Social`,
      `When to stay with ${tool}`,
      "Questions and answers",
      "Related pages",
    ]);
    const data = JSON.parse(screen.getByRole("main").querySelector('script[type="application/ld+json"]')!.textContent!)["@graph"];
    expect(data[1].mainEntity).toHaveLength(content.questions.length);
    expect(data[2].itemListElement.map((item: { name: string }) => item.name)).toEqual(content.alternatives.map(({ name }) => name));
  });

  it("answers every reason, sources every price and never lists the tool itself", () => {
    expect(content.answers).toHaveLength(content.reasons.length);
    expect(content.alternatives[0].name).toBe("Post Social");
    expect(content.alternatives.map(({ name }) => name)).not.toContain(tool);
    expect(new Set(content.alternatives.map(({ name }) => name)).size).toBe(content.alternatives.length);
    const own = content.alternatives[0].about.map((fact) => fact.text).join(" ").length;
    for (const { name, price, free, about } of content.alternatives) {
      expect(price.source, name).toBeTruthy();
      expect(free.source, name).toBeTruthy();
      if (name === "Post Social") continue;
      expect(about.every((fact) => fact.source), name).toBe(true);
      expect(about.map((fact) => fact.text).join(" ").length, name).toBeLessThan(own);
    }
    // Any dollar amount about the tool being left says where it was read.
    for (const fact of [...content.reasons, ...content.good, ...content.stay]) if (/\$\d/.test(fact.text)) expect(fact.source, fact.text).toBeTruthy();
    expect(JSON.stringify(content)).not.toMatch(/this one is ours|we make post social|—/i);
  });

  it("links the side-by-side page when there is one", async () => {
    render(await AlternativesToPage(props(content.slug)));
    const href = `/compare/${content.slug}`;
    const link = within(screen.getByRole("main")).queryByRole("link", { name: `Post Social and ${tool} side by side` });
    expect(link?.getAttribute("href")).toBe(COMPARISONS.some((page) => page.href === href) ? href : undefined);
  });

  it("tells search engines its name and main address", async () => {
    const meta = await generateMetadata(props(content.slug));
    expect(meta.alternates?.canonical).toBe(`https://www.postsocial.xyz${alternativesPath(content.slug)}`);
    expect(content.description.length).toBeLessThanOrEqual(165);
    expect(content.title.startsWith(alternativesName(content))).toBe(true);
  });
});

// The prices in the sentences below are worked out from our own price list, so a change there
// has to be read against these pages.
it("keeps ManyChat's comparison with our automation prices true", () => {
  expect(MANYCHAT_PLANS.map(({ contacts }) => forPeople(contacts))).toEqual(["$0", "$3", "$25.50", "$50.50", "$138"]);
  for (const { price, contacts } of MANYCHAT_PLANS.slice(1)) expect(Number(forPeople(contacts).slice(1))).toBeLessThan(price);
});

it("says where Blotato is cheaper, and the bills agree", () => {
  expect([1, 5, 6, 50, 100].map(blotatoBill)).toEqual([29, 29, 34, 97, 197]);
  const from = blotatoCheaperFrom()!;
  expect(from).toBe(33);
  for (let accounts = 1; accounts < from; accounts++) expect(monthlyBill(accounts).total).toBeLessThanOrEqual(blotatoBill(accounts));
  for (let accounts = from; accounts <= BLOTATO_PLANS[1].accounts; accounts++) expect(blotatoBill(accounts)).toBeLessThan(monthlyBill(accounts).total);
});
