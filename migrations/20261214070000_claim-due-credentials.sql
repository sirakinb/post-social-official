-- Login renewals: hand the worker only the logins that are due.
--
-- claim_credentials_to_refresh takes the 20 logins that run out soonest within 7 days and
-- leaves it to the worker to put back the ones that are not due yet. TikTok and YouTube
-- access runs out within a day (YouTube's within an hour), so those logins fill the front of
-- that list on every round whether or not they need renewing. With 20 or more of them, an
-- Instagram, Threads or LinkedIn login that is due (they are renewed in their last 7 days)
-- was never reached and would have run out.
--
-- This function takes each platform's renewal window (seconds before the access runs out, by
-- platform name) and claims only logins inside their own window. A login whose account
-- already needs reconnecting is still retried, but after the healthy ones, so logins that can
-- no longer be renewed never take the places of ones that can.
--
-- It has a new name rather than replacing the old function: a release applies migrations
-- before it starts the new worker, and the worker still running calls the old one.
CREATE OR REPLACE FUNCTION public.claim_due_credentials(windows jsonb, lease_seconds integer DEFAULT 300, max_rows integer DEFAULT 20)
RETURNS SETOF public.credentials
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  UPDATE public.credentials c
  SET refresh_lease_until = now() + make_interval(secs => lease_seconds)
  WHERE c.id IN (
    SELECT cr.id
    FROM public.credentials cr
    JOIN public.connected_accounts a ON a.id = cr.connected_account_id
    WHERE a.health <> 'disconnected'
      AND cr.access_token_expires_at IS NOT NULL
      AND cr.access_token_expires_at < now() + make_interval(secs => coalesce((windows ->> a.platform)::double precision, 0))
      AND (cr.refresh_lease_until IS NULL OR cr.refresh_lease_until < now())
    ORDER BY (a.health = 'needs_attention'), cr.access_token_expires_at
    LIMIT max_rows
    FOR UPDATE OF cr SKIP LOCKED
  )
  RETURNING c.*;
$$;
REVOKE ALL ON FUNCTION public.claim_due_credentials(jsonb, integer, integer) FROM PUBLIC, anon, authenticated;
