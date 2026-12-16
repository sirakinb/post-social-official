-- Importing an X account's own posts (PEN-36). X charges for every post read, so each account
-- has a limit of post reads per calendar month (UTC): these two columns count them. reads_month
-- is the first day of the month reads_used belongs to; a new month starts again from zero.
ALTER TABLE public.account_stats_syncs
  ADD COLUMN reads_month date,
  ADD COLUMN reads_used integer NOT NULL DEFAULT 0;
