import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import React from "react";
import PricingPage from "./page";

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
});
