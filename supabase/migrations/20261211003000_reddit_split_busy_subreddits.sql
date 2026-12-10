-- Reddit: read the four busy subreddits twice a day (2026-12-10).
--
-- One run a day takes each subreddit's 20 newest posts. On 2026-12-10 those
-- covered 2 h on r/ClaudeAI, 2.3 h on r/ClaudeCode, 2.7 h on r/GeminiAI and
-- 3 h on r/ChatGPT (9-12 h on r/codex, r/OpenAI and r/grok), so the day's
-- Reddit read for the busy four came from one slice of the clock. Over 56
-- days the share of negative posts differed by slot where both existed:
-- r/GeminiAI 55% at 00-06 UTC against 65% at 18-24, r/ClaudeCode 50% vs 58%.
--
-- A `split_subreddit` row makes the scraper take 10 posts in the 04:00 run and
-- 10 in a second run at 16:00 (scrape-reddit-apify 2026-12-10.2). Same posts a
-- day; the cost is one more actor start per split subreddit: 4 x $0.01 a day,
-- about $1.20 a month.
--
-- Deploy the scraper BEFORE applying this: older code ignores `slot` and would
-- run all subreddits in full a second time.
-- Applied to production 2026-12-10.

INSERT INTO public.scraper_config (scraper, key, value)
SELECT 'scrape-reddit-apify', 'split_subreddit', sub
FROM unnest(ARRAY['ClaudeAI', 'ChatGPT', 'ClaudeCode', 'GeminiAI']) sub
WHERE NOT EXISTS (
  SELECT 1 FROM public.scraper_config c
  WHERE c.scraper = 'scrape-reddit-apify' AND c.key = 'split_subreddit' AND c.value = sub
);

-- The second run reuses the daily job's command, token included, so no secret
-- appears here. The daily job kept its old name when it went to once a day.
DO $$
DECLARE
  second_cmd text;
BEGIN
  SELECT replace(command, '"pipeline":"scrape-reddit-apify"', '"pipeline":"scrape-reddit-apify","slot":"second"')
  INTO second_cmd
  FROM cron.job
  WHERE jobname = 'scrape-reddit-apify-3x';

  IF second_cmd IS NULL OR second_cmd NOT LIKE '%"slot":"second"%' THEN
    RAISE EXCEPTION 'could not derive the second-run command from scrape-reddit-apify-3x';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'scrape-reddit-apify-second') THEN
    PERFORM cron.schedule('scrape-reddit-apify-second', '0 16 * * *', second_cmd);
  END IF;
END $$;
