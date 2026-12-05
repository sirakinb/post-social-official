import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PEOPLE_STEPS, PricingCalculator, accountsAt, positionOf } from "./pricing-calculator";

describe("PricingCalculator", () => {
  it("starts free and spells out the bill as the slider moves", () => {
    render(<PricingCalculator initial={2} />);
    expect(screen.getAllByText("Free").length).toBeGreaterThan(0);
    expect(screen.getByText("2 accounts free")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Number of connected accounts"), { target: { value: String(positionOf(12)) } });
    expect(screen.getByText("$45")).toBeInTheDocument();
    expect(screen.getByText("8 accounts × $5")).toBeInTheDocument();
    expect(screen.getByText("2 accounts × $2.50")).toBeInTheDocument();
  });
  it("adds the people automations DM to the bill: the first 100 free, then 2¢, then ½¢", () => {
    render(<PricingCalculator initial={2} />);
    const people = screen.getByLabelText("People your automations DM each month");
    const set = (n: number) => fireEvent.change(people, { target: { value: String(PEOPLE_STEPS.indexOf(n as (typeof PEOPLE_STEPS)[number])) } });
    // Nothing about automations in the bill until the slider moves.
    expect(screen.queryByText(/people free/)).toBeNull();

    set(100);
    expect(screen.getByText("100 people free")).toBeInTheDocument();
    expect(screen.getByText("No card needed")).toBeInTheDocument();

    set(250);
    expect(screen.getByText("150 people × 2¢")).toBeInTheDocument();
    expect(screen.getAllByText("$3").length).toBe(2); // the chip and the total
    expect(screen.getByText("$0 accounts + $3 automated DMs")).toBeInTheDocument();

    set(2500);
    expect(screen.getByText("900 people × 2¢")).toBeInTheDocument();
    expect(screen.getByText("1,500 people × ½¢")).toBeInTheDocument();
    expect(screen.getByText("$18")).toBeInTheDocument();
    expect(screen.getByText("$7.50")).toBeInTheDocument();
    expect(screen.getByText("$25.50")).toBeInTheDocument();

    // On top of the accounts: 12 accounts ($45) and 1,000 people ($18).
    fireEvent.change(screen.getByLabelText("Number of connected accounts"), { target: { value: String(positionOf(12)) } });
    set(1000);
    expect(screen.getByText("$63")).toBeInTheDocument();
    expect(screen.getByText("$45 accounts + $18 automated DMs")).toBeInTheDocument();
  });

  it("maps every account count to the slider and back", () => {
    for (const n of [1, 2, 3, 10, 11, 57, 100, 101, 500, 2000]) expect(accountsAt(positionOf(n))).toBe(n);
    expect(accountsAt(0)).toBe(1);
    expect(accountsAt(1000)).toBe(2000);
  });
});
