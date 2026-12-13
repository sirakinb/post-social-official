import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ approve: vi.fn(async () => ({ ok: true })), approveAll: vi.fn(async () => ({ ok: true, approved: 2 })), cancel: vi.fn(), reschedule: vi.fn(), retry: vi.fn(), markPublished: vi.fn() }));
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

// A post an AI agent prepared on an account set to ask first: it goes out only after the person approves it.
describe("posts waiting for approval", () => {
  const later = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const waitingPost = (extra: Record<string, unknown> = {}) => ({
    id: "w1", status: "awaiting_approval", caption: "", at: later, scheduled: true, by: { kind: "api_key", name: "Claude" }, via: "mcp", thumb: null,
    destinations: [{ platform: "youtube", status: "awaiting_approval", account: "Aki Builds", liveUrl: null, title: "How we ship", privacy: "public" }],
    ...extra,
  });

  it("lists them above the calendar whatever their date, and approving one is the person's own click", async () => {
    const { render, screen, fireEvent, waitFor, within } = await import("@testing-library/react");
    const { CalendarView } = await import("./calendar-view");
    const { approve } = await import("./actions");
    // Not in the dates loaded for the calendar itself: it still shows in the waiting list.
    const { unmount } = render(<CalendarView posts={[]} waiting={[waitingPost()]} anchor={new Date().toISOString()} canEdit initialView="month" />);
    const list = await waitFor(() => screen.getByRole("region", { name: "Waiting for your approval" }));
    expect(list).toHaveTextContent("These go out only after you approve them.");
    expect(list).toHaveTextContent("How we ship");
    expect(list).toHaveTextContent("Aki Builds");
    expect(approve).not.toHaveBeenCalled();

    fireEvent.click(within(list).getByRole("button", { name: "Review" }));
    const card = screen.getByRole("dialog", { name: "Post" });
    // What will be published and who will see it, and why it is waiting.
    expect(card).toHaveTextContent("How we ship");
    expect(card).toHaveTextContent("Public");
    expect(card).toHaveTextContent("This post is waiting for your approval. Nothing goes out until you approve it.");
    expect(within(card).getByRole("link", { name: "Edit" })).toHaveAttribute("href", "/beta/create?post=w1");
    expect(within(card).getByRole("button", { name: "Cancel post" })).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Approve and schedule" }));
    await waitFor(() => expect(approve).toHaveBeenCalledWith("w1"));
    unmount();
  });

  it("says it will publish right away when the post has no time or its time has passed", async () => {
    const { render, screen, fireEvent, waitFor } = await import("@testing-library/react");
    const { CalendarView } = await import("./calendar-view");
    const past = new Date(Date.now() - 3600_000).toISOString();
    const { unmount } = render(<CalendarView posts={[]} waiting={[waitingPost({ at: past }), waitingPost({ id: "w2", scheduled: false })]} anchor={new Date().toISOString()} canEdit initialView="month" />);
    const reviews = await waitFor(() => screen.getAllByRole("button", { name: "Review" }));
    expect(screen.getByText("Goes out when you approve")).toBeInTheDocument();
    fireEvent.click(reviews[0]);
    expect(screen.getByRole("button", { name: "Approve and publish" })).toBeInTheDocument();
    unmount();
  });

  it("approves every listed post only after a second, confirming click, and says when some couldn't be approved", async () => {
    const { render, fireEvent, waitFor, within } = await import("@testing-library/react");
    const { CalendarView } = await import("./calendar-view");
    const { approveAll } = await import("./actions");
    const view = render(<CalendarView posts={[]} waiting={[waitingPost(), waitingPost({ id: "w2" })]} anchor={new Date().toISOString()} canEdit initialView="month" />);
    const page = within(view.container);
    fireEvent.click(await waitFor(() => page.getByRole("button", { name: "Approve all" })));
    expect(approveAll).not.toHaveBeenCalled();
    const confirm = page.getByRole("group", { name: "Approve all" });
    expect(confirm).toHaveTextContent("Approve all 2 posts listed here?");
    // Backing out approves nothing.
    fireEvent.click(within(confirm).getByRole("button", { name: "Not yet" }));
    expect(page.queryByRole("group", { name: "Approve all" })).toBeNull();
    expect(approveAll).not.toHaveBeenCalled();

    vi.mocked(approveAll).mockResolvedValueOnce({ ok: false, approved: 1, error: "1 approved. 1 couldn't be approved: This post has no video." });
    fireEvent.click(page.getByRole("button", { name: "Approve all" }));
    fireEvent.click(page.getByRole("button", { name: "Approve all 2" }));
    // Exactly the posts on screen.
    await waitFor(() => expect(approveAll).toHaveBeenCalledWith(["w1", "w2"]));
    await waitFor(() => expect(page.getByRole("alert")).toHaveTextContent("1 couldn't be approved: This post has no video."));
    view.unmount();

    // One waiting post has its own Approve; a reviewer gets no Approve all.
    const one = render(<CalendarView posts={[]} waiting={[waitingPost()]} anchor={new Date().toISOString()} canEdit initialView="month" />);
    await waitFor(() => within(one.container).getByRole("button", { name: "Review" }));
    expect(within(one.container).queryByRole("button", { name: "Approve all" })).toBeNull();
    one.unmount();
    const reviewer = render(<CalendarView posts={[]} waiting={[waitingPost(), waitingPost({ id: "w2" })]} anchor={new Date().toISOString()} canEdit={false} initialView="month" />);
    await waitFor(() => within(reviewer.container).getAllByRole("button", { name: "Review" }));
    expect(within(reviewer.container).queryByRole("button", { name: "Approve all" })).toBeNull();
    reviewer.unmount();
  });

  it("shows a reviewer what is waiting without a way to approve it, and shows nothing when nothing waits", async () => {
    const { render, fireEvent, waitFor, within } = await import("@testing-library/react");
    const { CalendarView } = await import("./calendar-view");
    const reviewer = render(<CalendarView posts={[]} waiting={[waitingPost()]} anchor={new Date().toISOString()} canEdit={false} initialView="month" />);
    const page = within(reviewer.container);
    fireEvent.click(await waitFor(() => page.getByRole("button", { name: "Review" })));
    expect(page.getByRole("dialog", { name: "Post" })).toHaveTextContent("How we ship");
    expect(page.queryByRole("button", { name: /Approve/ })).toBeNull();
    expect(page.queryByRole("link", { name: "Edit" })).toBeNull();
    reviewer.unmount();
    const none = render(<CalendarView posts={[]} anchor={new Date().toISOString()} canEdit initialView="month" />);
    await waitFor(() => within(none.container).getByRole("radio", { name: "Month" }));
    expect(within(none.container).queryByText("Waiting for your approval")).toBeNull();
    none.unmount();
  });
});
