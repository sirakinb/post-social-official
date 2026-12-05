-- The affiliate referral a person arrived with, kept with their workspace from sign-up.
-- Rewardful's referral lives in a browser cookie, and until now it was only read when a card
-- was added: a card added later on another device, or after the browser dropped the cookie,
-- left the affiliate without credit. It is Rewardful's referral ID (a UUID), sent to Stripe as
-- the checkout's client_reference_id when the browser has none of its own.
ALTER TABLE public.workspace_billing ADD COLUMN affiliate_referral uuid;
