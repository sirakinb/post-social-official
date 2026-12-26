import { describe, expect, it, vi } from "vitest";
import { loadAcrossZones } from "@/test/across-zones";
import { MediaView, type LibraryItem } from "./media-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/beta/use-upload", () => ({ useUpload: () => ({ uploads: [], upload: vi.fn(), dismiss: vi.fn(), resume: vi.fn(), keepOpen: false }) }));
vi.mock("./actions", () => ({ callMedia: vi.fn() }));

// Added at 9:30 pm on Nov 14 in New York: already Nov 15 in UTC, where the server renders.
const item: LibraryItem = { id: "m1", status: "ready", name: "episode.mp4", type: "video", mime: "video/mp4", size: 1_000_000, width: 1080, height: 1920, duration: 30, failure: null, hidden: false, createdAt: "2026-11-15T02:30:00Z", by: null, usedIn: 0, url: null, poster: null };

describe("the Media page", () => {
  it("loads without a mismatch when the browser's time zone differs from the server's", async () => {
    const page = await loadAcrossZones(<MediaView workspaceId="w1" items={[item]} showHidden={false} loadError={false} canEdit />);
    expect(page.errors).toEqual([]);
    expect(page.serverHtml).not.toContain("2:30");
    expect(page.container.textContent).toContain("Nov 14 at 9:30 PM");
    expect(page.container.textContent).toContain("episode.mp4");
    page.unmount();
  });
});
