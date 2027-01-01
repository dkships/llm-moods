-- The cron row of label-topics (2027-01-01). STARTS SPENDING on OpenAI: about
-- 12,200 posts at first, then about 400 a day.
--
-- Do not apply with the other 20270101 migrations. Wait until label-topics is
-- deployed and its topics have passed the check against the hand labels. One
-- statement, safe to run again: cron.schedule replaces a row of the same name.
-- To stop the spending: SELECT cron.unschedule('label-topics-10min');
--
-- Every ten minutes, between the drain's even minutes. Built the way
-- 20260822130000 does it: the scheduler token is read from the database and the
-- public bearer is copied from the drain's row, so no secret appears here.
DO $$
DECLARE
  tok  text;
  anon text;
BEGIN
  SELECT token INTO tok FROM public.scheduler_tokens WHERE id = 1;
  IF tok IS NULL THEN
    RAISE EXCEPTION 'scheduler_tokens row id=1 missing';
  END IF;

  SELECT substring(command FROM 'Bearer ([A-Za-z0-9_.-]+)') INTO anon
  FROM cron.job WHERE jobname = 'drain-classification-queue-2min';
  IF anon IS NULL THEN
    RAISE EXCEPTION 'drain-classification-queue-2min cron row missing; cannot copy its bearer';
  END IF;

  PERFORM cron.schedule(
    'label-topics-10min',
    '7-59/10 * * * *',
    format(
      $cmd$
      SELECT net.http_post(
        url := %L,
        headers := jsonb_build_object('Content-Type','application/json','Authorization',%L),
        body := %L::jsonb
      );
    $cmd$,
      'https://trhmcunttvpmylcxjkbd.supabase.co/functions/v1/label-topics',
      'Bearer ' || anon,
      '{"scheduler":"pg_cron","token":"' || tok || '","pipeline":"label-topics"}'
    )
  );
END $$;
