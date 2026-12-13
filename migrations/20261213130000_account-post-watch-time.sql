-- Watch time on every post an account has, not only the ones sent through Post Social
-- (PEN-91). Posts sent through Post Social keep theirs in post_metrics.extra; posts read from
-- the account itself (made in the platform's own app or another tool) keep theirs here.
-- Instagram reports the first two for Reels; YouTube reports all three for every video.
-- Other platforms report none, so theirs stay NULL.
ALTER TABLE public.account_posts
  ADD COLUMN watch_minutes numeric,
  ADD COLUMN avg_view_seconds numeric,
  ADD COLUMN avg_view_percent numeric;
