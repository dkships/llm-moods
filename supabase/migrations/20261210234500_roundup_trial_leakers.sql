-- Trial two accounts in the leaker/press roundup lane (2026-12-10).
--
-- 120-day audit of this pipeline's own rows (2026-08-12 to 2026-12-10):
-- no untracked X account both made repeated claims and was early on a model
-- that shipped; the search lanes sample too few of any one account to show
-- it. Two accounts are cited by other posters as the original source:
--   legit_api   cited twice (11-29, 12-03) for the Opus Next / Opus 5.6
--               checkpoint claims behind two cards open on the radar
--   chetaslua   cited in 3 posts by 2 authors; traced the anonymous
--               OpenRouter model Ox Alpha to Zhipu from a stack trace
--               (2026-08-22, reported by implicator.ai)
-- Neither joins TRACKED_LEAKER_HANDLES, so a post of theirs cannot open a
-- rumor card alone; it needs a second independent source like any other
-- untracked account. The lane used about 14 of its 100-tweet floor per run,
-- so cost is unchanged. 425 of roughly 512 characters.
-- Re-audit around 2027-01-09: keep an account only if it has rumor claims
-- and was early on something that shipped; drop it otherwise.
-- Applied to production 2026-12-10.

UPDATE public.scraper_config
SET value = replace(value, 'from:lyraxana)', 'from:lyraxana OR from:legit_api OR from:chetaslua)')
WHERE scraper = 'scrape-twitter' AND key = 'search_term'
  AND value LIKE '%from:lyraxana) OR ((from:axios%'
  AND value NOT LIKE '%from:legit_api%';
