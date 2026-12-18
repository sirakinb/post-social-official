// The choices for "How did you hear about Post Social?", in the order they are shown. Kept
// apart from the code that saves an answer so the web app's form can share the list.
// To add or reword one, change it here: the id is what is stored, the label is what is shown.
export const SIGNUP_SOURCES = [
  { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram" },
  { id: "youtube", label: "YouTube" },
  { id: "x", label: "X" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "facebook", label: "Facebook" },
  { id: "threads", label: "Threads" },
  { id: "bluesky", label: "Bluesky" },
  { id: "friend", label: "A friend or colleague" },
  { id: "google", label: "Google" },
  { id: "chatgpt", label: "ChatGPT" },
  { id: "claude", label: "Claude" },
  { id: "other_ai", label: "Another AI app" },
  { id: "other", label: "Other" },
] as const;

export type SignupSource = (typeof SIGNUP_SOURCES)[number]["id"];

// The choice that has to say where: the person types it.
export const OTHER = "other";

// "Skip" on the question: saved like an answer, so the person isn't asked again.
export const SKIPPED = "skipped";

// What someone may type for "Other".
export const SIGNUP_DETAIL_MAX = 200;

// An answer in words, for our own overview: the choice's label, or what was typed for Other.
// Nothing for a skip, or for a choice that is no longer on the list.
export function heardFrom(source: string | null | undefined, detail: string | null | undefined): string | null {
  if (!source || source === SKIPPED) return null;
  if (source === OTHER) return detail || "Other";
  return SIGNUP_SOURCES.find((choice) => choice.id === source)?.label ?? null;
}

// How long after sign-up the question is still asked.
export const SIGNUP_QUESTION_DAYS = 30;
