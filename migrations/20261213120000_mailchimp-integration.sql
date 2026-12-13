-- Mailchimp joins beehiiv and webhooks as a place an automation sends the emails it collects
-- (backend/lib/integrations/mailchimp.ts). Its `config` holds the Mailchimp account's name,
-- its API address, and the audience people are added to; the access from signing in at
-- Mailchimp is sealed like every other integration's secret.
ALTER TABLE public.integrations DROP CONSTRAINT integrations_kind_check;
ALTER TABLE public.integrations ADD CONSTRAINT integrations_kind_check CHECK (kind IN ('beehiiv', 'webhook', 'mailchimp'));
