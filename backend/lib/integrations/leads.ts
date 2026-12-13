// The emails a workspace's automations collected, newest first, in the shape a webhook
// receives them (worker/src/leads/deliver.ts webhookBody). For agents reading results, and
// for tools like Zapier that show a recent lead when a person sets up their trigger.
import { membership, requireUuid, type Caller, type Sql } from "../access";

export async function listLeads(deps: { sql: Sql }, caller: Caller, input: { workspace_id?: unknown; automation_id?: unknown; limit?: unknown }) {
  const workspaceId = requireUuid(input.workspace_id, "Workspace");
  await membership(deps.sql, caller, workspaceId, false);
  const automationId = input.automation_id === undefined || input.automation_id === null || input.automation_id === "" ? null : requireUuid(input.automation_id, "Automation");
  const limit = Math.min(100, Math.max(1, Number(input.limit ?? 25) || 25));
  const leads = await deps.sql(
    `SELECT r.id, 'lead.created' AS event, r.email_at AS created_at,
            jsonb_build_object('email', ct.email, 'username', ct.username, 'name', ct.name, 'platform', ct.platform) AS lead,
            jsonb_build_object('id', c.id, 'name', c.name, 'keywords', c.keywords) AS automation,
            jsonb_build_object('platform', a.platform, 'handle', a.handle) AS account,
            jsonb_build_object('text', r.comment_text, 'platform_post_id', r.platform_post_id) AS comment
     FROM public.automation_runs r
     JOIN public.comment_automations c ON c.id = r.automation_id
     JOIN public.connected_accounts a ON a.id = r.connected_account_id
     JOIN public.contacts ct ON ct.connected_account_id = r.connected_account_id AND ct.platform_user_id = coalesce(r.dm_user_id, r.commenter_id)
     WHERE r.workspace_id = $1 AND r.email_at IS NOT NULL AND ct.email IS NOT NULL AND ($2::uuid IS NULL OR r.automation_id = $2)
     ORDER BY r.email_at DESC LIMIT $3`,
    [workspaceId, automationId, limit],
  );
  return { leads };
}
