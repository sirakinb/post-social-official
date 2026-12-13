-- Integrations (backend/lib/integrations, worker/src/leads): where an automation sends the
-- emails it collects. A workspace connects a tool once (beehiiv with a pasted key, or a webhook
-- to any address), each automation names the ones its leads go to, and the worker delivers
-- every lead from a queue, with retries. Server-only, like the automations tables.

-- One connected tool. `config` holds what isn't secret (beehiiv: publication_id and
-- publication_name; webhook: url). The secret (beehiiv's key, a webhook's signing secret) is
-- sealed with CREDENTIAL_ENCRYPTION_KEY, as platform tokens are, and never leaves the server.
CREATE TABLE public.integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('beehiiv', 'webhook')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  config jsonb NOT NULL DEFAULT '{}',
  encrypted_payload text NOT NULL,
  initialization_vector text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  last_delivery_at timestamptz,
  last_error text,
  created_by_actor_id uuid REFERENCES public.actors(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX integrations_workspace_idx ON public.integrations (workspace_id, created_at);
CREATE INDEX integrations_actor_idx ON public.integrations (created_by_actor_id) WHERE created_by_actor_id IS NOT NULL;
CREATE TRIGGER integrations_updated_at BEFORE UPDATE ON public.integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Which integrations an automation's leads go to. `options` is per automation and per tool
-- (beehiiv: automation_ids, the beehiiv automations a new subscriber is put into).
CREATE TABLE public.automation_destinations (
  automation_id uuid NOT NULL REFERENCES public.comment_automations(id) ON DELETE CASCADE,
  integration_id uuid NOT NULL REFERENCES public.integrations(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  options jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (automation_id, integration_id)
);
CREATE INDEX automation_destinations_integration_idx ON public.automation_destinations (integration_id);
CREATE INDEX automation_destinations_workspace_idx ON public.automation_destinations (workspace_id);

-- One lead on its way to one integration. The address itself stays on the contact and is read
-- when the delivery is sent, so it is kept in one place only. A test (the "Send a test" button)
-- has no contact and no run. A run's lead goes to an integration once.
CREATE TABLE public.lead_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  integration_id uuid NOT NULL REFERENCES public.integrations(id) ON DELETE CASCADE,
  automation_id uuid REFERENCES public.comment_automations(id) ON DELETE SET NULL,
  run_id uuid REFERENCES public.automation_runs(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE CASCADE,
  options jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE UNIQUE INDEX lead_deliveries_once_idx ON public.lead_deliveries (integration_id, run_id) WHERE run_id IS NOT NULL;
CREATE INDEX lead_deliveries_integration_idx ON public.lead_deliveries (integration_id, created_at DESC);
CREATE INDEX lead_deliveries_queued_idx ON public.lead_deliveries (next_attempt_at) WHERE status = 'queued';
CREATE INDEX lead_deliveries_workspace_idx ON public.lead_deliveries (workspace_id);
CREATE INDEX lead_deliveries_automation_idx ON public.lead_deliveries (automation_id) WHERE automation_id IS NOT NULL;
CREATE INDEX lead_deliveries_run_idx ON public.lead_deliveries (run_id) WHERE run_id IS NOT NULL;
CREATE INDEX lead_deliveries_contact_idx ON public.lead_deliveries (contact_id) WHERE contact_id IS NOT NULL;

ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_destinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integrations, public.automation_destinations, public.lead_deliveries FROM PUBLIC, anon, authenticated;

-- Hands the worker deliveries that are due, each leased so two workers never send the same
-- one. A delivery that keeps failing is tried again later (the worker sets next_attempt_at)
-- and given up on by the worker after its last try.
CREATE OR REPLACE FUNCTION public.claim_lead_deliveries(max_rows integer DEFAULT 10, lease_seconds integer DEFAULT 120)
RETURNS SETOF public.lead_deliveries
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  UPDATE public.lead_deliveries d
  SET lease_until = now() + make_interval(secs => lease_seconds), attempts = d.attempts + 1
  WHERE d.id IN (
    SELECT id FROM public.lead_deliveries
    WHERE status = 'queued' AND next_attempt_at <= now() AND (lease_until IS NULL OR lease_until < now())
    ORDER BY next_attempt_at
    LIMIT max_rows
    FOR UPDATE SKIP LOCKED
  )
  RETURNING d.*;
$$;
REVOKE ALL ON FUNCTION public.claim_lead_deliveries(integer, integer) FROM PUBLIC, anon, authenticated;
