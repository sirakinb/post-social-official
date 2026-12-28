"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { answered, STALE_TYPED } from "@/lib/beta/answered";
import { YouTubePlaylistSelect, type PlaylistOption } from "@/components/beta/youtube-playlist-select";
import { fromLocalField, toLocalField } from "@/lib/beta/datetime-field";
import { useInBrowser } from "@/lib/beta/in-browser";
import { cn } from "@/lib/utils";
import { YOUTUBE_CATEGORIES, YOUTUBE_LANGUAGE, chapterProblem } from "../../../../../../../../backend/lib/publishing/validate";
import { addCaptions, createPlaylist, deleteCaptions, deleteVideo, listCaptions, updateVideo, type Caption, type Video, type VideoChanges } from "../actions";
import { length, visibility } from "../videos-view";

export type ThumbnailChoice = { id: string; name: string };

const field = "h-9 w-full rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px] text-ps-text";
const label = "flex flex-col gap-1.5";
const caption = "text-xs text-ps-muted";
const button = "h-9 rounded-lg border border-ps-line-strong px-3.5 text-[13px] hover:border-ps-fg/30 disabled:opacity-60";
const splitTags = (text: string) => [...new Set(text.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean))];
const same = (a: string[], b: string[]) => a.length === b.length && a.every((t, i) => t === b[i]);

type Form = {
  title: string; description: string; tags: string; category: string; privacy: string; release: string; kids: boolean; synthetic: boolean; paid: boolean; embeddable: boolean; stats: boolean;
  // For a declaration YouTube doesn't report back: "" leaves it as it is.
  syntheticSet: "" | "yes" | "no"; paidSet: "" | "yes" | "no";
  license: string; language: string; audioLanguage: string; recorded: string; thumbnail: string; playlist: string;
};
const formOf = (v: Video): Form => ({
  title: v.title, description: v.description, tags: v.tags.join(", "), category: v.category ?? "people", privacy: v.privacy_status ?? "public", release: toLocalField(v.publish_at), kids: v.made_for_kids,
  // YouTube doesn't always say these two; unsaid counts as no. Embedding and stats are on unless turned off.
  synthetic: v.contains_synthetic_media === true, paid: v.paid_promotion === true, embeddable: v.embeddable !== false, stats: v.public_stats_viewable !== false,
  syntheticSet: "", paidSet: "",
  license: v.license ?? "youtube", language: v.language ?? "", audioLanguage: v.audio_language ?? "", recorded: v.recording_date ?? "", thumbnail: "", playlist: "",
});

// Only what the person changed, so nothing else on the video is touched.
export function changesOf(form: Form, v: Video): VideoChanges {
  const was = formOf(v);
  const tags = splitTags(form.tags);
  return {
    ...(form.title.trim() !== v.title ? { title: form.title.trim() } : {}),
    ...(form.description.trim() !== v.description.trim() ? { description: form.description } : {}),
    ...(!same(tags, v.tags) ? { tags } : {}),
    ...(form.category !== was.category ? { category: form.category } : {}),
    ...(form.privacy !== was.privacy ? { privacy_status: form.privacy } : {}),
    // A release time only goes with a private video; emptied, a planned release is called off.
    ...(form.privacy === "private" && form.release !== was.release ? { publish_at: form.release ? fromLocalField(form.release) : null } : {}),
    ...(form.kids !== was.kids ? { made_for_kids: form.kids } : {}),
    // YouTube reports these two only sometimes. Known: the box is the setting. Unknown: sent
    // only when the person says yes or no.
    ...(v.contains_synthetic_media === null ? (form.syntheticSet ? { contains_synthetic_media: form.syntheticSet === "yes" } : {}) : form.synthetic !== was.synthetic ? { contains_synthetic_media: form.synthetic } : {}),
    ...(v.paid_promotion === null ? (form.paidSet ? { paid_promotion: form.paidSet === "yes" } : {}) : form.paid !== was.paid ? { paid_promotion: form.paid } : {}),
    ...(form.embeddable !== was.embeddable ? { embeddable: form.embeddable } : {}),
    ...(form.stats !== was.stats ? { public_stats_viewable: form.stats } : {}),
    ...(form.license !== was.license ? { license: form.license } : {}),
    ...(form.language.trim() && form.language.trim() !== was.language ? { language: form.language.trim() } : {}),
    ...(form.audioLanguage.trim() && form.audioLanguage.trim() !== was.audioLanguage ? { audio_language: form.audioLanguage.trim() } : {}),
    ...(form.recorded && form.recorded !== was.recorded ? { recording_date: form.recorded } : {}),
    ...(form.thumbnail ? { thumbnail_media_id: form.thumbnail } : {}),
    ...(form.playlist ? { playlist_id: form.playlist } : {}),
  };
}

export function VideoEditor(props: { workspaceId: string; accountId: string; videoId: string; video: Video; playlists: PlaylistOption[] | null; images: ThumbnailChoice[]; canEdit: boolean }) {
  const { workspaceId, accountId, videoId, canEdit } = props;
  const target = { workspaceId, accountId, videoId };
  const router = useRouter();
  const [video, setVideo] = useState(props.video);
  const inBrowser = useInBrowser();
  const [form, setForm] = useState(() => formOf(props.video));
  const [playlists, setPlaylists] = useState(props.playlists);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  const set = (change: Partial<Form>) => (setForm((f) => ({ ...f, ...change })), setSaved(false));
  const pending = changesOf(form, video);
  const changed = Object.keys(pending).length > 0;
  const chapters = chapterProblem(form.description);
  const badLanguage = [form.language, form.audioLanguage].some((code) => code.trim() && !YOUTUBE_LANGUAGE.test(code.trim()));
  // YouTube only plans a release for a video that is private now.
  const canPlan = video.privacy_status === "private" && form.privacy === "private";

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!changed || badLanguage) return;
    setBusy("save");
    setError(null);
    setNotes([]);
    const result = await answered(() => updateVideo(target, pending), { stale: STALE_TYPED });
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setVideo(result.data.video);
    setForm(formOf(result.data.video));
    setSaved(true);
    // Saved, but one piece didn't take: say which, next to "Saved".
    setNotes([result.data.thumbnail_error, result.data.playlist_error, result.data.thumbnail_changed ? "The new thumbnail can take a few minutes to show on YouTube." : null].filter((n): n is string => Boolean(n)));
    router.refresh();
  }

  async function remove() {
    setBusy("delete");
    setError(null);
    const result = await answered(() => deleteVideo(target));
    setBusy(null);
    if (!result.ok) return setError(result.error);
    router.push(`/beta/accounts/${accountId}/videos`);
    router.refresh();
  }

  return (
    <div className="flex min-h-screen flex-wrap">
      <form onSubmit={save} className="flex min-w-0 flex-[1_1_560px] flex-col gap-4 px-4 pb-12 pt-5 sm:px-8">
        <div className="flex flex-col">
          <Link href={`/beta/accounts/${accountId}/videos`} className="text-xs text-ps-muted hover:text-ps-text">← Videos</Link>
          <h1 className="m-0 truncate text-lg font-medium">{video.title || "Untitled"}</h1>
        </div>

        <fieldset disabled={!canEdit || busy !== null} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          <label className={label}>
            <span className={cn(caption, "flex justify-between")}>Title <span className="font-mono">{form.title.length} / 100</span></span>
            <input value={form.title} maxLength={100} required onChange={(e) => set({ title: e.target.value })} className={field} />
          </label>
          <label className={label}>
            <span className={cn(caption, "flex justify-between")}>Description <span className={cn("font-mono", form.description.length > 5000 && "text-ps-failed-text")}>{form.description.length.toLocaleString("en-US")} / 5,000</span></span>
            <textarea value={form.description} rows={16} onChange={(e) => set({ description: e.target.value })} className={cn(field, "h-auto min-h-[320px] resize-y py-2 font-[inherit] leading-relaxed")} />
            <span className="text-xs text-ps-subtle">
              {chapters ?? "For chapters, put timestamps on their own lines: at least three, starting at 0:00, each chapter 10 seconds or longer."}
            </span>
          </label>
          <label className={label}>
            <span className={caption}>Tags</span>
            <input value={form.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="how to, social media" className={field} />
            <span className="text-xs text-ps-subtle">Separate with commas.</span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>
              <span className={caption}>Who can see it</span>
              <select value={form.privacy} onChange={(e) => set({ privacy: e.target.value })} className={field}>
                <option value="public">Public</option>
                <option value="unlisted">Unlisted</option>
                <option value="private">Private</option>
              </select>
            </label>
            <label className={label}>
              <span className={caption}>Category</span>
              <select value={form.category} onChange={(e) => set({ category: e.target.value })} className={field}>
                {Object.entries(YOUTUBE_CATEGORIES).map(([id, category]) => <option key={id} value={id}>{category.label}</option>)}
              </select>
            </label>
          </div>
          {canPlan && (
            <label className={label}>
              <span className={caption}>Make it public at</span>
              <input type="datetime-local" value={form.release} onChange={(e) => set({ release: e.target.value })} className={cn(field, "sm:w-[260px]")} />
              <span className="text-xs text-ps-subtle">YouTube makes the video public at this time, in your time zone. It works for a video that has never been public. Clear it to keep the video private.</span>
            </label>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>
              <span className={caption}>Thumbnail</span>
              <select value={form.thumbnail} onChange={(e) => set({ thumbnail: e.target.value })} className={field}>
                <option value="">Keep the current one</option>
                {props.images.map((image) => <option key={image.id} value={image.id}>{image.name}</option>)}
              </select>
              <span className="text-xs text-ps-subtle">A JPEG or PNG from <Link href="/beta/media" className="text-ps-plum-soft hover:underline">Media</Link>, up to 10 MB.</span>
            </label>
            <YouTubePlaylistSelect
              playlists={playlists}
              value={form.playlist}
              none={playlists ? "Don't add" : "Playlists couldn't be read"}
              fieldClass={field}
              onChange={(id) => set({ playlist: id })}
              create={async (title, privacy) => {
                const made = await answered(() => createPlaylist(target, title, privacy));
                return made.ok ? { ok: true, data: made.data.playlist } : { ok: false, error: made.error };
              }}
              onCreated={(playlist) => setPlaylists((list) => [...(list ?? []), playlist])}
            />
          </div>

          <details className="group rounded-xl border border-ps-line bg-ps-surface px-3.5 py-3">
            <summary className="cursor-pointer list-none text-[13px] text-ps-text">More settings</summary>
            <div className="mt-3 flex flex-col gap-3">
              {(
                [
                  ["kids", "Made for kids", true],
                  ["synthetic", "Has realistic altered or AI-made content", video.contains_synthetic_media !== null],
                  ["paid", "Contains a paid promotion", video.paid_promotion !== null],
                  ["embeddable", "Other sites may embed it", true],
                  ["stats", "Show the extended stats publicly", true],
                ] as const
              ).map(([key, text, known]) =>
                known ? (
                  <label key={key} className="flex items-center gap-2 text-[13px]">
                    <input type="checkbox" className="h-4 w-4 accent-[#9B6CFF]" checked={form[key]} onChange={(e) => set({ [key]: e.target.checked })} />
                    {text}
                  </label>
                ) : (
                  // YouTube doesn't tell apps how this one is set, so there is nothing to tick or untick.
                  <label key={key} className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span>{text}</span>
                    <select value={form[`${key}Set` as "syntheticSet" | "paidSet"]} onChange={(e) => set({ [`${key}Set`]: e.target.value })} className={cn(field, "w-auto")}>
                      <option value="">Leave as it is</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </select>
                    <span className="w-full text-xs text-ps-subtle">YouTube doesn&apos;t show apps how this is set now. See it in YouTube Studio.</span>
                  </label>
                ),
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={label}>
                  <span className={caption}>License</span>
                  <select value={form.license} onChange={(e) => set({ license: e.target.value })} className={field}>
                    <option value="youtube">Standard YouTube license</option>
                    <option value="creative_commons">Creative Commons (attribution)</option>
                  </select>
                </label>
                <label className={label}>
                  <span className={caption}>Recorded on</span>
                  <input type="date" value={form.recorded} onChange={(e) => set({ recorded: e.target.value })} className={field} />
                </label>
                <label className={label}>
                  <span className={caption}>Language of the title and description</span>
                  <input value={form.language} onChange={(e) => set({ language: e.target.value })} placeholder="en" maxLength={20} className={field} />
                </label>
                <label className={label}>
                  <span className={caption}>Language spoken in the video</span>
                  <input value={form.audioLanguage} onChange={(e) => set({ audioLanguage: e.target.value })} placeholder="en" maxLength={20} className={field} />
                </label>
              </div>
              {badLanguage && <span role="alert" className="text-xs text-ps-failed-text">Languages are codes like en, es or pt-BR.</span>}
            </div>
          </details>
        </fieldset>

        {error && <p role="alert" className="m-0 rounded-lg border border-ps-failed/30 bg-ps-failed/[0.08] px-3 py-2 text-ps-failed-text">{error}</p>}
        {notes.map((note) => <p key={note} role="status" className="m-0 rounded-lg border border-ps-line bg-ps-surface px-3 py-2 text-ps-muted">{note}</p>)}

        {canEdit && (
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={!changed || badLanguage || busy !== null || form.description.length > 5000} className="h-9 rounded-lg bg-ps-plum px-4 font-medium text-ps-ground hover:bg-ps-plum-hover disabled:opacity-60">{busy === "save" ? "Saving…" : "Save on YouTube"}</button>
            {saved && !changed && <span role="status" className="text-xs text-ps-muted">Saved on YouTube.</span>}
            <span className="flex-1" />
            {confirming ? (
              <span className="flex items-center gap-2 text-xs">
                <span className="text-ps-failed-text">Delete it from YouTube for good, with its views and comments?</span>
                <button type="button" onClick={remove} disabled={busy !== null} className={cn(button, "border-ps-failed/40 text-ps-failed-text")}>{busy === "delete" ? "Deleting…" : "Delete for good"}</button>
                <button type="button" onClick={() => setConfirming(false)} className={button}>Keep</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className="text-xs text-ps-subtle hover:text-ps-failed-text">Delete from YouTube</button>
            )}
          </div>
        )}

        <Translations target={target} video={video} canEdit={canEdit} onSaved={(next) => (setVideo(next), setForm((f) => ({ ...f, language: next.language ?? f.language })))} />
        <Subtitles workspaceId={workspaceId} accountId={accountId} videoId={videoId} canEdit={canEdit} />
      </form>

      <aside aria-label="About this video" className="flex w-full flex-col gap-3 border-ps-line px-4 pb-12 pt-5 text-[13px] sm:w-[340px] sm:border-l sm:px-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail */}
        {video.thumbnail_url && <img src={video.thumbnail_url} alt="" className="w-full rounded-lg" />}
        <dl className="m-0 grid grid-cols-[96px_1fr] gap-y-2 text-xs">
          <dt className="text-ps-subtle">Status</dt><dd className="m-0">{visibility(video, inBrowser)}</dd>
          {video.duration_seconds !== null && <><dt className="text-ps-subtle">Length</dt><dd className="m-0">{length(video.duration_seconds)}</dd></>}
          <dt className="text-ps-subtle">Views</dt><dd className="m-0">{video.views?.toLocaleString("en-US") ?? "–"}</dd>
          <dt className="text-ps-subtle">Likes</dt><dd className="m-0">{video.likes?.toLocaleString("en-US") ?? "–"}</dd>
          <dt className="text-ps-subtle">Comments</dt><dd className="m-0">{video.comments?.toLocaleString("en-US") ?? "–"}</dd>
        </dl>
        <a href={video.url} target="_blank" rel="noreferrer" className="text-ps-plum-soft hover:underline">Watch on YouTube</a>
        <div className="rounded-xl border border-ps-line bg-ps-surface px-3.5 py-3">
          <h2 className="m-0 text-[13px] font-medium text-ps-text">Finish in YouTube Studio</h2>
          <p className="m-0 mt-1 text-xs text-ps-muted">End screens, cards, ad breaks and comment settings can only be set in YouTube itself.</p>
          <a href={video.studio_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-ps-plum-soft hover:underline">Open this video in YouTube Studio</a>
        </div>
      </aside>
    </div>
  );
}

// A video's subtitle tracks. Reading them costs YouTube far more than other reads, so they
// are only read when asked for.
function Subtitles(props: { workspaceId: string; accountId: string; videoId: string; canEdit: boolean }) {
  const { canEdit, ...target } = props;
  const [tracks, setTracks] = useState<Caption[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [language, setLanguage] = useState("en");
  const [file, setFile] = useState<File | null>(null);

  async function run(work: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    const problem = await work();
    setBusy(false);
    if (problem) setError(problem);
  }
  const load = () =>
    run(async () => {
      const result = await answered(() => listCaptions(target));
      if (!result.ok) return result.error;
      setTracks(result.data.captions);
      return null;
    });
  const add = () =>
    run(async () => {
      if (!file) return "Choose a subtitle file (.srt or .vtt).";
      if (!YOUTUBE_LANGUAGE.test(language.trim())) return "The language is a code like en, es or pt-BR.";
      const text = await file.text();
      const result = await answered(() => addCaptions(target, language.trim(), "", text));
      if (!result.ok) return result.error;
      setTracks((all) => [...(all ?? []), result.data.caption]);
      setFile(null);
      return null;
    });
  const remove = (id: string) =>
    run(async () => {
      const result = await answered(() => deleteCaptions(target, id));
      if (!result.ok) return result.error;
      setTracks((all) => (all ?? []).filter((t) => t.id !== id));
      return null;
    });

  return (
    <section aria-labelledby="subtitles-title" className="rounded-xl border border-ps-line bg-ps-surface px-3.5 py-3">
      <h2 id="subtitles-title" className="m-0 text-[13px] font-medium text-ps-text">Subtitles</h2>
      {tracks === null ? (
        <button type="button" onClick={load} disabled={busy} className={cn(button, "mt-2")}>{busy ? "Reading…" : "Show this video's subtitles"}</button>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          {tracks.length === 0 && <p className="m-0 text-xs text-ps-muted">No subtitle tracks yet.</p>}
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {tracks.map((track) => (
              <li key={track.id} className="flex items-center justify-between gap-3 text-[13px]">
                <span>{track.language}{track.name ? ` · ${track.name}` : ""}{track.kind === "asr" ? " · made automatically by YouTube" : ""}</span>
                {canEdit && track.kind !== "asr" && <button type="button" onClick={() => remove(track.id)} disabled={busy} className="text-xs text-ps-subtle hover:text-ps-failed-text">Delete</button>}
              </li>
            ))}
          </ul>
          {canEdit && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1">
                <span className={caption}>Subtitle language</span>
                <input value={language} onChange={(e) => setLanguage(e.target.value)} maxLength={20} className={cn(field, "w-[120px]")} />
              </label>
              <label className="flex min-w-0 flex-col gap-1">
                <span className={caption}>Subtitle file (.srt or .vtt)</span>
                <input type="file" accept=".srt,.vtt,text/vtt,application/x-subrip" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-xs" />
              </label>
              <button type="button" onClick={add} disabled={busy || !file} className={button}>{busy ? "Adding…" : "Add subtitles"}</button>
            </div>
          )}
        </div>
      )}
      {error && <p role="alert" className="m-0 mt-2 text-xs text-ps-failed-text">{error}</p>}
    </section>
  );
}

// The title and description in other languages. YouTube shows a viewer the one that
// matches their language.
function Translations(props: { target: { workspaceId: string; accountId: string; videoId: string }; video: Video; canEdit: boolean; onSaved: (video: Video) => void }) {
  const { target, video, canEdit, onSaved } = props;
  const [language, setLanguage] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const existing = Object.entries(video.translations ?? {});

  async function send(translations: NonNullable<VideoChanges["translations"]>) {
    setBusy(true);
    setError(null);
    const result = await answered(() => updateVideo(target, { translations }), { stale: STALE_TYPED });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    onSaved(result.data.video);
    setLanguage("");
    setTitle("");
    setDescription("");
  }
  const code = language.trim();

  return (
    <section aria-labelledby="translations-title" className="rounded-xl border border-ps-line bg-ps-surface px-3.5 py-3">
      <h2 id="translations-title" className="m-0 text-[13px] font-medium text-ps-text">Other languages</h2>
      {!video.language ? (
        <p className="m-0 mt-1 text-xs text-ps-muted">To add a translation, first say which language the title and description are in: set it under More settings and save.</p>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          {existing.length === 0 && <p className="m-0 text-xs text-ps-muted">No translations yet. The title and description are in {video.language}.</p>}
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {existing.map(([lang, entry]) => (
              <li key={lang} className="flex items-center justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate"><span className="font-mono text-xs text-ps-subtle">{lang}</span> {entry.title}</span>
                {canEdit && <button type="button" onClick={() => send({ [lang]: null })} disabled={busy} className="text-xs text-ps-subtle hover:text-ps-failed-text">Remove</button>}
              </li>
            ))}
          </ul>
          {canEdit && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-2">
                <label className="flex flex-col gap-1">
                  <span className={caption}>Translation language</span>
                  <input value={language} onChange={(e) => setLanguage(e.target.value)} placeholder="es" maxLength={20} className={cn(field, "w-[140px]")} />
                </label>
                <label className="flex min-w-[220px] flex-1 flex-col gap-1">
                  <span className={caption}>Translated title</span>
                  <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} className={field} />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className={caption}>Translated description</span>
                <textarea value={description} rows={4} maxLength={5000} onChange={(e) => setDescription(e.target.value)} className={cn(field, "h-auto resize-y py-2 font-[inherit]")} />
              </label>
              <div>
                <button type="button" onClick={() => send({ [code]: { title: title.trim(), description } })} disabled={busy || !title.trim() || !YOUTUBE_LANGUAGE.test(code) || code === video.language} className={button}>{busy ? "Saving…" : "Add translation"}</button>
              </div>
            </div>
          )}
        </div>
      )}
      {error && <p role="alert" className="m-0 mt-2 text-xs text-ps-failed-text">{error}</p>}
    </section>
  );
}
