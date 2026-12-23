import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const status = vi.hoisted(() => ({ pending: false }));
vi.mock("next/link", () => ({ useLinkStatus: () => status }));

import { LinkPending } from "./link-pending";

afterEach(() => {
  status.pending = false;
});

describe("LinkPending", () => {
  it("is invisible until its link is loading, and always takes the same room", () => {
    const { container, rerender } = render(<LinkPending />);
    const line = container.firstElementChild!;
    expect(line).not.toHaveAttribute("data-pending");
    expect(line.className).toContain("opacity-0");
    status.pending = true;
    rerender(<LinkPending className="inset-x-2" />);
    expect(container.firstElementChild).toHaveAttribute("data-pending");
    expect(container.firstElementChild!.className).toContain("opacity-100");
    expect(container.firstElementChild!.className).toContain("absolute");
  });
});
