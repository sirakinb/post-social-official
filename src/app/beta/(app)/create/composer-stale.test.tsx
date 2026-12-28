import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import posthog from "posthog-js";
import { Composer } from "./composer";
import { callPosts } from "./actions";
import { resetStaleForTests } from "@/lib/beta/stale-build";

vi.mock("./actions", () => ({
  callPosts: vi.fn(),
  getCreatorInfo: vi.fn(async () => ({ ok: false, error: "none" })),
  getMediaLinks: vi.fn(async () => ({ links: {}, posters: {} })),
}));
vi.mock("@/lib/share-inbox", () => ({ takeShared: vi.fn(async () => null) }));
vi.mock("posthog-js", () => ({ default: { __loaded: true, captureException: vi.fn() } }));

// What Next.js throws when the server no longer has this build's server action.
class UnrecognizedActionError extends Error {
  name = "UnrecognizedActionError";
}
const notFound = () => new UnrecognizedActionError('Server Action "6096862" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action');

const account = { id: "a1", platform: "bluesky" as const, name: "Ada", handle: "ada.bsky.social", avatarUrl: null, captionMax: 300, videoMaxSeconds: null };
const settle = async () => {
  for (let i = 0; i < 8; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(600)));
};

describe("Composer in a tab left open across a deploy", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStaleForTests();
    window.sessionStorage.clear();
    vi.mocked(callPosts).mockReset();
    vi.mocked(posthog.captureException).mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("asks for a refresh, stops calling the server, reports once, and keeps the post for after the refresh", async () => {
    const posts = vi.mocked(callPosts);
    posts.mockImplementation(async () => {
      throw notFound();
    });
    const view = render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={null} />);
    fireEvent.click(screen.getByRole("button", { name: /ada\.bsky\.social/ }));
    fireEvent.change(screen.getByRole("textbox", { name: /caption/i }), { target: { value: "Hello" } });
    await settle();
    expect(posts).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Post Social was updated\. Refresh to continue/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
    // The check gives no verdict instead of a problem.
    expect(screen.queryByText(/Ready for/)).toBeNull();

    // More typing and the 30-second clock: nothing more reaches the server.
    fireEvent.change(screen.getByRole("textbox", { name: /caption/i }), { target: { value: "Hello world" } });
    await settle();
    await act(async () => void (await vi.advanceTimersByTimeAsync(65_000)));
    expect(posts).toHaveBeenCalledTimes(1);

    // Publishing says what to do instead of hanging on "Publishing…".
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Publish now" })));
    await settle();
    expect(posts).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(/Post Social was updated/).length).toBeGreaterThan(1);
    expect(screen.getByRole("button", { name: "Publish now" })).toBeEnabled();

    expect(posthog.captureException).toHaveBeenCalledTimes(1);

    // After the refresh (a new page in the same tab) the post comes back, once.
    view.unmount();
    resetStaleForTests();
    posts.mockReset();
    posts.mockImplementation(async () => ({ ok: true, data: { ok: true, problems: [] } }) as never);
    const after = render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={null} />);
    await settle();
    expect(screen.getByRole("textbox", { name: /caption/i })).toHaveValue("Hello world");
    expect(screen.getByText(/your post is back as you left it/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull();
    expect(posts).toHaveBeenCalledWith("validate", expect.objectContaining({ caption: "Hello world" }));

    after.unmount();
    render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={null} />);
    expect(screen.getByRole("textbox", { name: /caption/i })).toHaveValue("");
  });

  it("treats other failures as before", async () => {
    vi.mocked(callPosts).mockImplementation(async () => ({ ok: false, error: "Your session ended. Sign in again." }));
    const editing = { id: "p1", status: "draft", caption: "Hi", scheduledAt: null, mediaIds: [], accounts: [{ accountId: "a1", choice: {} }] };
    render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={editing} />);
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Your session ended. Sign in again.");
    expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull();
    expect(posthog.captureException).not.toHaveBeenCalled();
  });

  it("unlocks when the connection drops while publishing, and keeps the post", async () => {
    vi.mocked(callPosts).mockImplementation(async (action: string) => {
      if (action === "validate") return { ok: true, data: { ok: true, problems: [] } } as never;
      throw new TypeError("Failed to fetch");
    });
    render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={null} />);
    fireEvent.click(screen.getByRole("button", { name: /ada\.bsky\.social/ }));
    fireEvent.change(screen.getByRole("textbox", { name: /caption/i }), { target: { value: "Hello" } });
    await settle();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Publish now" })));
    await settle();
    expect(screen.getByText(/this may have gone through/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish now" })).toBeEnabled();
    expect(screen.getByRole("textbox", { name: /caption/i })).toHaveValue("Hello");
  });
});
