import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import PostizAlternatives from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

// Each scheduler, the price shown for five accounts and the pricing page that price came from.
const LISTED = [
  ["Post Social", /\$15\/month/, "https://www.postsocial.xyz/pricing"],
  ["Buffer", /\$30\/month/, "https://buffer.com/pricing"],
  ["Zernio", /\$18\/month/, "https://zernio.com/pricing"],
  ["Metricool", /\$25\/month/, "https://metricool.com/pricing"],
  ["Mixpost", /\$299 once/, "https://mixpost.app/self-hosted"],
  ["Later", /\$18\.75\/month/, "https://later.com/pricing"],
  ["Hootsuite", /\$99\/month/, "https://www.hootsuite.com/plans"],
] as const;

// The marks are decoration beside the name, so they are read from the page, not by role.
const logos = (inside: HTMLElement) => [...inside.querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("src"));

const show = () => {
  render(<PostizAlternatives />);
  return within(screen.getByRole("main"));
};

// The items of the list that follows a heading.
const itemsUnder = (main: ReturnType<typeof show>, heading: string) => within(main.getByRole("heading", { level: 2, name: heading }).nextElementSibling as HTMLElement).getAllByRole("listitem");

it("starts from Postiz and why people leave it, answers each reason, then lists the seven", () => {
  const main = show();
  expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("7 best Postiz alternatives");
  expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "Postiz in short",
    "What Postiz does well",
    "Why people look for something else",
    "What changes with Post Social",
    "The seven at a glance",
    ...LISTED.map(([name], i) => `${i + 1}. ${name}`),
    "How to move from Postiz to Post Social",
    "When to stay with Postiz",
    "Questions and answers",
    "Related pages",
  ]);
  // Postiz's mark sits above the headline.
  expect(logos(screen.getByRole("main"))[0]).toBe("/icons/schedulers/postiz.svg");
});

it("shows Postiz's four plans from its own pricing page", () => {
  const main = show();
  const plans = within(main.getByRole("table", { name: "Postiz Cloud plans, billed monthly" })).getAllByRole("row").slice(1).map((row) => row.textContent);
  expect(plans).toEqual(["Standard$29/month5", "Team$39/month10", "Pro$49/month30", "Ultimate$99/month100"]);
});

it("gives a sourced reason to leave and an answer from Post Social for each one", () => {
  const main = show();
  const reasons = itemsUnder(main, "Why people look for something else");
  const answers = itemsUnder(main, "What changes with Post Social");
  expect(reasons).toHaveLength(4);
  expect(answers).toHaveLength(reasons.length);
  expect(reasons.map((li) => within(li).getByRole("link").getAttribute("href"))).toEqual(["https://postiz.com/pricing", "https://postiz.com/pricing", "https://postiz.com/pricing", "https://postiz.com/mcp"]);
  expect(reasons[0]).toHaveTextContent("7-day trial and then starts at $29/month");
  expect(reasons[1]).toHaveTextContent("One account costs the same $29 as five, and a sixth moves you up to $39/month.");
  expect(answers[0]).toHaveTextContent("Your first 2 accounts stay free for as long as you use them, with unlimited scheduled posts.");
  expect(answers[1]).toHaveTextContent("Three accounts are $5/month and five are $15/month.");
  expect(answers[3]).toHaveTextContent("reads and answers comments and DMs");
  // Postiz gets its due first.
  expect(itemsUnder(main, "What Postiz does well")).toHaveLength(3);
});

it("ranks seven alternatives and cites the pricing page beside each price", () => {
  const main = show();
  const glance = within(main.getByRole("table", { name: /^Prices in USD/ }));
  for (const [name, price, source] of LISTED) {
    const row = glance.getByRole("row", { name: new RegExp(`^${name}`) });
    expect(row).toHaveTextContent(price);
    expect(logos(row)).toHaveLength(1);
    expect(logos(main.getByRole("heading", { level: 2, name: new RegExp(`\\d\\. ${name}$`) }))).toEqual(logos(row));
    const cells = within(row).getAllByRole("cell");
    // The price and the free option each link to where they were read.
    expect(within(cells[1]).getAllByRole("link")[0]).toHaveAttribute("href", source);
    expect(within(cells[2]).getAllByRole("link").length).toBeGreaterThan(0);
  }
  expect(glance.getByRole("row", { name: /^Post Social/ })).toHaveTextContent("Your first 2 accounts stay free. www.postsocial.xyz/pricing Unlimited scheduled posts.");
});

it("gives Post Social the fullest write-up, without calling it ours", () => {
  const main = show();
  const section = (name: string) => main.getByRole("heading", { level: 2, name: new RegExp(`\\d\\. ${name}$`) }).closest("section")!;
  expect(section("Post Social")).toHaveTextContent("The free tier includes unlimited scheduled posts, the REST API and the MCP server");
  expect(section("Post Social")).toHaveTextContent("free for the first 100 people each month");
  for (const [name] of LISTED.slice(1)) expect(section(name).textContent!.length).toBeLessThan(section("Post Social").textContent!.length);
  expect(screen.getByRole("main").textContent).not.toMatch(/this one is ours|we make post social/i);
});

it("walks through the move, says when to stay and links to the side-by-side comparison", () => {
  const main = show();
  expect(itemsUnder(main, "How to move from Postiz to Post Social")).toHaveLength(5);
  expect(main.getByRole("heading", { level: 2, name: "How to move from Postiz to Post Social" })).toHaveAttribute("id", "move");
  const stay = main.getByText(/^Stay with Postiz if/);
  expect(stay).toHaveTextContent("its Team plan is $39/month with unlimited team members");
  expect(stay).toHaveTextContent("From 14 accounts up, Pro covers 30 of them for $49/month.");
  expect(within(stay).getByRole("link", { name: "postiz.com/pricing" })).toHaveAttribute("href", "https://postiz.com/pricing");
  expect(main.getByRole("link", { name: "Post Social and Postiz side by side" })).toHaveAttribute("href", "/compare/postiz");
});

it("offers a way in twice and marks up the questions and the ranked list for search", () => {
  const main = show();
  expect(main.getAllByRole("complementary")).toHaveLength(2);
  expect(main.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
    "Is Post Social cheaper than Postiz?",
    "Does Post Social post to the same networks as Postiz?",
    "How long does it take to switch from Postiz?",
    "Can I host Post Social myself?",
  ]);
  const data = JSON.parse(screen.getByRole("main").querySelector('script[type="application/ld+json"]')!.textContent!);
  const [crumbs, faq, list] = data["@graph"];
  expect(crumbs.itemListElement.map((item: { item: string }) => item.item)).toEqual(["https://www.postsocial.xyz/alternatives", "https://www.postsocial.xyz/alternatives/postiz"]);
  expect(faq.mainEntity).toHaveLength(4);
  expect(list.itemListElement.map((item: { name: string }) => item.name)).toEqual(LISTED.map(([name]) => name));
});
