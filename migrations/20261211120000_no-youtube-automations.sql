-- YouTube's API policies want the channel's owner to consent to each reply before it is
-- posted, so keyword automations no longer run on YouTube channels (Google's review of
-- 2026-12-11). Any that were made are removed; their runs go with them. Comments on a
-- YouTube channel are answered by a person in the Inbox.
DELETE FROM public.comment_automations a
 USING public.connected_accounts c
 WHERE c.id = a.connected_account_id AND c.platform = 'youtube';
