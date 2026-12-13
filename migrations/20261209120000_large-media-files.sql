-- Long YouTube videos can be 10 GB and more, so one file may now be larger than 1 GB. How
-- large is set per plan: Free keeps 1 GB, and the plans with a card on file (and testers)
-- go up to 20 GB. Sending a file that size on to a platform costs real money, so it isn't
-- open to accounts nobody pays for. The total a workspace may store is unchanged
-- (max_media_storage_bytes).

ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS max_media_file_bytes bigint NOT NULL DEFAULT 1073741824
  CHECK (max_media_file_bytes > 0);

UPDATE public.plans SET max_media_file_bytes = 21474836480 WHERE id IN ('paid', 'tester');
