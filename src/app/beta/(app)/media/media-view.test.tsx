import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({ upload: vi.fn(), refresh: vi.fn(), onReady: null as null | ((media: { name: string }) => void) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: spies.refresh }) }));
vi.mock("@/components/beta/use-upload", () => ({
  useUpload: (_workspace: string, onReady: (media: { name: string }) => void) => {
    spies.onReady = onReady;
    return { uploads: [], upload: spies.upload, dismiss: vi.fn(), resume: vi.fn(), keepOpen: false };
  },
}));
vi.mock("./actions", () => ({ callMedia: vi.fn() }));

const { MediaView } = await import("./media-view");

const show = (props: Partial<Parameters<typeof MediaView>[0]> = {}) => render(<MediaView workspaceId="w1" items={[]} showHidden={false} loadError={false} canEdit {...props} />);
const video = new File(["v"], "episode.mp4", { type: "video/mp4" });
const drop = (files: File[]) => fireEvent.drop(screen.getByRole("region", { name: "Library" }), { dataTransfer: { files, types: ["Files"] } });

describe("the Media page", () => {
  beforeEach(() => {
    spies.upload.mockReset();
    spies.refresh.mockReset();
  });

  it("takes files dropped anywhere on the library", () => {
    show();
    drop([video, new File(["p"], "cover.png", { type: "image/png" })]);
    expect(spies.upload.mock.calls.map(([f]) => (f as File).name)).toEqual(["episode.mp4", "cover.png"]);
    expect(screen.queryByText("Drop your file here")).toBeNull();
  });

  it("names a dropped file it can't use instead of ignoring it", () => {
    show();
    drop([new File(["d"], "notes.pdf", { type: "application/pdf" }), video]);
    expect(screen.getByRole("alert").textContent).toBe("notes.pdf can't be used. Use MP4, MOV or WebM video, or JPEG, PNG or WebP images.");
    expect(spies.upload).toHaveBeenCalledTimes(1);
  });

  it("ignores text or links dragged over it, and drops from people who can't add media", () => {
    show();
    fireEvent.drop(screen.getByRole("region", { name: "Library" }), { dataTransfer: { files: [], types: ["text/plain"] } });
    expect(screen.queryByRole("alert")).toBeNull();
    show({ canEdit: false });
    fireEvent.drop(screen.getAllByRole("region", { name: "Library" })[1], { dataTransfer: { files: [video], types: ["Files"] } });
    expect(spies.upload).not.toHaveBeenCalled();
  });

  describe("opened from an AI agent's upload link", () => {
    it("asks for the file and says what to do afterwards", () => {
      show({ forAgent: true });
      expect(screen.getByRole("heading", { name: "Drop your file here" })).toBeTruthy();
      expect(screen.getByText(/go back to your agent and say it's uploaded/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Choose a file" })).toBeTruthy();
    });

    it("says when the file is ready, so the person knows to go back", () => {
      show({ forAgent: true });
      act(() => spies.onReady!({ name: "episode.mp4" }));
      expect(screen.getByRole("status").textContent).toBe("episode.mp4 is ready. Go back to your AI agent and say it's uploaded.");
      expect(spies.refresh).toHaveBeenCalled();
    });

    it("tells a reviewer they can't add the file", () => {
      show({ forAgent: true, canEdit: false });
      expect(screen.queryByText("Drop your file here")).toBeNull();
      expect(screen.getByRole("alert").textContent).toContain("Reviewers can view media but not add it.");
    });
  });
});
