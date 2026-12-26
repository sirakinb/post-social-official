import { within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { loadAcrossZones } from "@/test/across-zones";
import type { Video } from "../actions";
import { VideoEditor } from "./video-editor";

vi.mock("../actions", () => ({ updateVideo: vi.fn(), deleteVideo: vi.fn(), listCaptions: vi.fn(async () => ({ ok: true, data: { captions: [] } })), addCaptions: vi.fn(), deleteCaptions: vi.fn(), createPlaylist: vi.fn(), listVideos: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

// A private video set to go public at 9:30 pm on Jan 14 in New York: already Jan 15 in UTC.
const video: Video = {
  id: "vid_one1", url: "https://www.youtube.com/watch?v=vid_one1", studio_url: "https://studio.youtube.com/video/vid_one1/edit", title: "Coming up", description: "Words", tags: [], category: "people",
  privacy_status: "private", publish_at: "2027-01-15T02:30:00Z", made_for_kids: false, published_at: null, thumbnail_url: null, duration_seconds: 600, contains_synthetic_media: null, paid_promotion: null,
  embeddable: true, public_stats_viewable: true, license: "youtube", language: "en", audio_language: null, recording_date: null, views: 0, likes: 0, comments: 0,
};

describe("the video editor, opened on a video with a planned release", () => {
  it("loads without a mismatch when the browser's time zone differs from the server's", async () => {
    const page = await loadAcrossZones(<VideoEditor workspaceId="w1" accountId="acct1" videoId="vid_one1" video={video} playlists={[]} images={[]} canEdit />);
    expect(page.errors).toEqual([]);
    expect(within(page.container).getByRole("complementary", { name: "About this video" }).textContent).toContain("Scheduled · public Jan 14, 2027 at 9:30 PM");
    page.unmount();
  });
});
