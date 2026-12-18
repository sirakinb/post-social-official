// "How did you hear about Post Social?": one question, in a box over the app, for someone who
// signed up in the last few weeks (appFrame in api/pages.ts decides whether to ask). One
// answer per person; the first one stands, and Skip counts as one.
import { ApiError, type Caller, type Sql, isAgentCaller } from "./access";
import { OTHER, SIGNUP_ASKS, SIGNUP_DETAIL_MAX, SIGNUP_QUESTION_DAYS, SIGNUP_SOURCES, SKIPPED } from "./signup-sources";
import { trackEvent } from "./telemetry";

// SQL (the person is $n): they made a workspace of their own in the last few weeks and haven't
// answered or skipped. Someone invited to another person's workspace isn't asked.
export const askSignupSource = (param: string) => `(
  EXISTS (SELECT 1 FROM public.workspaces w WHERE w.created_by = ${param} AND w.created_at > now() - interval '${SIGNUP_QUESTION_DAYS} days')
  AND NOT EXISTS (SELECT 1 FROM public.signup_sources s WHERE s.user_id = ${param}))`;

export async function answerSignupSource(sql: Sql, caller: Caller, input: Record<string, unknown>) {
  if (isAgentCaller(caller)) throw new ApiError(403, "This is for people signed in to the web app.");
  const source = input.source;
  if (typeof source !== "string" || !(source === SKIPPED || SIGNUP_SOURCES.some((s) => s.id === source))) throw new ApiError(400, "Pick one of the choices.");
  // What they typed only counts with a choice that asks (Other, Another AI app). The box
  // makes both fill it in. Here only "Other" is refused without it, since it says nothing
  // alone; "Another AI app" is still an answer, and a page opened before it asked which one
  // sends it bare.
  const typed = SIGNUP_ASKS[source] && typeof input.detail === "string" ? input.detail.replace(/\s+/g, " ").trim().slice(0, SIGNUP_DETAIL_MAX) : "";
  if (source === OTHER && !typed) throw new ApiError(400, "Tell us where you heard about Post Social.");
  const saved = await sql<{ workspace_id: string | null }>(
    `INSERT INTO public.signup_sources (user_id, workspace_id, source, detail)
     VALUES ($1, (SELECT id FROM public.workspaces WHERE created_by = $1 ORDER BY created_at LIMIT 1), $2, $3)
     ON CONFLICT (user_id) DO NOTHING
     RETURNING workspace_id`,
    [caller.userId, source, typed || null],
  );
  // The choice only (never what was typed), once, and not for a skip. It is also kept on the
  // person in PostHog, so any chart there can be split by where people came from.
  if (saved.length && source !== SKIPPED) trackEvent("signup_source", { source, workspace_id: saved[0].workspace_id, $set_once: { signup_source: source } }, caller.userId);
  return { saved: true };
}
