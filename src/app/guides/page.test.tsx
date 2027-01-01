import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GUIDES_DESCRIPTION, GUIDES_PATH, PRICING_GUIDES } from "@/lib/pricing-guides";
import { PUBLIC_PATHS } from "@/lib/public-pages";
import PricingGuidesPage, { metadata } from "./page";

vi.mock("../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

it("links every pricing guide from the directory, the footer and the sitemap", () => {
  render(<PricingGuidesPage />);
  expect(within(screen.getByRole("navigation", { name: "Resources" })).getByRole("link", { name: "Pricing guides" })).toHaveAttribute("href", GUIDES_PATH);
  const links = within(screen.getByRole("main")).getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual(PRICING_GUIDES.map(({ href }) => href));
  expect(links.map((link) => [...link.querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("src")))).toEqual([["/icons/schedulers/manychat.png"], ["/icons/schedulers/hootsuite.png"], ["/icons/schedulers/metricool.png"], ["/icons/schedulers/buffer.png"]]);
  expect(PUBLIC_PATHS).toEqual(expect.arrayContaining([GUIDES_PATH, ...PRICING_GUIDES.map(({ href }) => href)]));
});

it("tells search engines its main address and what the page holds", () => {
  expect(metadata.alternates?.canonical).toBe("https://www.postsocial.xyz/guides");
  expect(metadata.description).toBe(GUIDES_DESCRIPTION);
  expect(GUIDES_DESCRIPTION.length).toBeLessThanOrEqual(170);
  // One card per guide, each with its own summary and a real day.
  expect(new Set(PRICING_GUIDES.map(({ summary }) => summary)).size).toBe(PRICING_GUIDES.length);
  for (const guide of PRICING_GUIDES) {
    expect(guide.href, guide.title).toBe(`${GUIDES_PATH}/${guide.rival}-pricing`);
    expect(guide.updated, guide.title).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }
});
