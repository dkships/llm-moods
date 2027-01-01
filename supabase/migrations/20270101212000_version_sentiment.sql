-- Sentiment by exact version ("Claude Opus 5.6", "GPT-6.3 Astra"), for the
-- model pages. One small table of results, refreshed once a day, so a public
-- request never runs the text search (0.5 to 1.4 s on 28 days of posts).
--
-- What counts (each rule was checked on live posts on 2027-01-01):
--   * the last 28 full Pacific days, confidence 0.65 and up, no GitHub issues;
--   * posts that name exactly one version of the model they are scored against.
--     In a hand check of 50 posts picked this way, all 50 had the right version
--     and 48 held an opinion about it;
--   * posts from the release day on. 90 of the 377 posts that name only Opus
--     5.6 were written before it launched;
--   * one post per author per day. Reddit and the App Store give no author, so
--     each of their posts counts.
--
-- On a launch: add a row to model_versions in a new migration, in the same
-- commit as the launch entry in src/data/vendor-events.ts. The test reads the
-- rows of every migration and fails when a launch has none.
--
-- Safe to re-run.

-- 1. The versions we look for. `pattern` is a Postgres regular expression run
--    on lowercased text. \y is a word edge.
CREATE TABLE IF NOT EXISTS public.model_versions (
  model_slug  text NOT NULL REFERENCES public.models (slug),
  label       text NOT NULL,
  pattern     text NOT NULL,
  released_on date NOT NULL,
  PRIMARY KEY (model_slug, label)
);
ALTER TABLE public.model_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.model_versions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.model_versions TO service_role;

-- Every release since September 2026. Dates match src/data/vendor-events.ts.
-- Gemini 4 Carbon uses its general release, not the October preview. Grok 5 is
-- a beta that people apply for.
INSERT INTO public.model_versions (model_slug, label, pattern, released_on) VALUES
  ('claude',  'Claude Fable 5.1',  '\yfable[ -]?5\.1\y',  '2026-09-01'),
  ('claude',  'Claude Opus 5.5',   '\yopus[ -]?5\.5\y',   '2026-09-22'),
  ('claude',  'Claude Sonnet 5.5', '\ysonnet[ -]?5\.5\y', '2026-09-28'),
  ('claude',  'Claude Haiku 5.5',  '\yhaiku[ -]?5\.5\y',  '2026-10-07'),
  ('claude',  'Claude Fable 5.2',  '\yfable[ -]?5\.2\y',  '2026-11-09'),
  ('claude',  'Claude Opus 5.6',   '\yopus[ -]?5\.6\y',   '2026-12-21'),
  ('claude',  'Claude Sonnet 5.6', '\ysonnet[ -]?5\.6\y', '2026-12-21'),
  ('chatgpt', 'GPT-6 Astra',   '\y(?:chat)?gpt[ -]?6[ -]astra\y', '2026-09-03'),
  ('chatgpt', 'GPT-6 Sol',     '\y(?:chat)?gpt[ -]?6[ -]sol\y',   '2026-09-22'),
  ('chatgpt', 'GPT-6 Luna',    '\y(?:chat)?gpt[ -]?6[ -]luna\y',  '2026-09-22'),
  ('chatgpt', 'GPT-6.1 Sol',   '\y(?:(?:chat)?gpt[ -]?)?6\.1[ -]sol\y|\ysol[ -]6\.1\y',     '2026-09-29'),
  ('chatgpt', 'GPT-6.1 Terra', '\y(?:(?:chat)?gpt[ -]?)?6\.1[ -]terra\y|\yterra[ -]6\.1\y', '2026-10-26'),
  ('chatgpt', 'GPT-6.2 Astra', '\y(?:(?:chat)?gpt[ -]?)?6\.2[ -]astra\y|\yastra[ -]6\.2\y', '2026-11-17'),
  ('chatgpt', 'GPT-6.2 Sol',   '\y(?:(?:chat)?gpt[ -]?)?6\.2[ -]sol\y|\ysol[ -]6\.2\y',     '2026-11-17'),
  -- Astra is the only GPT-6.3, so a bare "GPT-6.3" means it.
  ('chatgpt', 'GPT-6.3 Astra',
   '\y(?:(?:chat)?gpt[ -]?)?6\.3[ -]astra\y|\yastra[ -]6\.3\y|\y(?:chat)?gpt[ -]?6\.3\y(?![ -](?:sol|terra|luna))',
   '2026-12-11'),
  ('gemini',  'Gemini 3.8 Flash',  '\ygemini[ -]?3\.8[ -]flash\y(?![ -]cyber)', '2026-09-02'),
  ('gemini',  'Gemini 4 Argon',    '\y(?:gemini[ -]?)?(?:4[ -]?)?argon\y',      '2026-10-13'),
  ('gemini',  'Gemini 4 Carbon',   '\y(?:gemini[ -]?)?(?:4[ -]?)?carbon\y',     '2026-11-10'),
  ('gemini',  'Gemini 4 Hydrogen', '\y(?:gemini[ -]?)?(?:4[ -]?)?hydrogen\y',   '2026-11-12'),
  -- Not "Neon 2" or "Neon Next", the names of a model that has not launched.
  ('gemini',  'Gemini 4 Neon',     '\y(?:gemini[ -]?)?(?:4[ -]?)?neon\y(?![ -](?:2|next)\y)', '2026-11-18'),
  ('gemini',  'Gemini Titanium',   '\y(?:gemini[ -]?)?(?:4[ -]?)?titanium\y',   '2026-12-16'),
  ('gemini',  'Gemini Helium',     '\y(?:gemini[ -]?)?(?:4[ -]?)?helium\y',     '2026-12-18'),
  ('grok',    'Grok 4.7',          '\ygrok[ -]?4\.7\y',                         '2026-09-21'),
  ('grok',    'Grok 5',            '\ygrok[ -]?5\y(?!\.[0-9])',                 '2026-12-31')
ON CONFLICT (model_slug, label) DO UPDATE
  SET pattern = EXCLUDED.pattern,
      released_on = EXCLUDED.released_on;

-- 2. The latest results. `since` is the first day counted: the start of the
--    window, or the release day when that is later.
CREATE TABLE IF NOT EXISTS public.version_sentiment (
  model_slug    text NOT NULL,
  version_label text NOT NULL,
  released_on   date NOT NULL,
  posts         integer NOT NULL,
  positive      integer NOT NULL,
  negative      integer NOT NULL,
  since         date NOT NULL,
  computed_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (model_slug, version_label)
);
ALTER TABLE public.version_sentiment ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.version_sentiment FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.version_sentiment TO service_role;

-- 3. The daily refresh. It stores every version with at least one post; the
--    public function below decides what to show.
CREATE OR REPLACE FUNCTION public.refresh_version_sentiment()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '60s'
AS $$
DECLARE
  c_zone           CONSTANT text := 'America/Los_Angeles';
  c_window_days    CONSTANT integer := 28;
  c_min_confidence CONSTANT double precision := 0.65;
  -- "5.5 and 5.6", "6.2/6.3": two versions named with one word.
  c_number_pair    CONSTANT text := '[0-9]\.[0-9]\s*(?:,|/|&|and|or|to|vs\.?|than)\s*[0-9]\.[0-9]\y';
  v_today date := (now() AT TIME ZONE c_zone)::date;
  v_from  date := v_today - c_window_days;
  v_rows  integer;
BEGIN
  WITH any_version (model_slug, pattern) AS (
    -- Any numbered version, including ones with no row above (Opus 4.8).
    VALUES
      ('claude',  '\y(?:opus|sonnet|haiku|fable|mythos)[ -]?[0-9]'),
      ('chatgpt', '\y(?:chat)?gpt[ -]?[0-9]|\y(?:astra|sol|terra|luna)[ -][0-9]\.[0-9]'),
      ('gemini',  '\ygemini[ -]?[0-9]\.[0-9]|\ygemini[ -]?[1-3]\y|\ygemini[ -]?[0-9][ -](?:pro|flash|ultra)\y'),
      ('grok',    '\ygrok[ -]?[0-9]')
  ),
  -- MATERIALIZED builds each text once. Without it Postgres rebuilt the text for
  -- every pattern, and the query took 5.5 s instead of 0.7 s.
  posts AS MATERIALIZED (
    SELECT sp.id, m.slug AS model_slug, sp.sentiment, sp.source, sp.author_handle, sp.posted_at,
           (sp.posted_at AT TIME ZONE c_zone)::date AS posted_day,
           lower(coalesce(sp.title, '') || ' ' || coalesce(sp.translated_content, sp.content, '')) AS body
    FROM scraped_posts sp
    JOIN models m ON m.id = sp.model_id
    WHERE sp.classification_status = 'classified'
      AND sp.sentiment IN ('positive', 'negative', 'neutral')
      AND sp.confidence >= c_min_confidence
      AND sp.source <> 'github'
      AND sp.posted_at >= v_from::timestamp AT TIME ZONE c_zone
      AND sp.posted_at < v_today::timestamp AT TIME ZONE c_zone
  ),
  named AS (
    -- `rest` is the post without this version's name, so any version still in
    -- it is a different one.
    SELECT p.*, v.label, v.released_on,
           regexp_replace(p.body, v.pattern, ' ', 'g') AS rest,
           count(*) OVER (PARTITION BY p.id) AS versions_named
    FROM posts p
    JOIN model_versions v ON v.model_slug = p.model_slug AND p.body ~ v.pattern
  ),
  counted AS (
    SELECT DISTINCT ON (n.model_slug, n.label, n.source, coalesce(n.author_handle, n.id::text), n.posted_day)
           n.model_slug, n.label, n.released_on, n.sentiment
    FROM named n
    JOIN any_version a ON a.model_slug = n.model_slug
    WHERE n.versions_named = 1
      AND n.rest !~ a.pattern
      AND n.body !~ c_number_pair
      AND n.posted_day >= n.released_on
    ORDER BY n.model_slug, n.label, n.source, coalesce(n.author_handle, n.id::text), n.posted_day,
             n.posted_at, n.id
  )
  INSERT INTO version_sentiment AS vs
    (model_slug, version_label, released_on, posts, positive, negative, since, computed_at)
  SELECT c.model_slug, c.label, c.released_on,
         count(*),
         count(*) FILTER (WHERE c.sentiment = 'positive'),
         count(*) FILTER (WHERE c.sentiment = 'negative'),
         greatest(c.released_on, v_from),
         now()
  FROM counted c
  GROUP BY c.model_slug, c.label, c.released_on
  ON CONFLICT (model_slug, version_label) DO UPDATE
    SET released_on = EXCLUDED.released_on,
        posts       = EXCLUDED.posts,
        positive    = EXCLUDED.positive,
        negative    = EXCLUDED.negative,
        since       = EXCLUDED.since,
        computed_at = EXCLUDED.computed_at;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  -- Versions nobody named in this window.
  DELETE FROM version_sentiment WHERE computed_at < now();

  RETURN v_rows;
END;
$$;
REVOKE ALL ON FUNCTION public.refresh_version_sentiment() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_version_sentiment() TO service_role;

-- 4. Public read: every version released in the last 60 days that somebody
--    named, plus each model's newest release however old it is. At 100 posts the
--    share positive is good to about 10 points either way, so below that the
--    counts are null and only `posts` comes back. Newest version first, never by
--    score. If the daily refresh stops, the rows disappear after three days
--    instead of going quietly out of date.
CREATE OR REPLACE FUNCTION public.get_public_version_sentiment()
RETURNS TABLE (
  model_slug    text,
  version_label text,
  released_on   date,
  posts         integer,
  positive      integer,
  negative      integer,
  since         date
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT vs.model_slug, vs.version_label, vs.released_on, vs.posts,
         CASE WHEN vs.posts >= 100 THEN vs.positive END,
         CASE WHEN vs.posts >= 100 THEN vs.negative END,
         vs.since
  FROM public.version_sentiment vs
  WHERE vs.computed_at > now() - interval '3 days'
    AND (
      vs.released_on >= (now() AT TIME ZONE 'America/Los_Angeles')::date - 60
      OR vs.released_on = (
        SELECT max(mv.released_on) FROM public.model_versions mv WHERE mv.model_slug = vs.model_slug
      )
    )
  ORDER BY vs.model_slug, vs.released_on DESC, vs.version_label;
$$;
REVOKE ALL ON FUNCTION public.get_public_version_sentiment() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_version_sentiment() TO anon, authenticated, service_role;

-- 5. Daily at 13:25 UTC: after the 12:00 UTC scrapes that complete the Pacific
--    day before, and clear of the :17, :20, :40 and :50 jobs. Plain SQL, so no
--    edge function or key is involved. The time limit is set here as well
--    because one set on the function does not stop a statement already running.
--    cron.schedule upserts by name.
SELECT cron.schedule(
  'refresh-version-sentiment-daily',
  '25 13 * * *',
  $$SET statement_timeout = '60s'; SELECT public.refresh_version_sentiment();$$
);

NOTIFY pgrst, 'reload schema';

-- 6. Fill the table now, so the page does not wait for tomorrow's run.
SELECT public.refresh_version_sentiment();
