-- "How did you hear about Post Social?": "Another AI app" now says which one, the way "Other"
-- says where, so detail may hold typed text for 'other_ai' too. The box makes people fill it
-- in; the table doesn't insist, because a page opened before this change sends the choice
-- without it. "Other" still always says where, and no other choice carries typed text.

ALTER TABLE public.signup_sources DROP CONSTRAINT signup_sources_check;
ALTER TABLE public.signup_sources ADD CONSTRAINT signup_sources_typed_check CHECK (
  CASE source WHEN 'other' THEN detail IS NOT NULL WHEN 'other_ai' THEN true ELSE detail IS NULL END
);
