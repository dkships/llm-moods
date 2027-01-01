-- Replace the scheduler token (2027-01-01).
--
-- Apply only after 20270101220000, once a scheduled call has answered 200 with
-- the token read from the table. This statement is the whole procedure for any
-- later replacement too. The value is generated here, so none is in the repo.
--
-- A warm edge function keeps the old token in memory and answers 403 until it
-- restarts, so run it when no scraper is due for an hour.
--
-- created_at is when the current token was made. The live table has no
-- rotated_at column, although 20260805130000 lists one.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM cron.job
    WHERE position((SELECT token FROM public.scheduler_tokens WHERE id = 1) IN command) > 0
  ) THEN
    RAISE EXCEPTION 'a cron row still holds the token as text; run 20270101220000 first';
  END IF;

  UPDATE public.scheduler_tokens
  SET token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
      created_at = now()
  WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'scheduler_tokens row id=1 missing';
  END IF;
END $$;
