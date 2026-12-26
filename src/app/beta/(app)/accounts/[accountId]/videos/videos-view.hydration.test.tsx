import { describe, expect, it, vi } from "vitest";
import { loadAcrossZones } from "@/test/across-zones";
import type { VideoSummary } from "./actions";
import { VideosView } from "./videos-view";

vi.mock("./actions", () => ({ listVideos: vi.fn() }));

const base: VideoSummary = {
  id: "vid_one1", url: "https://www.youtube.com/watch?v=vid_one1", studio_url: "https://studio.youtube.com/video/vid_one1/edit", title: "Out already", privacy_status: "public", publish_at: null,
  // Published at 10:30 pm on Oct 31 in New York: already Nov 1 in UTC, where the server renders.
  published_at: "2024-11-01T02:30:00Z", thumbnail_url: null, duration_seconds: 60, views: 5, likes: 1, comments: 0,
};
// Goes public at 9:30 pm on Jan 14 in New York: already Jan 15 in UTC.
const planned: VideoSummary = { ...base, id: "vid_two2", title: "Coming up", privacy_status: "private", publish_at: "2027-01-15T02:30:00Z", published_at: null };

describe("a channel's Videos page", () => {
  it("loads without a mismatch when the browser's time zone differs from the server's", async () => {
    const page = await loadAcrossZones(<VideosView workspaceId="w1" accountId="acct1" channelName="Pentridge Media" initial={[base, planned]} nextCursor={null} loadError={null} canEdit />);
    expect(page.errors).toEqual([]);
    expect(page.container.textContent).toContain("Oct 31, 2024");
    expect(page.container.textContent).toContain("Scheduled · public Jan 14, 2027 at 9:30 PM");
    page.unmount();
  });
});
