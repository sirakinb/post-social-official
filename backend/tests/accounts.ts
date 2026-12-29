// The people and workspaces the database tests make for themselves (local-database.ts): an
// owner with a workspace on the Tester plan, or a reviewer seat in an existing workspace.
export type AccountRequest =
  | { role: "owner"; email: string; displayName: string; workspaceName: string; workspaceSlug?: string }
  | { role: "reviewer"; email: string; displayName: string; workspaceSlug: string };

export function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63)
    .replace(/-+$/g, "");
}

// One statement, so the workspace, membership, actor, plan and audit entry are created
// together or not at all.
export function ownerSetupSql(userId: string, request: Extract<AccountRequest, { role: "owner" }>) {
  const slug = request.workspaceSlug ?? slugify(request.workspaceName);
  return {
    slug,
    query: `
      WITH ws AS (
        INSERT INTO public.workspaces (name, slug, created_by) VALUES ($1, $2, $3) RETURNING id
      ), member AS (
        INSERT INTO public.workspace_members (workspace_id, user_id, role) SELECT id, $3, 'owner' FROM ws
      ), actor AS (
        INSERT INTO public.actors (workspace_id, kind, user_id, display_name) SELECT id, 'user', $3, $4 FROM ws
      ), plan AS (
        INSERT INTO public.workspace_plans (workspace_id, plan_id) SELECT id, 'tester' FROM ws
      ), audit AS (
        INSERT INTO public.audit_events (workspace_id, entry_point, event_type, entity_type, entity_id, summary)
        SELECT id, 'system', 'workspace.created', 'workspace', id, $5 FROM ws
      )
      SELECT id AS workspace_id FROM ws`,
    params: [
      request.workspaceName.trim(),
      slug,
      userId,
      request.displayName.trim(),
      `Workspace created for ${request.email} by the admin account script`,
    ],
  };
}

export function reviewerSetupSql(userId: string, request: Extract<AccountRequest, { role: "reviewer" }>) {
  return {
    slug: request.workspaceSlug,
    query: `
      WITH ws AS (
        SELECT id FROM public.workspaces WHERE slug = $1
      ), member AS (
        INSERT INTO public.workspace_members (workspace_id, user_id, role) SELECT id, $2, 'reviewer' FROM ws
        RETURNING workspace_id
      ), actor AS (
        INSERT INTO public.actors (workspace_id, kind, user_id, display_name) SELECT id, 'user', $2, $3 FROM ws
      ), audit AS (
        INSERT INTO public.audit_events (workspace_id, entry_point, event_type, entity_type, entity_id, summary)
        SELECT id, 'system', 'member.added', 'workspace', id, $4 FROM ws
      )
      SELECT workspace_id FROM member`,
    params: [
      request.workspaceSlug,
      userId,
      request.displayName.trim(),
      `Reviewer ${request.email} added by the admin account script`,
    ],
  };
}
