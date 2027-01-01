-- Stop storing the scheduler token in the cron rows (2027-01-01).
--
-- Thirteen pg_cron rows held the token as literal text, so reading cron.job
-- printed it, and a new token meant patching every row. They now read it from
-- public.scheduler_tokens when they run, as sync-model-rankings-daily does:
--
--   body := '{... "token":"<64 hex>" ...}'::jsonb
--   body := ('{...}'::jsonb || jsonb_build_object('token', (SELECT ...)))
--
-- The token itself does not change here, so a mistake cannot lock a job out.
-- 20270101221000 replaces it, after the new rows have been seen to work.
-- One transaction and safe to run again: a row that already reads the table is
-- left alone.
DO $$
DECLARE
  -- The 13 rows rewritten here, plus sync-model-rankings-daily.
  scheduler_rows constant integer := 14;
  token_read     constant text :=
    $sql$jsonb_build_object('token', (SELECT token FROM public.scheduler_tokens WHERE id = 1))$sql$;
  table_read     constant text := 'FROM public.scheduler_tokens WHERE id = 1';
  old_token      text;
  job            record;
  new_command    text;
  reading_rows   integer;
BEGIN
  SELECT token INTO old_token FROM public.scheduler_tokens WHERE id = 1;
  IF old_token IS NULL THEN
    RAISE EXCEPTION 'scheduler_tokens row id=1 missing';
  END IF;

  FOR job IN
    SELECT jobid, jobname, command FROM cron.job WHERE position(old_token IN command) > 0
  LOOP
    new_command := replace(job.command, format('"token":"%s",', old_token), '');
    new_command := regexp_replace(
      new_command,
      $re$body := ('\{[^']*\}'::jsonb)$re$,
      'body := (\1 || ' || token_read || ')'
    );

    IF position(old_token IN new_command) > 0 OR position(token_read IN new_command) = 0 THEN
      RAISE EXCEPTION 'could not rewrite cron row %', job.jobname;
    END IF;
    PERFORM cron.alter_job(job_id := job.jobid, command := new_command);
  END LOOP;

  -- cron.job only shows a role its own rows, so a missed row would be silent.
  SELECT count(*) INTO reading_rows FROM cron.job WHERE position(table_read IN command) > 0;
  IF reading_rows < scheduler_rows THEN
    RAISE EXCEPTION 'only % of % scheduler rows read the token table', reading_rows, scheduler_rows;
  END IF;
END $$;
