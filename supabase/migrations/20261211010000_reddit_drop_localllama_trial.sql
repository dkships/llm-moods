-- Reddit: end the r/LocalLLaMA trial early (2026-12-10), David's call.
--
-- Its one trial run matched a tracked model in 5 of 20 posts and 1 of those
-- was relevant; the sub is mostly about self-hosted models. Dropping it
-- returns about $1.14 a month, which the Apify estimate needed: about $18.70
-- a month after this against a $20 ceiling. r/OpenAI stays on trial.
-- Applied to production 2026-12-10.

DELETE FROM public.scraper_config
WHERE scraper = 'scrape-reddit-apify' AND key = 'start_url'
  AND value = 'https://www.reddit.com/r/LocalLLaMA/new/';
