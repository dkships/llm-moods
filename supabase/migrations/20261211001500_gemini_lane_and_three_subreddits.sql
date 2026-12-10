-- Thicken the non-App-Store read for Gemini and widen Reddit (2026-12-10).
--
-- Eval on 2026-12-10 (OPERATIONS-HISTORY): App Store reviews were 45% of
-- Gemini's relevant posts over 28 days; X gave it 9.5 relevant a day from a
-- lane shared with Claude, Reddit 9.4 from one subreddit.
--
-- 1. X: Gemini gets its own lane, as Grok did on 2026-09-20. Product terms
--    only; bare "gemini" also matches horoscopes and the crypto exchange.
--    Six lanes at apidojo's 50-tweet floor is 300 tweets a run, so max_items
--    goes 250 -> 300 ($0.12 a run, under the $0.15 cap; about +$1.20 a month).
-- 2. Reddit: r/Bard (Gemini's older community, mapped to gemini in the
--    scraper) plus a trial of r/OpenAI and r/LocalLLaMA, cross-model
--    communities to offset the support-forum skew of the vendor subs
--    (r/grok 73% negative, r/ChatGPT 63%). About +$0.84 a month each.
--    Re-check around 2026-12-24: drop a trial sub under 30% relevant.
-- Applied to production 2026-12-10.

INSERT INTO public.scraper_config (scraper, key, value)
SELECT 'scrape-reddit-apify', 'start_url', u
FROM unnest(ARRAY[
  'https://www.reddit.com/r/Bard/new/',
  'https://www.reddit.com/r/OpenAI/new/',
  'https://www.reddit.com/r/LocalLLaMA/new/'
]) u
WHERE NOT EXISTS (
  SELECT 1 FROM public.scraper_config c
  WHERE c.scraper = 'scrape-reddit-apify' AND c.key = 'start_url' AND c.value = u
);

UPDATE public.scraper_config
SET value = '("claude" OR "claude ai" OR "claude code") lang:en -filter:retweets'
WHERE scraper = 'scrape-twitter' AND key = 'search_term'
  AND value = '("claude" OR "claude ai" OR "claude code" OR "gemini" OR "google gemini" OR "gemini ai") lang:en -filter:retweets';

INSERT INTO public.scraper_config (scraper, key, value)
SELECT 'scrape-twitter', 'search_term',
       '("gemini 4" OR "gemini neon" OR "google gemini" OR "gemini ai" OR "gemini app" OR "gemini pro" OR "gemini flash" OR "gemini ultra" OR "gemini 3.8" OR "gemini cli" OR "gemini deep think") lang:en -filter:retweets'
WHERE NOT EXISTS (
  SELECT 1 FROM public.scraper_config
  WHERE scraper = 'scrape-twitter' AND key = 'search_term' AND value LIKE '("gemini 4" OR%'
);

UPDATE public.scraper_config
SET value = '300'
WHERE scraper = 'scrape-twitter' AND key = 'max_items' AND value = '250';
