// The largest single file a workspace's plan allows. Free keeps 1 GB; plans with a card on
// file go up to 20 GB for long YouTube videos (sending a file that size on to a platform
// costs real money, so it isn't open to accounts nobody pays for).
import type { Sql } from "../access";
import { MAX_MEDIA_BYTES, STANDARD_FILE_BYTES, sizeLabel } from "./rules";

export type FileLimit = { plan: string; bytes: number };

export async function fileLimit(sql: Sql, workspaceId: string): Promise<FileLimit> {
  const [row] = await sql<{ name: string; max_media_file_bytes: string | number }>(
    `SELECT p.name, p.max_media_file_bytes
     FROM public.plans p
     WHERE p.id = coalesce((SELECT wp.plan_id FROM public.workspace_plans wp WHERE wp.workspace_id = $1), 'tester')`,
    [workspaceId],
  );
  const bytes = Number(row?.max_media_file_bytes);
  // No plan row or a bad number: the standard limit, never more.
  return { plan: row?.name ?? "", bytes: Number.isSafeInteger(bytes) && bytes > 0 ? Math.min(bytes, MAX_MEDIA_BYTES) : STANDARD_FILE_BYTES };
}

// Why a file of this size can't be stored on this plan, or null when it can.
export function overFileLimit(limit: FileLimit, sizeBytes: number): string | null {
  if (sizeBytes <= limit.bytes) return null;
  if (limit.bytes >= MAX_MEDIA_BYTES || !limit.plan) return `Files can be at most ${sizeLabel(limit.bytes)}.`;
  return `Files can be at most ${sizeLabel(limit.bytes)} on the ${limit.plan} plan. Add a card on the Billing page for files up to ${sizeLabel(MAX_MEDIA_BYTES)}.`;
}
