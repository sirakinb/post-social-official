import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InfoTip, tipPlace } from "./info-tip";

const phone = { width: 375, height: 800 };
const at = (left: number, top = 100) => ({ left, right: left + 16, top, bottom: top + 16 });

describe("InfoTip", () => {
  it("keeps its text on a phone's screen, wherever the symbol is", () => {
    for (const left of [0, 120, 250, 359]) {
      for (const align of ["left", "right"] as const) {
        const place = tipPlace(at(left), phone, align);
        expect(place.left, `${align} at ${left}`).toBeGreaterThanOrEqual(12);
        expect(place.left + place.width, `${align} at ${left}`).toBeLessThanOrEqual(375 - 12);
      }
    }
    expect(tipPlace(at(10), { width: 240, height: 600 }, "left").width).toBe(216); // narrower than the text would like
  });

  it("sits under the symbol, or above it low on the screen", () => {
    expect(tipPlace(at(100, 100), phone, "left")).toMatchObject({ top: 122 });
    expect(tipPlace(at(100, 700), phone, "left")).toMatchObject({ bottom: 106 });
  });

  it("opens on a tap and closes on scrolling, since it is placed against the window", () => {
    render(<InfoTip label="Posts">What it shows.</InfoTip>);
    fireEvent.click(screen.getByRole("button", { name: "About Posts" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("What it shows.");
    fireEvent.scroll(window);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
