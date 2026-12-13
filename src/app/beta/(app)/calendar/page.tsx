import { callServer, loadViewer } from "@/lib/beta/workspace";
import { pageReadsViaApi } from "@/lib/sign-in/rules";
import { getMediaLinks } from "../create/actions";
import { CalendarView, type CalendarMode, type CalendarPost } from "./calendar-view";

export const metadata = { title: "Calendar · Post Social" };

const DAY = 86_400_000;
const now = () => Date.now();

type Row = {
  id: string;
  status: string;
  caption: string;
  scheduled_at: string | null;
  created_at: string;
  entry_point: string;
  actors: { kind: string; display_name: string } | null;
  destinations: Array<{ platform: string; status: string; live_url: string | null; options: { delivery_mode?: string; title?: string; privacy_status?: string } | null; connected_account_id: string; error_message: string | null; may_be_live: boolean | null; connected_accounts: { display_name: string } | null }>;
  post_media: Array<{ position: number; media_assets: { id: string; media_type: string; status: string } | null }>;
};

const SELECT = "id, status, caption, scheduled_at, created_at, entry_point, actors(kind, display_name), destinations(platform, status, live_url, options, connected_account_id, error_message, may_be_live, connected_accounts(display_name)), post_media(position, media_assets(id, media_type, status))";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ from?: string; view?: string }> }) {
  const params = await searchParams;
  const { workspace, client } = await loadViewer("/beta/calendar");
  if (!workspace) return <p className="p-8 text-ps-muted">You are not a member of any workspace yet.</p>;

  // A generous window around the dates shown; the view itself is drawn in the viewer's
  // time zone in the browser.
  const anchor = params.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from) ? Date.parse(`${params.from}T12:00:00Z`) : now();
  // Matches LOADED_BEFORE / LOADED_AFTER in the view, with a day of slack for time zones.
  const from = new Date(anchor - 41 * DAY).toISOString();
  const to = new Date(anchor + 71 * DAY).toISOString();
  const view: CalendarMode = params.view === "week" || params.view === "list" ? params.view : "month";

  // From our API in one read, or (until every environment has moved) straight from the
  // database with the person's InsForge session.
  const fromDatabase = async () => {
    const [scheduled, immediate] = await Promise.all([
      client.database.from("posts").select(SELECT).eq("workspace_id", workspace.id).gte("scheduled_at", from).lt("scheduled_at", to).neq("status", "draft").limit(800),
      client.database.from("posts").select(SELECT).eq("workspace_id", workspace.id).is("scheduled_at", null).gte("created_at", from).lt("created_at", to).neq("status", "draft").limit(800),
    ]);
    const waiting = await client.database.from("posts").select(SELECT).eq("workspace_id", workspace.id).eq("status", "awaiting_approval").order("created_at").limit(50);
    return { posts: [...((scheduled.data ?? []) as unknown as Row[]), ...((immediate.data ?? []) as unknown as Row[])], waiting: (waiting.data ?? []) as unknown as Row[] };
  };
  const read = pageReadsViaApi() ? await callServer<{ posts: Row[]; waiting?: Row[] }>("calendar_page", { workspace_id: workspace.id, from, to }) : await fromDatabase();
  // Posts that need the person's approval sit above the calendar, whatever their date. One
  // inside the dates shown is in both lists; it is read once.
  const waitingRows = read?.waiting ?? [];
  const inWindow = new Set((read?.posts ?? []).map((r) => r.id));
  const rows = [...(read?.posts ?? []), ...waitingRows.filter((r) => !inWindow.has(r.id))];

  const firstMedia = rows.map((r) => [...r.post_media].sort((a, b) => a.position - b.position)[0]?.media_assets ?? null);
  const readyIds = firstMedia.filter((m) => m && m.status === "ready").map((m) => m!.id);
  const { links, posters } = await getMediaLinks(workspace.id, readyIds);

  const all: CalendarPost[] = rows.map((r, i) => ({
    id: r.id,
    status: r.status,
    caption: r.caption,
    at: r.scheduled_at ?? r.created_at,
    scheduled: Boolean(r.scheduled_at),
    by: r.actors ? { kind: r.actors.kind, name: r.actors.display_name } : null,
    via: r.entry_point,
    thumb: firstMedia[i] ? { url: (firstMedia[i]!.media_type === "video" ? posters : links)[firstMedia[i]!.id] ?? null, isVideo: firstMedia[i]!.media_type === "video" } : null,
    destinations: r.destinations.map((d) => ({
      platform: d.platform,
      status: d.status,
      accountId: d.connected_account_id,
      error: d.status === "failed" ? d.error_message : null,
      mayBeLive: Boolean(d.may_be_live),
      account: d.connected_accounts?.display_name ?? "",
      liveUrl: d.live_url,
      // TikTok inbox posts wait in the person's TikTok drafts; they aren't live yet.
      drafted: d.status === "published" && d.options?.delivery_mode === "inbox",
      // What a YouTube video will be called and who will see it, for the approval card.
      title: d.platform === "youtube" && typeof d.options?.title === "string" ? d.options.title : null,
      privacy: d.platform === "youtube" && typeof d.options?.privacy_status === "string" ? d.options.privacy_status : null,
    })),
  }));
  const posts = all.filter((p) => inWindow.has(p.id));
  const waiting = waitingRows.map((r) => all.find((p) => p.id === r.id)!);

  // Keyed by the anchor so moving to new dates starts the view fresh.
  return <CalendarView key={`${anchor}-${view}`} posts={posts} waiting={waiting} anchor={new Date(anchor).toISOString()} initialView={params.view ? view : undefined} canEdit={workspace.role !== "reviewer"} />;
}
