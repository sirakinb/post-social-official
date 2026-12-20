import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import PostizComparison from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

it("compares monthly bills at matching account counts and cites each Postiz figure", () => {
  render(<PostizComparison />);
  const main = within(screen.getByRole("main"));
  expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("Post Social vs Postiz");
  expect(main.getByRole("row", { name: /Five accounts/ })).toHaveTextContent(/\$15\/month.*\$29\/month/);
  expect(main.getByRole("row", { name: /Ten accounts/ })).toHaveTextContent(/\$40\/month.*\$39\/month/);
  // Both marks sit above the headline and again on their columns.
  expect([...screen.getByRole("main").querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("data-logo"))).toEqual(["Post Social", "Postiz", "Post Social", "Postiz"]);
  for (const figure of [/7-day trial/, /\$29\/month/, /\$39\/month/]) {
    expect(within(main.getByText(figure)).getByRole("link")).toHaveAttribute("href", "https://postiz.com/pricing");
  }
});
