// The inbox: Instagram and Facebook Page DMs (conversations), comments on the account's posts, and the people
// behind them (contacts). Reading is open to every member; replying, hiding and editing
// contacts are not open to reviewers. Replies are queued here and sent by the worker
// (worker/src/inbox/inbox.ts), which holds the accounts' access, usually within seconds.
import { ApiError, isAgentCaller, membership, requireUuid, type Caller } from "../access";
import { csv } from "../csv";
import { HUMAN_AGENT_PLATFORMS, inboxOn, type InboxDeps } from "./automations";

const REPLY_WINDOW_HOURS = 24;
const HUMAN_AGENT_DAYS = 7;
const PRIVATE_REPLY_DAYS = 7;
const MAX_TEXT = 1000;

const sentBy = (caller: Caller) => (isAgentCaller(caller) ? "agent" : "person");
const page = (input: { limit?: unknown; offset?: unknown }, max = 100) => ({
  limit: Math.min(max, Math.max(1, Number(input.limit ?? 50) || 50)),
  offset: Math.max(0, Number(input.offset ?? 0) || 0),
});

function message(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new ApiError(400, "Write a message first.");
  if (text.length > MAX_TEXT) throw new ApiError(400, `Keep it to ${MAX_TEXT} characters.`);
  return text;
}

function requireOn(deps: InboxDeps, workspaceId: string) {
  if (!inboxOn(deps.inbox, workspaceId)) throw new ApiError(403, "The inbox isn't switched on for this workspace yet.");
}

// Finds a row's workspace, then checks the caller belongs to it (same "not found" either way).
async function owned<T extends { workspace_id: string }>(deps: InboxDeps, caller: Caller, rows: T[], what: string, write: boolean) {
  const row = rows[0];
  if (!row) throw new ApiError(404, `That ${what} was not found.`);
  const member = await membership(deps.sql, caller, row.workspace_id, write, "Reviewers can read the inbox but not reply.").catch((error) => {
    if (error instanceof ApiError && error.status === 404) throw new ApiError(404, `That ${what} was not found.`);
    throw error;
  });
  requireOn(deps, row.workspace_id);
  return { row, member };
}

const CONTACT_JSON = `jsonb_build_object('id', ct.id, 'username', ct.username, 'name', ct.name, 'email', ct.email, 'tags', ct.tags)`;
const ACCOUNT_JSON = `jsonb_build_object('id', a.id, 'platform', a.platform, 'handle', a.handle, 'display_name', a.display_name)`;
// How long after their last message a reply may go out: 24 hours, or 7 days for a person's
// reply where the platform's Human Agent permission is approved (never for agents).
function replyWindow(deps: InboxDeps, person: boolean) {
  const platforms = person ? (deps.inbox.humanAgent ?? []).filter((p) => HUMAN_AGENT_PLATFORMS.includes(p)) : [];
  const hours = `interval '${REPLY_WINDOW_HOURS} hours'`;
  const span = platforms.length ? `CASE WHEN a.platform IN (${platforms.map((p) => `'${p}'`).join(", ")}) THEN interval '${HUMAN_AGENT_DAYS} days' ELSE ${hours} END` : hours;
  return { can: `(cv.last_inbound_at IS NOT NULL AND cv.last_inbound_at > now() - ${span})`, until: `cv.last_inbound_at + ${span}` };
}
const windowFields = (deps: InboxDeps, caller: Caller) => {
  const w = replyWindow(deps, !isAgentCaller(caller));
  return `${w.can} AS can_reply, CASE WHEN ${w.can} THEN ${w.until} END AS reply_until`;
};

// --- Messages -------------------------------------------------------------------------

export async function listConversations(deps: InboxDeps, caller: Caller, input: { workspace_id?: unknown; status?: unknown; account_id?: unknown; limit?: unknown; offset?: unknown }) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  await membership(deps.sql, caller, workspaceId, false);
  requireOn(deps, workspaceId);
  // "all" is open and done; archived conversations show only when asked for.
  const status = input.status === "done" || input.status === "archived" ? input.status : input.status === "all" ? null : "open";
  const accountId = input.account_id ? requireUuid(input.account_id, "Account") : null;
  const { limit, offset } = page(input);
  const conversations = await deps.sql(
    `SELECT cv.id, cv.status, cv.unread, cv.last_message_at, cv.last_inbound_at, cv.last_preview,
            ${windowFields(deps, caller)},
            ${CONTACT_JSON} AS contact, ${ACCOUNT_JSON} AS account
     FROM public.conversations cv
     JOIN public.contacts ct ON ct.id = cv.contact_id
     JOIN public.connected_accounts a ON a.id = cv.connected_account_id
     WHERE cv.workspace_id = $1 AND (cv.status = $2 OR ($2::text IS NULL AND cv.status <> 'archived')) AND ($3::uuid IS NULL OR cv.connected_account_id = $3)
     ORDER BY cv.last_message_at DESC LIMIT $4 OFFSET $5`,
    [workspaceId, status, accountId, limit, offset],
  );
  return { conversations };
}

export async function getConversation(deps: InboxDeps, caller: Caller, input: { conversation_id?: unknown; limit?: unknown }) {
  const id = requireUuid(input.conversation_id, "Conversation");
  const rows = await deps.sql<{ workspace_id: string }>(
    `SELECT cv.id, cv.workspace_id, cv.status, cv.unread, cv.last_message_at, cv.last_inbound_at,
            ${windowFields(deps, caller)},
            ${CONTACT_JSON} AS contact, ${ACCOUNT_JSON} AS account
     FROM public.conversations cv JOIN public.contacts ct ON ct.id = cv.contact_id JOIN public.connected_accounts a ON a.id = cv.connected_account_id
     WHERE cv.id = $1`,
    [id],
  );
  const { row: conversation, member } = await owned(deps, caller, rows, "conversation", false);
  const { limit } = page(input, 200);
  const [messages, pending] = await Promise.all([
    deps.sql(
      `SELECT * FROM (SELECT id, direction, text, attachments, sent_by, created_at FROM public.messages WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT $2) m ORDER BY created_at`,
      [id, limit],
    ),
    deps.sql(`SELECT id, text, status, error, created_at FROM public.inbox_outbox WHERE conversation_id = $1 AND kind = 'message' AND status <> 'sent' ORDER BY created_at`, [id]),
  ]);
  // Opening a conversation reads it (not for reviewers, who can't change anything).
  if (member.role !== "reviewer") await deps.sql(`UPDATE public.conversations SET unread = 0 WHERE id = $1 AND unread > 0`, [id]);
  return { conversation, messages, pending };
}

export async function sendMessage(deps: InboxDeps, caller: Caller, input: { conversation_id?: unknown; text?: unknown }) {
  const id = requireUuid(input.conversation_id, "Conversation");
  const rows = await deps.sql<{ workspace_id: string; connected_account_id: string; can_reply: boolean }>(
    `SELECT cv.workspace_id, cv.connected_account_id, ${replyWindow(deps, !isAgentCaller(caller)).can} AS can_reply
     FROM public.conversations cv JOIN public.connected_accounts a ON a.id = cv.connected_account_id WHERE cv.id = $1`,
    [id],
  );
  const { row, member } = await owned(deps, caller, rows, "conversation", true);
  if (!row.can_reply) throw new ApiError(409, `The reply window has closed (${REPLY_WINDOW_HOURS} hours after their last message, or ${HUMAN_AGENT_DAYS} days for a person's reply where Human Agent is approved). You can reply once they message you again.`);
  const text = message(input.text);
  const [queued] = await deps.sql(
    `INSERT INTO public.inbox_outbox (workspace_id, connected_account_id, kind, conversation_id, text, sent_by, actor_id)
     VALUES ($1, $2, 'message', $3, $4, $5, $6) RETURNING id, status, created_at`,
    [row.workspace_id, row.connected_account_id, id, text, sentBy(caller), member.actor_id],
  );
  return { queued, next_step: "Sending now; it shows in the conversation within a few seconds." };
}

export async function setConversationStatus(deps: InboxDeps, caller: Caller, input: { conversation_id?: unknown; status?: unknown }) {
  const id = requireUuid(input.conversation_id, "Conversation");
  if (input.status !== "open" && input.status !== "done" && input.status !== "archived") throw new ApiError(400, "status must be open, done or archived.");
  const rows = await deps.sql<{ workspace_id: string }>(`SELECT workspace_id FROM public.conversations WHERE id = $1`, [id]);
  await owned(deps, caller, rows, "conversation", true);
  await deps.sql(`UPDATE public.conversations SET status = $2, unread = CASE WHEN $2 = 'open' THEN unread ELSE 0 END WHERE id = $1`, [id, input.status]);
  return { conversation_id: id, status: input.status };
}

// --- Comments -------------------------------------------------------------------------

// Our replies to the comment `c` that are stored as their own rows (YouTube's are).
const OWN_REPLIES = `public.inbox_comments r WHERE r.connected_account_id = c.connected_account_id AND r.parent_comment_id = c.platform_comment_id AND r.from_account`;
// The reply was deleted and no other stands: the comment no longer reads as replied. The
// stored replied_at stays, because automations use it to never answer a comment twice.
const REPLY_DELETED = `(EXISTS (SELECT 1 FROM ${OWN_REPLIES} AND r.deleted_at IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM ${OWN_REPLIES} AND r.deleted_at IS NULL))`;

export async function listComments(deps: InboxDeps, caller: Caller, input: { workspace_id?: unknown; filter?: unknown; account_id?: unknown; platform_post_id?: unknown; limit?: unknown; offset?: unknown }) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  await membership(deps.sql, caller, workspaceId, false);
  requireOn(deps, workspaceId);
  const filter = ["all", "unreplied", "hidden"].includes(String(input.filter)) ? String(input.filter) : "all";
  const accountId = input.account_id ? requireUuid(input.account_id, "Account") : null;
  const postId = typeof input.platform_post_id === "string" && input.platform_post_id ? input.platform_post_id : null;
  const { limit, offset } = page(input);
  const comments = await deps.sql(
    `SELECT c.id, c.platform_comment_id, c.platform_post_id, c.commenter_username, c.text, c.hidden,
            CASE WHEN ${REPLY_DELETED} THEN NULL ELSE c.replied_at END AS replied_at, c.dm_sent_at, c.created_at, c.contact_id,
            (a.platform NOT IN ('threads', 'linkedin', 'youtube') AND c.dm_sent_at IS NULL AND c.created_at > now() - interval '${PRIVATE_REPLY_DAYS} days') AS can_dm,
            (a.platform <> 'threads') AS can_delete,
            -- LinkedIn has no hiding for apps; its comments can be deleted instead.
            (a.platform <> 'linkedin') AS can_hide,
            (SELECT jsonb_agg(jsonb_build_object('id', r.id, 'text', r.text, 'created_at', r.created_at) ORDER BY r.created_at)
             FROM public.inbox_comments r WHERE r.connected_account_id = c.connected_account_id AND r.parent_comment_id = c.platform_comment_id
               AND r.from_account AND r.deleted_at IS NULL) AS replies,
            ${ACCOUNT_JSON} AS account,
            (SELECT left(p.caption, 120) FROM public.destinations d JOIN public.posts p ON p.id = d.post_id
             WHERE d.connected_account_id = c.connected_account_id AND d.platform_request_id = c.platform_post_id LIMIT 1) AS post_caption,
            -- A YouTube comment can be on any of the channel's videos, posted from here or not.
            coalesce((SELECT d.live_url FROM public.destinations d WHERE d.connected_account_id = c.connected_account_id AND d.platform_request_id = c.platform_post_id LIMIT 1),
                     CASE WHEN a.platform = 'youtube' AND c.platform_post_id IS NOT NULL THEN 'https://www.youtube.com/watch?v=' || c.platform_post_id END) AS post_url,
            (SELECT jsonb_agg(jsonb_build_object('kind', o.kind, 'status', o.status, 'error', o.error) ORDER BY o.created_at)
             FROM (SELECT DISTINCT ON (kind) kind, status, error, created_at FROM public.inbox_outbox
                   WHERE comment_id = c.id ORDER BY kind, created_at DESC) o
             WHERE o.status <> 'sent') AS pending
     FROM public.inbox_comments c JOIN public.connected_accounts a ON a.id = c.connected_account_id
     WHERE c.workspace_id = $1 AND NOT c.from_account AND c.deleted_at IS NULL
       AND ($2 = 'all' OR ($2 = 'unreplied' AND (c.replied_at IS NULL OR ${REPLY_DELETED}) AND c.dm_sent_at IS NULL AND NOT c.hidden) OR ($2 = 'hidden' AND c.hidden))
       AND ($3::uuid IS NULL OR c.connected_account_id = $3) AND ($4::text IS NULL OR c.platform_post_id = $4)
     ORDER BY c.created_at DESC LIMIT $5 OFFSET $6`,
    [workspaceId, filter, accountId, postId, limit, offset],
  );
  return { comments };
}

type CommentRow = { workspace_id: string; connected_account_id: string; dm_sent_at: string | null; created_at: string; hidden: boolean; platform?: string };
async function commentFor(deps: InboxDeps, caller: Caller, commentId: unknown) {
  const id = requireUuid(commentId, "Comment");
  const rows = await deps.sql<CommentRow>(`SELECT c.workspace_id, c.connected_account_id, c.dm_sent_at, c.created_at, c.hidden, a.platform
     FROM public.inbox_comments c JOIN public.connected_accounts a ON a.id = c.connected_account_id WHERE c.id = $1`, [id]);
  const { row, member } = await owned(deps, caller, rows, "comment", true);
  return { id, comment: row, member };
}

// YouTube's API policies want each reply and each moderation of a comment made by the channel's
// owner, not through an API or an AI agent. An agent can read the comments and suggest an answer.
export const YOUTUBE_COMMENTS_PERSON_ONLY = "On YouTube, a person replies to, hides and deletes comments themselves in Post Social's Inbox (YouTube's rule for apps). You can read the comments and suggest a reply for them to send.";

async function queueForComment(deps: InboxDeps, caller: Caller, kind: string, input: { comment_id?: unknown }, text: string | null) {
  const { id, comment, member } = await commentFor(deps, caller, input.comment_id);
  if (comment.platform === "youtube" && kind !== "private_reply" && (isAgentCaller(caller) || caller.entryPoint !== "ui")) throw new ApiError(403, YOUTUBE_COMMENTS_PERSON_ONLY);
  if (kind === "delete_comment") {
    if (comment.platform === "threads") throw new ApiError(409, "Threads doesn't let apps delete replies. Hide it instead.");
    const [{ n }] = await deps.sql<{ n: number }>(`SELECT count(*)::int AS n FROM public.inbox_outbox WHERE comment_id = $1 AND kind = 'delete_comment' AND status = 'queued'`, [id]);
    if (n) throw new ApiError(409, "This comment is already being deleted.");
  }
  if ((kind === "hide_comment" || kind === "unhide_comment") && comment.platform === "linkedin") {
    throw new ApiError(409, "LinkedIn doesn't let apps hide comments. Delete it instead.");
  }
  if (kind === "private_reply") {
    if (comment.platform === "threads") throw new ApiError(409, "Threads has no DMs. Reply publicly instead.");
    if (comment.platform === "linkedin") throw new ApiError(409, "LinkedIn doesn't let apps send DMs from a Page. Reply publicly instead.");
    if (comment.platform === "youtube") throw new ApiError(409, "YouTube has no DMs for apps. Reply publicly instead.");
    if (comment.dm_sent_at) throw new ApiError(409, "This commenter already got a DM for this comment. Meta allows one per comment.");
    if (Date.now() - Date.parse(comment.created_at) > PRIVATE_REPLY_DAYS * 86_400_000) throw new ApiError(409, `Meta only allows a DM to a commenter within ${PRIVATE_REPLY_DAYS} days of the comment.`);
    const [{ n }] = await deps.sql<{ n: number }>(`SELECT count(*)::int AS n FROM public.inbox_outbox WHERE comment_id = $1 AND kind = 'private_reply' AND status = 'queued'`, [id]);
    if (n) throw new ApiError(409, "A DM to this commenter is already on its way.");
  }
  const [queued] = await deps.sql(
    `INSERT INTO public.inbox_outbox (workspace_id, connected_account_id, kind, comment_id, text, sent_by, actor_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, kind, status, created_at`,
    [comment.workspace_id, comment.connected_account_id, kind, id, text, sentBy(caller), member.actor_id],
  );
  return { queued, next_step: "Sending now; it updates in the inbox within a few seconds." };
}

export const replyToComment = (deps: InboxDeps, caller: Caller, input: { comment_id?: unknown; text?: unknown }) => queueForComment(deps, caller, "comment_reply", input, message(input.text));
export const dmCommenter = (deps: InboxDeps, caller: Caller, input: { comment_id?: unknown; text?: unknown }) => queueForComment(deps, caller, "private_reply", input, message(input.text));
export const hideComment = (deps: InboxDeps, caller: Caller, input: { comment_id?: unknown; hidden?: unknown }) =>
  queueForComment(deps, caller, input.hidden === false ? "unhide_comment" : "hide_comment", input, null);
// Deletes a comment for good (Instagram, Facebook, LinkedIn Pages, YouTube): someone's comment, or the account's own reply.
export const deleteComment = (deps: InboxDeps, caller: Caller, input: { comment_id?: unknown }) => queueForComment(deps, caller, "delete_comment", input, null);

// --- Contacts -------------------------------------------------------------------------

const TAG = /^[\p{L}\p{N} _-]{1,40}$/u;
function cleanTags(value: unknown) {
  if (!Array.isArray(value)) throw new ApiError(400, "Tags must be a list.");
  const tags = [...new Set(value.map((t) => (typeof t === "string" ? t.trim().toLowerCase() : "")).filter(Boolean))];
  if (tags.length > 20) throw new ApiError(400, "Use up to 20 tags.");
  if (tags.some((t) => !TAG.test(t))) throw new ApiError(400, "Tags are words up to 40 characters.");
  return tags;
}
function cleanEmail(value: unknown) {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) || value.length > 254) throw new ApiError(400, "That email address doesn't look right.");
  return value.trim().toLowerCase();
}

export async function listContacts(deps: InboxDeps, caller: Caller, input: { workspace_id?: unknown; search?: unknown; tag?: unknown; account_id?: unknown; limit?: unknown; offset?: unknown }) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  await membership(deps.sql, caller, workspaceId, false);
  requireOn(deps, workspaceId);
  const search = typeof input.search === "string" && input.search.trim() ? `%${input.search.trim().toLowerCase().replace(/[%_]/g, "")}%` : null;
  const tag = typeof input.tag === "string" && input.tag.trim() ? input.tag.trim().toLowerCase() : null;
  const accountId = input.account_id ? requireUuid(input.account_id, "Account") : null;
  const { limit, offset } = page(input);
  const contacts = await deps.sql(
    `SELECT ct.id, ct.username, ct.name, ct.email, ct.tags, ct.notes, ct.source, ct.first_seen_at, ct.last_seen_at, ${ACCOUNT_JSON} AS account,
            (SELECT count(*)::int FROM public.inbox_comments c WHERE c.contact_id = ct.id) AS comments,
            (SELECT cv.id FROM public.conversations cv WHERE cv.contact_id = ct.id LIMIT 1) AS conversation_id,
            EXISTS (SELECT 1 FROM public.automation_runs r WHERE r.connected_account_id = ct.connected_account_id AND r.commenter_id = ct.platform_user_id AND r.status = 'sent') AS got_automation_dm
     FROM public.contacts ct JOIN public.connected_accounts a ON a.id = ct.connected_account_id
     WHERE ct.workspace_id = $1
       AND ($2::text IS NULL OR lower(coalesce(ct.username, '')) LIKE $2 OR lower(coalesce(ct.name, '')) LIKE $2 OR lower(coalesce(ct.email, '')) LIKE $2)
       AND ($3::text IS NULL OR $3 = ANY(ct.tags)) AND ($6::uuid IS NULL OR ct.connected_account_id = $6)
     ORDER BY ct.last_seen_at DESC LIMIT $4 OFFSET $5`,
    [workspaceId, search, tag, limit, offset, accountId],
  );
  return { contacts };
}

export const EXPORT_MAX_ROWS = 50_000;

// Every contact with an email, as a CSV file to open in a spreadsheet or upload to a list
// tool that takes files (Substack, for one). With automation_id: only the emails that
// automation collected. Names and handles are other people's words, so csv() makes any
// that would run as a formula into plain text.
export async function exportContactEmails(deps: InboxDeps, caller: Caller, input: { workspace_id?: unknown; account_id?: unknown; tag?: unknown; automation_id?: unknown }) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  await membership(deps.sql, caller, workspaceId, false);
  requireOn(deps, workspaceId);
  const tag = typeof input.tag === "string" && input.tag.trim() ? input.tag.trim().toLowerCase() : null;
  const accountId = input.account_id ? requireUuid(input.account_id, "Account") : null;
  const automationId = input.automation_id ? requireUuid(input.automation_id, "Automation") : null;
  const rows = await deps.sql<{ email: string; username: string | null; name: string | null; platform: string; handle: string | null; display_name: string; tags: string[]; first_seen: string }>(
    `SELECT ct.email, ct.username, ct.name, ct.platform, a.handle, a.display_name, ct.tags, to_char(ct.first_seen_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS first_seen
     FROM public.contacts ct JOIN public.connected_accounts a ON a.id = ct.connected_account_id
     WHERE ct.workspace_id = $1 AND ct.email IS NOT NULL
       AND ($2::text IS NULL OR $2 = ANY(ct.tags)) AND ($3::uuid IS NULL OR ct.connected_account_id = $3)
       AND ($4::uuid IS NULL OR EXISTS (
             SELECT 1 FROM public.automation_runs r
             WHERE r.automation_id = $4 AND r.workspace_id = $1 AND r.email_at IS NOT NULL
               AND r.connected_account_id = ct.connected_account_id AND coalesce(r.dm_user_id, r.commenter_id) = ct.platform_user_id))
     ORDER BY ct.last_seen_at DESC, ct.id LIMIT $5`,
    [workspaceId, tag, accountId, automationId, EXPORT_MAX_ROWS + 1],
  );
  const kept = rows.slice(0, EXPORT_MAX_ROWS);
  return {
    count: kept.length,
    truncated: rows.length > EXPORT_MAX_ROWS, // more than the file holds: narrow it by account, tag or automation
    csv: csv(
      ["email", "handle", "name", "platform", "account", "tags", "first_seen"],
      kept.map((c) => [c.email, c.username, c.name, c.platform, c.handle && c.platform !== "facebook" ? c.handle : c.display_name, c.tags.join("; "), c.first_seen]),
    ),
  };
}

export async function updateContact(deps: InboxDeps, caller: Caller, input: { contact_id?: unknown; email?: unknown; tags?: unknown; notes?: unknown }) {
  const id = requireUuid(input.contact_id, "Contact");
  const rows = await deps.sql<{ workspace_id: string; email: string | null; tags: string[]; notes: string | null }>(`SELECT workspace_id, email, tags, notes FROM public.contacts WHERE id = $1`, [id]);
  const { row } = await owned(deps, caller, rows, "contact", true);
  const notes = input.notes === undefined ? row.notes : typeof input.notes === "string" ? input.notes.trim().slice(0, 2000) || null : null;
  const [contact] = await deps.sql(
    `UPDATE public.contacts SET email = $2, tags = $3, notes = $4 WHERE id = $1 RETURNING id, username, name, email, tags, notes`,
    [id, input.email === undefined ? row.email : cleanEmail(input.email), input.tags === undefined ? row.tags : cleanTags(input.tags), notes],
  );
  return { contact };
}
