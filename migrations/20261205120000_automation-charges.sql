-- Automated DMs (comment-to-DM) are billed by the people an automation DMs in a calendar
-- month (UTC): a person counts once a month, however many DMs they get. The first 100 are
-- free, then it's per person (backend/lib/pricing.ts, AUTOMATION_PRICES), against a monthly
-- limit the workspace sets. The charge is added to each invoice like X posts are.
-- Server-only: the worker records people, the api reads them for the Billing page.

-- The most a workspace's automated DMs can cost in a month.
ALTER TABLE public.workspace_billing
  ADD COLUMN automation_monthly_cap_cents integer NOT NULL DEFAULT 1000 CHECK (automation_monthly_cap_cents BETWEEN 0 AND 1000000);

-- One row per person an automation DMed in a month. Kept apart from automation_runs, which
-- goes when its automation is deleted: the bill must not change when someone tidies up.
-- person_id is the platform's id for the commenter on that account. billable is false for
-- people reached before charging started, or on a plan that isn't billed (Tester), so no
-- invoice can ever pick them up later.
CREATE TABLE public.automation_people (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  month date NOT NULL,
  connected_account_id uuid NOT NULL,
  person_id text NOT NULL,
  billable boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, month, connected_account_id, person_id)
);
ALTER TABLE public.automation_people ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.automation_people FROM PUBLIC, anon, authenticated;

-- What each Stripe invoice already billed for a month's people, so a month that spans two
-- invoices is charged once and its free people are counted once.
CREATE TABLE public.automation_invoice_lines (
  stripe_invoice_id text NOT NULL,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  month date NOT NULL,
  cents integer NOT NULL CHECK (cents >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (stripe_invoice_id, month)
);
CREATE INDEX automation_invoice_lines_workspace ON public.automation_invoice_lines (workspace_id, month);
ALTER TABLE public.automation_invoice_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.automation_invoice_lines FROM PUBLIC, anon, authenticated;

-- Counts a person before an automation DMs them. Returns:
--   'counted'     they were already counted this month: the DM costs nothing more
--   'new'         counted now
--   'needs_card'  the free people are used up and there is no working card
--   'over_cap'    one more person would pass this month's limit
-- `charging` is false until charging starts: people are then recorded as not billable and
-- nothing is refused. Plans that aren't billed (Tester) are recorded the same way. Amounts
-- are in tenths of a cent so the half-cent rate stays a whole number: the people past
-- free_people up to band_people cost band_tenths each, everyone after that over_tenths.
CREATE OR REPLACE FUNCTION public.reserve_automation_person(target_workspace uuid, target_account uuid, target_person text, charging boolean, free_people integer, band_people integer, band_tenths integer, over_tenths integer)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  this_month date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
  plan text;
  cap integer;
  has_card boolean;
  used integer;
  cost bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('automation_people:' || target_workspace::text, 0));
  IF EXISTS (SELECT 1 FROM public.automation_people
             WHERE workspace_id = target_workspace AND month = this_month AND connected_account_id = target_account AND person_id = target_person) THEN
    RETURN 'counted';
  END IF;
  SELECT coalesce((SELECT plan_id FROM public.workspace_plans WHERE workspace_id = target_workspace), 'tester') INTO plan;
  IF NOT charging OR plan NOT IN ('free', 'paid') THEN
    INSERT INTO public.automation_people (workspace_id, month, connected_account_id, person_id, billable) VALUES (target_workspace, this_month, target_account, target_person, false);
    RETURN 'new';
  END IF;
  SELECT coalesce(b.automation_monthly_cap_cents, 1000), coalesce(b.subscription_status IN ('active', 'trialing', 'past_due'), false)
    INTO cap, has_card
    FROM (SELECT 1) one LEFT JOIN public.workspace_billing b ON b.workspace_id = target_workspace;
  SELECT count(*) INTO used FROM public.automation_people WHERE workspace_id = target_workspace AND month = this_month AND billable;
  IF used + 1 > free_people THEN
    IF NOT (plan = 'paid' AND has_card) THEN
      RETURN 'needs_card';
    END IF;
    cost := greatest(0, least(used + 1, band_people) - free_people)::bigint * band_tenths + greatest(0, used + 1 - band_people)::bigint * over_tenths;
    IF cost > cap::bigint * 10 THEN
      RETURN 'over_cap';
    END IF;
  END IF;
  INSERT INTO public.automation_people (workspace_id, month, connected_account_id, person_id, billable) VALUES (target_workspace, this_month, target_account, target_person, true);
  RETURN 'new';
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_automation_person(uuid, uuid, text, boolean, integer, integer, integer, integer) FROM PUBLIC, anon, authenticated;
