-- Post topics (2027-01-01): one plain reason per positive or negative post,
-- written by the label-topics edge function. The old complaint_category and
-- praise_category columns stay as they are.
--
-- scraped_posts is live (~119,000 rows), so send this to production one
-- statement at a time, in order. Each of the nine stands alone: none needs a
-- setting or a transaction from the one before, and each can be sent again.
--
--   1  columns                      quick; if it times out on the lock, resend
--   2  NOTIFY                       the API must know the columns before any edge
--                                   function that writes them is deployed
--   3  index for the queue          see below
--   4  index for the breakdown      see below
--   5  get_public_topic_breakdown   new
--   6  GRANT                        lets the site call 5
--   7  get_public_model_posts       replaced in one step
--   8  get_public_recent_chatter    replaced in one step
--   9  NOTIFY                       the API must know the new return columns
--
-- Statements 3 and 4 block writes to scraped_posts while they build. So on
-- production send both as CREATE INDEX CONCURRENTLY IF NOT EXISTS ..., each in a
-- call of its own: CONCURRENTLY is an error inside a transaction, which is why
-- the file does not use it. Once the indexes exist, 3 and 4 as written do nothing.
-- Then check that both came out valid. A concurrent build that failed leaves a
-- broken index behind, which IF NOT EXISTS accepts. Drop it and send it again:
--   SELECT indexrelid::regclass, indisvalid FROM pg_index
--   WHERE indexrelid::regclass::text LIKE '%scraped_posts_topic%';
--
-- The cron row that starts the spending is not here: see
-- 20270101216000_label_topics_cron.sql.

-- 1. Nullable columns with no default, so no row is rewritten. Gives up after
--    5 s instead of queueing every reader behind it. topic_attempts counts the
--    tries that gave no usable answer; null means none yet.
DO $do$
BEGIN
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE public.scraped_posts
    ADD COLUMN IF NOT EXISTS topic text,
    ADD COLUMN IF NOT EXISTS topic_version text,
    ADD COLUMN IF NOT EXISTS topic_attempts integer;
END
$do$;

-- 2.
NOTIFY pgrst, 'reload schema';

-- 3. Matches the filters and the order of loadUnlabelled() in
--    label-topics/index.ts.
CREATE INDEX IF NOT EXISTS idx_scraped_posts_topic_queue
  ON public.scraped_posts USING btree (topic_attempts ASC NULLS FIRST, posted_at DESC)
  WHERE topic IS NULL
    AND classification_status = 'classified'
    AND sentiment IN ('positive', 'negative');

-- 4. Lets the breakdown count from the index alone. Without one, the same kind
--    of count over 28 days read 11,876 buffers and took 2.9 s (measured
--    2027-01-01 on praise_category); public reads are cut off at 3 s.
CREATE INDEX IF NOT EXISTS idx_scraped_posts_topic_breakdown
  ON public.scraped_posts USING btree (posted_at)
  INCLUDE (model_id, sentiment, topic)
  WHERE classification_status = 'classified'
    AND sentiment IN ('positive', 'negative');

-- 5. Counts every relevant post of a sentiment, with or without a topic.
--    total_posts is all of them and untagged_posts the ones label-topics has not
--    sorted; both repeat on each row of a model and sentiment. The untagged
--    posts also come back as a row with a null topic, so the rows add up to
--    total_posts and a model whose posts are all unsorted still has a row.
--    no_reason and not_about_model are returned too: the site shows them as the
--    remainder, never as topics.
CREATE OR REPLACE FUNCTION public.get_public_topic_breakdown(p_days integer DEFAULT 28)
 RETURNS TABLE(model_slug text, sentiment text, topic text, posts integer, total_posts integer, untagged_posts integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH counted AS (
    SELECT sp.model_id, sp.sentiment, sp.topic, COUNT(*) AS posts
    FROM public.scraped_posts sp
    WHERE sp.classification_status = 'classified'
      AND sp.sentiment IN ('positive', 'negative')
      AND sp.posted_at > now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 28), 1), 28))
    GROUP BY sp.model_id, sp.sentiment, sp.topic
  )
  SELECT
    m.slug,
    c.sentiment,
    c.topic,
    c.posts::integer,
    (SUM(c.posts) OVER own)::integer,
    COALESCE(SUM(c.posts) FILTER (WHERE c.topic IS NULL) OVER own, 0)::integer
  FROM counted c
  JOIN public.models m ON m.id = c.model_id
  WINDOW own AS (PARTITION BY c.model_id, c.sentiment)
  ORDER BY m.slug, c.sentiment, c.topic IS NULL, c.posts DESC, c.topic;
$function$;

-- 6.
GRANT EXECUTE ON FUNCTION public.get_public_topic_breakdown(integer) TO anon, authenticated, service_role;

-- 7. The live definition with topic added at the end. A new return column needs
--    DROP + CREATE, which also drops the grants. One block, so the site never
--    asks for a function that is not there.
DO $do$
BEGIN
  DROP FUNCTION IF EXISTS public.get_public_model_posts(uuid, timestamp with time zone, integer);

  CREATE FUNCTION public.get_public_model_posts(p_model_id uuid, p_since timestamp with time zone, p_limit integer DEFAULT 25)
   RETURNS TABLE(id uuid, model_id uuid, source text, source_url text, title text, content text, translated_content text, original_language text, posted_at timestamp with time zone, sentiment text, complaint_category text, topic text)
   LANGUAGE sql
   STABLE SECURITY DEFINER
   SET search_path TO 'public'
  AS $function$
    SELECT
      sp.id,
      sp.model_id,
      sp.source,
      public.safe_public_url(sp.source_url),
      sp.title,
      sp.content,
      sp.translated_content,
      sp.original_language,
      sp.posted_at,
      sp.sentiment,
      sp.complaint_category,
      sp.topic
    FROM public.scraped_posts sp
    WHERE sp.model_id = p_model_id
      AND sp.classification_status = 'classified'
      AND sp.posted_at >= p_since
    ORDER BY sp.posted_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 1), 50);
  $function$;

  GRANT EXECUTE ON FUNCTION public.get_public_model_posts(uuid, timestamp with time zone, integer) TO anon, authenticated, service_role;
END
$do$;

-- 8. The live definition with sentiment and topic added at the end.
DO $do$
BEGIN
  DROP FUNCTION IF EXISTS public.get_public_recent_chatter(timestamp with time zone, integer);

  CREATE FUNCTION public.get_public_recent_chatter(page_cursor timestamp with time zone DEFAULT NULL::timestamp with time zone, page_size integer DEFAULT 25)
   RETURNS TABLE(id uuid, model_id uuid, model_name text, model_slug text, accent_color text, source text, source_url text, title text, content text, translated_content text, original_language text, posted_at timestamp with time zone, sentiment text, topic text)
   LANGUAGE sql
   STABLE SECURITY DEFINER
   SET search_path TO 'public'
  AS $function$
    SELECT
      sp.id,
      sp.model_id,
      m.name,
      m.slug,
      m.accent_color,
      sp.source,
      public.safe_public_url(sp.source_url),
      sp.title,
      sp.content,
      sp.translated_content,
      sp.original_language,
      sp.posted_at,
      sp.sentiment,
      sp.topic
    FROM public.scraped_posts sp
    JOIN public.models m ON m.id = sp.model_id
    WHERE sp.classification_status = 'classified'
      AND (page_cursor IS NULL OR sp.posted_at < page_cursor)
    ORDER BY sp.posted_at DESC
    LIMIT LEAST(GREATEST(COALESCE(page_size, 25), 1), 50);
  $function$;

  GRANT EXECUTE ON FUNCTION public.get_public_recent_chatter(timestamp with time zone, integer) TO anon, authenticated, service_role;
END
$do$;

-- 9.
NOTIFY pgrst, 'reload schema';
