import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ComposerAccount, PlatformChoice } from "@/lib/beta/composer-model";

vi.mock("./safe-actions", () => ({ getYouTubePlaylists: vi.fn(async () => ({ ok: true, data: [] })), createYouTubePlaylist: vi.fn() }));

const { YouTubeOptions } = await import("./youtube-options");

const account = { id: "yt1", platform: "youtube", youtubeManage: false } as unknown as ComposerAccount;
function show(choice: PlatformChoice = {}) {
  const onChange = vi.fn();
  render(<YouTubeOptions workspaceId="w1" account={account} choice={choice} caption="Hello" onChange={onChange} />);
  return onChange;
}

describe("YouTube options in the composer", () => {
  it("offers YouTube's own scheduling next to the visibilities, starting a day ahead as private", () => {
    const onChange = show();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["public", "unlisted", "private", "scheduled"]);
    expect(screen.queryByLabelText(/^YouTube makes it public at/)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "scheduled" }));
    const change = onChange.mock.calls[0][0] as PlatformChoice;
    expect(change.privacy).toBe("private");
    expect(Date.parse(change.publishAt!) - Date.now()).toBeGreaterThan(23 * 3600_000);
  });

  it("shows the release time with what it means, and drops it when another visibility is picked", () => {
    const onChange = show({ privacy: "private", publishAt: "2027-01-15T14:00:00.000Z" });
    expect(screen.getByRole("radio", { name: "scheduled" })).toHaveAttribute("aria-checked", "true");
    expect((screen.getByLabelText(/^YouTube makes it public at/) as HTMLInputElement).value).not.toBe("");
    expect(screen.getByText(/add an end screen and cards in YouTube Studio first/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "unlisted" }));
    expect(onChange).toHaveBeenCalledWith({ privacy: "unlisted", publishAt: undefined });
  });

  it("has the two declarations YouTube asks for under More settings", () => {
    const onChange = show();
    fireEvent.click(screen.getByText("More settings"));
    fireEvent.click(screen.getByLabelText("Has realistic altered or AI-made content"));
    fireEvent.click(screen.getByLabelText("Contains a paid promotion"));
    expect(onChange.mock.calls.map(([c]) => c)).toEqual([{ syntheticMedia: true }, { paidPromotion: true }]);
  });
});
