-- Trial two more accounts in the leaker/press roundup lane (2026-12-11).
--
-- Both were named as reliable in the comments of r/singularity's GPT-6.3
-- Astra launch thread (2026-12-11), and both already show up in this
-- pipeline's own rows as accounts other posters cite:
--   icedritual  posts a day or a few hours before a release. Credited by
--               other posters (11-18, 12-09) with calling Claude Fable 5.2
--               35 minutes early and the GPT-6.2 Astra and Sol names and
--               date 8 hours early
--   ChrisGPT    longer-range OpenAI claims; cited 10-26 as the source for
--               early enterprise access to Fable 5.5. Called GPT-6.3 Astra
--               one day early. Describes himself as an OpenAI fan, so watch
--               the share of his posts that are opinion instead of claims
-- Neither joins TRACKED_LEAKER_HANDLES, so a post of theirs cannot open a
-- rumor card alone. 461 of roughly 512 characters.
-- Re-audit around 2027-01-09 with legit_api and chetaslua: keep an account
-- only if it has rumor claims and was early on something that shipped.
-- Applied to production 2026-12-11.

UPDATE public.scraper_config
SET value = replace(value, 'from:chetaslua)', 'from:chetaslua OR from:icedritual OR from:ChrisGPT)')
WHERE scraper = 'scrape-twitter' AND key = 'search_term'
  AND value LIKE '%from:chetaslua) OR ((from:axios%'
  AND value NOT LIKE '%from:icedritual%';
