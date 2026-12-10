-- Twitter/X: back to apidojo/tweet-scraper (2026-12-10).
--
-- xquik/x-tweet-scraper stopped delivering. Average tweets per run by week:
-- 250 (11-16), 246 (11-23), 196 (11-30), 37 (12-07), with runs of 0. Its runs
-- ended "5 targets failed before the end" or hit our 180 s timeout, and were
-- still recorded as success. Its changelog for 11-24 says a run now waits out
-- a "busy answer from Xquik" instead of retrying at once, which fits runs that
-- went from seconds to 88-173 s.
-- Same query set, minutes apart on 2026-12-10:
--   xquik   16:06 UTC  113 tweets, 88 s, 2 of 5 lanes empty
--   apidojo 22:59 UTC  250 tweets,  8 s, all four models and the roundup lane
-- Cost: $0.0004 a tweet against $0.00015, about $6 a month at 500 tweets a
-- day against $2.25. Both actors are in ACTOR_EVENT_PRICES and the scraper
-- builds either input, so this is config only.
-- To retry xquik later, set the value back and trigger one run.
-- Applied to production 2026-12-10.

UPDATE public.scraper_config
SET value = 'apidojo/tweet-scraper'
WHERE scraper = 'scrape-twitter' AND key = 'actor_id' AND value = 'xquik/x-tweet-scraper';
