-- "How did you hear about Post Social?": one answer per person, asked once in a box over the
-- app in the weeks after they sign up (backend/lib/signup-source.ts). 'skipped' records that
-- the person passed, so they aren't asked again. detail is what they typed for "Other".
-- Server-only: the API reads and writes it for the signed-in person.

CREATE TABLE public.signup_sources (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- The workspace they created at sign-up, to tell test accounts apart.
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE SET NULL,
  -- One of SIGNUP_SOURCES in backend/lib/signup-sources.ts, or 'skipped'.
  source text NOT NULL CHECK (source ~ '^[a-z][a-z0-9_]{0,29}$'),
  -- "Other" always says where; nothing else carries typed text.
  detail text CHECK (char_length(detail) BETWEEN 1 AND 200),
  answered_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((source = 'other') = (detail IS NOT NULL))
);

ALTER TABLE public.signup_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.signup_sources FROM PUBLIC, anon, authenticated;
