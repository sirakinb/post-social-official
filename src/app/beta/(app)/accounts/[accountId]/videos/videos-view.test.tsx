import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VideoSummary } from "./actions";

const listVideos = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({ listVideos }));

const { VideosView, length, visibility } = await import("./videos-view");

const video = (overrides: Partial<VideoSummary> = {}): VideoSummary => ({
  id: "vid_one1", url: "https://www.youtube.com/watch?v=vid_one1", studio_url: "https://studio.youtube.com/video/vid_one1/edit", title: "How to post", privacy_status: "public", publish_at: null,
  published_at: "2024-11-01T10:00:00Z", thumbnail_url: null, duration_seconds: 3723, views: 5000, likes: 40, comments: 3, ...overrides,
});
const show = (props: Partial<Parameters<typeof VideosView>[0]> = {}) =>
  render(<VideosView workspaceId="w1" accountId="acct1" channelName="Pentridge Media" initial={[video(), video({ id: "vid_two2", title: "Channel trailer", privacy_status: "unlisted" })]} nextCursor={null} loadError={null} canEdit {...props} />);

describe("a channel's Videos page", () => {
  beforeEach(() => listVideos.mockReset());

  it("lists each video with who can see it, and opens its editor", () => {
    show();
    const row = screen.getByRole("link", { name: /How to post/ });
    expect(row).toHaveAttribute("href", "/beta/accounts/acct1/videos/vid_one1");
    expect(row.textContent).toContain("Public");
    expect(row.textContent).toContain("5,000 views");
    expect(row.textContent).toContain("1:02:03");
    expect(screen.getByRole("link", { name: /Channel trailer/ }).textContent).toContain("Unlisted");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Pentridge Media: videos");
  });

  it("finds a video by its title", () => {
    show();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "trailer" } });
    expect(screen.queryByRole("link", { name: /How to post/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Channel trailer/ })).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "nothing like this" } });
    expect(screen.getByText("No video has that in its title.")).toBeTruthy();
  });

  it("loads older videos on request, without repeating any", async () => {
    listVideos.mockResolvedValue({ ok: true, data: { videos: [video({ id: "vid_old3", title: "From 2022" }), video()], next_cursor: null } });
    show({ nextCursor: "NEXT" });
    fireEvent.click(screen.getByRole("button", { name: "Load older videos" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /From 2022/ })).toBeTruthy());
    expect(listVideos).toHaveBeenCalledWith({ workspaceId: "w1", accountId: "acct1" }, "NEXT");
    expect(screen.getAllByRole("link", { name: /How to post/ })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Load older videos" })).toBeNull();
  });

  it("says why when the channel can't be read", () => {
    show({ initial: [], loadError: "This YouTube connection can't manage the channel yet. Reconnect YouTube and allow it." });
    expect(screen.getByRole("alert").textContent).toContain("Reconnect YouTube and allow it.");
  });

  it("words a planned release and a length the way YouTube does", () => {
    expect(visibility({ privacy_status: "private", publish_at: null })).toBe("Private");
    expect(visibility({ privacy_status: "private", publish_at: "2027-01-15T14:00:00Z" })).toMatch(/^Scheduled · public Jan 1[45], 2027/);
    expect([length(45), length(3723), length(null)]).toEqual(["0:45", "1:02:03", ""]);
  });
});
