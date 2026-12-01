import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ cancel: vi.fn(), reschedule: vi.fn(), retry: vi.fn(), markPublished: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const { monthRange } = await import("./calendar-view");

describe("monthRange", () => {
  it("covers the whole month in Monday-to-Sunday weeks", () => {
    // October 2026 starts on a Thursday and ends on a Saturday.
    const r = monthRange(2026, 9);
    expect(new Date(r.start).getDay()).toBe(1);
    expect(new Date(r.start).getDate()).toBe(28); // Mon Sep 28
    expect(r.days).toBe(35);
    expect(new Date(r.end - 1).getDate()).toBe(1); // through Sun Nov 1
  });

  it("is four weeks when the month fits exactly", () => {
    // February 2027 starts on a Monday and has 28 days.
    const r = monthRange(2027, 1);
    expect(new Date(r.start).getDate()).toBe(1);
    expect(r.days).toBe(28);
  });

  it("rolls past the end of the year", () => {
    const r = monthRange(2026, 12); // January 2027
    expect(new Date(r.start + 7 * 86_400_000).getMonth()).toBe(0);
  });
});

describe("a day with more posts than fit", () => {
  // Five posts today, an hour apart from 9 AM.
  const posts = Array.from({ length: 5 }, (_, i) => {
    const at = new Date();
    at.setHours(9 + i, 0, 0, 0);
    return { id: `p${i}`, status: "scheduled", caption: `Post number ${i + 1}`, at: at.toISOString(), scheduled: true, by: null, via: "web", thumb: null, destinations: [{ platform: "instagram", status: "scheduled", account: "Still App", liveUrl: null }] };
  });

  it("opens the rest in place, and each one opens its card", async () => {
    const { render, screen, fireEvent, waitFor } = await import("@testing-library/react");
    const { CalendarView } = await import("./calendar-view");
    const { unmount } = render(<CalendarView posts={posts} anchor={new Date().toISOString()} canEdit initialView="month" />);
    const more = await waitFor(() => screen.getByRole("button", { name: "+2 more" }));
    expect(screen.queryByText("Post number 5")).toBeNull();

    fireEvent.click(more);
    // Still the month, now with all five and a way to fold the day back.
    expect(screen.getByRole("radio", { name: "Month" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Post number 4")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByText("Post number 5"));
    const card = screen.getByRole("dialog", { name: "Post" });
    expect(card).toHaveTextContent("Post number 5");
    expect(screen.getByRole("link", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel post" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Post" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Show less" }));
    expect(screen.queryByText("Post number 5")).toBeNull();
    expect(screen.getByRole("button", { name: "+2 more" })).toBeInTheDocument();
    unmount();
  });
});

describe("CalendarView on a phone", () => {
  it("opens on the list when no view was chosen, and respects a chosen one", async () => {
    const { render, screen, waitFor } = await import("@testing-library/react");
    const { CalendarView } = await import("./calendar-view");
    const phone = vi.fn().mockReturnValue({ matches: true });
    vi.stubGlobal("matchMedia", phone);
    const anchor = new Date().toISOString();
    const { unmount } = render(<CalendarView posts={[]} anchor={anchor} canEdit />);
    await waitFor(() => expect(screen.getByRole("radio", { name: "List" })).toHaveAttribute("aria-checked", "true"));
    expect(phone).toHaveBeenCalledWith("(max-width: 767px)");
    unmount();
    render(<CalendarView posts={[]} anchor={anchor} canEdit initialView="month" />);
    await waitFor(() => expect(screen.getByRole("radio", { name: "Month" })).toHaveAttribute("aria-checked", "true"));
    vi.unstubAllGlobals();
  });
});
