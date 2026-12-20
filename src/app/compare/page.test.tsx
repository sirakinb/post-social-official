import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { COMPARISONS } from "@/lib/comparisons";
import { PUBLIC_PATHS } from "@/lib/public-pages";
import ComparePage from "./page";

vi.mock("../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

it("links every comparison from the directory and exposes the directory in the footer", () => {
  render(<ComparePage />);
  const footer = within(screen.getByRole("navigation", { name: "Compare" }));
  expect(footer.getByRole("link", { name: "All comparisons" })).toHaveAttribute("href", "/compare");
  expect(footer.getByRole("link", { name: "Post Social vs. Postiz" })).toHaveAttribute("href", "/compare/postiz");
  const links = within(screen.getByRole("main")).getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual(COMPARISONS.map(({ href }) => href));
  expect([...links[0].querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("src"))).toEqual(["/post-social-icon.svg", "/icons/schedulers/postiz.svg"]);
  expect(PUBLIC_PATHS).toEqual(expect.arrayContaining(["/compare", ...COMPARISONS.map(({ href }) => href)]));
});
