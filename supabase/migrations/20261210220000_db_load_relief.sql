-- Database load relief (2026-12-10), after Lovable's "database under high
-- load" notice. No behaviour change: same rows, same results, fewer buffers.
-- Measurements and the full story are in OPERATIONS-HISTORY.md.
-- Applied to production 2026-12-10 (the indexes were built CONCURRENTLY there).

-- 1. One covering index for every read that walks scraped_posts by posted_at
--    and needs only scoring columns: the aggregate-vibes page reads,
--    get_landing_vibes, get_trending_complaints, get_complaint_breakdown and
--    get_source_breakdown. They become index-only scans.
--    aggregate-vibes page read: 5,499 -> 109 buffers (217 ms -> 2 ms).
CREATE INDEX IF NOT EXISTS idx_scraped_posts_posted_at_covering
  ON public.scraped_posts USING btree (posted_at)
  INCLUDE (model_id, classification_status, source, sentiment, complaint_category,
           confidence, score, content_type, created_at);

-- 2. Index-only scans need a current visibility map, and the defaults vacuum
--    this table only after ~23k inserts (about three weeks), so the newest
--    rows, the ones every query wants, were never all-visible. Vacuum after
--    500 inserts or 2% dead rows instead; it is an 88 MB table.
ALTER TABLE public.scraped_posts SET (
  autovacuum_vacuum_insert_scale_factor = 0,
  autovacuum_vacuum_insert_threshold = 500,
  autovacuum_vacuum_scale_factor = 0.02,
  autovacuum_analyze_scale_factor = 0.02
);

-- 3. cleanup-stuck-scraper-runs (every 30 min) read all of scraper_runs to
--    find the rare row still marked running.
CREATE INDEX IF NOT EXISTS idx_scraper_runs_running
  ON public.scraper_runs USING btree (started_at)
  WHERE (status = 'running');

-- 4. The hourly watchdog's queue-health check read the whole table (27,306
--    buffers, 2.0 s). Every aggregate filters on pending/retry/failed, so
--    restricting the scan to those states is equivalent and uses the status
--    index (18 buffers).
CREATE OR REPLACE FUNCTION public.get_classification_queue_health()
 RETURNS TABLE(queued integer, retrying integer, failed integer, oldest_queued_at timestamp with time zone, next_attempt_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    CASE
      WHEN pending_count = 0 THEN 0
      WHEN pending_count < 50 THEN 1
      WHEN pending_count < 500 THEN 50
      ELSE 500
    END::integer AS queued,
    CASE
      WHEN retry_count = 0 THEN 0
      WHEN retry_count < 50 THEN 1
      WHEN retry_count < 500 THEN 50
      ELSE 500
    END::integer AS retrying,
    CASE
      WHEN failed_count = 0 THEN 0
      WHEN failed_count < 50 THEN 1
      WHEN failed_count < 500 THEN 50
      ELSE 500
    END::integer AS failed,
    CASE WHEN pending_count + retry_count > 0 THEN oldest_pending_at ELSE NULL END AS oldest_queued_at,
    CASE WHEN pending_count + retry_count > 0 THEN next_pending_at ELSE NULL END AS next_attempt_at
  FROM (
    SELECT
      COUNT(*) FILTER (WHERE classification_status = 'pending')::integer AS pending_count,
      COUNT(*) FILTER (WHERE classification_status = 'retry')::integer AS retry_count,
      COUNT(*) FILTER (WHERE classification_status = 'failed')::integer AS failed_count,
      MIN(created_at) FILTER (WHERE classification_status IN ('pending', 'retry')) AS oldest_pending_at,
      MIN(next_classification_at) FILTER (WHERE classification_status IN ('pending', 'retry')) AS next_pending_at
    FROM public.scraped_posts
    -- Every aggregate above filters on these three states, so restricting the
    -- scan to them is equivalent and lets it use the status index instead of
    -- reading the whole table (27k buffers -> ~20).
    WHERE classification_status IN ('pending', 'retry', 'failed')
  ) counts;
$function$;

-- 5. Neither log table cleans itself. The pg_net worker does not report tuple
--    statistics, so autovacuum never runs on net._http_response (106 MB for
--    213 rows after 80 days), and pg_cron never prunes its run log (187 MB).
--    cron.schedule upserts by job name, so this is safe to re-run.
SELECT cron.schedule(
  'vacuum-pg-net-responses-daily',
  '30 9 * * *',
  'VACUUM (ANALYZE) net._http_response'
);

SELECT cron.schedule(
  'prune-cron-run-log-daily',
  '35 9 * * *',
  $$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '14 days'$$
);
