import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { YouTubePlaylistSelect, type PlaylistOption } from "./youtube-playlist-select";

const onChange = vi.fn();
const onCreated = vi.fn();
const create = vi.fn();

function show(playlists: PlaylistOption[] | null, value = "") {
  return render(<YouTubePlaylistSelect playlists={playlists} value={value} none="No playlist" fieldClass="" onChange={onChange} create={create} onCreated={onCreated} />);
}
const list = () => screen.getByLabelText("Add to playlist") as HTMLSelectElement;

describe("YouTubePlaylistSelect", () => {
  beforeEach(() => {
    onChange.mockReset();
    onCreated.mockReset();
    create.mockReset().mockResolvedValue({ ok: true, data: { id: "PLnew", title: "Tutorials", privacy_status: "unlisted" } });
  });

  it("lists the channel's playlists and passes on the one chosen", () => {
    show([{ id: "PL1", title: "Guides", privacy_status: "public" }, { id: "PL2", title: "Drafts", privacy_status: "private" }]);
    expect([...list().options].map((o) => o.textContent)).toEqual(["No playlist", "Guides", "Drafts (private)", "New playlist…"]);
    fireEvent.change(list(), { target: { value: "PL2" } });
    expect(onChange).toHaveBeenCalledWith("PL2");
    expect(screen.queryByLabelText("New playlist's name")).toBeNull();
  });

  it("waits for the list before offering anything, and keeps an earlier choice", () => {
    show(null, "PLold");
    expect(list().disabled).toBe(true);
    expect([...list().options].map((o) => o.textContent)).toEqual(["No playlist", "The playlist chosen earlier"]);
  });

  it("makes a new playlist on a channel that has none, and chooses it", async () => {
    show([]);
    fireEvent.change(list(), { target: { value: "__new" } });
    expect(onChange).not.toHaveBeenCalled();
    const create_ = screen.getByRole("button", { name: "Create" }) as HTMLButtonElement;
    expect(create_.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("New playlist's name"), { target: { value: "  Tutorials " } });
    fireEvent.change(screen.getByLabelText("Who can see the playlist"), { target: { value: "unlisted" } });
    fireEvent.click(create_);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("PLnew"));
    expect(create).toHaveBeenCalledWith("Tutorials", "unlisted");
    expect(onCreated).toHaveBeenCalledWith({ id: "PLnew", title: "Tutorials", privacy_status: "unlisted" });
    expect(screen.queryByLabelText("New playlist's name")).toBeNull();
  });

  it("makes the playlist on Enter without sending the form around it", async () => {
    const submit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    render(
      <form onSubmit={submit}>
        <YouTubePlaylistSelect playlists={[]} value="" none="Don't add" fieldClass="" onChange={onChange} create={create} onCreated={onCreated} />
      </form>,
    );
    fireEvent.change(list(), { target: { value: "__new" } });
    const name = screen.getByLabelText("New playlist's name");
    fireEvent.change(name, { target: { value: "Tutorials" } });
    const notStopped = fireEvent.keyDown(name, { key: "Enter" });
    expect(notStopped).toBe(false);
    await waitFor(() => expect(create).toHaveBeenCalledWith("Tutorials", "public"));
    expect(submit).not.toHaveBeenCalled();
  });

  it("says why when YouTube refuses, and leaves the name to try again", async () => {
    create.mockResolvedValue({ ok: false, error: "Reconnect YouTube on the Accounts page to manage playlists." });
    show([]);
    fireEvent.change(list(), { target: { value: "__new" } });
    fireEvent.change(screen.getByLabelText("New playlist's name"), { target: { value: "Tutorials" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Reconnect YouTube on the Accounts page to manage playlists.");
    expect(onChange).not.toHaveBeenCalled();
    expect((screen.getByLabelText("New playlist's name") as HTMLInputElement).value).toBe("Tutorials");
  });
});
