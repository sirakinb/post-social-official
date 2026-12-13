-- YouTube in whole-account analytics (PEN-65). YouTube Analytics reports, for each day, how
-- long a channel's videos were watched and the subscribers it gained and lost. Other
-- platforms report none of these, so theirs stay NULL.
ALTER TABLE public.account_insight_days
  ADD COLUMN watch_minutes bigint,
  ADD COLUMN subscribers_gained integer,
  ADD COLUMN subscribers_lost integer;
