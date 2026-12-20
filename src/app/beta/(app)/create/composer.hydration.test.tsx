import { within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { loadAcrossZones } from "@/test/across-zones";
import { Composer } from "./composer";

vi.mock("./actions", () => ({
  callPosts: vi.fn(async () => ({ ok: true, data: { ok: true, problems: [] } })),
  getCreatorInfo: vi.fn(async () => ({ ok: false, error: "none" })),
  getMediaLinks: vi.fn(async () => ({})),
}));
vi.mock("@/lib/share-inbox", () => ({ takeShared: vi.fn(async () => null) }));

const account = { id: "a1", platform: "bluesky" as const, name: "Ada", handle: "ada.bsky.social", avatarUrl: null, captionMax: 300, videoMaxSeconds: null };
// Scheduled for 9:30 pm on Saturday in New York: already Sunday in UTC, where the server renders.
const editing = { id: "p1", status: "scheduled", caption: "Hi", scheduledAt: "2026-11-15T02:30:00Z", mediaIds: [], accounts: [{ accountId: "a1", choice: {} }] };

describe("the post editor, opened on a scheduled post", () => {
  it("loads without a mismatch when the browser's time zone differs from the server's", async () => {
    const page = await loadAcrossZones(<Composer workspaceId="w1" accounts={[account]} library={[]} editing={editing} />);
    expect(page.errors).toEqual([]);
    // The button and the field both show the time in the person's own zone.
    expect(within(page.container).getByRole("button", { name: "Schedule · Sat 9:30 PM" })).toBeTruthy();
    expect(page.container.querySelector<HTMLInputElement>('input[type="datetime-local"]')?.value).toBe("2026-11-14T21:30");
    page.unmount();
  });
});
