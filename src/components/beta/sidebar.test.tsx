import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Sidebar } from "./sidebar";

const path = vi.hoisted(() => ({ current: "/beta/api" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.current }));
vi.mock("@/components/analytics/identify", () => ({ forgetViewer: () => {} }));

const props = { viewer: { name: "Aki", email: "aki@example.com", avatarUrl: null }, plan: null, signOut: async () => {} };

describe("Sidebar", () => {
  it("lists every page in one flat list, with Accounts and Connect your AI as separate tabs", () => {
    render(<Sidebar {...props} />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).queryByText("Connect")).toBeNull();
    expect(within(nav).queryByText("Accounts & AI")).toBeNull();
    expect(screen.getByRole("link", { name: "Accounts" })).toHaveAttribute("href", "/beta/accounts");
    expect(screen.getByRole("link", { name: "Connect your AI" })).toHaveAttribute("href", "/beta/api");
  });

  it("keeps General, Integrations and Billing in a Settings dropdown, with no phone setup page", async () => {
    const { fireEvent } = await import("@testing-library/react");
    render(<Sidebar {...props} />);
    const settings = screen.getByRole("button", { name: "Settings" });
    expect(settings).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Billing" })).toBeNull();
    fireEvent.click(settings);
    expect(settings).toHaveAttribute("aria-expanded", "true");
    const menu = within(document.getElementById("settings-menu")!);
    expect(menu.getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["General", "/beta/settings"],
      ["Integrations", "/beta/integrations"],
      ["Billing", "/beta/billing"],
    ]);
  });

  it("starts the Settings dropdown open on one of its pages", () => {
    path.current = "/beta/billing";
    render(<Sidebar {...props} />);
    expect(screen.getByRole("button", { name: "Settings" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Billing" })).toHaveAttribute("aria-current", "page");
    path.current = "/beta/api";
  });

  it("shows Analytics after Calendar only where a stats source is on", () => {
    render(<Sidebar {...props} analytics />);
    const labels = screen.getAllByRole("link").map((l) => l.textContent).filter((t) => t !== "New post");
    expect(labels.slice(0, 5)).toEqual(["Accounts", "Create", "Drafts", "Calendar", "Analytics"]);
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute("href", "/beta/analytics");
  });

  it("starts with Accounts then Create, with no Home, Media or Stats", () => {
    render(<Sidebar {...props} />);
    const labels = screen.getAllByRole("link").map((l) => l.textContent).filter((t) => t !== "New post");
    expect(labels.slice(0, 2)).toEqual(["Accounts", "Create"]);
    for (const gone of ["Home", "Media", "Stats", "Analytics"]) expect(screen.queryByRole("link", { name: gone })).toBeNull();
  });

  it("puts Drafts right after Create", () => {
    render(<Sidebar {...props} />);
    const labels = screen.getAllByRole("link").map((l) => l.textContent).filter((t) => t !== "New post");
    expect(labels.slice(0, 4)).toEqual(["Accounts", "Create", "Drafts", "Calendar"]);
    expect(screen.getByRole("link", { name: "Drafts" })).toHaveAttribute("href", "/beta/drafts");
  });

  it("counts the posts waiting for your approval on Calendar, and shows nothing when none wait", () => {
    const { unmount } = render(<Sidebar {...props} waiting={2} />);
    const calendar = screen.getByRole("link", { name: /Calendar/ });
    expect(within(calendar).getByLabelText("2 waiting for your approval")).toHaveTextContent("2");
    unmount();
    render(<Sidebar {...props} />);
    expect(screen.queryByLabelText(/waiting for your approval/)).toBeNull();
  });

  it("opens the docs in a new tab", () => {
    render(<Sidebar {...props} />);
    const docs = screen.getByRole("link", { name: /Docs/ });
    expect(docs).toHaveAttribute("href", "/docs");
    expect(docs).toHaveAttribute("target", "_blank");
  });

  it("marks Connect your AI current on the old keys address too", () => {
    path.current = "/beta/keys";
    render(<Sidebar {...props} />);
    expect(screen.getByRole("link", { name: "Connect your AI" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Accounts" })).not.toHaveAttribute("aria-current");
  });

  it("shows who is signed in at the top instead of the workspace, and only Sign out at the bottom", () => {
    render(<Sidebar {...props} />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByText("Aki")).toBeTruthy();
    expect(within(nav).getByText("aki@example.com")).toBeTruthy();
    expect(within(nav).queryByText("owner")).toBeNull();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  it("folds into a Menu button on phones, with New post always in reach", async () => {
    const { fireEvent } = await import("@testing-library/react");
    render(<Sidebar {...props} />);
    expect(screen.getByRole("link", { name: "New post" })).toHaveAttribute("href", "/beta/create");
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById("main-menu")).toHaveClass("hidden", "md:flex");
    fireEvent.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById("main-menu")).not.toHaveClass("hidden");
  });
  it("shows get-started progress, linking back to the steps, until they are done", () => {
    const { rerender } = render(<Sidebar {...props} started={1} />);
    const card = screen.getByRole("link", { name: /Get started/ });
    expect(card).toHaveAttribute("href", "/beta/accounts#get-started");
    expect(card).toHaveTextContent("1 of 3");
    rerender(<Sidebar {...props} started={null} />);
    expect(screen.queryByRole("link", { name: /Get started/ })).toBeNull();
  });

  it("keeps the monthly post count out of the sidebar until the limit is close", () => {
    const plan = { name: "Paid", used: 10, limit: 3000, resets: "Nov 1" };
    const { rerender } = render(<Sidebar {...props} plan={plan} />);
    expect(screen.queryByText("Posts this month")).toBeNull();
    rerender(<Sidebar {...props} plan={{ ...plan, used: 2399 }} />);
    expect(screen.queryByText("Posts this month")).toBeNull();
    rerender(<Sidebar {...props} plan={{ ...plan, used: 2400 }} />);
    const card = screen.getByRole("link", { name: /Posts this month/ });
    expect(card).toHaveAttribute("href", "/beta/usage");
    expect(card).toHaveTextContent("2,400 / 3,000");
    expect(card).toHaveTextContent("Posts reset Nov 1");
  });
});
