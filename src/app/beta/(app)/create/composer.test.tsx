import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Composer } from "./composer";
import { callPosts } from "./actions";

vi.mock("./actions", () => ({
  callPosts: vi.fn(async () => ({ ok: true, data: { ok: true, problems: [] } })),
  getCreatorInfo: vi.fn(async () => ({ ok: false, error: "none" })),
  getMediaLinks: vi.fn(async () => ({})),
}));
vi.mock("@/lib/share-inbox", () => ({ takeShared: vi.fn(async () => null) }));

const account = { id: "a1", platform: "bluesky" as const, name: "Ada", handle: "ada.bsky.social", avatarUrl: null, captionMax: 300, videoMaxSeconds: null };

describe("Composer", () => {
  it("opens without errors and keeps the real button name, showing problems only after a try", async () => {
    render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={null} />);
    const publish = screen.getByRole("button", { name: "Publish now" });
    expect(publish).toBeEnabled();
    expect(screen.queryByText("Choose at least one account.")).toBeNull();
    expect(screen.queryByText(/Fix \d issue/)).toBeNull();

    await act(async () => fireEvent.click(publish));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose at least one account.");
    expect(screen.getByRole("button", { name: "Publish now" })).toBeInTheDocument();
  });

  it("still publishes when the as-you-type check is over its hourly allowance, and shows no problem for it", async () => {
    vi.useFakeTimers();
    try {
      const posts = vi.mocked(callPosts);
      posts.mockClear();
      posts.mockImplementation(async (action: string) =>
        action === "validate" ? { ok: false, error: "Too many checks this hour. Your post is still checked when you save or publish it.", limited: true } : ({ ok: true, data: { id: "p1", status: "queued" } } as never),
      );
      const editing = { id: "p1", status: "draft", caption: "Hi", scheduledAt: null, mediaIds: [], accounts: [{ accountId: "a1", choice: {} }] };
      render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={editing} />);
      for (let i = 0; i < 3; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(600)));
      expect(posts).toHaveBeenCalledWith("validate", expect.anything());
      // Not checked: neither a problem nor "Ready".
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByText(/Too many checks/)).toBeNull();
      expect(screen.queryByText(/^Ready for/)).toBeNull();

      await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Publish now" })));
      await act(async () => void (await vi.advanceTimersByTimeAsync(100)));
      expect(posts).toHaveBeenCalledWith("update", expect.objectContaining({ post_id: "p1" }));
    } finally {
      vi.mocked(callPosts).mockImplementation(async () => ({ ok: true, data: { ok: true, problems: [] } }) as never);
      vi.useRealTimers();
    }
  });

  it("shows any other failure of the check as a problem, as before", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(callPosts).mockImplementation(async () => ({ ok: false, error: "Your session ended. Sign in again." }));
      const editing = { id: "p1", status: "draft", caption: "Hi", scheduledAt: null, mediaIds: [], accounts: [{ accountId: "a1", choice: {} }] };
      render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={editing} />);
      for (let i = 0; i < 3; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(600)));
      expect(screen.getByRole("alert")).toHaveTextContent("Your session ended. Sign in again.");
    } finally {
      vi.mocked(callPosts).mockImplementation(async () => ({ ok: true, data: { ok: true, problems: [] } }) as never);
      vi.useRealTimers();
    }
  });

  // A post an AI agent prepared on an account set to ask first waits for the person: here they see all of it,
  // and the main button is their approval.
  it("approves a waiting post with the main button, after saving what is on screen", async () => {
    const posts = vi.mocked(callPosts);
    try {
      posts.mockClear();
      posts.mockImplementation(async (action: string) =>
        action === "validate" ? ({ ok: true, data: { ok: true, problems: [] } } as never) : ({ ok: true, data: { id: "p1", status: action === "approve" ? "approved" : "awaiting_approval" } } as never),
      );
      const editing = { id: "p1", status: "awaiting_approval", caption: "Hi", scheduledAt: null, mediaIds: [], accounts: [{ accountId: "a1", choice: {} }] };
      const view = render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={editing} />);
      expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
      expect(screen.getByRole("button", { name: "Save, approve later" })).toBeInTheDocument();
      await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Approve and publish" })));
      const actions = posts.mock.calls.map(([action]) => action).filter((action) => action !== "validate");
      expect(actions).toEqual(["update", "approve"]);
      expect(posts).toHaveBeenCalledWith("approve", { post_id: "p1" });
      expect(screen.getByRole("heading", { name: "Publishing now" })).toBeInTheDocument();
      view.unmount();

      // Saving without approving leaves it waiting, and says so.
      posts.mockClear();
      render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={editing} />);
      await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save, approve later" })));
      expect(posts.mock.calls.map(([action]) => action).filter((action) => action !== "validate")).toEqual(["update"]);
      expect(screen.getByRole("heading", { name: "Saved" })).toBeInTheDocument();
      expect(screen.getByText(/It still needs your approval before it goes out/)).toBeInTheDocument();
    } finally {
      posts.mockImplementation(async () => ({ ok: true, data: { ok: true, problems: [] } }) as never);
    }
  });

  it("says Schedule before a time is picked", () => {
    render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={null} />);
    fireEvent.click(screen.getByRole("radio", { name: "Schedule" }));
    expect(screen.getByRole("button", { name: "Schedule" })).toBeEnabled();
  });

  it("offers a trial reel switch on an Instagram Reel and explains each choice", () => {
    const ig = { id: "ig1", platform: "instagram" as const, name: "Ada", handle: "ada", avatarUrl: null, captionMax: 2200, videoMaxSeconds: null };
    const clip = { id: "m1", name: "clip.mp4", type: "video" as const, width: 1080, height: 1920, duration: 12, url: null };
    const editing = { id: "p1", status: "draft", caption: "Hi", scheduledAt: null, mediaIds: ["m1"], accounts: [{ accountId: "ig1", choice: {} }] };
    render(<Composer workspaceId="w1" accounts={[ig]} library={[clip]} editing={editing} />);
    expect(screen.getByRole("radio", { name: "Off" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Share manually" }));
    expect(screen.getByText(/Share it with your followers from the Instagram app/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Share if it does well" }));
    expect(screen.getByText(/Instagram shares it with your followers if it does well/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Instagram post type" })).getByRole("radio", { name: "Image" }));
    expect(screen.queryByRole("radiogroup", { name: "Instagram trial reel" })).toBeNull();
  });

  it("offers the AI label on Instagram, and on Facebook only for a Reel", () => {
    const ig = { id: "ig1", platform: "instagram" as const, name: "Ada", handle: "ada", avatarUrl: null, captionMax: 2200, videoMaxSeconds: null };
    const fb = { id: "fb1", platform: "facebook" as const, name: "Ada's Page", handle: "", avatarUrl: null, captionMax: null, videoMaxSeconds: null };
    const clip = { id: "m1", name: "clip.mp4", type: "video" as const, width: 1080, height: 1920, duration: 12, url: null };
    const editing = { id: "p1", status: "draft", caption: "Hi", scheduledAt: null, mediaIds: ["m1"], accounts: [{ accountId: "ig1", choice: { aiGenerated: true } }, { accountId: "fb1", choice: { mediaType: "reel" } }] };
    render(<Composer workspaceId="w1" accounts={[ig, fb]} library={[clip]} editing={editing} />);
    const boxes = screen.getAllByRole("checkbox", { name: "Label as AI-generated content" });
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toBeChecked(); // Instagram: kept from the saved post
    expect(boxes[1]).not.toBeChecked();
    fireEvent.click(boxes[1]);
    expect(boxes[1]).toBeChecked();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Facebook post type" })).getByRole("radio", { name: "Video" }));
    expect(screen.getAllByRole("checkbox", { name: "Label as AI-generated content" })).toHaveLength(1);
  });

  it("checks the post once when it changes, not again after every answer or page refresh", async () => {
    vi.useFakeTimers();
    try {
      const validate = vi.mocked(callPosts);
      validate.mockClear();
      // Several short waits, each letting the page redraw: one long wait would hide a loop.
      const settle = async () => {
        for (let i = 0; i < 8; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(600)));
      };
      const editing = { id: "p1", status: "draft", caption: "Hi", scheduledAt: null, mediaIds: [], accounts: [{ accountId: "a1", choice: {} }] };
      const view = render(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={editing} />);
      await settle();
      expect(validate).toHaveBeenCalledTimes(1);

      // The server sends the same accounts again as new objects (any page refresh does).
      view.rerender(<Composer workspaceId="w1" accounts={[{ ...account }]} library={[]} editing={editing} />);
      await settle();
      expect(validate).toHaveBeenCalledTimes(1);

      // A real change is checked again, once.
      fireEvent.change(screen.getByRole("textbox", { name: /caption/i }), { target: { value: "Hi there" } });
      await settle();
      expect(validate).toHaveBeenCalledTimes(2);
      expect(validate.mock.calls[1]).toEqual(["validate", expect.objectContaining({ workspace_id: "w1", caption: "Hi there", media_ids: [] })]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("makes connecting an account the main action when there is none", () => {
    render(<Composer workspaceId="w1" accounts={[]} library={[]} editing={null} />);
    expect(screen.getByRole("link", { name: "Connect an account first" })).toHaveAttribute("href", "/beta/accounts");
    expect(screen.queryByRole("button", { name: "Publish now" })).toBeNull();
    expect(screen.queryByText("Choose at least one account.")).toBeNull();
  });
});
