-- What's-new emails (backend/lib/update-emails.ts): which person was sent which one, so each
-- goes at most once per person. Unsubscribing is shared with the nudge emails
-- (email_preferences).
-- Server-only: the worker sends and records them.

CREATE TABLE public.email_updates (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- The email's id in UPDATE_EMAILS.
  update_id text NOT NULL CHECK (update_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  -- Resend's id for the email, to look a delivery up exactly.
  resend_id text,
  PRIMARY KEY (user_id, update_id)
);

ALTER TABLE public.email_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_updates FROM PUBLIC, anon, authenticated;
