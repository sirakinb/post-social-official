// YouTube comments in the inbox (YouTube Data API v3, the youtube.force-ssl permission).
// YouTube sends no webhooks for comments, so each channel's newest comment threads are read
// every 15 minutes: one request for published comments and one for those YouTube is holding
// for review, which show as hidden. Both cover every video on the channel, whether or not it
// was posted through Post Social.
//
// What the rules decide:
// - Storage (YouTube API Services Developer Policies, III.E.4): comments are kept for at most
//   30 days, and go at once when the channel is disconnected.
// - Hiding is YouTube's "held for review" (nobody but its writer sees it; it can be shown
//   again). Removing someone's comment is "rejected", which can't be undone. Only a comment's
//   writer may delete it, so the channel's own replies are deleted and other people's rejected.
// - YouTube has no DMs for apps: replies are public. Nothing here answers by itself: YouTube's
//   API policies (III.I.2, III.E.3.d) want the channel's owner to consent to each reply, hide
//   and removal before it happens, so each one is sent by a person from the Inbox. There are
//   no keyword automations on YouTube, and AI agents can read its comments but not act on them
//   (backend/lib/inbox/inbox.ts).
// - Requests: reads cost 1 unit and every reply, hide or removal 50, from the project's 10,000
//   a day. A channel with no comment in a week is read hourly, so quiet channels don't use the
//   units up. When the day's units run out, reading stops until midnight Pacific time. Replies,
//   hides and removals are limited per channel (YOUTUBE_COMMENT_ACTIONS_PER_DAY, 60 unless
//   set), so one channel can't use up everyone's.
import { YOUTUBE_MANAGE_SCOPE } from "../../../backend/lib/connections/youtube-access";
import { inboxSwitch } from "../../../backend/lib/inbox/automations";
import { YOUTUBE_KEEP_DAYS, purgeYouTubeComments } from "../../../backend/lib/youtube/stored";
import { accountToken } from "../credentials";
import type { InboxDeps } from "./runner";

export { YOUTUBE_KEEP_DAYS, purgeYouTubeComments };

const KEEP_MS = YOUTUBE_KEEP_DAYS * 86_400_000;
const API = "https://www.googleapis.com/youtube/v3";
const TEXT_MAX = 10_000;
const COMMENT_ACTIONS_PER_DAY = 60;
// A busy channel can get more than one page (100 threads) of new comments between reads.
const MAX_PAGES = 5;

export class YouTubeInboxError extends Error {
  constructor(message: string, public status?: number, public reason?: string) {
    super(message);
  }
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Channel = { id: string; workspace_id: string; platform: "youtube"; display_name: string; last_connected_at?: string | null };

const tokenOf = (deps: InboxDeps, account: { id: string; display_name: string }) =>
  deps.token ? deps.token(account.id) : accountToken(deps, { id: account.id, platform: "youtube", displayName: account.display_name });

// Midnight Pacific time, when YouTube's daily units reset.
function nextMidnightPacific(now: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const elapsed = ((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000;
  return now + (24 * 3600_000 - elapsed) + 60_000;
}

// Shared by every channel: the units belong to Post Social's Google project.
// replyTotals: each thread's reply count when all its replies were last read, so the full list
// is read again only when someone has replied since.
// readAfter: when a quiet channel is next read (see the header). lastRead: when each channel
// was last read through. Both are lost on a restart, which only means one early read.
const state = {
  pausedUntil: 0,
  channels: new Map<string, string>(),
  replyTotals: new Map<string, number>(),
  readAfter: new Map<string, number>(),
  lastRead: new Map<string, number>(),
};
export function resetYouTubeInbox() {
  state.pausedUntil = 0;
  state.channels.clear();
  state.replyTotals.clear();
  state.readAfter.clear();
  state.lastRead.clear();
}
const HOUR_MS = 3600_000;

async function youtube(deps: InboxDeps, token: string, path: string, init: { method?: string; body?: unknown; now?: () => number } = {}): Promise<Json> {
  const response = await (deps.http ?? fetch)(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, ...(init.body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  const text = await response.text();
  let body: Json = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    // keep empty
  }
  if (!response.ok) {
    const reason = String(body.error?.errors?.[0]?.reason ?? "");
    if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") {
      state.pausedUntil = nextMidnightPacific((init.now ?? Date.now)());
      throw new YouTubeInboxError("YouTube's daily limit for Post Social is used up. Try again after midnight Pacific time.", response.status, reason);
    }
    if (response.status === 401) throw new YouTubeInboxError("YouTube refused the account's access. Reconnect YouTube and try again.", 401, reason);
    if (reason === "insufficientPermissions") throw new YouTubeInboxError("This YouTube connection can't manage comments yet. Reconnect YouTube and allow it.", response.status, reason);
    const message = typeof body.error?.message === "string" ? body.error.message.replace(/<[^>]+>/g, "") : `YouTube answered ${response.status}`;
    throw new YouTubeInboxError(message.slice(0, 300), response.status, reason);
  }
  return body;
}

// The channel this connection manages. The connection itself is saved without it (the upload
// permission can't read the channel), so it is asked once and remembered while the worker
// runs. Reconnecting can sign in a different channel on the same account row, so what is
// remembered is for one sign-in only.
async function channelOf(deps: InboxDeps, account: Channel, token: string, now?: () => number) {
  const key = `${account.id}:${account.last_connected_at ?? ""}`;
  const known = state.channels.get(key);
  if (known) return known;
  const body = await youtube(deps, token, "/channels?part=id&mine=true", { now });
  const id = typeof body.items?.[0]?.id === "string" ? (body.items[0].id as string) : null;
  if (!id) throw new YouTubeInboxError("This Google account has no YouTube channel.");
  if (state.channels.size > 5000) state.channels.clear();
  state.channels.set(key, id);
  return id;
}

// Connected channels in inbox workspaces that granted comment access.
async function channels(deps: InboxDeps): Promise<Channel[]> {
  const on = inboxSwitch((name) => deps.setting(name));
  if (!on.all && !on.workspaces.length) return [];
  return deps.sql<Channel>(
    `SELECT a.id, a.workspace_id, a.platform, a.display_name, a.last_connected_at FROM public.connected_accounts a
     WHERE a.platform = 'youtube' AND a.health <> 'disconnected' AND $3 = ANY(a.scopes) AND ($1 OR a.workspace_id::text = ANY($2::text[]))
     ORDER BY a.created_at LIMIT 50`,
    [on.all, on.workspaces, YOUTUBE_MANAGE_SCOPE],
  );
}

const handleOf = (name: unknown) => (typeof name === "string" && name.trim() ? name.trim().replace(/^@/, "").slice(0, 200) : null);

type Row = { id: string; videoId: string | null; parentId: string | null; authorId: string | null; author: string | null; text: string; own: boolean; hidden: boolean; at: string };

// One YouTube comment (a thread's top comment or a reply) as an inbox row. `held` is the list
// it came from; the comment's own status wins when YouTube sends it.
function rowOf(comment: Json, channelId: string, held: boolean, videoId: string | null): Row | null {
  const s = (comment?.snippet ?? {}) as Json;
  const at = Date.parse(String(s.publishedAt ?? ""));
  if (typeof comment?.id !== "string" || !Number.isFinite(at)) return null;
  const authorId = typeof s.authorChannelId?.value === "string" ? (s.authorChannelId.value as string) : null;
  const status = typeof s.moderationStatus === "string" ? (s.moderationStatus as string) : held ? "heldForReview" : "published";
  return {
    id: comment.id,
    videoId: typeof s.videoId === "string" ? s.videoId : videoId,
    parentId: typeof s.parentId === "string" ? s.parentId : null,
    authorId,
    author: handleOf(s.authorDisplayName),
    text: String(s.textDisplay ?? s.textOriginal ?? "").slice(0, TEXT_MAX),
    own: authorId === channelId,
    hidden: status !== "published",
    at: new Date(at).toISOString(),
  };
}

async function save(deps: InboxDeps, account: Channel, row: Row) {
  await deps.sql(
    `INSERT INTO public.inbox_comments (workspace_id, connected_account_id, platform_comment_id, platform_post_id, parent_comment_id, commenter_id, commenter_username, text, from_account, hidden, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (connected_account_id, platform_comment_id) DO UPDATE SET text = EXCLUDED.text, hidden = EXCLUDED.hidden, commenter_username = EXCLUDED.commenter_username
       WHERE (inbox_comments.text, inbox_comments.hidden, inbox_comments.commenter_username) IS DISTINCT FROM (EXCLUDED.text, EXCLUDED.hidden, EXCLUDED.commenter_username)`,
    [account.workspace_id, account.id, row.id, row.videoId, row.parentId, row.authorId, row.author, row.text, row.own, row.hidden, row.at],
  );
  // The channel answered (here or in YouTube Studio): the comment it answered counts as replied.
  if (row.own && row.parentId) {
    await deps.sql(
      `UPDATE public.inbox_comments SET replied_at = $3 WHERE connected_account_id = $1 AND platform_comment_id = $2 AND replied_at IS NULL`,
      [account.id, row.parentId, row.at],
    );
  }
}

// Reads each channel's newest comment threads (up to 100 published and 100 held for review)
// from the last 30 days into the inbox.
export async function catchUpYouTubeComments(deps: InboxDeps, now = Date.now) {
  if (now() < state.pausedUntil) return 0;
  let found = 0;
  for (const account of await channels(deps)) {
    try {
      // A quiet channel waits out its hour.
      if (now() < (state.readAfter.get(account.id) ?? 0)) continue;
      const token = await tokenOf(deps, account);
      const channelId = await channelOf(deps, account, token, now);
      let newest = 0;
      // Held first: a comment in the published list is shown, whatever a held thread said of it.
      const since = state.lastRead.get(account.id);
      for (const held of [true, false]) {
        let pageToken: string | undefined;
        for (let page = 0; page < MAX_PAGES; page++) {
          const body = await youtube(
            deps,
            token,
            `/commentThreads?part=snippet,replies&allThreadsRelatedToChannelId=${encodeURIComponent(channelId)}&maxResults=100&order=time&textFormat=plainText&moderationStatus=${held ? "heldForReview" : "published"}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
            { now },
          );
          let oldestOnPage = Infinity;
          for (const thread of Array.isArray(body.items) ? (body.items as Json[]) : []) {
            const videoId = typeof thread.snippet?.videoId === "string" ? (thread.snippet.videoId as string) : null;
            const top = rowOf(thread.snippet?.topLevelComment, channelId, held, videoId);
            if (!top) continue;
            oldestOnPage = Math.min(oldestOnPage, Date.parse(top.at));
            let replies = Array.isArray(thread.replies?.comments) ? (thread.replies.comments as Json[]) : [];
            const total = Number(thread.snippet?.totalReplyCount ?? 0);
            // A thread carries only its latest replies: all of them (up to 100) are read once, and
            // again when the count changes.
            const key = `${account.id}:${top.id}`;
            if (total > replies.length && state.replyTotals.get(key) !== total) {
              const all = await youtube(deps, token, `/comments?part=snippet&parentId=${encodeURIComponent(top.id)}&maxResults=100&textFormat=plainText`, { now });
              if (Array.isArray(all.items)) replies = all.items as Json[];
              if (state.replyTotals.size > 20_000) state.replyTotals.clear();
              state.replyTotals.set(key, total);
            }
            for (const row of [top, ...replies.map((reply) => rowOf(reply, channelId, false, videoId))]) {
              if (!row || now() - Date.parse(row.at) > KEEP_MS) continue;
              const saved = { ...row, parentId: row === top ? null : (row.parentId ?? top.id) };
              await save(deps, account, saved);
              found++;
              newest = Math.max(newest, Date.parse(saved.at));
            }
          }
          // A whole page newer than the last read means there are more new threads behind it.
          pageToken = typeof body.nextPageToken === "string" ? body.nextPageToken : undefined;
          if (!pageToken || since === undefined || oldestOnPage <= since) break;
        }
      }
      state.lastRead.set(account.id, now());
      // Every sweep while people are commenting. A channel with nothing in a week is read hourly.
      if (now() - newest > 7 * 24 * HOUR_MS) state.readAfter.set(account.id, now() + HOUR_MS - 60_000);
      else state.readAfter.delete(account.id);
    } catch (error) {
      deps.log?.("youtube comments catch-up failed", { account: account.id, error: (error as Error).message });
      if (now() < state.pausedUntil) break;
    }
  }
  return found;
}

// A daily limit from the settings, or its usual value.
function perDay(deps: InboxDeps, name: string, usual: number) {
  let raw = "";
  try {
    raw = deps.setting(name) ?? "";
  } catch {
    // not set
  }
  const n = Number(raw);
  return raw.trim() && Number.isFinite(n) && n >= 0 ? Math.floor(n) : usual;
}

// The channel's reply under a comment, kept so it shows in the inbox. YouTube threads are one
// level deep: a reply to a reply goes under the thread's top comment.
async function postReply(deps: InboxDeps, account: { id: string; workspace_id: string }, token: string, to: { id: string; parentId: string | null; videoId: string | null }, text: string) {
  const sent = await youtube(deps, token, "/comments?part=snippet", { method: "POST", body: { snippet: { parentId: to.parentId ?? to.id, textOriginal: text } } });
  await deps.sql(
    `INSERT INTO public.inbox_comments (workspace_id, connected_account_id, platform_comment_id, platform_post_id, parent_comment_id, commenter_id, text, from_account)
     VALUES ($1, $2, $3, $4, $5, $6, $7, true) ON CONFLICT (connected_account_id, platform_comment_id) DO NOTHING`,
    [account.workspace_id, account.id, typeof sent.id === "string" ? sent.id : `reply:${crypto.randomUUID()}`, to.videoId, to.id,
      typeof sent.snippet?.authorChannelId?.value === "string" ? sent.snippet.authorChannelId.value : null, text],
  );
  await deps.sql(`UPDATE public.inbox_comments SET replied_at = coalesce(replied_at, now()) WHERE connected_account_id = $1 AND platform_comment_id = $2`, [account.id, to.id]);
}

type Queued = { kind: string; comment_id: string | null; text: string | null; sent_by?: "person" | "agent" };
type Stored = { platform_comment_id: string; platform_post_id: string | null; parent_comment_id: string | null; workspace_id: string; from_account: boolean };

const moderate = (deps: InboxDeps, token: string, commentId: string, status: "heldForReview" | "published" | "rejected") =>
  youtube(deps, token, `/comments/setModerationStatus?id=${encodeURIComponent(commentId)}&moderationStatus=${status}`, { method: "POST" });

// A reply, a hide or a delete queued in Post Social, sent as the channel.
export async function sendYouTube(deps: InboxDeps, account: { id: string; display_name: string }, item: Queued) {
  if (item.kind === "message" || item.kind === "private_reply") throw new YouTubeInboxError("YouTube has no DMs for apps. Reply publicly instead.");
  // The API refuses these from an AI agent (backend/lib/inbox/inbox.ts). A second lock here, so
  // one queued any other way is never sent: on YouTube each one is a person's own action.
  if (item.sent_by === "agent") throw new YouTubeInboxError("On YouTube, a person replies to, hides and removes comments themselves in the Inbox.");
  const [comment] = await deps.sql<Stored>(
    `SELECT platform_comment_id, platform_post_id, parent_comment_id, workspace_id, from_account FROM public.inbox_comments WHERE id = $1`,
    [item.comment_id],
  );
  if (!comment) throw new YouTubeInboxError("That comment is gone.");
  // Each of these costs 50 of the units every channel shares, so a channel gets so many a day.
  const actions = perDay(deps, "YOUTUBE_COMMENT_ACTIONS_PER_DAY", COMMENT_ACTIONS_PER_DAY);
  const [limit] = actions > 0 ? await deps.sql<{ retry_at: string | null }>(`SELECT public.reserve_platform_call($1, 'youtube_comment_action', $2, 86400) AS retry_at`, [account.id, actions]) : [{ retry_at: "now" }];
  if (limit?.retry_at) throw new YouTubeInboxError("This channel has reached today's limit for YouTube replies, hides and removals from Post Social. Try again tomorrow, or do it in YouTube Studio.");
  const token = await tokenOf(deps, account);

  if (item.kind === "comment_reply") {
    await postReply(deps, { id: account.id, workspace_id: comment.workspace_id }, token,
      { id: comment.platform_comment_id, parentId: comment.parent_comment_id, videoId: comment.platform_post_id }, (item.text ?? "").slice(0, TEXT_MAX));
    return;
  }

  if (item.kind === "hide_comment" || item.kind === "unhide_comment") {
    const hide = item.kind === "hide_comment";
    await moderate(deps, token, comment.platform_comment_id, hide ? "heldForReview" : "published");
    await deps.sql(`UPDATE public.inbox_comments SET hidden = $2 WHERE id = $1`, [item.comment_id, hide]);
    return;
  }

  if (item.kind === "delete_comment") {
    // The channel's own reply is deleted; someone else's comment is removed for good ("rejected").
    const gone = (error: unknown) => {
      // Already gone on YouTube: it just leaves the inbox.
      if (!(error instanceof YouTubeInboxError && (error.status === 404 || error.reason === "commentNotFound"))) throw error;
    };
    if (comment.from_account) await youtube(deps, token, `/comments?id=${encodeURIComponent(comment.platform_comment_id)}`, { method: "DELETE" }).catch(gone);
    else await moderate(deps, token, comment.platform_comment_id, "rejected").catch(gone);
    await deps.sql(`UPDATE public.inbox_comments SET deleted_at = now() WHERE id = $1`, [item.comment_id]);
    return;
  }
  throw new YouTubeInboxError("YouTube can't do that from the inbox.");
}
