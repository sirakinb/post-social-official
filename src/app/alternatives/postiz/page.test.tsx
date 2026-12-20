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

it("ranks seven alternatives and cites the pricing page beside each price", () => {
  render(<PostizAlternatives />);
  const main = within(screen.getByRole("main"));
  expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("7 Postiz alternatives");
  expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([...LISTED.map(([name], i) => `${i + 1}. ${name}`), "When to stay with Postiz"]);
  for (const [name, price, source] of LISTED) {
    const row = main.getByRole("row", { name: new RegExp(`^${name}`) });
    expect(row).toHaveTextContent(price);
    expect(logos(row)).toHaveLength(1);
    expect(logos(main.getByRole("heading", { level: 2, name: new RegExp(`${name}$`) }))).toEqual(logos(row));
    const cells = within(row).getAllByRole("cell");
    // The price and the free option each link to where they were read.
    expect(within(cells[1]).getAllByRole("link")[0]).toHaveAttribute("href", source);
    expect(within(cells[2]).getAllByRole("link").length).toBeGreaterThan(0);
  }
});

it("says the free tier has unlimited scheduled posts", () => {
  render(<PostizAlternatives />);
  const main = within(screen.getByRole("main"));
  expect(main.getByRole("row", { name: /^Post Social/ })).toHaveTextContent("Your first 2 accounts stay free. www.postsocial.xyz/pricing Unlimited scheduled posts.");
  expect(main.getByText(/The free tier includes unlimited scheduled posts, the REST API and the MCP server/)).toBeInTheDocument();
});

it("cites Postiz's own prices and links to the side-by-side comparison", () => {
  render(<PostizAlternatives />);
  const main = within(screen.getByRole("main"));
  for (const figure of [/starts at \$29\/month/, /\$39\/month/]) {
    expect(within(main.getByText(figure)).getByRole("link", { name: "postiz.com/pricing" })).toHaveAttribute("href", "https://postiz.com/pricing");
  }
  expect(main.getByRole("link", { name: "Post Social and Postiz side by side" })).toHaveAttribute("href", "/compare/postiz");
  // Postiz's mark sits above the headline.
  expect(logos(screen.getByRole("main"))[0]).toBe("/icons/schedulers/postiz.svg");
});
