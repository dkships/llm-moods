-- Top models page: public benchmark boards and vendor list prices.
--
-- One row per source, written by the sync-model-rankings edge function once a
-- day and read by the site through get_public_ranking_boards(). Idempotent.
--
-- The cron row at the end needs sync-model-rankings deployed, and the first good
-- fetch should follow at once: pipeline-watchdog alerts while a row is missing.
--
-- Verify (expect no rows, then false):
--   select grantee, privilege_type from information_schema.role_table_grants
--     where table_schema = 'public' and table_name = 'ranking_boards'
--       and grantee in ('anon', 'authenticated');
--   select has_table_privilege('anon', 'public.ranking_boards', 'select');

CREATE TABLE IF NOT EXISTS public.ranking_boards (
  -- epoch, arena_web, arena_agent, arena_chat, livebench or prices.
  board text PRIMARY KEY,
  -- The date of the source's data. Null until a first good fetch.
  as_of date,
  -- Last good fetch. A source that keeps failing stops moving this.
  fetched_at timestamptz,
  -- BoardReading[] or ModelPrice[] from _shared/model-rankings.ts.
  readings jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- The source's own release id (LiveBench), to fall back on.
  source_version text,
  -- Why the latest fetch failed or needs a look. Null when it was clean.
  last_error text
);

ALTER TABLE public.ranking_boards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ranking_boards FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.ranking_boards TO service_role;

-- Public read. last_error stays private.
CREATE OR REPLACE FUNCTION public.get_public_ranking_boards()
RETURNS TABLE (
  board text,
  as_of date,
  fetched_at timestamptz,
  readings jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT rb.board, rb.as_of, rb.fetched_at, rb.readings
  FROM public.ranking_boards rb
  WHERE rb.as_of IS NOT NULL
  ORDER BY rb.board;
$$;
REVOKE ALL ON FUNCTION public.get_public_ranking_boards() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_ranking_boards() TO anon, authenticated;

-- Cron row. The anon bearer is copied from an existing job, as in
-- 20260920212000. The scheduler token is read when the job runs, so it appears
-- neither here nor in cron.job, and a rotated token needs no change.
DO $$
DECLARE
  anon text;
  base text := 'https://trhmcunttvpmylcxjkbd.supabase.co/functions/v1/';
BEGIN
  SELECT substring(command FROM 'Bearer ([A-Za-z0-9_.-]+)') INTO anon
  FROM cron.job WHERE jobname = 'scrape-appstore-3x';
  IF anon IS NULL THEN
    RAISE EXCEPTION 'scrape-appstore-3x cron row missing; cannot derive anon bearer';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.scheduler_tokens WHERE id = 1) THEN
    RAISE EXCEPTION 'scheduler_tokens row id=1 missing';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sync-model-rankings-daily') THEN
    PERFORM cron.schedule(
      'sync-model-rankings-daily',
      '40 9 * * *',
      format(
        $cmd$
      SELECT net.http_post(
        url := %L,
        headers := jsonb_build_object('Content-Type','application/json','Authorization',%L),
        body := jsonb_build_object(
          'scheduler', 'pg_cron',
          'pipeline', 'sync-model-rankings',
          'token', (SELECT token FROM public.scheduler_tokens WHERE id = 1)
        )
      );
    $cmd$,
        base || 'sync-model-rankings',
        'Bearer ' || anon
      )
    );
  END IF;
END $$;
