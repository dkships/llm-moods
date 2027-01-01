-- Keyword rows for Gemini's product names, and the end of the r/OpenAI trial.
--
-- A post is stored for a model only when a keyword row matches it. People now
-- say "Neon" or "Antigravity" without "Gemini", so those posts were stored for
-- the other models they named, or not at all.
--
-- Measured on 2027-01-01 over 28 days of stored posts (Hacker News, Bluesky, X
-- and Reddit), with the same rules as matchModels in _shared/utils.ts. "New" is
-- posts that had no Gemini row. "Opinion" is a hand read of a random sample for
-- a view of Gemini.
--
--   keyword                new   read   opinion
--   neon + context         263     36   17 (47%)
--   gemini-neon             49   nearly all inside the neon rows
--   antigravity + context  166     40   8 (20%), antigravity and agy together
--   agy + context           39
--
-- Together they add 427 posts. That is in line with what Gemini already gets:
-- 25% of its stored posts that mention Antigravity are relevant, and 19% of its
-- posts on X. The classifier drops the rest, at about $0.14 per 1,000 posts. Two
-- of the 36 neon posts meant something else (a database and a processor feature).
--
-- Gemini's usual score should rise by about 1.4 points (an estimate): the
-- missing posts were mostly praise.
--
-- "Grok Bot" and "Grok Build" have the same gap. They wait for the re-measure
-- after 2027-01-10, so new keywords don't blur the Grok 5 launch.
--
-- Tested and left out: "subscription", "cancel", "cancelled" and "quit" as
-- context words for bare "claude". The bar was 7 opinions in 10.
--   * Of 182 tweets logged as unmatched since 2026-12-13, 60 say "claude" and
--     only 2 of those also have one of the words. Both are opinions, but 2 is
--     too few to decide on.
--   * Of 63 stored posts from 120 days that name Claude with one of the words
--     and have no Claude row, 50 were read: 17 (34%) hold an opinion on Claude.
--     Most list several paid plans. "quit" also matches "quite".
--
-- Safe to re-run: every statement checks for its row first.

-- A "-" in a keyword also matches a space, a dot or nothing, so "gemini-neon"
-- covers "Gemini Neon" and "GeminiNeon". High-tier rows need no context word.
INSERT INTO public.model_keywords (model_id, keyword, tier)
SELECT m.id, 'gemini-neon', 'high'
FROM public.models m
WHERE m.slug = 'gemini'
  AND NOT EXISTS (
    SELECT 1 FROM public.model_keywords mk
    WHERE mk.model_id = m.id AND mk.keyword = 'gemini-neon'
  );

-- Ambiguous rows need one of the context words somewhere in the post.
INSERT INTO public.model_keywords (model_id, keyword, tier, context_words)
SELECT m.id, k.keyword, 'ambiguous', 'gemini,google,opus,astra,fable,claude,codex,antigravity'
FROM (VALUES ('neon'), ('agy')) AS k (keyword)
JOIN public.models m ON m.slug = 'gemini'
WHERE NOT EXISTS (
  SELECT 1 FROM public.model_keywords mk
  WHERE mk.model_id = m.id AND mk.keyword = k.keyword
);

-- Its own list: with "antigravity" as a context word it would always match.
INSERT INTO public.model_keywords (model_id, keyword, tier, context_words)
SELECT m.id, 'antigravity', 'ambiguous', 'gemini,google,opus,astra,fable,claude,codex'
FROM public.models m
WHERE m.slug = 'gemini'
  AND NOT EXISTS (
    SELECT 1 FROM public.model_keywords mk
    WHERE mk.model_id = m.id AND mk.keyword = 'antigravity'
  );

-- r/OpenAI was on trial until about 2026-12-24, to be dropped under 30%
-- relevant. It is at 25.6% since 2026-12-22 (52 of 203 posts). Returns about
-- $1.14 a month of Apify budget.
DELETE FROM public.scraper_config
WHERE scraper = 'scrape-reddit-apify'
  AND key = 'start_url'
  AND value = 'https://www.reddit.com/r/OpenAI/new/';
