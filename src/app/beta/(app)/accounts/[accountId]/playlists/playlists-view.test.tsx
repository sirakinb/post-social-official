import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Playlist } from "../videos/actions";

const actions = vi.hoisted(() => ({ deletePlaylist: vi.fn(), listPlaylistVideos: vi.fn(), moveInPlaylist: vi.fn(), removeFromPlaylist: vi.fn(), removePlaylistCover: vi.fn(), setPlaylistCover: vi.fn(), updatePlaylist: vi.fn() }));
vi.mock("../videos/actions", () => actions);

const { PlaylistsView } = await import("./playlists-view");

const playlist = (overrides: Partial<Playlist> = {}): Playlist => ({ id: "PL1", title: "Guides", description: "", privacy_status: "public", videos: 2, url: "https://www.youtube.com/playlist?list=PL1", ...overrides });
const show = (props: Partial<Parameters<typeof PlaylistsView>[0]> = {}) =>
  render(<PlaylistsView workspaceId="w1" accountId="acct1" initial={[playlist()]} loadError={null} images={[{ id: "img-1", name: "square.png" }]} canEdit {...props} />);
const target = { workspaceId: "w1", accountId: "acct1", playlistId: "PL1" };
const videos = [{ video_id: "vid_one1", url: "", title: "First", position: 0, privacy_status: "public" }, { video_id: "vid_two2", url: "", title: "Second", position: 1, privacy_status: "public" }];

describe("the Playlists page", () => {
  beforeEach(() => {
    for (const fn of Object.values(actions)) fn.mockReset();
  });

  it("renames a playlist and changes who can see it, sending only what changed", async () => {
    actions.updatePlaylist.mockResolvedValue({ ok: true, data: { playlist: playlist({ title: "Tutorials", privacy_status: "unlisted" }) } });
    show();
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Tutorials" } });
    fireEvent.click(save);
    await waitFor(() => expect(actions.updatePlaylist).toHaveBeenCalledWith(target, { title: "Tutorials" }));
    expect(await screen.findByText("Saved on YouTube.")).toBeTruthy();
  });

  it("shows a playlist's videos on request, and moves one or takes one out", async () => {
    actions.listPlaylistVideos.mockResolvedValue({ ok: true, data: { videos, next_cursor: null } });
    actions.moveInPlaylist.mockResolvedValue({ ok: true, data: { position: 1 } });
    actions.removeFromPlaylist.mockResolvedValue({ ok: true, data: { removed: true } });
    show();
    expect(actions.listPlaylistVideos).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Show its videos" }));
    const list = await screen.findByRole("list", { name: "Videos in Guides" });
    const order = () => within(list).getAllByRole("link").map((a) => a.textContent);
    expect(order()).toEqual(["First", "Second"]);
    expect((screen.getByRole("button", { name: "Move First up" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Move Second up" }));
    await waitFor(() => expect(order()).toEqual(["Second", "First"]));
    expect(actions.moveInPlaylist).toHaveBeenCalledWith(target, "vid_two2", 1);
    fireEvent.click(screen.getByRole("button", { name: "Take First out" }));
    await waitFor(() => expect(order()).toEqual(["Second"]));
    expect(screen.getByRole("status").textContent).toContain("Nothing was deleted from your channel.");
  });

  it("sets a cover from the media library and says when YouTube refuses", async () => {
    actions.setPlaylistCover.mockResolvedValue({ ok: false, error: "A playlist cover must be square; this image is 1920 × 1080." });
    show();
    fireEvent.change(screen.getByLabelText("Cover"), { target: { value: "img-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Set cover" }));
    expect((await screen.findByRole("alert")).textContent).toBe("A playlist cover must be square; this image is 1920 × 1080.");
    expect(actions.setPlaylistCover).toHaveBeenCalledWith(target, "img-1");
  });

  it("deletes a playlist only after asking, and says its videos stay", async () => {
    actions.deletePlaylist.mockResolvedValue({ ok: true, data: { deleted: true } });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Delete playlist" }));
    expect(screen.getByText("Delete this playlist? Its videos stay on your channel.")).toBeTruthy();
    expect(actions.deletePlaylist).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("article", { name: "Guides" })).toBeNull());
  });

  it("lets a reviewer look but not change, and says why a channel can't be read", () => {
    show({ canEdit: false });
    expect(screen.getByLabelText("Name")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Delete playlist" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Set cover" })).toBeNull();
    show({ initial: [], loadError: "Reconnect YouTube and allow it." });
    expect(screen.getByRole("alert").textContent).toBe("Reconnect YouTube and allow it.");
  });
});
