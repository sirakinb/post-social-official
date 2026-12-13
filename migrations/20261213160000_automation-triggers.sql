-- Automations that start from a message, not only from a comment
-- (backend/lib/inbox/automations.ts, worker/src/inbox/runner.ts). Until now an automation
-- answered a comment on a post. trigger says what starts it:
--   comment        someone comments on a post (as before)
--   dm             someone sends the account a DM with a keyword (Instagram, Facebook Pages)
--   story_reply    someone replies to the account's story (Instagram)
--   story_mention  someone mentions the account in their own story (Instagram)
-- The last three arrive on Meta's messages webhook the accounts are already subscribed to,
-- and the person's own message opens the 24-hour window, so the automation's DM goes to
-- them directly. They have no post and no public reply.
ALTER TABLE public.comment_automations
  ADD COLUMN trigger text NOT NULL DEFAULT 'comment' CHECK (trigger IN ('comment', 'dm', 'story_reply', 'story_mention'));

-- A run started by a message is claimed by the message's id, as a comment's run is by the
-- comment's id: both live in platform_comment_id, unique per automation, so a message Meta
-- delivers twice is answered once.
COMMENT ON COLUMN public.automation_runs.platform_comment_id IS 'What started the run: the comment''s id, or the message''s id for a DM, story reply or story mention.';
