-- Steps after an automation's first DM (backend/lib/inbox/automations.ts,
-- worker/src/inbox/flow.ts). Until now an automation sent one DM and stopped. With
-- require_follow or collect_email on, the first DM carries a button; the tap (or any reply)
-- opens Meta's 24-hour window, and the automation carries on: checks they follow the account
-- (Instagram), asks for their email and saves it on the contact, then sends the reward
-- message with the link buttons. Both off: one DM, as before.

ALTER TABLE public.comment_automations
  ADD COLUMN require_follow boolean NOT NULL DEFAULT false,
  ADD COLUMN collect_email boolean NOT NULL DEFAULT false,
  -- The words on each step; null uses Post Social's default (FLOW_DEFAULTS).
  ADD COLUMN opening_button text CHECK (opening_button IS NULL OR char_length(opening_button) BETWEEN 1 AND 20),
  ADD COLUMN follow_message text CHECK (follow_message IS NULL OR char_length(follow_message) BETWEEN 1 AND 640),
  ADD COLUMN follow_button text CHECK (follow_button IS NULL OR char_length(follow_button) BETWEEN 1 AND 20),
  ADD COLUMN email_prompt text CHECK (email_prompt IS NULL OR char_length(email_prompt) BETWEEN 1 AND 640),
  ADD COLUMN email_retry_message text CHECK (email_retry_message IS NULL OR char_length(email_retry_message) BETWEEN 1 AND 640),
  ADD COLUMN reward_message text CHECK (reward_message IS NULL OR char_length(reward_message) BETWEEN 1 AND 640);

-- Where each person is in the steps. stage is null for an automation with no steps.
--   opened: the first DM went, waiting for the tap     follow: asked to follow, waiting
--   email: asked for their email, waiting              done: the reward message went
-- dm_user_id is the person's id in the DM thread, learnt at the tap: their later messages
-- are matched to the run by it.
ALTER TABLE public.automation_runs
  ADD COLUMN stage text CHECK (stage IN ('opened', 'follow', 'email', 'done')),
  ADD COLUMN stage_at timestamptz,
  ADD COLUMN dm_user_id text,
  ADD COLUMN tapped_at timestamptz,
  ADD COLUMN followed_at timestamptz,
  ADD COLUMN email_at timestamptz,
  ADD COLUMN completed_at timestamptz,
  ADD COLUMN follow_asks integer NOT NULL DEFAULT 0,
  ADD COLUMN email_asks integer NOT NULL DEFAULT 0;

-- A person's reply is matched to the step they are waiting on.
CREATE INDEX automation_runs_waiting_idx ON public.automation_runs (connected_account_id, coalesce(dm_user_id, commenter_id), stage_at DESC)
  WHERE stage IN ('opened', 'follow', 'email');
