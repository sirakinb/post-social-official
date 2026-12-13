-- Posts that Post Social published and that were also saved as the account's own posts
-- (worker/src/analytics/account.ts), so Analytics listed and counted them twice.
--
-- The whole-account read leaves out what Post Social published by comparing the platform's
-- id for each post with the id kept at publishing. For a Facebook video or Reel the two never
-- matched: publishing keeps the video's id (what video_insights takes), while the Page's list
-- of posts gives the post's id. From now on the read compares the video's id too, and removes
-- a copy it finds. This removes the copies already saved:
--   - Facebook videos and Reels, by the video's id in their link (/reel/{id}, /videos/{id});
--   - any post saved before its publishing id was known (a TikTok inbox post gets its real id
--     once it is posted), by the id itself.
-- Nothing is lost: each post's numbers stay in post_metrics, where they are read from.
DELETE FROM public.account_posts o
USING public.destinations d
WHERE d.connected_account_id = o.connected_account_id
  AND d.platform_request_id IS NOT NULL
  AND (
    d.platform_request_id = o.platform_post_id
    OR (o.platform = 'facebook' AND d.platform_request_id = substring(o.permalink from '/(?:reel|videos)/([0-9]+)'))
  );
