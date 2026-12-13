import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "../actions";

const actions = vi.hoisted(() => ({ updateVideo: vi.fn(), deleteVideo: vi.fn(), listCaptions: vi.fn(), addCaptions: vi.fn(), deleteCaptions: vi.fn(), createPlaylist: vi.fn(), listVideos: vi.fn() }));
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("../actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { VideoEditor } = await import("./video-editor");

const video = (overrides: Partial<Video> = {}): Video => ({
  id: "vid_one1", url: "https://www.youtube.com/watch?v=vid_one1", studio_url: "https://studio.youtube.com/video/vid_one1/edit", title: "Old title", description: "Old words", tags: ["old"], category: "people",
  privacy_status: "public", publish_at: null, made_for_kids: false, published_at: "2026-12-01T10:00:00Z", thumbnail_url: null, duration_seconds: 600, contains_synthetic_media: null, paid_promotion: null,
  embeddable: true, public_stats_viewable: true, license: "youtube", language: "en", audio_language: null, recording_date: null, views: 120, likes: 9, comments: 3, ...overrides,
});
const show = (v: Video = video(), props: Partial<Parameters<typeof VideoEditor>[0]> = {}) =>
  render(<VideoEditor workspaceId="w1" accountId="acct1" videoId="vid_one1" video={v} playlists={[{ id: "PL1", title: "Guides" }]} images={[{ id: "img-1", name: "cover.png" }]} canEdit {...props} />);
const target = { workspaceId: "w1", accountId: "acct1", videoId: "vid_one1" };
const saveButton = () => screen.getByRole("button", { name: "Save on YouTube" }) as HTMLButtonElement;

describe("the video editor", () => {
  beforeEach(() => {
    for (const fn of Object.values(actions)) fn.mockReset();
    router.refresh.mockReset();
    router.push.mockReset();
  });

  it("saves only what was changed", async () => {
    actions.updateVideo.mockImplementation(async (_t, changes) => ({ ok: true, data: { video: video({ title: changes.title, contains_synthetic_media: true }) } }));
    show(video({ contains_synthetic_media: false }));
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "New title" } });
    fireEvent.click(screen.getByLabelText("Has realistic altered or AI-made content"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText("Saved on YouTube.")).toBeTruthy());
    expect(actions.updateVideo).toHaveBeenCalledWith(target, { title: "New title", contains_synthetic_media: true });
  });

  it("sends a thumbnail, a playlist and the settings under More settings", async () => {
    actions.updateVideo.mockResolvedValue({ ok: true, data: { video: video(), thumbnail_changed: true } });
    show();
    fireEvent.change(screen.getByLabelText(/^Thumbnail/), { target: { value: "img-1" } });
    fireEvent.change(screen.getByLabelText("Add to playlist"), { target: { value: "PL1" } });
    fireEvent.change(screen.getByLabelText("License"), { target: { value: "creative_commons" } });
    fireEvent.change(screen.getByLabelText("Language spoken in the video"), { target: { value: "pt-BR" } });
    fireEvent.click(screen.getByLabelText("Other sites may embed it"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(actions.updateVideo).toHaveBeenCalled());
    expect(actions.updateVideo.mock.calls[0][1]).toEqual({ embeddable: false, license: "creative_commons", audio_language: "pt-BR", thumbnail_media_id: "img-1", playlist_id: "PL1" });
    expect(await screen.findByText("The new thumbnail can take a few minutes to show on YouTube.")).toBeTruthy();
  });

  it("offers a release time only for a video that is private, and calls one off when cleared", async () => {
    show();
    expect(screen.queryByLabelText(/Make it public at/)).toBeNull();
    actions.updateVideo.mockResolvedValue({ ok: true, data: { video: video({ privacy_status: "private" }) } });
    const planned = "2027-01-15T14:00:00.000Z";
    const { unmount } = show(video({ privacy_status: "private", publish_at: planned }));
    const field = screen.getByLabelText(/Make it public at/) as HTMLInputElement;
    expect(field.value).not.toBe("");
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Save on YouTube" }).at(-1)!);
    await waitFor(() => expect(actions.updateVideo).toHaveBeenCalledWith(target, { publish_at: null }));
    unmount();
  });

  it("says when timestamps won't make chapters, and refuses a language that isn't a code", () => {
    show();
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "0:30 Intro\n1:30 Setup\n3:00 End" } });
    expect(screen.getByText("These timestamps won't make chapters: the first one has to be 0:00.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Language spoken in the video"), { target: { value: "English" } });
    expect(screen.getByRole("alert").textContent).toBe("Languages are codes like en, es or pt-BR.");
    expect(saveButton().disabled).toBe(true);
  });

  it("asks yes or no for a declaration YouTube doesn't report, and leaves it alone otherwise", async () => {
    actions.updateVideo.mockResolvedValue({ ok: true, data: { video: video() } });
    show(); // contains_synthetic_media and paid_promotion are both unknown (null)
    expect(screen.queryByRole("checkbox", { name: "Has realistic altered or AI-made content" })).toBeNull();
    expect(screen.getAllByText(/YouTube doesn't show apps how this is set now/)).toHaveLength(2);
    fireEvent.change(screen.getByLabelText(/^Contains a paid promotion/), { target: { value: "no" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(actions.updateVideo).toHaveBeenCalledWith(target, { paid_promotion: false }));
  });

  it("adds a translation and removes one, once the video's own language is known", async () => {
    actions.updateVideo.mockImplementation(async (_t, changes) => ({ ok: true, data: { video: video({ translations: changes.translations.es ? { fr: { title: "Titre", description: "" }, es: changes.translations.es } : {} }) } }));
    show(video({ translations: { fr: { title: "Titre", description: "" } } }));
    expect(screen.getByText("Titre")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Translation language"), { target: { value: "es" } });
    fireEvent.change(screen.getByLabelText("Translated title"), { target: { value: "Título" } });
    fireEvent.click(screen.getByRole("button", { name: "Add translation" }));
    await waitFor(() => expect(actions.updateVideo).toHaveBeenCalledWith(target, { translations: { es: { title: "Título", description: "" } } }));
    await waitFor(() => expect(screen.getByText("Título")).toBeTruthy());
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    await waitFor(() => expect(actions.updateVideo).toHaveBeenLastCalledWith(target, { translations: { fr: null } }));
  });

  it("says to set the video's language before translating", () => {
    show(video({ language: null }));
    expect(screen.getByText(/first say which language the title and description are in/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add translation" })).toBeNull();
  });

  it("points to YouTube Studio for what no app can change", () => {
    show();
    expect(screen.getByRole("link", { name: "Open this video in YouTube Studio" })).toHaveAttribute("href", "https://studio.youtube.com/video/vid_one1/edit");
    expect(screen.getByText(/End screens, cards, ad breaks and comment settings/)).toBeTruthy();
  });

  it("deletes only after asking, then goes back to the list", async () => {
    actions.deleteVideo.mockResolvedValue({ ok: true, data: { deleted: true } });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Delete from YouTube" }));
    expect(actions.deleteVideo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/beta/accounts/acct1/videos"));
  });

  it("lets a reviewer look but not change", () => {
    show(video(), { canEdit: false });
    expect(screen.getByLabelText(/^Title/)).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save on YouTube" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete from YouTube" })).toBeNull();
  });

  describe("subtitles", () => {
    it("are read only when asked for, then a file can be added and a track deleted", async () => {
      actions.listCaptions.mockResolvedValue({ ok: true, data: { captions: [{ id: "CAP1", language: "en", name: "", kind: "standard", draft: false, updated_at: null }, { id: "CAP2", language: "en", name: "", kind: "asr", draft: false, updated_at: null }] } });
      actions.addCaptions.mockResolvedValue({ ok: true, data: { caption: { id: "CAP3", language: "es", name: "", kind: "standard", draft: false, updated_at: null } } });
      actions.deleteCaptions.mockResolvedValue({ ok: true, data: { deleted: true } });
      show();
      expect(actions.listCaptions).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Show this video's subtitles" }));
      await waitFor(() => expect(screen.getByText("en · made automatically by YouTube")).toBeTruthy());
      // YouTube's automatic track can't be deleted here: only the channel's own has the button.
      expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(1);

      fireEvent.change(screen.getByLabelText("Subtitle language"), { target: { value: "es" } });
      // jsdom's File has no text(); browsers do.
      const file = Object.assign(new File(["x"], "es.srt", { type: "application/x-subrip" }), { text: async () => "1\n00:00:01,000 --> 00:00:04,000\nHola.\n" });
      fireEvent.change(screen.getByLabelText("Subtitle file (.srt or .vtt)"), { target: { files: [file] } });
      fireEvent.click(screen.getByRole("button", { name: "Add subtitles" }));
      await waitFor(() => expect(actions.addCaptions).toHaveBeenCalledWith(target, "es", "", "1\n00:00:01,000 --> 00:00:04,000\nHola.\n"));
      await waitFor(() => expect(screen.getByText("es")).toBeTruthy());

      fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]);
      await waitFor(() => expect(actions.deleteCaptions).toHaveBeenCalledWith(target, "CAP1"));
    });
  });
});
