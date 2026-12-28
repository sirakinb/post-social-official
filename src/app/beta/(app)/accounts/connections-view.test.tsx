import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetStaleForTests } from "@/lib/beta/stale-build";
import { disconnect } from "./actions";
import { ConnectionsView, type SocialAccount } from "./connections-view";

const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh, push: vi.fn() }), usePathname: () => "/beta/accounts", unstable_rethrow: vi.fn() }));
const startConnection = vi.fn(async () => ({ ok: false as const, error: "stop here" }));
vi.mock("./actions", () => ({
  startConnection: (...args: unknown[]) => startConnection(...(args as [])),
  disconnect: vi.fn(),
  createProfile: vi.fn(),
  updateProfile: vi.fn(),
  deleteProfile: vi.fn(),
  moveAccount: vi.fn(),
  setTiktokDelivery: (...args: unknown[]) => setTiktokDelivery(...(args as [])),
}));
const setTiktokDelivery = vi.fn(async () => ({ ok: true as const, data: { tiktok_delivery: "inbox" } }));

const account = (id: string, name: string, profileId: string | null): SocialAccount => ({ id, platform: "x", handle: name.toLowerCase(), name, avatarUrl: null, health: "connected", reason: null, postTypes: [], connectedAt: "2026-10-01T00:00:00Z", lastPostedAt: null, profileId });
const profiles = [
  { id: "p1", name: "Vibe Code Philly", description: "Builders in Philly", color: "#3DD68C", timezone: "America/New_York" },
  { id: "p2", name: "Still Meditation", description: null, color: "#F5B54A", timezone: null },
];
// The profile groups, in order (the Connect section is labelled by its heading instead).
const groupNames = () => screen.getAllByRole("region").map((r) => r.getAttribute("aria-label")).filter(Boolean);
const base = { workspaceId: "w", workspaceSlug: "w", role: "owner", loadError: false, notice: null, error: null, requested: null, connectProfile: null, profilesReady: true, profiles, accounts: [account("a1", "Vibe", "p1"), account("a2", "Still", "p2"), account("a3", "Loose", null)] };

describe("Accounts grouped by profile", () => {
  it("shows every profile as a group, with accounts in no profile last", () => {
    render(<ConnectionsView {...base} filter={null} />);
    expect(groupNames()).toEqual(["Vibe Code Philly", "Still Meditation", "No profile"]);
    expect(within(screen.getByRole("region", { name: "Vibe Code Philly" })).getByText("Vibe")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /All accounts 3/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("filters to one profile and connects new accounts into it", async () => {
    render(<ConnectionsView {...base} filter="p2" />);
    expect(groupNames()).toEqual(["Still Meditation"]);
    expect(screen.queryByText("Vibe")).toBeNull();
    expect((screen.getByLabelText("Add to") as HTMLSelectElement).value).toBe("p2");
    fireEvent.click(within(screen.getByRole("region", { name: "Connect an account" })).getAllByRole("button").find((b) => b.textContent?.trim() === "X")!);
    expect(startConnection).toHaveBeenCalledWith("w", "w", "x", undefined, "p2");
  });

  it("changes the filter through the address bar", () => {
    render(<ConnectionsView {...base} filter={null} />);
    fireEvent.click(screen.getByRole("tab", { name: /No profile/ }));
    expect(replace).toHaveBeenCalledWith(expect.stringContaining("profile=none"), { scroll: false });
  });

  it("hides profile controls before profiles exist in this environment", () => {
    render(<ConnectionsView {...base} profiles={[]} profilesReady={false} filter={null} />);
    expect(screen.queryByRole("button", { name: "+ New profile" })).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/aren.t switched on/);
  });

  it("lets the filters wrap onto another line, so none slides under New profile", () => {
    render(<ConnectionsView {...base} filter={null} />);
    const row = screen.getByRole("button", { name: "+ New profile" }).parentElement!;
    expect(row).toHaveClass("sm:flex-wrap");
    // The pills are laid out by the row itself, not squeezed in a box of their own.
    expect(within(row).getByRole("tablist")).toHaveClass("contents");
  });

  it("offers a profile filter and New profile before any profile exists", () => {
    render(<ConnectionsView {...base} profiles={[]} filter={null} />);
    expect(screen.getByRole("tab", { name: /All accounts 3/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "+ New profile" })).toBeTruthy();
  });
});

// The two links between Accounts and Billing (PEN-41): Billing sends people back to
// /beta/accounts#connect after they pay, and this section links to Billing.
describe("Connect an account and Billing", () => {
  it("links to Billing, and is where Billing's \"Connect your next account\" lands", () => {
    const { container } = render(<ConnectionsView {...base} filter={null} />);
    const connect = screen.getByRole("region", { name: "Connect an account" });
    expect(within(connect).getByRole("link", { name: "Billing" })).toHaveAttribute("href", "/beta/billing");
    expect(container.querySelector("#connect")).toBe(connect);
  });
});

describe("TikTok AI posts", () => {
  const tiktok = (tiktokDelivery: "direct" | "inbox" | null): SocialAccount => ({ ...account("t1", "Adzo", null), platform: "tiktok", handle: "adzoai", tiktokDelivery });

  it("posts directly by default and switches to inbox first", () => {
    render(<ConnectionsView {...base} accounts={[tiktok("direct")]} filter={null} />);
    const select = screen.getByLabelText("How AI posts reach Adzo") as HTMLSelectElement;
    expect(select.value).toBe("direct");
    fireEvent.change(select, { target: { value: "inbox" } });
    expect(setTiktokDelivery).toHaveBeenCalledWith("t1", "inbox");
  });

  it("hides the setting where it doesn't exist yet, and from reviewers", () => {
    const { unmount } = render(<ConnectionsView {...base} accounts={[tiktok(null)]} filter={null} />);
    expect(screen.queryByLabelText("How AI posts reach Adzo")).toBeNull();
    unmount();
    render(<ConnectionsView {...base} role="reviewer" accounts={[tiktok("direct")]} filter={null} />);
    expect(screen.queryByLabelText("How AI posts reach Adzo")).toBeNull();
  });
});

describe("Accounts with the same name", () => {
  const instagram: SocialAccount = { ...account("i1", "Emmanuel Jones", null), platform: "instagram", handle: "secondshootapp" };
  const linkedin: SocialAccount = { ...account("l1", "Emmanuel Jones", null), platform: "linkedin", handle: "Emmanuel Jones" };

  it("shows each account's @handle and platform under its name", () => {
    render(<ConnectionsView {...base} accounts={[instagram, linkedin]} filter={null} />);
    expect(screen.getByTestId("account-handle-i1").textContent).toBe("@secondshootapp · Instagram");
    // LinkedIn shares no handle, so only the platform is shown.
    expect(screen.getByTestId("account-handle-l1").textContent).toBe("LinkedIn");
  });
});

describe("asking older accounts to reconnect for the Inbox and stats", () => {
  const older = (id: string, platform: string, name: string, gains: string[] | null): SocialAccount => ({ ...account(id, name, null), platform, gains });
  const accounts = [older("ig", "instagram", "Maker IG", ["Inbox", "official stats"]), older("tt", "tiktok", "Maker TT", ["video stats"]), older("x1", "x", "Maker X", null), older("ig2", "instagram", "Second IG", null)];

  it("lists only accounts a reconnect would upgrade, with what each gains", () => {
    render(<ConnectionsView {...base} accounts={accounts} filter={null} />);
    const card = screen.getByRole("region", { name: "Turn on the Inbox and official stats" });
    expect(within(card).getByText("Maker IG")).toBeTruthy();
    expect(within(card).getByText(/Adds Inbox and official stats/)).toBeTruthy();
    expect(within(card).getByText(/Adds video stats/)).toBeTruthy();
    expect(within(card).queryByText("Maker X")).toBeNull();
    expect(within(card).queryByText("Second IG")).toBeNull();
    // Two Instagram accounts: say which one to sign in as.
    expect(within(card).getByText(/use the account you’re reconnecting/)).toBeTruthy();
  });

  it("reconnects through the platform's sign-in", () => {
    render(<ConnectionsView {...base} accounts={accounts} filter={null} />);
    const card = screen.getByRole("region", { name: "Turn on the Inbox and official stats" });
    fireEvent.click(within(card).getAllByRole("button", { name: "Reconnect" })[1]);
    expect(startConnection).toHaveBeenCalled();
    expect((startConnection.mock.calls.at(-1) as unknown[])).toContain("tiktok");
  });

  it("shows nothing when no account needs it, and nothing to reviewers", () => {
    const { unmount } = render(<ConnectionsView {...base} filter={null} />);
    expect(screen.queryByText("Turn on the Inbox and official stats")).toBeNull();
    unmount();
    render(<ConnectionsView {...base} role="reviewer" accounts={accounts} filter={null} />);
    expect(screen.queryByText("Turn on the Inbox and official stats")).toBeNull();
  });
});

describe("A YouTube channel's videos", () => {
  const channel = (overrides: Partial<SocialAccount> = {}): SocialAccount => ({ ...account("yt1", "Pentridge Media", null), platform: "youtube", handle: "pentridgemedia", youtubeManage: true, ...overrides });

  it("are one click away when the channel allowed managing it", () => {
    render(<ConnectionsView {...base} accounts={[channel()]} filter={null} />);
    expect(screen.getByRole("link", { name: "Videos" })).toHaveAttribute("href", "/beta/accounts/yt1/videos");
  });

  it("aren't offered for a channel that hasn't allowed it, one that needs reconnecting, or another platform", () => {
    render(<ConnectionsView {...base} accounts={[channel({ youtubeManage: false }), channel({ id: "yt2", health: "needs_attention" }), account("x1", "Maker X", null)]} filter={null} />);
    expect(screen.queryByRole("link", { name: "Videos" })).toBeNull();
  });
});

describe("Accounts when no answer comes back", () => {
  beforeEach(() => {
    resetStaleForTests();
    refresh.mockClear();
  });
  const stale = Object.assign(new Error('Server Action "40639c" was not found on the server.'), { name: "UnrecognizedActionError" });

  it.each([
    ["an out-of-date page", stale, "Post Social was updated. Refresh the page to continue."],
    ["a dropped connection", new TypeError("Load failed"), "Couldn't reach Post Social. Check your connection and try again."],
  ])("unlocks the buttons and says why, without reloading: %s", async (_, error, says) => {
    vi.mocked(disconnect).mockRejectedValueOnce(error);
    render(<ConnectionsView {...base} filter="p1" />);
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Confirm disconnect" })));
    expect(screen.getByText(says)).toBeTruthy();
    expect(screen.queryByText("Disconnecting…")).toBeNull();
    expect((screen.getByRole("button", { name: "Disconnect" }) as HTMLButtonElement).disabled).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
  });
});
