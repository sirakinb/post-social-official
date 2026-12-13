// What Post Social keeps from a YouTube channel, and when it goes. YouTube's rules for stored
// data (API Services Developer Policies, III.E.4): what was read with a channel's access is
// refreshed or deleted within 30 days, and deleted when the channel is disconnected. The
// worker runs both clean-ups on a timer, and disconnecting a channel runs them at once.
import type { Sql } from "../access";

export const YOUTUBE_KEEP_DAYS = 30;

// YouTube comments leave the inbox once they are 30 days old, and at once when the channel is
// disconnected (with anything queued for them).
export async function purgeYouTubeComments(sql: Sql) {
  const removed = await sql<{ id: string }>(
    `DELETE FROM public.inbox_comments c USING public.connected_accounts a
     WHERE a.id = c.connected_account_id AND a.platform = 'youtube'
       AND (c.created_at < now() - interval '${YOUTUBE_KEEP_DAYS} days' OR a.health = 'disconnected')
     RETURNING c.id`,
    [],
  );
  // An automation's activity keeps what it answered: the comment and who wrote it go under
  // the same rule, and the line itself stays so the automation's counts still add up.
  await sql(
    `UPDATE public.automation_runs r SET comment_text = NULL, commenter_username = NULL, commenter_id = NULL
     FROM public.connected_accounts a
     WHERE a.id = r.connected_account_id AND a.platform = 'youtube'
       AND (r.created_at < now() - interval '${YOUTUBE_KEEP_DAYS} days' OR a.health = 'disconnected')
       AND (r.comment_text IS NOT NULL OR r.commenter_username IS NOT NULL OR r.commenter_id IS NOT NULL)`,
    [],
  );
  return removed.length;
}

// The channel's numbers: each read refreshes the last 90 days, so whatever a read has stopped
// refreshing for 30 days, and everything of a disconnected channel, is removed.
export async function purgeYouTubeStats(sql: Sql) {
  let removed = 0;
  for (const [table, alias] of [["account_posts", "o"], ["account_insight_days", "d"], ["account_audiences", "u"]] as const) {
    const rows = await sql<{ n: number }>(
      `WITH gone AS (
         DELETE FROM public.${table} ${alias} USING public.connected_accounts a
         WHERE a.id = ${alias}.connected_account_id AND a.platform = 'youtube'
           AND (a.health = 'disconnected' OR ${alias}.fetched_at < now() - interval '30 days')
         RETURNING 1)
       SELECT count(*)::int AS n FROM gone`,
      [],
    );
    removed += Number(rows[0]?.n ?? 0);
  }
  // The subscriber count saved each day is kept as the channel's history while it is
  // connected, and goes with the rest when it is disconnected.
  await sql(
    `DELETE FROM public.account_follower_days f USING public.connected_accounts a
     WHERE a.id = f.connected_account_id AND a.platform = 'youtube' AND a.health = 'disconnected'`,
    [],
  );
  return removed;
}
