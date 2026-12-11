-- Get the X leaker icedritual into the rumors radar (2026-12-11).
--
-- The account posts a version and a day and nothing else, hours before a
-- launch: "Fable 5.2 launching in 35 minutes" (2026-11-09), "6.2-Astra and
-- 6.2-Sol today :)" (11-17), "6.3-Astra today :)" (12-11). All three were
-- right. None could reach the radar:
--   1. scrape-twitter dropped "6.3-Astra today :)" as under 20 characters,
--      and "Astra" alone matches no model without a context word.
--   2. get_rumor_candidates only returns posts that match the leak lexicon,
--      and "today" is not in it (adding it would match most of the table).
--
-- Fix 1 is a `trusted_handle` config row, read by scrape-twitter from code
-- version 2026-12-11.1: those authors' posts skip the length and news-share
-- checks and match a codename with no context word. Add a row to trust
-- another account; no redeploy.
--
-- Fix 2 is get_leaker_candidates: unchecked posts by the handles the caller
-- passes (aggregate-rumors sends TRACKED_LEAKER_HANDLES), whatever their
-- wording. Without an index it read every unchecked post of the window
-- (10,536 rows, 2.2 s); the partial index below brings it to 78 ms. The
-- function repeats the index predicate, fixed date floor included, so the
-- planner can use it. The floor is always older than the 10-day window.
-- Applied to production 2026-12-11 (index built CONCURRENTLY there).

CREATE INDEX IF NOT EXISTS idx_scraped_posts_leaker_candidates
  ON public.scraped_posts USING btree (lower(author_handle), posted_at DESC)
  WHERE rumor_checked_at IS NULL
    AND source_url IS NOT NULL
    AND author_handle IS NOT NULL
    AND posted_at >= '2026-11-28 00:00:00+00'::timestamptz;

-- A lane of his own (the seventh). In the shared roundup lane his morning
-- post was crowded out by chattier accounts: the first run on the new code
-- still returned nothing from him, the first run with this lane returned it.
-- He has posted 9 times in all, so the lane costs at most apidojo's
-- 50-tweet query minimum, $0.02 a run.
INSERT INTO public.scraper_config (scraper, key, value)
SELECT 'scrape-twitter', 'search_term', 'from:icedritual -filter:retweets'
WHERE NOT EXISTS (
  SELECT 1 FROM public.scraper_config
  WHERE scraper = 'scrape-twitter' AND key = 'search_term'
    AND value = 'from:icedritual -filter:retweets'
);

INSERT INTO public.scraper_config (scraper, key, value)
SELECT 'scrape-twitter', 'trusted_handle', 'icedritual'
WHERE NOT EXISTS (
  SELECT 1 FROM public.scraper_config
  WHERE scraper = 'scrape-twitter' AND key = 'trusted_handle' AND value = 'icedritual'
);

CREATE OR REPLACE FUNCTION public.get_leaker_candidates(p_handles text[], p_limit integer DEFAULT 50)
RETURNS TABLE (
  id uuid,
  source text,
  source_url text,
  title text,
  content text,
  posted_at timestamptz,
  score integer,
  author_handle text,
  author_verified boolean,
  author_followers integer,
  quoted_status_id text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '45s'
AS $$
  SELECT d.id, d.source, d.source_url, d.title, d.content, d.posted_at, d.score,
         d.author_handle, d.author_verified, d.author_followers, d.quoted_status_id
  FROM (
    SELECT DISTINCT ON (sp.source_url)
      sp.id, sp.source, sp.source_url, sp.title, sp.content, sp.posted_at, sp.score,
      sp.author_handle, sp.author_verified, sp.author_followers, sp.quoted_status_id
    FROM public.scraped_posts sp
    WHERE sp.rumor_checked_at IS NULL
      AND sp.source_url IS NOT NULL
      AND sp.author_handle IS NOT NULL
      AND sp.posted_at >= '2026-11-28 00:00:00+00'::timestamptz
      AND lower(sp.author_handle) = ANY (p_handles)
      AND sp.posted_at >= now() - interval '10 days'
    ORDER BY sp.source_url, sp.posted_at DESC
  ) d
  ORDER BY d.posted_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
$$;

REVOKE ALL ON FUNCTION public.get_leaker_candidates(text[], integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_leaker_candidates(text[], integer) TO service_role;
