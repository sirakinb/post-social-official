import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ALTERNATIVES } from "@/lib/alternatives";
import { PUBLIC_PATHS } from "@/lib/public-pages";
import AlternativesPage from "./page";

vi.mock("../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

it("links every alternatives page from the directory, the footer and the sitemap", () => {
  render(<AlternativesPage />);
  const footer = within(screen.getByRole("navigation", { name: "Alternatives" }));
  expect(footer.getByRole("link", { name: "All alternatives" })).toHaveAttribute("href", "/alternatives");
  expect(footer.getByRole("link", { name: "Postiz alternatives" })).toHaveAttribute("href", "/alternatives/postiz");
  const links = within(screen.getByRole("main")).getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual(ALTERNATIVES.map(({ href }) => href));
  expect([...links[0].querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("src"))).toEqual(["/icons/schedulers/postiz.svg"]);
  expect(PUBLIC_PATHS).toEqual(expect.arrayContaining(["/alternatives", ...ALTERNATIVES.map(({ href }) => href)]));
});
