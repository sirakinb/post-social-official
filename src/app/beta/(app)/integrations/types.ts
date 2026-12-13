// What the api function returns for integrations (backend/lib/integrations/integrations.ts).
// The saved key or signing secret is never part of it.
export type IntegrationRow = {
  id: string;
  kind: "beehiiv" | "webhook" | "mailchimp";
  name: string;
  config: { publication_id?: string; publication_name?: string; url?: string; account_name?: string | null; audience_id?: string; audience_name?: string };
  is_active: boolean;
  last_delivery_at: string | null;
  last_error: string | null;
  created_at: string;
  leads_sent: number;
  leads_failed: number;
  automations: number;
};

export type MailchimpAudience = { id: string; name: string; members: number; double_optin: boolean };

export type BeehiivAutomation = { id: string; name: string; status: string | null; api_trigger: boolean };

// One place an automation sends its collected emails (an automation's lead_destinations).
export type LeadDestination = { integration_id: string; kind?: IntegrationRow["kind"]; name?: string; is_active?: boolean; beehiiv_automation_ids: string[]; mailchimp_tags?: string[] };
