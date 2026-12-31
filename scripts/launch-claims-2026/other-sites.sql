-- Counts behind other-sites.csv: X, Reddit, Bluesky and App Store posts, labeled by this site's own classifier.
-- Read-only, run against the production database on 2026-12-31. Launches before 2026-09-28 are not covered.
WITH L(k,d1,rx) AS (VALUES
  ('Sonnet 5.5',DATE '2026-09-28','sonnet[ -]?5\.5'),
  ('GPT-6.1 Sol',DATE '2026-09-29','6\.1[ -]?sol|gpt[ -]?6\.1(?![ -]?terra)'),
  ('Haiku 5.5',DATE '2026-10-07','haiku[ -]?5\.5'),
  ('Gemini 4 Argon',DATE '2026-10-13','\margon\M'),
  ('GPT-6.1 Terra',DATE '2026-10-26','6\.1[ -]?terra'),
  ('Fable 5.2',DATE '2026-11-09','fable[ -]?5\.2'),
  ('Gemini 4 Carbon',DATE '2026-11-10','gemini[ -]?(4[ -]?)?carbon|\m4 carbon\M'),
  ('Gemini 4 Hydrogen',DATE '2026-11-12','gemini[ -]?(4[ -]?)?hydrogen|\m4 hydrogen\M'),
  ('GPT-6.2 Astra + Sol',DATE '2026-11-17','(gpt|chatgpt|codex)[ -]?6\.2|6\.2[ -]?(astra|sol)|astra[ -]?6\.2'),
  ('Gemini 4 Neon',DATE '2026-11-18','gemini[ -]?(4[ -]?)?neon|\m4 neon\M'),
  ('GPT-6.3 Astra',DATE '2026-12-11','(gpt|chatgpt|codex)[ -]?6\.3|6\.3[ -]?astra|astra[ -]?6\.3')),
P AS (
  SELECT DISTINCT ON (L.k,p.source_url) L.k,L.d1,p.sentiment,
    ((p.posted_at AT TIME ZONE 'America/Los_Angeles')::date-L.d1) o
  FROM L
  JOIN scraped_posts p ON coalesce(p.title,'')||' '||coalesce(p.content,'') ~* L.rx
  JOIN models m ON m.id=p.model_id AND m.slug=CASE
    WHEN L.k ~ '^(Opus|Sonnet|Fable|Haiku)' THEN 'claude' WHEN L.k LIKE 'GPT%' THEN 'chatgpt' ELSE 'gemini' END
  WHERE p.posted_at >= '2026-09-28' AND p.sentiment IS NOT NULL AND p.source<>'hackernews'
    AND coalesce(p.author_handle,'') !~* 'xmirror|selfhosted\.social|xchatter|mirr'
    AND (p.posted_at AT TIME ZONE 'America/Los_Angeles')::date < DATE '2026-12-31'
  ORDER BY L.k,p.source_url,p.created_at)
SELECT k,d1,
  count(*) FILTER (WHERE o BETWEEN 0 AND 2 AND sentiment='positive') positive_days_1_3,
  count(*) FILTER (WHERE o BETWEEN 0 AND 2 AND sentiment='negative') negative_days_1_3,
  count(*) FILTER (WHERE o BETWEEN 7 AND 13 AND sentiment='positive') positive_days_8_14,
  count(*) FILTER (WHERE o BETWEEN 7 AND 13 AND sentiment='negative') negative_days_8_14
FROM P GROUP BY 1,2 ORDER BY 2;
