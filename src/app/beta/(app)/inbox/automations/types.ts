import type { Trigger } from "../../../../../../backend/lib/inbox/match";
import type { LeadDestination } from "../../integrations/types";

// What the api function returns for automations (backend/lib/inbox/automations.ts).
export type AutomationRow = {
  id: string;
  workspace_id: string;
  connected_account_id: string;
  name: string;
  trigger?: Trigger; // what starts it; a comment when left out
  platform_post_id: string | null;
  post_id: string | null;
  keywords: string[];
  match_mode: "word" | "contains" | "exact";
  exclude_keywords: string[];
  dm_message: string;
  dm_variations: string[];
  dm_buttons: Array<{ label: string; url: string }>;
  comment_reply: string | null;
  comment_reply_variations: string[];
  repeat_mode: "once" | "every_comment";
  // Steps after the first DM (backend/lib/inbox/flow.ts). The words are null when the default is used.
  require_follow: boolean;
  collect_email: boolean;
  opening_button: string | null;
  follow_message: string | null;
  follow_button: string | null;
  email_prompt: string | null;
  email_retry_message: string | null;
  reward_message: string | null;
  lead_destinations?: LeadDestination[]; // where collected emails are sent (Integrations)
  is_active: boolean;
  created_at: string;
  account: { id: string; platform: string; handle: string | null; display_name: string; health: string } | null;
  triggered: number;
  sent: number;
  failed: number;
  skipped: number;
  clicks: number;
  people_clicked: number;
  tapped: number;
  followed: number;
  emails: number;
  completed: number;
};

export type ActivityRow = {
  id: string;
  commenter_username: string | null;
  comment_text: string | null;
  status: "sent" | "skipped" | "failed";
  reason: string | null;
  dm_text: string | null;
  reply_status: "sent" | "failed" | "none" | null;
  clicks: number;
  created_at: string;
  stage: "opened" | "follow" | "email" | "done" | null;
  email: string | null;
  deliveries?: Array<{ integration: string; kind: string; status: "queued" | "sent" | "failed"; error: string | null }>;
};

export type AccountOption = { id: string; platform?: string; handle: string | null; display_name: string };
