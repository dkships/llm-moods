-- Rumor candidates without the hourly regex sweep (2026-12-10).
--
-- get_rumor_candidates ran its leak-lexicon regex over every unchecked post
-- of the last 10 days on each hourly run: 9,879 rows, 9,625 of them already
-- scanned an hour earlier, 4.8 s of database CPU a call. Only posts that
-- reach the extractor get rumor_checked_at, so the non-matches were re-read
-- until they aged out.
--
-- A partial index now holds only the unchecked posts that match the lexicon.
-- Postgres evaluates the regex once, when a row is written, and the function
-- reads the index: 4,800 ms -> 12 ms, same rows returned.
--
-- CHANGING THE LEXICON: the regex below appears twice and both copies must
-- stay identical. Drop and recreate the index with the new regex in the same
-- migration as the function. If they drift, the planner ignores the index
-- and the function is slow again but still correct.
--
-- concat_ws() became COALESCE || because an index predicate must be
-- immutable. The two differ only by a leading or trailing space when title
-- or content is NULL, and the regex has no ^ or $ anchors: 823 of 10,673
-- posts in the window matched under both forms, 0 differed.
--
-- The fixed date is the index floor: it keeps the build to recent rows and is
-- always older than the 10-day window.
-- Applied to production 2026-12-10 (index built CONCURRENTLY there).

CREATE INDEX IF NOT EXISTS idx_scraped_posts_rumor_candidates
  ON public.scraped_posts USING btree (posted_at DESC)
  WHERE rumor_checked_at IS NULL
    AND source_url IS NOT NULL
    AND posted_at >= '2026-11-28 00:00:00+00'::timestamptz
    AND (COALESCE(title, '') || ' ' || COALESCE(content, '')) ~* 'leaked?|spotted|sighting|model[- ]?string|model[- ]?id|api string|sitemap|changelog|stealth|cloaked|codename|arena|checkpoint|feature[- ]?flag|model selector|config(?:uration)?[- ]?string|incoming|in testing|internal(?:ly)? test(?:ed|ing)|early access|private (?:beta|preview)|limited (?:access|preview)|\yEAP\y|\yETA\y|canary|red[- ]?team(?:ed|ing)?|imminent|dropping|drops? (?:next|this)|rolling out|rolls? out|release date|prepar(?:ing|ations?) (?:to|for) launch|wider launch|testing ahead of (?:the )?(?:wider|public|general) launch|enterprise partners? for testing|launch(?:ed)? for .{0,80}testing|coming (?:soon|next|this)|(?:next|this) (?:week|month)|any day now|scheduled|delayed|pushed back|slipped|postponed|stalled|no longer (?:releas|launch|drop)|give us until|returning|re-?added?|brought back|back out|reinstat|restored?|\ysus\y|rumou?red?|now (?:available|live|out|powering)|is (?:now )?(?:available|live)|is now (?:the )?(?:default|preferred) model|general availability|generally available|released today|launched today|out now|shipped today|available (?:starting today|to everyone|to all|for everyone|now in the api|in the api now)|rolling out to (?:everyone|all users|all)|(?:today,? )?we(?:''re|’re| are) launching|you can (?:now )?(?:use|try|access) it (?:now|today)';

CREATE OR REPLACE FUNCTION public.get_rumor_candidates(p_limit integer DEFAULT 200)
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
    FROM (
      SELECT sp2.id, sp2.source, sp2.source_url, sp2.title, sp2.content, sp2.posted_at, sp2.score,
             sp2.author_handle, sp2.author_verified, sp2.author_followers, sp2.quoted_status_id
      FROM public.scraped_posts sp2
      WHERE sp2.rumor_checked_at IS NULL
        AND sp2.posted_at >= now() - interval '10 days'
        AND sp2.source_url IS NOT NULL
        -- The next two lines repeat the predicate of
        -- idx_scraped_posts_rumor_candidates word for word, so the planner
        -- reads only posts that already matched the lexicon. The fixed date
        -- is that index's floor and is always older than the 10-day window.
        AND sp2.posted_at >= '2026-11-28 00:00:00+00'::timestamptz
        AND (COALESCE(sp2.title, '') || ' ' || COALESCE(sp2.content, '')) ~* 'leaked?|spotted|sighting|model[- ]?string|model[- ]?id|api string|sitemap|changelog|stealth|cloaked|codename|arena|checkpoint|feature[- ]?flag|model selector|config(?:uration)?[- ]?string|incoming|in testing|internal(?:ly)? test(?:ed|ing)|early access|private (?:beta|preview)|limited (?:access|preview)|\yEAP\y|\yETA\y|canary|red[- ]?team(?:ed|ing)?|imminent|dropping|drops? (?:next|this)|rolling out|rolls? out|release date|prepar(?:ing|ations?) (?:to|for) launch|wider launch|testing ahead of (?:the )?(?:wider|public|general) launch|enterprise partners? for testing|launch(?:ed)? for .{0,80}testing|coming (?:soon|next|this)|(?:next|this) (?:week|month)|any day now|scheduled|delayed|pushed back|slipped|postponed|stalled|no longer (?:releas|launch|drop)|give us until|returning|re-?added?|brought back|back out|reinstat|restored?|\ysus\y|rumou?red?|now (?:available|live|out|powering)|is (?:now )?(?:available|live)|is now (?:the )?(?:default|preferred) model|general availability|generally available|released today|launched today|out now|shipped today|available (?:starting today|to everyone|to all|for everyone|now in the api|in the api now)|rolling out to (?:everyone|all users|all)|(?:today,? )?we(?:''re|’re| are) launching|you can (?:now )?(?:use|try|access) it (?:now|today)'
      ORDER BY sp2.posted_at DESC
      LIMIT 1000
    ) sp
    ORDER BY sp.source_url, sp.posted_at DESC
  ) d
  ORDER BY d.posted_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
$$;

REVOKE ALL ON FUNCTION public.get_rumor_candidates(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_rumor_candidates(integer) TO service_role;
