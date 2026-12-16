-- A post that is no longer on its platform (PEN-107, PEN-105). Until now it kept its last
-- numbers and stayed in every Analytics total, and one "not found" answer was enough to stop
-- reading it for good, although Meta gives the same answer for a permission that was lost.
--
-- missing_since: when the platform first said it couldn't find the post. It is asked again a
-- day later, and any successful read clears it.
-- gone_at: the second answer confirmed it. The post is then left out of Analytics.
ALTER TABLE public.post_metrics
  ADD COLUMN missing_since timestamptz,
  ADD COLUMN gone_at timestamptz;

-- Posts already marked as gone. YouTube and X say so plainly (the channel's own list has no
-- such video; X names the post as not found), so those are kept as gone. The others are
-- asked once more under the new rule before being left out.
UPDATE public.post_metrics
   SET missing_since = coalesce(fetched_at, now()), gone_at = coalesce(fetched_at, now())
 WHERE last_error LIKE 'This post is no longer on %' AND platform IN ('youtube', 'x');
UPDATE public.post_metrics
   SET missing_since = now() - interval '1 day', next_fetch_at = now(), fetch_lease_until = NULL
 WHERE last_error LIKE 'This post is no longer on %' AND platform NOT IN ('youtube', 'x');
