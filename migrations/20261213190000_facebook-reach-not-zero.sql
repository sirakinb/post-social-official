-- Facebook answers 0 for the reach of a post it has no reach number for: every Reel since it
-- took reach off Reels in 2026, and other posts too. Saved as it came, that reads as "seen
-- 80 times, reached nobody". The worker now leaves such a reach empty; this clears the ones
-- already saved, which a later read would otherwise keep.
UPDATE public.account_posts SET reach = NULL WHERE platform = 'facebook' AND reach = 0 AND views > 0;
UPDATE public.post_metrics SET extra = extra - 'reach' WHERE platform = 'facebook' AND extra->>'reach' = '0' AND views > 0;

-- A Facebook video's watch time is now also read from its post, which has it before the
-- video does. Videos already published that show plays but no watch time are read again
-- soon instead of at their next turn, which can be up to a week away. Half an hour from
-- now, not at once: a release applies this before it starts the new worker, and the read
-- should be the new worker's.
UPDATE public.post_metrics m SET next_fetch_at = now() + interval '30 minutes'
FROM public.destinations d
WHERE d.id = m.destination_id AND m.platform = 'facebook' AND d.options->>'media_type' IN ('reel', 'video')
  AND m.views > 0 AND m.extra->>'watch_minutes' IS NULL AND m.next_fetch_at > now() + interval '30 minutes';
