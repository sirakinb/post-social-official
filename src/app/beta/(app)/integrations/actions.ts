"use server";

import { revalidatePath } from "next/cache";
import { sessionToken } from "@/lib/sign-in/session";
import { OUR_SIDE, UNREACHABLE, requestError } from "../../../../../backend/lib/support";
import type { BeehiivAutomation, IntegrationRow, MailchimpAudience } from "./types";

// Integrations are changed through the `api` function with the person's own session, so the
// same checks (no reviewers) and audit trail apply as for the API and MCP. A beehiiv key
// goes from this form straight to the server, where it is sealed; it is never sent back.
async function call<T>(body: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const base = process.env.API_BASE_URL;
  if (!base) return { ok: false, error: OUR_SIDE };
  const token = await sessionToken();
  if (!token) return { ok: false, error: "Your session ended. Sign in again." };
  const response = await fetch(`${base}/keys`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  }).catch(() => null);
  if (!response) return { ok: false, error: UNREACHABLE };
  const data = (await response.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!response.ok) return { ok: false, error: requestError(response.status, data?.error?.message) };
  revalidatePath("/beta/integrations");
  return { ok: true, data: data as T };
}

export async function beehiivPublications(workspaceId: string, apiKey: string) {
  return call<{ publications: Array<{ id: string; name: string }> }>({ action: "beehiiv_publications", workspace_id: workspaceId, api_key: apiKey });
}

export async function connectBeehiiv(workspaceId: string, apiKey: string, publicationId: string) {
  return call<{ integration: IntegrationRow }>({ action: "connect_beehiiv", workspace_id: workspaceId, api_key: apiKey, publication_id: publicationId });
}

export async function beehiivAutomations(integrationId: string) {
  return call<{ automations: BeehiivAutomation[] }>({ action: "beehiiv_automations", integration_id: integrationId });
}

// The address at Mailchimp where the person approves Post Social; they come back to
// /oauth/mailchimp/callback, which finishes the connection.
export async function mailchimpStart(workspaceId: string) {
  return call<{ url: string }>({ action: "mailchimp_start", workspace_id: workspaceId });
}

export async function mailchimpAudiences(integrationId: string) {
  return call<{ audiences: MailchimpAudience[]; audience_id: string | null }>({ action: "mailchimp_audiences", integration_id: integrationId });
}

export async function setMailchimpAudience(integrationId: string, audienceId: string) {
  return call<{ integration: IntegrationRow }>({ action: "set_mailchimp_audience", integration_id: integrationId, audience_id: audienceId });
}

export async function createWebhook(workspaceId: string, url: string, name: string) {
  return call<{ integration: IntegrationRow; signing_secret: string }>({ action: "create_webhook", workspace_id: workspaceId, url, ...(name.trim() ? { name } : {}) });
}

export async function setIntegrationActive(integrationId: string, active: boolean) {
  return call<{ integration: IntegrationRow }>({ action: "update_integration", integration_id: integrationId, is_active: active });
}

export async function deleteIntegration(integrationId: string) {
  return call<{ deleted: boolean }>({ action: "delete_integration", integration_id: integrationId });
}

export async function testIntegration(integrationId: string) {
  return call<{ queued: boolean }>({ action: "test_integration", integration_id: integrationId });
}
