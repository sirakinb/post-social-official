// The steps after an automation's first DM: a tap, a follow check, an email, then the reward
// message. Shared by the api (what may be saved), the worker (what is sent) and the web app
// (what the preview shows), so all three agree.

export type FlowSettings = {
  require_follow: boolean;
  collect_email: boolean;
  opening_button: string | null;
  follow_message: string | null;
  follow_button: string | null;
  email_prompt: string | null;
  email_retry_message: string | null;
  reward_message: string | null;
};

// What each step says when the automation doesn't set its own words.
export const FLOW_DEFAULTS = {
  opening_button: "Send it to me",
  follow_message: "Follow this account first, then tap the button and I'll send it over.",
  follow_button: "I'm following",
  email_prompt: "What's the best email for you? Reply with it and I'll send it over. You'll get my emails too, and can unsubscribe any time.",
  email_retry_message: "That doesn't look like an email address. Could you send it again?",
  reward_message: "Here you go.",
} as const;

export const FLOW_LIMITS = { button: 20, message: 640 };

// Only Instagram tells an app whether someone follows the account.
export const FOLLOW_CHECK_PLATFORMS = ["instagram"];
// Platforms with DMs, where steps can run at all.
export const FLOW_PLATFORMS = ["instagram", "facebook"];

// An automation has steps when it checks follows or collects emails.
export const flowOn = (rule: Pick<FlowSettings, "require_follow" | "collect_email">) => rule.require_follow || rule.collect_email;

export const flowText = (rule: Partial<FlowSettings>, key: keyof typeof FLOW_DEFAULTS) => rule[key]?.trim() || FLOW_DEFAULTS[key];

// The button's hidden value: names the run, so a tap is matched to its comment.
export const flowPayload = (runId: string) => `flow:${runId}`;
export function runFromPayload(payload: string | null | undefined) {
  const match = /^flow:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(payload ?? "");
  return match ? match[1].toLowerCase() : null;
}

// The first email address in a message ("sure, it's Jay@Example.com!" gives jay@example.com).
export function emailIn(text: string | null | undefined) {
  const match = /[A-Z0-9][A-Z0-9._%+-]*@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)*\.[A-Z]{2,}/i.exec(text ?? "");
  if (!match) return null;
  const email = match[0].toLowerCase();
  return email.length <= 254 && !email.includes("..") ? email : null;
}
