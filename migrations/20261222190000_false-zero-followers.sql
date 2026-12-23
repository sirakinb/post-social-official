-- A public TikTok lookup twice answered 0 followers for an account that had followers the day
-- before and the day after, and the 0 was saved as that day's count (PEN-130). The worker no
-- longer saves such a 0; this removes the ones already saved. The chart then joins the days on
-- either side. Real zeros stay: a new account's, and any day without a count of 5 or more on
-- both sides of it.

DELETE FROM public.account_follower_days z
WHERE z.followers = 0 AND z.source = 'public'
  AND EXISTS (SELECT 1 FROM public.account_follower_days b
              WHERE b.connected_account_id = z.connected_account_id AND b.day = z.day - 1 AND b.followers >= 5)
  AND EXISTS (SELECT 1 FROM public.account_follower_days a
              WHERE a.connected_account_id = z.connected_account_id AND a.day = z.day + 1 AND a.followers >= 5);
