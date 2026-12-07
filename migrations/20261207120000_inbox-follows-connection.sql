-- An account's inbox subscription (inbox_accounts) follows its connection. Until now nothing
-- changed it when the account was disconnected, so:
--   * a disconnected account kept its webhook id, and the same Instagram account connected
--     again in another workspace could never claim it (the unique index): its Inbox never
--     turned on, and the worker retried every 30 minutes (prod, 2026-12-07);
--   * an account reconnected in the same workspace still counted as subscribed, though
--     disconnecting revoked our access at the platform, which ends its webhook subscription.
-- Now, when an account is disconnected or comes back, its row starts over: no webhook id and
-- not subscribed, so the worker subscribes it again once it is connected. Rows of accounts
-- disconnected before this are let go by the worker when their account's new connection
-- subscribes (worker/src/inbox/runner.ts, subscribeAccounts).

CREATE OR REPLACE FUNCTION public.reset_inbox_subscription()
RETURNS trigger
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  UPDATE public.inbox_accounts
  SET webhook_id = NULL, subscribed_fields = '{}', subscribed_at = NULL, next_attempt_at = now(), last_error = NULL
  WHERE connected_account_id = NEW.id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_inbox_subscription() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER connected_accounts_reset_inbox
  AFTER UPDATE OF health ON public.connected_accounts
  FOR EACH ROW
  WHEN ((OLD.health = 'disconnected') IS DISTINCT FROM (NEW.health = 'disconnected'))
  EXECUTE FUNCTION public.reset_inbox_subscription();
