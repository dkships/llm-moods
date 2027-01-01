# LLM Moods — Operations & Audit History

Historical audit records and one-time investigations. Not operating instructions —
the live rules live in `CLAUDE.md`. Read this when you need the provenance of a number
or a past decision.

## 2027-01-01: Top models, topics, sentiment by version, and a source check

What changed for readers: a Top models page (`/rankings`), one plain topic per post in place of the old complaint categories, sentiment by model version, and a weekly comparison next to the daily score.

### Topics: the first wording failed its check, the second passed a different one

An audit of 700 posts found 30% of the last 30 days' complaints filed under `other`, which the site dropped without saying so. Five reasons people give had no category at all: tone, a better rival, privacy and company trust, acting without permission, and ignoring the request. Refusals and censorship were one complaint split in two (43 of 45 sampled posts). So topics are now a second, separate question, asked after sentiment.

The bar was set beforehand: 78% agreement with 590 hand labels, and 70% for each topic with ten or more posts. The labels were made by an Opus agent, not by a person.

| | Agreement with the hand labels |
|---|---|
| First wording, all 590 | 75.9% (448), seven topics under 70%. **Failed** |
| First wording, tuning half (294) | 77.2% |
| New wording, tuning half | 81.3% (81.6% at medium effort, so low was kept) |
| First wording, other half (296) | 74.7% |
| New wording, other half | 75.3% |

The gain on the tuning half did not carry over, so 78% was out of reach by rewording. Two more agents then read the 296 posts blind. The three readers agreed with each other on 78.4%, 74.0% and 79.4% of them, 77.3% on average: the bar had been about as high as the readers themselves reach. A second rule was written down before their labels came back: within 3 points of the readers' own agreement, and no topic's share off by more than 5 points against their majority.

| | Mean agreement with the three readers | Largest share error |
|---|---|---|
| First wording | 74.3% | 9.3 points ("Helps with life and work" too low). Failed |
| New wording | 74.5% | 4.7 points. Passed |

Read it as: good for which topics are common, not for a one-point difference between two of them. The pairs that blur most are "Doesn't do what you ask" with "Acts without permission", and "Another AI is better" with no reason. All readers were AI models; human labels would be a better check.

### Sentiment labels: no change

A blind audit of 320 labels held up at 94% after a full read (95% interval 92 to 97), and one positive or negative label in 273 pointed the wrong way. GPT-6.1 Sol stays.

### Sources

- r/OpenAI dropped. Since the 2026-12-21 classifier change 52 of 203 posts were relevant (25.6%, 95% range 20 to 32), under its 30% rule.
- Four Gemini keywords added for the current model names, estimated to move Gemini's usual score by about +1.4. Grok keywords wait for a re-measure around January 10, so they don't blur the Grok 5 launch.
- Relevance fell on four of five sources when GPT-6.1 Sol replaced 6.2, because 6.2 kept 14 to 16 wrong posts per 300 and 6.1 keeps 4 to 7. Judge a source only on posts since 2026-12-21.
- Apify store survey: no actor is proven better than the two in use. None was run.
- Tweets counted at 0.6 weight because `scrape-twitter` marked them `title_only`, a factor meant for headlines without a body. Fixed the same day; see the next section.

### Tweets count in full

A tweet's stored text is the whole post: 315 characters on average, against 190 on Bluesky, which always counted in full. Real title-only posts average 61 (HN) and 86 (Reddit). The label audit found X as accurate as Bluesky (91% each). The daily scores from October 26 to December 31 were rebuilt with the real cap code at both weights:

| | Mean change | Largest day | Average daily move | X share of the weight |
|---|---|---|---|---|
| ChatGPT | -0.3 | 2 | 2.62 to 2.55 | 13% to 19% |
| Claude | +0.8 | 2 | 3.42 to 3.52 | 11% to 17% |
| Gemini | +1.7 | 3 | 2.47 to 2.27 | 13% to 20% |
| Grok | +2.6 | 5 | 2.61 to 3.05 | 29% to 37% |

- Only new rows get the full weight, so the change phases in over 28 days. Recomputing history was rejected because three articles pin charts after 2026-09-28 and quote scores. Changing the rule for every row at once was rejected because it makes a step in one week: up to +3.3 for Grok in the weekly comparison, against a label that turns on at 4.
- Cost of the ramp: in simulated starts it added 1.3 points on average (2.4 at worst) to Grok's weekly comparison in days 21 to 27, 0.8 (1.8) to Gemini's, and changed Grok's label on 17 to 18% of days between 21 and 34, always from "lower" to "steady". It ends around February 5. The simulated starts overlap, so these are rough.

### App Store reviews stay

The source was reviewed and kept: about 12 requests a day, no replacement was found, and dropping it would break comparison with every earlier score. Without it the average daily score over the 28 days to December 31 is 19.6 points lower for Grok, 12.6 for Gemini, 7.5 for ChatGPT and 4.4 for Claude. The rebuilt scores match the published 28-day averages to one decimal for all four models. The method article now gives these figures.

### Scheduler token

Thirteen cron rows held the scheduler token as text, so any query that read `cron.job` printed it. They now read `public.scheduler_tokens` when they run (`20270101220000`), and after a scheduled call had answered 200 that way, the token was replaced (`20270101221000`). The drain was refused once, two minutes later, while it still had the old token in memory; the next call worked.

### Top models

Six boards are read once a day: Epoch Capabilities Index, three Arena boards, LiveBench's coding suite and models.dev prices. Ship Sense joins from its own snapshot. Nothing is blended into one number. A lead is called only when it is larger than the two margins of error combined; for Ship Sense, when its paired tests rule the other model out as number 1. LiveBench gives no margin, so it never names a leader. Artificial Analysis, Terminal-Bench, ARC Prize, Vals and Scale are linked, not copied: their terms don't allow it, or no data licence was found. Terminal-Bench has an openly licensed folder, but it held 39 of the live board's 76 rows.

## 2026-12-31 (later): time limits on scraper requests

The Apify and Hacker News requests had no time limit. A stalled one would hold the scraper until the platform killed it at 400 s, and a paid Apify run would be neither aborted nor recorded in the ledger. No run is known to have failed this way.

- Limits: 60 s to start an Apify run or read its results, 15 s for a status check or abort, 15 s for an HN search.
- A failed status check now means "ask again" in all three Apify scrapers (`fetchApifyRun`). In Threads it used to end the run.
- Twitter and Threads stop polling at a fixed time instead of after a number of checks, so slow checks can't push them past 400 s.
- Code defaults now match production: Reddit comments off, Twitter on `apidojo/tweet-scraper`. They apply only when a config row is missing.
- `config.toml` now lists `verify_jwt = false` for the four functions that already ran that way. `aggregate-rumors`, `scrape-github-issues` and `scrape-openrouter` returned 403 to a request with no key; `fetch-vendor-status` is public on purpose.

## 2026-12-31: Hacker News never searched Gemini or Grok comments

`scrape-hackernews` stopped at 60 comments a run and searched Claude and ChatGPT first. In 17 of the last 24 runs those two filled the cap, so Gemini, Grok and OpenAI were never searched. Over 14 days HN gave 1,687 Claude comments, 822 ChatGPT, 174 Gemini and 6 Grok.

The live filters were run on six 8-hour windows of HN search results. Usable comments per run, exact-word search:

| Term | Usable and new |
|---|---|
| Claude | 35.5 |
| OpenAI | 27.0 |
| ChatGPT | 14.3 |
| Gemini | 9.8 |
| Grok | 3.3 (1.2 of them about Grok) |

- Quiet terms now go first, under the same 60 cap, so classifier cost doesn't change.
- Fuzzy matching is off. It returned 50 hits for "Grok", mostly words like "grow".
- The known-URL read is limited to the last 24 hours. It asked for 10,000 rows, but PostgREST returns 1,000 of the 20,311 stored, so repeats used up the cap.
- Expect about 10 more Gemini comments a run. Grok stays thin on HN; that is real, not a bug.
- The run metadata now has `code_version`, to confirm a deploy.

## 2026-12-21 (late, speed): real layout at first paint

The site felt slow because the static HTML was hidden (`.js #prerendered{display:none}`) until the JavaScript had loaded, so visitors saw an empty dark page. Measured on a simulated mid-range phone (150 ms latency, 1.6 Mbps, 4x slower CPU), old and new builds on the same local server: first paint went from about 1.1 s to 0.4 s.

- The build renders the real route tree (`src/AppRoutes.tsx`) into each HTML file. Articles are complete and readable before any JavaScript runs.
- CSS is inlined; a disabled stylesheet link keeps the hashed file name in the HTML for the publish check and stops Vite fetching the CSS again for lazy charts (2026-12-31; it was a `data-href` attribute before).
- Each page preloads its own chunks, and `src/main.tsx` waits for them before React's first render. Other pages' code is fetched when the browser is idle.
- `Space Grotesk Fallback` has the web font's widths, so text doesn't rewrap when the font arrives.
- The database was not the cause. `pg_stat_statements` shows a 777 ms mean for `get_landing_vibes`, but its counters go back to 2026-09-21; the covering index from 2026-12-10 brought it to about 12 ms. Check `stats_since` before trusting a mean.
- `renderShell` must call `client.clear()`: a query's cache timer otherwise keeps `vite build` alive for 15 minutes.

## 2026-12-21 (late): category-note wording tested, current wording kept

GPT-6.1 Sol files some praise under `output_quality` when the reference models pick something more specific, so two longer replacements for `LEAN_CATEGORY_NOTES` were tried on 300 fresh posts (240 classified, 60 irrelevant; neither earlier eval set). Reference = majority of Opus 5.6, GPT-6.3 Astra and Gemini 4 Carbon.

| Notes | Label agreement | Category agreement, where the label matched |
|---|---|---|
| **Current (kept)** | 89.3% | 161 of 175 (92%) |
| "Most specific category, generic ones last" | 89.6% | 154 of 177 (87%) |
| The same plus a cue list per category | 89.9% | 148 of 176 (84%) |

Label differences are noise. Both rewrites made categories worse, so don't push the model away from the generic categories again without a new idea. The eval takes trial wording as a per-arm `notes` string (`classifier-eval-batch` 2026-12-21.4).

Same day: public signup disabled in auth settings (`disable_signup: true`) and the three never-confirmed accounts deleted; the app has no login. Dependency PRs tested: TypeScript 7.0.2 builds and type-checks but typescript-eslint refuses to run on it (needs <6.1); 6.0.3 passes everything. postgres 4.1.1 ran the repo's drizzle migration on a local throwaway database, same as 3.4.9; a TLS connection was not tested.

## 2026-12-21 (night) — Classifier back to gpt-6.1-sol, short keyed output, 17-arm eval

Two samples of 300 posts created 12-08..12-21 through production `classifyBatchTargeted`,
batch 20. Sample 1 is stratified (45 kept + 30 dropped per model); sample 2 is untouched
posts in the natural mix (31% relevant). Reference: the majority of `claude-opus-5-6`,
`gpt-6.3-astra` and `gemini-4-carbon`, all at medium. Label = relevance + sentiment.

| arm | label S1 | label S2 | dropped / kept S2 | neg. category S2 | $/1k posts, S2 mix |
|---|---|---|---|---|---|
| gpt-6.2-sol low, full (previous production) | 91.0, 92.0 | 93.0 | 2 / 14 | 24/26 | 0.73 standard |
| gpt-6.2-sol low, lean | 93.3 | 92.0 | 4 / 16 | 21/24 | 0.53 standard |
| gpt-6.1-sol low, full | 93.6 | | | | |
| **gpt-6.1-sol low, lean** | 93.0 | 96.0 | 4 / 6 | 22/25 | 0.35 flex |
| **same, developer layout (adopted)** | | 95.3 | 5 / 7 | | **0.26 flex** |
| gemini-helium low, lean (spillover) | 92.6 | 92.0 | 4 / 16 | 21/26 | |
| claude-sonnet-5-6 low, lean / full | 92.3 / 89.0 | | | | |
| gemini-4-hydrogen low, lean | 91.6 | | | | |
| gpt-6.1-terra low, lean / full | 91.0 / 90.6 | | | | |
| gemini-3.8-flash low, lean | 90.0 | 90.7 | 7 / 15 | 19/24 | |
| gpt-6-luna high, lean | 90.0 | not finished | | | |
| claude-haiku-5-5 medium, lean | 89.0 | 87.0 | 14 / 15 | 13/21 | 0.07 |
| claude-haiku-5-5 high, full / lean | 86.3 / 84.6 | | | | |
| gemini-3.1-flash-lite low, lean | 84.9 | | | | |
| gemini-3.5-flash-lite lean | 81.9 | 86.0 | 11 / 25 | 15/22 | |
| gemini-2.5-flash-lite lean | 70.2 | | | | |

One post is 0.3 points and two runs of the same 6.2 arm differ by 1, so read gaps under ~3
points as noise. Each reference votes in its own majority, which flatters it.

- **Adopted: `gpt-6.1-sol` on flex, lean output, developer layout.** At least level with 6.2 on
  both samples for about a third of the cost: ≈$10/mo against ≈$28/mo at 38k posts a month
  (21-day ledger: 3.62M fresh + 2.59M cached prompt and 1.21M completion tokens).
- **Lean output.** An irrelevant post returns `{post, relevant:false}`. Output fell 24% on S1
  and 44% on S2 for 6.2. The 2026-07-30 attempt failed because results were matched by
  position. They are now keyed by post number, and a skipped post becomes a retryable
  `missing_result_index`. None of the lean arms skipped or duplicated a post.
  Revert: `CLASSIFIER_OUTPUT_FORMAT=full`.
- **Flex does cache** with the developer layout: 4,828 of 4,831 tokens on a repeat call, and
  41% of prompt tokens across 15 different batches (standard tier, live).
- **Haiku 5.5 and the Flash-Lites are not good enough for sentiment.** Haiku would save about
  another $7/mo and get 4 in 10 complaint categories wrong. It stays on rumor extraction.
- **Google shut down `gemini-2.5-flash` and `gemini-2.5-pro` on 2026-12-01** and answers those ids
  with 3.5 Flash-Lite and 3.8 Flash. Spillover now names `gemini-helium` (effort low), and
  `check-gemini-self-bias` uses `gemini-4-carbon` as its oracle.
- `gemini-3.8-flash` doubles to $1.50 / $7.50 on 2027-01-01.
- **Eval tool:** new `live` action (the only one that takes `gemini-*`), `format` per arm, chunked
  loading (400 ids overflowed the URL). Two overlapping submits lost 3 of 15 requests to each
  other's fetch swap, which voided one arm; captures now queue. Don't run `submit` while a
  `live` run is going: the swap is global to the isolate.
- Removed `classifyPost`, `classifyBatch` and their two untargeted prompts: no production callers.

## 2026-12-11 (late) — icedritual tracked, and the four things that kept his posts out

David asked for the X account `icedritual` to be included properly. The account is
anonymous (display name "PM", no bio, joined March 2026, about 34,000 followers, 9
posts in all) and exists only on X. Three calls, each read from the original post
through fxtwitter:

| Posted (UTC) | Post | Outcome |
|---|---|---|
| 11-09 17:55 | "Fable 5.2 launching in 35 minutes. You heard it from me first :)" | launched that day |
| 11-17 10:11 | "6.2-Astra and 6.2-Sol today :)" | launched that day |
| 12-11 09:42 | "6.3-Astra today :)" | launched about 9 hours later |

Nothing he writes could reach the radar. Four separate blocks, all fixed:

1. `scrape-twitter` dropped "6.3-Astra today :)" as under 20 characters, and "Astra"
   alone matches no model without a context word. Fix: `trusted_handle` config rows
   (`_shared/trusted-authors.ts`, code `2026-12-11.1`). Those authors' posts skip the
   length and news-share checks and match a codename with no context word.
2. In the shared roundup lane his morning post was crowded out by chattier accounts.
   The first run on the new code returned nothing from him; with a lane of his own
   (`from:icedritual -filter:retweets`, the seventh) the next run ingested it.
3. `get_rumor_candidates` only returns posts matching the leak lexicon, and "today"
   is not in it. Fix: `get_leaker_candidates` returns unchecked posts by
   `TRACKED_LEAKER_HANDLES` whatever their wording (2.2 s unindexed, 78 ms with
   `idx_scraped_posts_leaker_candidates`), and the extractor sees
   `author: vetted leaker` in the post header with a prompt rule to match.
4. `canonicalVersionKey` matched the codename alias before the stated version, so
   "GPT-6.3" with codename "Astra" resolved to the released GPT-6. That is why the
   radar never showed a GPT-6.3 card. A stated version now outranks a codename, and a
   bare "6.4-Astra" label reads as GPT-6.4 with codename Astra.

`icedritual` is in `TRACKED_LEAKER_HANDLES`, so one post of his can open a card.

Live check (aggregate-rumors `2026-12-11.2`): 73 candidates, 47 of them tracked-leaker
posts that had never reached the extractor, 2 contributions, 0 failures. His 12-11 post
was ingested as ChatGPT and extracted to no claims, which is correct now that GPT-6.3
is in the released set. **Not yet seen live:** a terse call for a model that is still
unreleased. The catalog path is unit-tested; the extractor's reading of it is not.
Check `rumor_data` on his next post.

Timing: X runs at 04:06 and 16:06 UTC. His two OpenAI calls were posted around 10:00
UTC for launches around 18:00-19:00, so the 16:06 run would have caught both about two
hours ahead. The Fable 5.2 call, 35 minutes ahead, would have been caught after launch.

Cost: the lane adds at most $0.02 a run ($1.20 a month) if apidojo bills its 50-tweet
query minimum. Three extra X runs were triggered by hand today for testing.

The Astra 6.3 release session was editing the same checkout; the catalog fix and the
tracked handle went out in its commit 8e065f8, the rest in e759980.

## 2026-12-11 — Two more trial leakers from the GPT-6.3 Astra launch thread

David pointed at the r/singularity launch thread for GPT-6.3 Astra, where the
comments name leakers. Scraped it once through the Reddit actor (post plus 200 of
281 comments, Apify-reported $0.01; about $0.29 at event prices, outside the
`scraper_runs` ledger) using a temporary gated helper edge function, since the
Apify token exists only as an edge secret. The helper was deleted afterwards.

Names in the comments: "Leo" (`synthwavedd`, tracked), "Lyra" (`lyraxana`,
tracked), `icedritual` and "Chris GPT" (`ChrisGPT`). Checked against our own rows:

- `icedritual`: never scraped as an author. Other posters credit the account with
  calling Claude Fable 5.2 35 minutes early and the GPT-6.2 Astra and Sol names and
  date 8 hours early (X 11-18, Bluesky 12-09). The thread says the account posts a
  day or a few hours before a release.
- `ChrisGPT`: 2 rows as an author (October, product opinion, no claims), cited in 4
  more, including as the source for early enterprise access to Fable 5.5 (10-26).
  The thread says he called GPT-6.3 Astra one day early. He describes himself as an
  OpenAI fan, so his opinion posts could lean ChatGPT's way.

Both added on trial, untracked tier, to the roundup lane (migration
`20261211231500_roundup_trial_leakers_2.sql`, 461 of about 512 characters). Those
track records are other posters' claims, not checked against the original posts.
Re-audit around 2027-01-09 with `legit_api` and `chetaslua`.

## 2026-12-10 (night, close) — r/LocalLLaMA dropped, research articles re-checked

**r/LocalLLaMA** removed at David's request (migration
`20261211010000_reddit_drop_localllama_trial.sql`). Apify estimate: Reddit $11.46 +
X $7.20 = about $18.70 a month.

**Research articles against today's changes.**

- Nothing stored was recomputed today, and X ran 250 of 250 with all lanes full
  through December 3, so the X failure (December 4-10) falls outside every article
  window (the latest ends December 2).
- Methodology article updated: sources table (9 subreddits, apidojo, 6 lanes, 300
  posts), the subreddit and lane paragraphs, a December 10 line in the change
  list, and the closing paragraph (r/ChatGPTPro 40% relevant over 28 days against
  r/ChatGPT's 43%, replacing the promise to re-measure).
- GPT-6.2 article: "rose to 62 on the 30th" is now 60. The score was recomputed
  until December 8 as late posts arrived (101 eligible posts when pulled December
  1, 132 now). Text, the dataset row and the method note corrected. The caption's
  "between 55 and 62" still holds (62 on November 24).
- Checked and still right: GPT-6.2 week-before average 60.6 and first four days
  58, 59, 59, 60; Gemini October 61 and November 69, last week of November 77,
  Argon week 59, other models moving under a point.
- Left as is: the Gemini article's dataset has December 1 and 2 at 73 and 72 as
  pulled December 3; stored values are now 74 and 73. The text quotes neither.

## 2026-12-10 (night, last) — Half-cut emoji rows, busy subreddits read twice a day

**Lost rows.** "Insert: Empty or invalid json" marked 26 X runs and 27 Bluesky
runs partial in 60 days, one row each. Cause: a title cut with `slice(0, 120)`
can end on half an emoji; Postgres rejects the unpaired surrogate (confirmed:
`'{"t":"\ud83d"}'::jsonb` fails with "low surrogate must follow a high
surrogate"). `upsertScrapedPost` now strips unpaired halves from every text
field (`_shared/utils.ts`, failing test first). Redeployed where it occurred:
`scrape-twitter` and `scrape-bluesky` `2026-12-10.1`, `scrape-reddit-apify`
`2026-12-10.2`.

**Time-of-day sampling.** The 20 newest posts covered 2 h on r/ClaudeAI, 2.3 h on
r/ClaudeCode, 2.7 h on r/GeminiAI, 3 h on r/ChatGPT, and 9-12 h on r/codex,
r/OpenAI and r/grok. Negative share by UTC slot over 56 days, where both slots
had data: r/GeminiAI 55% (00-06, n=340) vs 65% (18-24, n=232); r/ClaudeCode 50%
vs 58%; r/ClaudeAI 36% vs 32%; r/ChatGPT 60% vs 63%. Nothing from 06-18 UTC for
those four. They are now `split_subreddit` rows: 10 posts at 04:00 UTC and 10 at
16:00 (`_shared/reddit-run-plan.ts`, cron `scrape-reddit-apify-second`,
migration `20261211003000_reddit_split_busy_subreddits.sql`). Cost is one more
actor start per split subreddit, about $1.20 a month.

**Apify estimate, corrected.** The entry below says about $17 a month; ten
subreddits at $0.038 are $11.40, not $10, so that state was $18.60. With the
split: Reddit $12.60 + X $7.20 = about $19.80 a month against David's $20
ceiling. Dropping r/LocalLLaMA at the 12-24 re-check would return $1.14.

The watchdog's volume check sees Reddit runs of about 160 and 40 posts
alternating; it needs all of the last three under half the median, so the mix
does not trip it, and it is less sensitive for Reddit than before.

## 2026-12-10 (night, later) — Sentiment eval, Gemini X lane, three subreddits

**Label check.** 150 posts from the last 14 days (30 per source, fixed md5 order),
graded blind by two Sonnet graders with the classifier's own rubric. Agreement 129
of 150 (86%): Bluesky, Hacker News and X 27 of 30 each, Reddit and App Store 24 of
30. Of 21 disagreements 16 were relevance calls, in both directions, and the
grader marked 13 of the 21 as judgment calls. Where both said relevant, sentiment
matched on 43 of 48, with one positive/negative flip. No prompt change.

**Volume, 56 days of daily rows.** Average eligible posts a day: Claude 127,
ChatGPT 100, Gemini 66, Grok 56; lowest single day 22 (Grok); every row high
confidence. Average daily move 2.2-3.6 points. Claude's lag-1 autocorrelation is
0.11 (ChatGPT 0.53, Grok 0.64, Gemini 0.82), so its daily moves are mostly noise.
Hacker News is 36% of Claude's relevant posts; thread clustering could not be
tested because comments are stored without a parent id.

**Source balance, 28 days.** App Store share of relevant posts: Claude 15%,
ChatGPT 27%, Gemini 45%, Grok 51%. Outside it Gemini had X 9.5 a day, Reddit 9.4,
Hacker News 5.5; Grok had X 20.2, Reddit 7.7, Bluesky 0.9, Hacker News 0.2. App
Store reviews run 81-92% positive and Reddit 19-52%. Vendor subreddits read like
support forums (r/grok 73% negative, r/ChatGPT 63%).

**Changes** (migration `20261211001500_gemini_lane_and_three_subreddits.sql`):

- X: Gemini has its own lane; six lanes, `max_items` 300. First run returned 300
  of 300 for $0.12, with 32 Gemini rows after dedup against a run 16 minutes
  earlier (17 in that run from the shared lane).
- Reddit: r/Bard added and mapped to gemini (`scrape-reddit-apify`
  `2026-12-10.1`); r/OpenAI and r/LocalLLaMA on trial. One trial run of the three,
  20 posts each for $0.114: r/Bard 11 Gemini candidates by keyword alone, with
  its 20 newest posts spanning two days; r/OpenAI 17 candidates over 10 hours;
  r/LocalLLaMA 5 candidates over 3 hours. Re-check around 2026-12-24 and drop a
  trial sub under 30% relevant.
- Apify estimate: about $17 a month (Reddit $10, X $7.20) against the $28 guard.

**Seen, not fixed.**

- The 20 newest posts of r/ClaudeAI and r/ChatGPT span 2-3 hours, so the single
  04:00 UTC run samples one slice of the day for the busy subreddits.
- One row per run is lost to "Insert: Empty or invalid json" on about a quarter
  of X and Bluesky runs (26 and 27 runs in 60 days), which marks the run partial.
- A mistyped trial command re-ran the seven configured subreddits once at 23:12
  UTC ($0.27, 140 fresh posts).

**Not added.** Google Play reviews (more star ratings, already capped), Threads
(4 relevant of 45 in November), YouTube or LinkedIn comments, a third daily X run.

## 2026-12-10 (night) — X scraping restored, volume alert, Apify actor survey

**What broke.** `xquik/x-tweet-scraper` stopped delivering and nothing alerted.
Average tweets per run by week, from `scraper_runs`: 250 (11-16), 246 (11-23), 196
(11-30), 37 (12-07), with runs of 0. Runs ended "5 targets failed before the end.
Read 0 targets & skipped 5" or hit our 180 s timeout, and were recorded as
`success`. The actor's input schema is unchanged, so our config was not the cause.
Its public changelog for 11-24 says a run now waits out a "busy answer from Xquik"
instead of retrying at once; that fits runs that went from seconds to 88-173 s, but
the actor's own diagnostics sit in Apify and were not read.

**Fix.** `scraper_config.actor_id` back to `apidojo/tweet-scraper` (migration
`20261210235500_twitter_actor_back_to_apidojo.sql`), then one triggered run:

| Actor | Run (UTC, 12-10) | Tweets | Run time | Lanes | Ledger |
|---|---|---|---|---|---|
| xquik | 16:06 | 113 of 250 | 88 s | 2 of 5 empty | $0.017 |
| apidojo | 22:59 | 250 of 250 | 8 s | all four models, roundup lane present | $0.10 |

Cost at 500 tweets a day: about $6 a month on apidojo against $2.25 on xquik. The
30-day Apify ledger stood at $9.43 of the $28 limit before the switch.

**Alert.** The watchdog now compares each scraper's last 3 healthy runs with the
median of the healthy runs before them over 14 days, and raises an error when all
3 are under half (`_shared/volume-check.ts`, 5 tests). Dry run on live rows: it
would have fired on Twitter's 113 / 40 / 46 against 250, and is quiet for the other
five sources. After a deliberate volume cut it alerts for about a week, until the
baseline catches up.

**Apify actor survey** (public store API, 30-day stats on 2026-12-10; prices are
the Starter tier).

X search actors:

| Actor | Price | Users, 30 d | Runs succeeded | Rating (reviews) |
|---|---|---|---|---|
| apidojo/tweet-scraper (now) | $0.0004/tweet | 11,654 | 99.6% of 4.30M | 3.84 (194) |
| xquik/x-tweet-scraper (was) | $0.00015/tweet | 4,938 | 99.2% of 4.25M | 4.73 (17) |
| kaitoeasyapi/twitter-x-data-tweet-scraper-pay-per-result-cheapest | $0.00014/tweet + $0.00015/run | 6,740 | 97.8% of 3.67M | 4.20 (86) |
| feedminer/x-tweet-scraper | $0.00012/tweet | 180 | 99.6% of 79,530 | none |
| danek/twitter-scraper | $0.00028/tweet | 439 | 99.9% of 2.25M | 4.43 (20) |
| api-ninja/x-twitter-advanced-search | $0.00035/tweet + $0.01/run | 246 | 99.9% of 225,782 | 4.89 (43) |
| scrape.badger/twitter-tweets-scraper | $0.00014/tweet | 706 | 94.9% of 1.16M | 3.56 (18) |

The store's success rate cannot rank these: xquik shows 99.2% while it was failing
us, because a run that delivers a fraction still counts as succeeded. Only a
side-by-side run on our queries can, and any actor other than the two above needs
an input and output adapter in `scrape-twitter` plus a redeploy. The most that a
cheaper actor could save is about $4 a month. Not pursued. Cheapest next step if
cost matters: flip `actor_id` back to xquik for one run in a few weeks and compare.

Reddit actors: `harshmaur/reddit-scraper-pro` (now) is $0.01/run + $0.0014/post,
98.9% of 119,518 runs, rated 4.88 (22). `automation-lab/reddit-scraper` is
$0.003/run + $0.001/post (98.7% of 194,229, 8,024 users), which would save about $2
a month at 140 posts a day and needs a new adapter and a check that it honours the
`/new/` listing mode. `trudax/reddit-scraper-lite` is at 15.1% succeeded. No swap.

## 2026-12-10 (late) — Rumor candidate query fixed, two trial leakers

**Rumor candidates.** `get_rumor_candidates` ran its leak-lexicon regex hourly over
every unchecked post of the last 10 days: 9,879 rows, 9,625 of them already scanned
an hour earlier, 4,800 ms a call (measured with `EXPLAIN ANALYZE`). Only posts that
reach the extractor get `rumor_checked_at`, so non-matches were re-read until they
aged out. A partial index (`idx_scraped_posts_rumor_candidates`) now holds only the
unchecked posts that match the lexicon, so the regex runs once, when a row is
written. Same call after the change: 12 ms, same rows. No edge-function change.
Migration `20261210233000_rumor_candidates_partial_index.sql`.

- The regex now appears in the index and in the function, and the two copies must
  be identical. Change both in one migration. If they drift the function is slow
  again but still correct.
- `concat_ws()` became `COALESCE || ' ' || COALESCE` because an index predicate
  must be immutable. Checked on the live 10-day window: 823 of 10,673 posts matched
  under each form and 0 differed.
- The new function body was generated from `20260711210000_rumor_discovery_fast_lane.sql`,
  whose body hash matched production before the change, and the deployed body hash
  matches the generated one after it.

**Leaker roster audit** (own rows, 2026-08-12 to 2026-12-10; a web search found no
usable track records, as in September).

Yield of the current roster over 60 days, posts -> posts with rumor claims:
testingcatalog 429 -> 149, pankajkumar_dev 220 -> 88, synthwavedd 82 -> 20,
lyraxana 62 -> 9, btibor91 23 -> 2, m1astra 14 -> 1, apples_jimmy 21 -> 0. Press:
theinformation 287 -> 3, FortuneMagazine 51 -> 1, semafor 33 -> 0, axios 23 -> 0,
haydenfield 4 -> 0, alexeheath 2 -> 0. Nothing pruned: the lane is under its
100-tweet floor, so a quiet account costs nothing.

No untracked X account both made repeated claims and was early on a model that
shipped. The search lanes catch too few posts from any one account to show it.
Added on trial, untracked tier, to the roundup lane (migration
`20261210234500_roundup_trial_leakers.sql`, 425 of about 512 characters):

- `legit_api`: cited twice as the origin of the Opus Next / Opus 5.6 checkpoint
  claims behind two cards open on the radar. Outcome not yet known.
- `chetaslua`: cited in 3 posts by 2 authors; traced the anonymous OpenRouter model
  Ox Alpha to Zhipu from a stack trace on 2026-08-22 (implicator.ai).

Neither is in `TRACKED_LEAKER_HANDLES`, so one post of theirs cannot open a card.
Re-audit around 2027-01-09 and keep an account only if it has claims and was early
on something that shipped.

Considered and not added:

- `mengli512.bsky.social` (13 claim posts, 6 versions that shipped): hype framing
  ("bombshell", "to prevent stock drops"), no artifacts of its own.
- `koltregaskes.bsky.social` (12 claim posts): a careful relay that links the
  original X post. Useful for finding originators, not one itself.
- `thsottiaux` (OpenAI, cited by 7 authors): first-party teasers. Roundup rows feed
  sentiment scoring, and an employee's posts would tilt ChatGPT's score.
- `SongyuKite`, `Lentils80`: one correct Gemini 4 call each, cited once. Watch.

**Bluesky handle for TestingCatalog** (same evening, at David's request).
`testingcatalog.com`, the outlet's Bluesky handle, was missing from
`TRACKED_LEAKER_HANDLES`, so the tracked outlet rated as an untracked source there
(8 claim posts in 120 days against 66 from the X account). Added in `2230d22` with
a test. Frontend published and confirmed in the live Rumors chunk;
`aggregate-rumors` redeployed and confirmed by a triggered run logging
`code_version` `2026-12-10.1` (the run before it logged `2026-12-03.2`).

The first run with the new query (22:59 UTC, apidojo) returned the roundup lane;
neither trial account had a post in that window.

## 2026-12-10 — Database load relief after Lovable's "high load" notice

Lovable emailed that the database was under high load and suggested a larger
instance. Nothing was upgraded. Source for every number: `pg_stat_statements`
(counters since the 2026-09-21 14:15 UTC restart), `cron.job_run_details`, and
`EXPLAIN (ANALYZE, BUFFERS)` before and after. The instance's own CPU and memory
graphs are not readable through the MCP, and the email was not in the mailbox
searched, so the alert's trigger metric and time are not confirmed.

**What the load was.** One statement held 72% of all statement time since the
restart (134,128 of 185,142 s): pg_net's own response cleanup
(`DELETE FROM net._http_response ...`, 152,021 calls, 882 ms mean, 1.0 billion
buffer hits). The pg_net
background worker does not report tuple statistics (`n_tup_ins` 8 and `n_tup_del` 0
against 67,875 rows actually deleted), so autovacuum never saw the table and never
ran on it. It held 213 live rows in 13,913 pages (106 MB), and its average scan of
6,589 buffers per call is half the final heap, which is what a scan of a table
growing linearly from empty looks like. Scheduled-job latency grew in step: the
drain job's `net.http_post` averaged 29 ms the week of 09-21 and 71 ms the week of
12-07, and cron runs over 2 s went from 0 a week to about 20. At the moment of
measurement the cleanup was cheap again (185 buffers a call); what flipped its plan
back is not known, so treat the table as the standing risk, not the one sample.

`cron.job_run_details` had never been pruned either: 193,415 rows back to
2026-03-09, 187 MB. Together the two log tables were 293 MB of a 533 MB database
whose `shared_buffers` is 224 MB.

**Applied** (migration `20261210220000_db_load_relief.sql`; no behaviour change):

| Change | Before | After |
|---|---|---|
| `VACUUM FULL net._http_response` | 112 MB | 432 kB |
| Covering index `idx_scraped_posts_posted_at_covering` (13 MB): aggregate-vibes page read | 5,499 buffers, 217 ms | 109 buffers, 2 ms |
| Same index: aggregate-vibes baseline page, deepest offset | 7,045 buffers, 241 ms | 595 buffers, 56 ms |
| Same index: `get_landing_vibes` | 5,929 buffers, 982 ms | 1,362 buffers, 131 ms |
| Same index: `get_source_breakdown` | 3,337 buffers, 1,015 ms | 526 buffers, 8 ms |
| `get_classification_queue_health` scans only pending/retry/failed | 27,306 buffers, 2,009 ms | 18 buffers |
| Partial index `idx_scraper_runs_running` for the 30-minute stuck-run cleanup | full scan, 292 ms | index |
| `scraped_posts` autovacuum: after 500 inserts or 2% dead rows | about every 3 weeks | about daily |
| Database size | 533 MB | 434 MB |

"Before" times are 80-day means from `pg_stat_statements`; "after" are single
`EXPLAIN ANALYZE` runs on a warm cache, so compare the buffer counts first.

**Verified on the next scheduled run.** The 22:20 UTC `aggregate-vibes` run wrote
its 32 daily rows and logged completion 5 s after the tick (17 and 20 s for the two
runs before). Its 22 page reads took 0.69 s and 5,647 buffers in total, against
about 5.1 s and 142,000 at the old per-call means. The 22:17 watchdog's queue-health
call took 11 ms and 526 buffers.

The autovacuum change is what keeps the covering index useful: index-only scans
need a current visibility map, and the default insert threshold (1,000 + 20% of the
table) left the newest three weeks of rows, the ones every query reads, unmarked.

**Applied the same evening, after David approved the two steps the permission
check had blocked:**

- Pruned `cron.job_run_details` to 14 days (181,009 rows deleted) and ran
  `VACUUM FULL` on it: 191 MB -> 9.3 MB. Database 434 MB -> 252 MB, from 533 MB at
  the start.
- Two daily pg_cron jobs (ids 64 and 65): `vacuum-pg-net-responses-daily` at 09:30
  UTC runs `VACUUM (ANALYZE) net._http_response`, and `prune-cron-run-log-daily`
  at 09:35 UTC keeps the run log at 14 days. Without the first, the response
  table re-bloats from the next restart on, at about 1.3 MB a day.

**Left alone, in order of remaining cost:**

- `get_rumor_candidates`: fixed later the same day, see the next entry up.
- `fetchPostsInRange` / `fetchBaselinePosts` page with OFFSET (about 22 requests a
  run, twice an hour). Cheap now that each page is index-only; keyset paging would
  need a redeploy of every function importing `score-refresh.ts`.
- Indexes with almost no scans since the restart (candidates to drop, not dropped):
  `idx_scraped_posts_model_id` (12 scans), `idx_scraped_posts_model_posted_at_desc`
  (50), `scraper_runs_window_idx` and `scraper_runs_parent_idx` (0),
  `idx_vibes_scores_model_id` (1), and `idx_scraped_posts_posted_at`, which the
  covering index supersedes.

## 2026-11-18 — Day-after check: prompt cache fixed, Google incident feed cleared

**Day-after state.** 22 hours after the 11-17 changes: 1,375 posts classified by
`gpt-6.2-sol` with 0 errors and an empty queue, 0 failed runs across all 14 cron
jobs, Apify at $5.48 over 30 days. Relevant share, prior 14 days -> since cutover:
Bluesky 8.4% -> 23.6% (n=368), Twitter 17.5% -> 29.5% (n=579), Hacker News 33.6% ->
49.6% (n=117), Reddit 34.8% -> 40.1% (n=187). The classifier changed at the same
moment and it was GPT-6.2 launch day (HN rose with no scraper change), so these are
not clean filter measurements. Re-measure about 11-24.

**Prompt cache.** `cached_tokens` was 0 on all 76 production `gpt-6.2-sol` calls.
Cause: GPT-5.6 and later cache up to a breakpoint at the end of a message, not an
arbitrary shared prefix (OpenAI prompt-caching guide). Production sent instructions
and posts as one user message, so only a byte-identical request could hit. That is
what the 11-17 `cache_probe` measured (4,657 of 4,660 on a repeat), and why it looked
fine. Probes on `gpt-6.2-sol` at standard priority, different 20-post batches sent
1-2 minutes after a warm call:

| Layout | Cached tokens on a new batch |
|---|---|
| `single`: one user message (old production) | 0 of 3,543 |
| `two_user`: instructions and posts as two user messages | 0 of 4,857, 0 of 4,079 |
| `developer`: instructions as a developer message | 1,936 of 4,481, 1,936 of 4,265 |

Label check, 300 posts (stratified by model and classified/irrelevant, 11-04 on),
Batch API, `single` run twice for a noise floor against `developer`:

| Pair | Relevance agree | Sentiment agree (both relevant) | Full label agree |
|---|---|---|---|
| single vs single | 298 / 300 | 152 / 157 | 285 / 300 |
| single-a vs developer | 291 / 300 | 147 / 152 | 275 / 300 |
| single-b vs developer | 293 / 300 | 149 / 153 | 283 / 300 |

Sentiment is inside the noise band. Relevance differs on a few more posts than the
two single runs differ from each other, with no direction: 155 relevant against 158,
102 positive against 103, 46 negative against 48. On the 9 posts where `developer`
disagreed with both single runs, the stored production label (single layout) sided
with `developer` on 6. Against stored production labels `developer` agreed on
relevance for 283 of 300 and each single run for 280. Read: borderline posts, not a
shift. Shipped as the `gpt-6.2*` default (`DEVELOPER_LAYOUT_MODELS`); other models
keep `single`, the layout they were evaluated on. Revert: `OPENAI_PROMPT_LAYOUT=single`.
About 45% of input tokens per warm call now bill at the cached rate.

**Google incident feed.** `vendor_incidents` has never held a Google row. Not a
fault: `status.cloud.google.com/incidents.json` listed 8 incidents in total, 1 in the
last 30 days, and the only Gemini/Vertex match was from 2026-02-27. The keyword
filter matches that one correctly; it is outside the 30-day window.

## 2026-11-17 (evening) — Fixed-mix score shipped, Threads trialed, r/ChatGPTPro added

**Score.** David asked for the best approach rather than picking from the A/B/C
table below. C ("vs peers on the same venue") was dropped: it shifts every
model 8-15 points (ChatGPT 60 -> 45), which would miscalibrate the labels and
break the charts pinned in research posts. A fourth design, D ("fixed own
mix"), went through the same 60-day backtest. It holds each source at its usual
share of the model's weight (trailing 28 days, production caps) and measures it
against its own usual level, shrinking a thin source toward that level with
K = 5 posts. The production function (`computeFixedMixScore`) on 33 days:

| | ChatGPT | Claude | Gemini | Grok |
|---|---|---|---|---|
| mean, pooled -> fixed mix | 59.6 -> 59.9 | 62.7 -> 62.6 | 65.0 -> 64.1 | 52.2 -> 52.1 |
| r(score, App Store share) | 0.46 -> 0.07 | 0.45 -> 0.33 | 0.14 -> -0.11 | -0.18 -> -0.18 |
| jitter, mean abs day-to-day change (raw) | 5.6 -> 4.4 | 8.2 -> 6.5 | 9.8 -> 5.0 | 7.5 -> 3.9 |
| incident-day effect (SD) | -0.89 -> -1.28 | -0.14 -> -0.20 | — | -2.29 -> -2.17 |

Why: source volume is set mostly by scraper config, not by mood. ChatGPT
11-16 scored 42 against 50 the day before with no App Store rows and every
other source flat. On Grok 11-04, App Store hit its 35% cap, so the
leftover weight went to whatever else was there, and seven negative Reddit
posts took a third of the day.
Count-based shares (the first D run) lifted Grok by 5 points, but weight-based
shares (production) keep every mean within a point. Correction to the earlier
entry: the incident-day row can't rank designs. Five Claude incident days give
a standard error of about 0.45 SD, so B's -0.51 against A's -0.14 is noise, not
evidence that "vs own normal" detects bad days better.

Shipped in `2fde09c`: `vibes_scores.pooled_score` keeps the old number, and
`reaggregate-vibes` accepts the scheduler token. Recomputed 2026-09-28 -> 11-17
(204 model-days; the Opus 5.5 article pins charts through 09-27, left as
stored). Live, smoothed: means 59.0 -> 59.7 / 63.7 -> 63.1 / 63.2 -> 62.2 /
51.8 -> 50.9 (ChatGPT / Claude / Gemini / Grok), jitter 3.8 -> 2.7 / 4.4 ->
3.1 / 6.6 -> 3.4 / 4.8 -> 2.4, largest single-day change 14 (ChatGPT 11-16,
43 -> 57).

**Threads via Apify.** `scrape-threads` was built, deployed and trialed; it is not scheduled.
- `lergassy/threads-scraper` (99.8% run success, $0.0018-0.002/post): its
  logged-out "recent" page is one page per query and not recent. The newest of 69
  posts was 2.8 days old and the oldest 17 months, so its date filter correctly
  dropped all of them.
- `futurizerush/meta-threads-scraper` ($0.0025/post + $0.005/run): 45 posts, all
  from the last 16 hours. 23 matched a model, 4 were relevant (ChatGPT 3/10,
  Claude 1/6, Gemini 0/7). Grok never matches because bare `grok` is not a model
  keyword.
- Content: "Gemini AI" returns air-sign horoscopes, and ChatGPT/Claude return
  prompt-marketing bait ("use these 5 prompts 👇"). About two posts carried real
  user sentiment. That's ≈$3 per 100 relevant posts, against $0.20-0.79 for every
  other source. Apify bills per post before any filter runs, so only better terms
  could change the cost. The official Threads API returns the same posts, so it
  wouldn't help either.
- Trial spend: ≈$0.25 (ledger $0.28).

**r/ChatGPTPro added** (`20261118070000`). Its 59% relevance is the best of any
sub. Its 2/13 positive split has a 95% interval of about 2-45%, which covers
r/ChatGPT's 28% (14-day shares: r/ChatGPT 28%, r/GeminiAI 27%, r/grok 27%,
r/ClaudeAI 61%, r/ClaudeCode 51%). It is the power-user counterpart of
r/ClaudeAI. Under the fixed mix it can move only Reddit's level for ChatGPT,
re-baselined over 28 days, not ChatGPT's Reddit share. Re-check around 11-24
with ~140 posts. +$1.14/mo.

## 2026-11-17 — Source quality pass, score-design backtest, incident feed repair

Trigger: where should the classifier's money go? 14 days of labeled posts (16,503):

| source | share of classifier volume | relevant | cost per 100 relevant (6.2 + data) | tone (positive share of pos+neg) |
|---|---|---|---|---|
| Bluesky | 31% | 8.5% | $0.79 | mixed |
| Twitter | 30% | 17% | $0.51 | mixed |
| Hacker News | 18% | 34% | $0.20 | mixed, Claude-heavy (728 relevant vs Grok 6) |
| App Store | 12% | 84% | $0.08 | 78-93% positive for every model |
| Reddit (5 subs) | 9% | ~39% | $0.65 | 21-57% positive |

**Filters, each measured on the labeled posts before shipping** (code `2026-11-17.1`):
- Bluesky link shares: a third-party link with no first-person voice drops 22% of
  volume and 1.8% of relevant posts. Links to GitHub, X, Bluesky, YouTube, note.com,
  Substack, personal blogs and shared chats are exempt. Without that exemption the
  rule lost 8.9% of relevant posts. Twitter links are all `t.co`, so the rule can't
  apply there.
- Bluesky noisy authors (`get_noisy_authors`: 10+ posts in 14 days, none relevant):
  46 accounts at launch. Combined with the link rule, it drops 38% of volume and 1.8%
  of relevant posts.
- Rejected: dropping non-Latin-script posts (16% of volume, but 29% of relevant;
  Japanese Claude Code reports are real signal), an engagement floor on Twitter (20%
  of relevant), and a link rule on Twitter (14%).
- Twitter sentiment lanes lost bare `openai` / `anthropic` (company-name-only tweets:
  11% of volume, 1.4% of relevant).

**Search terms.** The Bluesky terms and the Twitter rumor lane still listed shipped or
dead codenames. Orionmist, Lithiumflow and Honeycomb matched 0 posts in 14 days, and
"GPT-6" matched 882 posts with 32 relevant. Bluesky terms now live in `scraper_config`.
Rumor terms come from the radar's unreleased rumors (`_shared/search-terms.ts`). On
the Twitter side they fill the `{ACTIVE_RUMORS}` placeholder. Current-model names are
config rows to refresh on launch day; Bluesky run metadata has `term_hits` per term.
A live probe (25 newest posts per term) found the best yield on current model names
(Opus 5.5, about 35% relevant) and product surfaces (Claude Code, about 30%). Bare
"Gemini" was flooded by one bot, and Bluesky barely discusses Grok. Bluesky search
ANDs the words; it doesn't match phrases.

**Reddit trial** (one run each via the new `subreddits` body override, $0.114):
r/ChatGPTPro 13 of 22 rows relevant (59%, 11 negative / 2 positive), r/codex 9 of 21
(43%, 4 / 5), r/OpenAI 8 of 24 (33%). The r/ChatGPT baseline is 41% over 14 days.
Added **r/codex** (`20261118030000_reddit_add_codex.sql`, +$1.14/mo), so ChatGPT gets
the same chat + coding-agent pair as Claude (ClaudeAI + ClaudeCode). r/ChatGPTPro is
the best yield but wasn't added on one strongly negative 18-post sample; trial it for
two weeks first.

**Score design backtest** (offline, production `computeScore`, 60 days of labels,
33 scored days after a 28-day warm-up; small sample, so read it as direction):

| | A: today | C: vs peers on the same venue | B: vs own normal |
|---|---|---|---|
| r(score, that day's App Store share), ChatGPT / Claude | 0.47 / 0.44 | 0.16 / 0.13 | 0.15 / 0.41 |
| mean daily jitter (points) | 5.6-9.8 | 4.9-6.8 | 5.1-7.3 |
| incident-day effect, ChatGPT (7 days) / Claude (5 days), SD | -0.89 / -0.14 | -0.79 / -0.15 | -0.90 / -0.51 |
| 33-day mean Gemini / Claude / ChatGPT / Grok | 65 / 63 / 60 / 52 | 54 / 55 / 45 / 44 | ~50 by design |

The production score rises on days with more App Store posts. Not shipped: it changes
the public number, so David decides.

**Incident feed repaired.** `vendor-status-ingest-6h` had failed 28 of 28 runs in
the last 7 days with "ON CONFLICT DO UPDATE command cannot affect row a second time".
The xAI feed lists one incident per affected component (75 events, 30 ids), and the
single-transaction function also blocked OpenAI and Anthropic. Nothing new had been
recorded since 10-28. Fix (`20261118020000_vendor_ingest_dedupe.sql`): DISTINCT ON
the incident id, plus a per-snapshot exception block. The first run ingested 82 events
and recovered 57 missed incidents. The xAI status page also lists Cursor and other
components that aren't Grok.

## 2026-11-17 — gpt-6.2-sol evaluated and adopted as classifier (standard priority)

First run of `classifier-eval-batch` (Batch API, keys stay in Supabase; procedure in
AGENT-REFERENCE.md). 240 posts that production gpt-6.1-sol classified in the 14 days to
11-17: 60 per tracked model (36 kept, 24 dropped), all five sources. Production
`classifyBatchTargeted`, batch 20. References: `claude-opus-5-5` and `gpt-6.2-astra`, both
at medium. They agree on 83.8% of full labels (201 posts both agree on). The two gpt-6.1-sol
batch reruns sat at 11/12 requests for over 30 minutes. The 6.1 row therefore uses the
stored production labels, which come from the same model, prompt and effort on flex.

| arm | Opus full | Opus sentiment | Opus relevance | dropped / kept vs Opus | neg. category vs Opus | both refs agree | re-run | $/1k posts (batch) |
|---|---|---|---|---|---|---|---|---|
| gpt-6.1-sol @ low (prod labels) | 83.8 | 89.2 | 90.8 | 8 / 14 | 37/42 | 93.0 | — | ≈$0.46 (30-day ledger) |
| gpt-6.2-sol @ low, run 1 / 2 | 83.3 / 83.3 | 90.8 | 92.1 | 7 / 12, 6 / 13 | 33/43, 35/44 | 95.0 | 97.5% | $0.429 |
| gpt-6.2-sol @ medium | 80.4 | 90.4 | 92.5 | 7 / 11 | 32/44 | 94.0 | — | $0.472 |

- Against Opus the two are tied on full label. 6.2 is ~1.5 pts better on sentiment and
  relevance, and 2-4 posts worse on negative complaint categories (one post ≈ 2.3 pts, so
  both gaps are noise). 6.2 agrees more with Astra (92% vs 87%), but Astra 6.2 is the same
  generation, so that column flatters it.
- When 6.1 and 6.2 low disagree (31 posts), Opus sides with 6.1 on 14, with 6.2 on 13, and
  with neither on 4.
- Same list price as 6.1 Sol ($2 / $10; flex and Batch at half). 6.2 low writes ~43.6 output
  tokens per post vs 6.1's ~45.4 in production. That works out to under $1/mo at ~35.7k posts
  per month.
- Effort medium costs 10% more and is worse on categories. Low is the right setting.
- gpt-6.2-sol accepts `reasoning_effort: "low"`. `NO_NONE_EFFORT` now covers `gpt-6.2`
  (commit e9a64d5). The **deployed drain predates that fix**, so redeploy
  `drain-classification-queue` before any `CLASSIFIER_MODEL=gpt-6.2-sol` flip.
- First recommendation was to stay on 6.1. David chose the newest model for its small
  sentiment and relevance edge, after seeing the cost below.
- **gpt-6.2-sol rejects `service_tier: "flex"` on Chat Completions** (400: "use
  background=true with background_options.completion_window"), found with the eval's
  `cache_probe`. A bare `CLASSIFIER_MODEL` flip would have failed every request. `NO_FLEX`
  sends `auto` for `gpt-6.2*` (commit 51315f5). At standard priority the static prefix is
  prompt-cached: 4,657 of 4,660 tokens on a repeat call. Flex has never reported a hit. Expect
  ≈$24/mo at standard vs ≈$16/mo for 6.1 on flex.
- **Cutover, live-verified 2026-11-17 23:04 UTC:** the drain at `2026-11-17.2-gpt-62-standard`
  was deployed first and confirmed through the cron reply's `code_version`. Then the secret
  was flipped. An off-schedule HN scrape classified 39 posts (19 relevant, 20 irrelevant) as
  `targeted-gpt-6.2-sol-2026-06-01`: 3 calls, tier `default`, 0 errors. Those first concurrent
  calls showed 0 cached tokens (cold cache); recheck `cached_tokens` in `classifier_usage_daily`
  on the next days. Rollback: `CLASSIFIER_MODEL=gpt-6.1-sol`, no redeploy.
- Separate finding from `classifier_usage_daily` (30 days to 11-17): 406 of 1,957 calls
  (21%) fell back from flex to standard pricing. That is ≈$6.7 of ≈$19.7 spent, about $3.4/mo
  above what all-flex would cost. Fixed the same day (330c089): the drain defers a flex
  capacity 429 to a flex retry 4 minutes later and pays standard only for rows 45+ minutes old.
  A deferral doesn't count as an attempt. This applies to flex models; 6.2 runs at standard
  regardless.

## 2026-11-12 — Reddit trimmed to 5 subs + Apify ledger fix (live-DB measured)

Trigger: the Apify account's $29/month hard cap. Measured 2026-10-30..11-12 (14 daily
Reddit runs, `harshmaur/reddit-scraper-pro`, 20 newest posts per sub, one run per sub):

| sub | net-new rows (14 d) | classified relevant (14 d) |
|---|---|---|
| GeminiAI | 306 | 135 |
| ClaudeAI | 294 | 128 |
| ChatGPT | 289 | 119 |
| grok | 285 | 92 |
| ClaudeCode | 246 | 80 |
| singularity | 84 | 6 |
| LocalLLaMA | 55 | 12 |
| Bard | 46 | 9 |

- Every sub costs $0.01 start + 20 × $0.0014 = ~$0.038/day ($1.14/month). Bard returned
  0 items on 11-12.
- **Dropped r/Bard, r/singularity and r/LocalLLaMA** (live `scraper_config` rows deleted
  11-12, `20261112190000_reddit_trim_5_subs.sql`). The two leak hubs were kept for the
  rumors radar, and `get_rumor_candidates` does read `irrelevant` posts (no
  classification filter, only the leak-lexicon regex). Over 30 days the extractor checked
  16 singularity and 15 LocalLLaMA posts and pulled 9 raw claims (6 and 3), all with
  confidence ≤0.5 or for untracked families (Qwen, Flint); `buildContribution` drops
  anything under 0.55. None of the 30-day `model_rumors.representative_sources` come from
  either sub (twitter 32, bluesky 5, Bard 1 on an already-released row, openrouter 1).
- **Ledger fix.** Both scrapers stored Apify's `usageTotalUsd` from the first poll that
  saw a terminal status. The Get-run docs say that response "can still show preliminary
  stats, costs, and event counts"; stable figures need a re-read ~10 s later. Reddit
  recorded $1.94 against ~$4.26 billed over the 14 days; Twitter runs returning 250
  tweets recorded $0.0003-0.0016 with `chargedEventCounts` 0, against $0.0375 billed. The
  guard (live limits $28/month, $2/day) read $5.55 for 30 days when real spend was about
  $11.4. Each run now records `ledger_usd` = max(Apify's figure, run starts × start price
  + items × item price), with prices in `ACTOR_EVENT_PRICES` (`_shared/apify-budget.ts`);
  the guard sums it. Rejected: re-reading the previous run's cost on the next invocation
  (Reddit stored no run ids, and it adds a second write path for a ~10 s settle delay).
  Rows before the fix stay under-recorded until they leave the 30-day window (~12-12).
- Code `2026-11-12.1` for both `scrape-reddit-apify` (new marker) and `scrape-twitter`.
- Expected LLM Vibes Apify spend: Reddit 5 × $0.038 × 30 = $5.70, Twitter 2 × $0.0375 × 30
  = $2.25, total ~$7.95/month (was ~$11.37 with 8 subs).

## 2026-10-29 — gpt-6.1-terra evaluated as classifier (not adopted)

Same harness as 2026-10-07 (production `classifyBatchTargeted`, batch 20), on a fresh
240-post sample from 09-24..10-06 that gpt-6-sol had classified. References: `claude-opus-5-5`
and `gpt-6-astra`, both at medium. They agree on 75.8% of full labels. Every arm ran twice.
Spend was about $1.85.

| arm | vs Opus | vs Astra | both refs agree (n=182) | re-run | $/1k posts (flex) |
|---|---|---|---|---|---|
| gpt-6.1-sol @ low (prod) | 78.3 | 91.7 | 97.5 | 96.7% | $0.339 |
| gpt-6.1-terra @ none | 73.1 | 80.0 | 86.3 | 87.1% | $0.164 |
| gpt-6.1-terra @ low | 73.8 | 78.1 | 86.6 | 90.0% | $0.170 |

- Terra costs half as much per post, but it is worse on relevance. Against Opus it wrongly drops
  13-15 posts and wrongly keeps 12-17. Sol drops 7 and keeps 11-12.
- Sentiment and category agreement are about equal.
- At effort medium Terra over-drops: 20% of posts marked irrelevant, against Sol's 11%.
- Switching would save about $5.6/mo. Terra on flex is not faster: p50 12-13 s per batch vs 10.8 s.
- At launch, about 5% of Terra flex calls returned 429 `flex_unavailable`. The fallback to
  `auto` handled them.
- Decision: stay on gpt-6.1-sol @ low. Revisit if Terra's relevance agreement with Opus reaches
  Sol's 92%.
- `NO_NONE_EFFORT` (`/^gpt-6\.1/`) also forces low on Terra, which does accept none. It was left
  as is because Terra was not adopted.

## 2026-10-23 — Apify actor swaps (live side-by-side, Opus 5.5 + 3 Sonnet evaluators)

Trigger: account-wide Apify spend $48.49 in the 09-20..10-19 cycle against the
$29 hard cap (shared with job-finder + career-research). LLM Vibes' share:
Reddit $13.4/30d, Twitter ~$6/30d.

- **Reddit → `harshmaur/reddit-scraper-pro`** (config-only, `scraper_config.actor_id`).
  Same author, input schema and output keys. Live 8-sub × 20 fan-out with the
  production input: 160/160 items, all SUCCEEDED in 17 s wall, $0.304 vs $0.448
  for that morning's production window (−32%, ~$4.3/mo); votes>0 127 vs 131,
  body 131 vs 121. Pay-per-result since 2026-08-29 (was a rental) — watch price.
- **Twitter → `xquik/x-tweet-scraper`** (code `2026-10-23.1`, actor now config-driven).
  $0.039 vs ~$0.09/run (~$3.6/mo). 50/lane on all 5 lanes, en-only, 0 retweets,
  `from:` roundup honored, 13/13 baseline leaker tweets recalled, full text.
  **Without `maxItemsPerTarget` it returned 162/88/0/0/0 on a SUCCEEDED run** —
  hence the per-lane count in `per_query_items` metadata and the empty-lane log.
- Rejected (don't re-test): Reddit automation-lab (dropped LocalLLaMA,
  placeholder bodies, zero votes), fetch_cat (RSS, null votes), fatihtahta
  (66/160 null scores in an 8-URL run, 113 s); clearpath works but no cheaper
  than pro. red_crawler (raw Reddit JSON, free from 10-29, 11 users) = shadow
  candidate only. Twitter feedminer (needs login); kaito works ($0.22/1k,
  apidojo schema) but xquik is cheaper.
- Docs said r/OpenAI; production scrapes r/Bard — fixed in AGENT-REFERENCE.

## 2026-10-07 — Claude 5.5 migration + classifier/rumor model eval (code only, not deployed)

Eval harness lived in a scratch dir (not in this repo). Data: real posts from
`get_public_recent_chatter`. The RPC only returns rows already classified relevant, so the
relevance numbers below can only show "wrongly dropped" against that set. Classifier: 240 posts
(60 per tracked model, sol era, 120 tune / 120 held-out), production `classifyBatchTargeted`
path at batch 20. Rumors: all 90 leak-lexicon candidates from the last 10 days, production
request builder, batches of 10. References, prompts unchanged: `claude-opus-5-5` (effort
medium) and `gpt-6-astra` (reasoning medium, flex). The two references agree on only 68% of
full labels, so read gaps under ~5 pts as noise. Every arm ran twice. Total spend about $3.40.

Classifier, full label (relevance + sentiment + category) vs each reference, two runs:

| model | vs Opus 5.5 | vs Astra | neg. category vs Opus | re-run consistency | $ / 1k posts | p50 batch |
|---|---|---|---|---|---|---|
| gpt-6-sol, effort none (production) | 64.2 / 64.2% | 67.5 / 63.7% | 70.7 / 67.2% | 82% | $0.34 | 5 s |
| gpt-6-sol, effort low | 70.4 / 65.0% | 67.5 / 68.8% | 74.6 / 65.1% | 85% | $0.37 | 6 s |
| **gpt-6.1-sol, effort low** | 70.0 / 67.9% | 90.4 / 90.0% | 78.7 / 76.3% | **94%** | $0.35 | 17 s |
| claude-haiku-5-5, forced, low | 41.7 / 41.2% | 36.2 / 35.4% | 50.0 / 52.6% | 73% | $0.06 | 5 s |
| claude-haiku-5-5, auto, medium | 57.9 / 57.5% | 52.9 / 50.4% | 59.6 / 59.3% | 73% | $0.11 | 14 s |
| claude-haiku-5-5, auto, high | 60.8 / 70.0% | 57.9 / 59.2% | 64.4 / 72.9% | 75% | $0.15 | 20 s |

- **gpt-6.1-sol is the better classifier at the same price**: ahead of Sol against both
  references, with 94% re-run consistency vs 82%. Its Astra agreement (90%) is inflated by
  family resemblance, so weigh the Opus column. It is slower (17 s p50 per 20-post batch) but a
  12-batch run still finished in 52 s, well inside the drain's 400 s budget.
- **gpt-6.1-sol 400s on `reasoning_effort: "none"`** (it accepts low through xhigh). The OpenAI
  path now sends `low` for `gpt-6.1-*`, so the code must be deployed BEFORE the secret flip.
- **Haiku 5.5 not adopted for sentiment.** Only at effort high does it come near Sol, and only
  against Opus, which is the same family. It drops more relevant posts, and at that effort it
  costs $0.15 per 1k (about $6/mo saved at the ~1,090 posts/day the docs cite). Two of 96 auto batches came back
  unusable (no `results` array, or 1 result for 20 posts), which became retryable `parse_error`s. Positional results
  were unusable: 21 results for 20 posts in 4 of 6 batches. The Claude path now keys results by
  post number (see AGENT-REFERENCE.md).
- **Tried a prompt tune, did not ship it.** Category notes ("general_improvement = better than
  before; else output_quality" and "no claimed decline → other, not general_drop") lifted Haiku
  high's negative-category agreement vs Opus from 63-70% to 81-90% on tune, and from 66-76% to
  73-83% on held-out. Sol and 6.1-Sol moved within noise, and production is an OpenAI model, so
  the shared prompt is unchanged.

Rumor extraction, against the Opus 5.5 reference (13 of 90 posts are rumors), two runs:

| arm | is_rumor agreement | missed / extra | claim_type on matched | $ / call | p50 |
|---|---|---|---|---|---|
| claude-haiku-4-5 forced (previous) | 86, 87 / 90 | 3,2 / 1,1 | 14/19 | $0.0077 | 4.9 s |
| claude-haiku-5-5 forced, low | 87, 85 / 90 | 0,2 / 3,3 | 17/24 | $0.0007 | 2.5 s |
| **claude-haiku-5-5 auto, low (chosen)** | 89, 88 / 90 | 0,0 / 1,2 | 22/25 | $0.0009 | 3.7 s |
| claude-haiku-5-5 auto, medium | 87, 88 / 90 | 3,2 / 0,0 | 17/21 | $0.0011 | 6.8 s |

Family matched on 25 of 26 matched posts and `is_unreleased` on 25 of 25. The sample is small,
but auto/low is 8x cheaper per call than Haiku 4.5, faster, and ahead on every measure.

- **Code:** `aggregate-rumors` defaults to `claude-haiku-5-5` with `tool_choice` auto and effort
  low. It reads the tool block by type and reports refusals and truncation. It sends no
  sampling params, prefill or `fallbacks`, and the system prompt is now cached. `CODE_VERSION`
  is `2026-10-07.1`. The classifier's Claude path is valid on Haiku 5.5, Sonnet 5.5 and
  Opus 5.5 (Opus ran the eval reference through it; Sonnet 5.5 was smoke-tested on the rumor
  path). The drain `CODE_VERSION` is `2026-10-07-claude-55-gpt-61`.
- **Rumor caveat:** a batch whose refusal repeats stays unchecked and is retried every hourly
  run. None occurred in the eval.
- **To ship:** deploy `drain-classification-queue` and `aggregate-rumors` (`reclassify-posts` and
  `check-gemini-self-bias` share the classifier module and pick it up on their next deploy). Then set
  `CLASSIFIER_MODEL=gpt-6.1-sol`. Rollback: `gpt-6-sol`, no redeploy. Rumors follow
  `CLASSIFIER_MODEL` only when it is a `claude-*` id, so the flip does not touch them.

## 2026-09-23 — Classifier cutover: gpt-5.6-terra → gpt-6-sol (live-verified)

Eval (run from ~/dev, not in this repo): 200 real posts from `get_public_model_posts`,
50 per tracked model, run through `classifyBatchTargeted` with a model override on the flex
tier, twice per model, against `gpt-5.6-sol` at reasoning effort medium as the reference.

| model | full label | sentiment | neg. complaint category | wrongly dropped / wrongly kept | re-run consistency | $ / 1k posts |
|---|---|---|---|---|---|---|
| gpt-5.6-terra (previous) | 80.8% | 93.1% | 67.5% | 8 / 20 | 87% | $0.46 |
| gpt-6-sol (chosen) | 84.0% | 93.7% | 82.1% | 18 / 6 | 87% | $0.41 |
| gpt-6-luna (rejected) | 80.2% | 93.3% | 52.7% | 10 / 20 | 81.5% | $0.04 |

- **Why Sol:** complaint categories +14.6 pts and ~11% cheaper. Known tradeoff: stricter
  relevance (18 wrongly dropped vs Terra's 8).
- **Why not Luna:** weak categories and a recurring "26 results for 25 posts" count mismatch.
- **claude-opus-5-5** can't run on the Anthropic path (HTTP 400, forced `tool_choice`
  unsupported); recorded in AGENT-REFERENCE.md.
- **Flip:** `CLASSIFIER_MODEL=gpt-6-sol` set via Lovable (delete + recreate, since the secret
  store won't overwrite). No redeploy: `classifierModel()` reads the env per call.
- **Verified live:** `classifier_usage_daily` gained a `gpt-6-sol` / flex row, and the first
  post-flip rows (an off-schedule HN scrape) carry `targeted-gpt-6-sol-2026-06-01`: 84 posts,
  0 failed/retry. HN irrelevant share 72.6% (61/84) vs Terra's 55.8% (140/251) over the prior
  28 h, which matches the eval's predicted ~+12 pts within small-sample noise. A 20-post spot check
  of Sol's drops found 2-3 debatable (e.g. a "just lost a subscriber" ChatGPT post).
- **Rollback:** `CLASSIFIER_MODEL=gpt-5.6-terra`, no redeploy.
- **Watch:** irrelevant share across all sources over the next few days (Terra baseline 65.4%
  for all sources on 09-22/23) and per-model eligible volume, especially Grok, which was already thin.

- Moved verbatim from AGENTS.md on 2026-10-21: "cutover from GPT-5.6 Terra on 2026-09-23 for better complaint categories at ~11% lower cost; Terra had replaced Claude Haiku 4.5 on 2026-08-08"

## 2026-09-02 — Rumors radar cleanup (live-verified)

Trigger: "check /rumors for released models, or any that can be combined or are old."
Ship Sense had just synced Fable 5.1 and Gemini 3.8 Flash. The auto-retire layer had
already caught both (`fable51`, `gemini38flash` flagged from the Models APIs), so the
residue was elsewhere. The page went from 10 cards to 7.

- **One model, two cards**: `lunalisa` + `lunalisaalpha` were the same GPT-Image arena
  checkpoint from the same author 3 days apart. Both are image-gen, not an LLM version.
- **Not a model**: `basaltcove` is the Claude Code feature flag `CLAUDE_CODE_BASALT_COVE`,
  off a Hacker News comment. `claudecode` likewise. Fix: `NON_MODEL_DENY` in
  `_shared/rumor-canon.ts`, substring-matched so checkpoint suffixes collapse too.
- **ETA showed the anchor, not the target**: Grok 4.7's `eta_text` was "10 days from
  September 2, September 11-12" and `monthDateFromText` returns the first month+day match,
  so the card advertised a launch date that had already passed. Fix: a stated day range now
  wins (`monthRangeFromText`), which also repairs "August 12–14" and "July 20-21" rows.
- **Retired 5 shipped rows** the Models APIs can't derive: `mythos51` (Mythos is Fable's
  codename), bare `gemini37` (no 3.7 Pro pending, so bare 3.7 means Flash), `gpt5`, `gpt55`,
  `gpt55cyber`. Confirmed live: `released_rows_flagged` 0 → 5 on the first post-deploy run.
- **`astra` folded into `gpt6`** so the codename stops surfacing a second card. The entry
  carries no canonical codename — Sol/Terra/Luna are variant suffixes reused across
  generations, and forcing "Astra" onto every GPT-6 row overwrote them (caught by an
  existing merge test).
- **Deliberately NOT retired**: bare `sol` — it is a variant suffix, and
  `canonicalVersionKey("chatgpt", "GPT-6 Sol", "Sol")` must stay `gpt6`, so retiring it would
  misfile the next Sol. `honeycomb` — shipped as Opus 5 and already retired via `opus5`, and
  it is the fixture for the learned version/codename bridge test.
- **Gemini 3.5 Pro kept** (73 days pending, oldest live card): verified still absent from the
  Models APIs, so it is a real delay story, not a stale row.
- Shared-module fan-out: `aggregate-rumors` is the only edge function importing
  `rumor-canon.ts`. Redeployed and verified by a `CODE_VERSION` marker in the run summary,
  not by the deploy tool's return value.

**Still outstanding:** the codename half of the cycle ritual. `model_keywords` has no rows for
the currently-rumored codenames (Marshmallow, Melon, Spark, Astra) or versions (Opus 5.1,
Sonnet 5.1, Grok 4.7, Gemini 4). r/singularity and r/LocalLLaMA are deliberately absent from
`SUBREDDIT_MODEL_MAP` and attribute *only* via these rows, so leak posts there are being
dropped. Not applied here: these keywords feed attribution for the whole scoring pipeline, and
"melon" / "spark" / "marshmallow" as bare high-tier terms would inject noise into the vibes
scores — they need `context_words`, and that is a scoring decision, not a rumors one.

## 2026-09-01 — Scoring-quality + sourcing check (Fable 5.1 + 3 Sonnet readers, live-DB verified)

Trigger: Grok card stale, scores felt off after the 2026-08-22 changes. Findings (14-day window unless noted):

- **Apify guard locked out Reddit + Twitter from 2026-08-25** on account-wide usage ($111 vs $28 cap) that belonged to unrelated actors; LLM Vibes' own runs cost $5.31 in August ($22 in July at 3×/day). Grok's only remaining relevant source was App Store reviews (397 of 490 relevant posts); Sep 1 had zero relevant Grok posts, so no daily row → `is_stale`. Fix: guard now sums this pipeline's `scraper_runs` ledger (rolling 30d / 24h).
- **GitHub issues were a negative-only source landing on Claude**: 324 neg / 2 pos (ChatGPT 125/1, Gemini 8/1), 25-44 negatives/day; removing it moves a typical Claude day from 28 → ~41. It was also 39% of classifier prompt characters at 73% irrelevant. Fix: `github` excluded from scoring; cron `scrape-github-issues-3x` unscheduled.
- **App Store dominated Gemini/Grok**: appstore = 58% of Gemini's and 81% of Grok's relevant volume, ~90% positive ("cool app for image editing"). Fix: per-source cap 35% for appstore (others stay 50%), caps relax as before when alternate evidence is thin.
- Classifier irrelevant share: bluesky 76%, github 73%, twitter 71%, HN 52%, appstore 12%; 62% overall. Rejected prefilter: "drop non-English Bluesky" — 27% of Bluesky's *relevant* posts are Japanese (classifier sets `original_language` only on relevant results, so the irrelevant pool's language is unknown).
- Reddit: 160 items fetched → 11-31 candidates with the drop uncounted; added `stale_skipped` to the run summary to test whether the actor honors `searchSort: "new"`. `r/ClaudeAI/new/.rss` returns 200 from a residential IP (the `.json` API is 403) — untested from the edge runtime.
- Not changed: `score_confidence` thresholds (no UI consumer reads them), Bluesky "Grok AI" term (13 relevant / ~520 classified, ~2% of volume), HN comment min length.
- Alerting worked: watchdog fired hourly for 7 days and the alerts workflow opened issue #72.
- **Same-session follow-ups (live-tested):** Reddit `listing_mode=new_page` — subredditUrls mode ignores sort (72h window still left 105/160 stale); `/new/` startUrls gave stale=0, 124 candidates, 110 net-new for $0.34. Twitter lanes restored to the documented 5 (the ChatGPT lane had become a superset of the merged lane). Grok: "@grok" removed from context words, product keywords added (grok 4.6 / supergrok / grok imagine / grok heavy) — 53/53 Grok tweets on Sep 1 were "@grok" summons. Sep 1 (PT) had zero relevant Grok posts across all sources before the fixes; Grok's user community is App Store + r/grok + product-term tweets, not Bluesky/HN.

## 2026-07-30 — Anthropic spend audit + compact-irrelevant output trim

Trigger: "are we overspending on Anthropic?" Estimated total Anthropic spend
**~$20–30/mo** (chars÷4 modeling; no token telemetry stored for the drain):
~90% is the Haiku 4.5 classifier drain at the **current ~1,090 posts/day**
ingest (12-day mean from `get_scraper_monitor_runs`, 2026-07-18→29 — roughly
2× the ~500–650/day the June 1 note in `AGENT-REFERENCE.md` was modeled on,
after the 2026-07-10 App Store + HN-comment source additions). Output tokens
(≈$5/MTok) are the larger half of the bill; input ≈ $8/mo.

- **Shipped, then validated NO-GO and reverted same day**: compact-irrelevant
  output trim (bare `{"relevant": false}` for irrelevant posts; Anthropic tool
  schema `required` relaxed to `["relevant"]`; est. ~$3–4/mo). Live drain after
  deploy (66 fresh HN posts): **30 classified / 0 irrelevant / 36 parse_error**
  — the classifier OMITTED irrelevant posts from the results array entirely
  instead of emitting compact entries. Short arrays keep their "trustworthy
  prefix" (the May truncation decision), so interleaved omissions shifted
  sentiment onto the wrong posts as terminal `classified`.
  **Attribution correction (post-incident):** the Anthropic account had
  already hit its monthly usage cap (~00:40 UTC, the hourly rumors run), so
  Haiku never actually served these drains — every batch 400'd and the
  **Gemini spillover ran the compact prompts instead**. Gemini's strict
  `response_format` constrains item *shape* but not array *length*, so the
  omissions came from Gemini; Haiku's behavior under the relaxed schema was
  never observed. The NO-GO stands regardless — the change corrupted
  alignment through a live path — but the mechanism is provider-agnostic
  prompt/shape ambiguity, not a Haiku quirk. **Do not re-attempt via prompt
  wording** — a safe retry needs index-keyed results (`{"i": N, ...}`) or a
  hard length-match guard (added 2026-12-21, replacing truncation-prefix
  recovery).
  Cleanup (run after redeploying the revert) — every bad-code write carries
  the version tag:
  `UPDATE public.scraped_posts SET classification_status='pending',
  classification_attempts=0, next_classification_at=null,
  last_classification_error=null, classified_at=null, sentiment=null,
  complaint_category=null, praise_category=null, confidence=null
  WHERE classifier_version LIKE '%-2026-07-30';`
  (Also resets the Gemini-spillover-recovered rows with the same tag — those
  were correct, but re-classifying them costs pennies and keeps the predicate
  simple.) `CLASSIFIER_VERSION_DATE` restored to 2026-06-01, so post-revert
  writes are distinguishable from bad-code writes.
- **Re-confirmed the 2026-07-17 Batch API rejection** after a fresh adversarial
  review: beyond the known two-phase rework + watchdog conflict, an in-flight
  status would read as coverage 1.0 in `score-refresh.ts` (falsely `measured`/
  high-confidence scores, suppressed partial-coverage warnings, anomaly false
  positives), needs a `classification_status` CHECK migration + RPC widening,
  and has lock/orphan-batch double-billing races. At ~$8–12/mo upside the
  verdict stands; revisit only if classifier volume grows ~5×.
- **Doc fix**: `docs/architecture-reference.md` cron table still showed
  `aggregate-rumors-2x`; live schedule has been hourly (`40 * * * *`) since
  `20260711210000_rumor_discovery_fast_lane.sql`. Rumors extractor ≈ $1–3/mo.
- **Monthly usage cap hit 2026-07-30 ~00:40 UTC** ("You have reached your
  specified API usage limits… regain access 2026-08-01 00:00 UTC" — HTTP 400
  `invalid_request_error`, NOT transient-classed, so rows dead-letter after 5
  attempts instead of deferring). July's classifier spend consumed the
  Console-configured cap by day 30 — independent confirmation the drain runs
  ~$20+/mo at current volume. **Diagnostic lesson: a cap-hit 400 masquerades
  as a classifier bug** — the drain keeps "working" via Gemini spillover
  (~200 posts/day bucket) while everything else churns to `failed`. Check
  `last_classification_error` for the usage-limit string before diagnosing
  code. Recovery: after cap reset (or a Console limit raise), `retry` rows
  self-heal; dead-lettered rows need `reclassify-posts?mode=reset_failed`
  with an `error_pattern` matching "usage limits" (NOT `transient` — the
  pattern list won't match a 400), then `reaggregate-vibes`.

## 2026-08-22 — Cost & simplicity audit (Fable 5 + 4 Sonnet readers, live-DB verified)

Report: https://claude.ai/code/artifact/d04a18c5-7ecb-41e9-b73b-a7fed79f4736

- **Apify plan exhausted ~day 17.** `scraper_runs` showed 28 consecutive Reddit
  and 42 consecutive Twitter `skipped: apify_monthly_budget_exceeded` runs
  (Aug 6–19), recovering Aug 20 on cycle reset — two of five platforms dark for
  two weeks; watchdog criticals went unread. Reddit yielded 4.4 net-new
  posts/run. Applied: Reddit 1×/day × 20 posts/sub (`0 4 * * *`), Twitter
  2×/day (`6 4,16 * * *`), Mastodon unscheduled (83% of its classified posts
  irrelevant; 456 scored of 2,831 in 30d). Watchdog stale thresholds updated.
- **Classifier spend was ≈$28/mo, not the $8 on record** — 28,182 posts
  classified in 30d (~940/day) at the canary's $0.99/1k; 59% came back
  irrelevant (Mastodon 83%, Bluesky 72%, Twitter 62%, HN 50%, App Store 17%).
  Output tokens ≈73% of the bill. Anthropic spend (rumor extractor, 1,169
  posts/30d on Haiku) is under $1/mo.
- **OpenAI flex service tier** (`service_tier:"flex"`, 50% of standard; terra
  listed as supported) added as the production default via
  `OPENAI_SERVICE_TIER` (env, no redeploy to revert). Not in the rejected-ideas
  ledger: Batch API was rejected for needing a two-phase drain; flex needs
  none. Capacity 429 (`resource_unavailable`) and the 120 s flex timeout fall
  back to `service_tier:"auto"` for that request. NOT canary-validated with
  `json_schema` first — the fallback bounds the risk; verify via
  `classifier_usage_daily.service_tier='flex'` rows after deploy.
- **Token ledger**: `classifier_usage_daily` + `record_classifier_usage` RPC,
  written by the drain after every pass (prompt / cached / completion tokens
  per day × model × tier). The drain parsed this before and threw it away.
- Deleted: `run-pipeline`, `run-scrapers` (829 LOC, unscheduled), the Twitter
  `runGrokPath` (XAI_API_KEY never existed), `reclassify-posts` implicit
  "neutral" default mode (now 400 without `?mode=`), `classification_queue`
  (1,771 rows queued since May 7), `api_quota_usage` + `claim_api_quota`, 20
  orphan `scraper_config` rows with `scraper='reddit'`.
- Kept on purpose: `classifyBatch` + `BATCH_CLASSIFY_PROMPT` in
  `_shared/classifier.ts` — no production caller, but 15 provider/retry tests
  exercise the shared path through it.
- Verified live after redeploy (drain `code_version`
  `2026-08-22-flex-tier-usage-ledger`): OpenAI echoed `service_tier:"flex"`,
  40 posts classified (7 relevant / 33 irrelevant, 0 failures), ledger row
  written. Observation to watch: `cached_tokens` was 0 across the first flex
  calls — automatic prefix caching may not apply on the flex tier. Flex still
  wins (output ≈73% of spend); re-check the ledger after a few days.
- Frontend: 48 of 49 shadcn `ui/` files and 36 packages removed (only
  `button.tsx` was imported); node_modules 281→226 MB, bundle unchanged (Vite
  had already tree-shaken them). Hover prefetch debounced 150 ms.
- New free sources (step 4): `scrape-github-issues` (claude-code / codex /
  gemini-cli issues, direct attribution, replaces Mastodon's slot) and
  `scrape-openrouter` (newly-listed tracked-vendor slugs → rumors radar);
  `@testingcatalog` author feed added to the Bluesky scraper via the shared
  `considerPost` gate. `.github/workflows/pipeline-alerts.yml` polls
  `get_critical_alerts` every 6 h and opens/updates one `pipeline-alert`
  issue — the exit the watchdog never had (its message text is now surfaced
  for `pipeline-watchdog` rows only). `/compare` page added (side-by-side).

## 2026-07-17 — Apify cost audit (live-measured, $29/mo Starter budget)

Trigger: suspected Reddit-actor price increase. Verdict: **no price increase** —
harshmaur/reddit-scraper's pay-per-event pricing was last changed 2026-04-07 and that
change was a *decrease* ("Reducing the costs further..."); store shows $0.02/GB actor
start + $0.0015–0.002/result tiered, apidojo/tweet-scraper flat $0.0004/tweet. The
squeeze is structural: steady-state spend ≈ $25/30d vs $29 of plan credits ($28
in-code guard), so any manual/debug runs ride the guard edge.

Live-measured economics (scheduler-body triggers, real runs):
- Reddit fan-out window (8 subs × 10 posts, 80 items): **$0.268/window**, ~60% of it
  actor-start fees (8 × ~$0.02). 2 windows/day (04:00/16:00 UTC) → ~$16.1/30d.
- Twitter (apidojo, 250 items × 3 runs/day at 04:06/12:06/21:06) → ~$9.0/30d.
- Billing cycle appears to start ~June 20 (matches secret-store verification date);
  mid-cycle reading was $24.74 with ~3 days left — fits steady state + manual runs.
- **`single_run: true` validation run: REJECTED.** One combined 8-subreddit run
  ($0.164) returned all 80 items from r/ClaudeAI — `maxPostsCount` is a sequential
  total cap and starved the other 7 subs, exactly the starvation the code comment
  feared. Do not enable `single_run_mode` with the harshmaur actor.
- Alternatives surveyed live via the Apify store API (July 17): Reddit —
  automation-lab/reddit-scraper (~$0.003 start + $0.00028–0.00115/post, but
  self-described "recovered" after Reddit blocked its prior paths and vote data
  often 0, which degrades the ln(upVotes+1) engagement weight in vibes-scoring);
  practicaltools/apify-reddit-api (official OAuth2, $0.002–0.004/item, 87.7%
  30-day success). Twitter — xquik/x-tweet-scraper ($0.15/1k, no run fee, small
  review base) vs apidojo ($0.40/1k, 68k users, battle-tested). trudax-lite
  confirmed still degraded (~68% 30-day success).
- Actionable levers if headroom is wanted (not applied this session): Reddit
  1×20/sub daily window instead of 2×10 (−$2.7/30d, same item volume, halved
  intraday freshness); smoke-test xquik for Twitter via a temporary helper fn
  (−$5.6/30d if it passes). Both need a Lovable-side config/cron change.

## 2026-07-10 — Sentiment-accuracy audit (Fable 5, 30-agent fan-out + blind re-judge)

Full-pipeline accuracy audit: 8 parallel code audits (classifier, scoring, each
scraper, keywords, live health, free sources) plus a blind regression — 120 live
classified posts re-judged blind by independent judges with every disagreement
adjudicated. Headline results:

- **Blind eval: 56/120 raw agreement, but 57 of the 64 disagreements were
  relevance leaks** (news digests, ads, passing mentions classified as sentiment),
  43 of them from Bluesky. Sentiment DIRECTION on genuinely relevant posts was
  ~89% accurate. Only 5 genuine sentiment flips survived adjudication.
- **Root cause of the Bluesky leak concentration: production was running
  pre-June-20 code.** Live `posts_found` ran 285–291/run — the old 12-term
  negative-fishing query list (12×25=300 cap) — while the repo's post-cf65318
  code caps at 125 (5 neutral terms × 25). The June 20 de-bias commit was never
  redeployed; shared-module changes (relevance prefilters, prompt tightening)
  likely also stale in every function not redeployed since. Fix: full redeploy
  + verify `posts_found ≤ 125` on the next Bluesky run.
- **Shipped same-day** (commit on `main`): classifier input cap 600→2000 chars,
  targeted-prompt drift re-sync + outage rule + implicit-target rule + neutral
  calibration, batch framing-token sanitization + `result_count_mismatch` guard,
  subreddit context prefix for reddit rows, neutral scored as 0.5 (was 0.3 —
  an all-neutral day scored 30), engagement weight floored at 1 and capped at
  ln(1001), failed-share >15% demotes a day to `partial_coverage`, HN comments
  + Ask-HN bodies ingestion, dead Mastodon phrase-search removed + per-model
  tech-instance hashtags, new free `scrape-appstore` source, Twitter
  `max_items` 80→250 (floor-billed tweets already paid for), keyword rows for
  shipped sub-model names, Reddit r/OpenAI→r/Bard net-zero swap.
- **Explicitly NOT changed** (documented decisions): smoothing EWMA (stability
  over responsiveness — revisit if launch events look muted), hourly raw scores,
  Reddit comment ingestion (still config-off; attribution fix exists in code via
  subreddit context but cost ~2.8× — revisit deliberately), Reddit budget guard
  still checks flat $0.35 planned (making it honest would over-block; flagged
  only), Discourse forums scraper (verified viable — community.openai.com,
  forum.cursor.com, discuss.ai.google.dev all serve anonymous search.json; the
  old scrape-discourse died on a DNS-dead forum list, not the approach — good
  next source if more volume is wanted).

## 2026-07-06 — Apify cost optimization (Fable 5, adversarially reviewed)

Demand was ~$30/mo against the $24/mo + $0.80/day fail-closed guards ($15 spent
mid-cycle), so late-day runs were being budget-skipped nondeterministically. Root
causes and fixes, all verified against actor pages + official Apify/Anthropic docs:

- **Twitter search terms consolidated 8 → 5** (`20260706120000`). apidojo bills a
  50-tweet minimum per query — 8 queries put the floor at $0.16/run, above the
  $0.15 `maxTotalChargeUsd` cap — and the actor documents a 5-batched-query max,
  so terms 6–8 were undocumented behavior (possibly silently unexecuted). New
  floor ~$0.10/run (~$4.5/mo saved at 3×/day). Cadence deliberately kept at
  3×/day: post-consolidation the 3rd run costs ~$2/mo and it's the 14:00 PT
  peak-US window (an earlier draft cut it — reversed as an over-cut on review).
- **Reddit `single_run_mode`** implemented behind a config flag (default off):
  one harshmaur run for all 8 subs would save 7×$0.02 start fees/window (~$8/mo).
  **Validation run 2026-07-06: NO-GO.** All 80 fetched items came from
  r/ClaudeAI (`per_subreddit_items: {ClaudeAI: 80}`, all 8 subs "SUCCEEDED",
  $0.164, ~56s) — the actor exhausts the total `maxPostsCount` cap on the
  first-listed subreddit even with comments off. Flag stays off permanently for
  this actor; code kept as telemetry + ready path for a per-URL-cap actor.
  Side effect: the validation ingested 83 genuinely-new r/ClaudeAI rows (one-time
  extra Claude Reddit volume in that day's sample; real in-window posts, left in).
- **Live budget guards are looser than the docs said**: env overrides
  `APIFY_MONTHLY_SPEND_LIMIT_USD=28` / `APIFY_DAILY_SPEND_LIMIT_USD=2` (seen in
  the run's `apifyBudget` block), not the in-code $24/$0.80 defaults — which is
  why no runs were ever budget-skipped. Post-plan demand ~$0.60/day ≈ $18/mo
  against the $28 guard and $29 plan; usage at validation time $15.73.
- **`check-gemini-self-bias` `DEFAULT_CANDIDATES` dropped Opus** — bare manual
  invocation could bill 300 posts × Opus with no spend cap.
- **Evaluated and rejected**: Anthropic Batch API (50% off ~$8/mo classifier,
  but two-phase drain rework + watchdog conflict at its 60-min backlog alert);
  prompt caching (inert on Haiku 4.5 — 4,096-token min cacheable prefix vs
  ~1,460-token instruction block); classify batch-size 20→40 (~$0.65/mo);
  `-filter:links`/date filters on Twitter queries (~$0 — the 50/query floor
  dominates billing while delivery sits under it); actor swaps (candidates
  logged in the plan; bake-off cost + preserve-working-scrapers).
- **Guards left at $0.80/day + $24/mo by design** — post-plan demand ~$0.66/day
  turns them into true backstops with same-day-retry headroom.
- Baseline audit (Lovable SQL, 14 days to 2026-07-06): Reddit $0.19–0.30/window
  (healthy; one ChatGPT sub-run FAILED 07-05). Twitter **80 charged items at
  ~$0.032/run** — apidojo bills DELIVERED items, not the 50/query minimum, which
  **refutes the floor-billing hypothesis**: Twitter was ~$2.9/mo (not the
  estimated ~$13.5/mo), the 8→5 consolidation is primarily the batch-cap
  data-quality fix rather than a dollar saving, and the `max_items` 80→150 bump
  is REJECTED (billing tracks delivery, so it would roughly double Twitter cost).
  Budget-skip count: **0 rows in 14 days** — the "guard already skipping runs"
  hypothesis was wrong for this window; real demand was ~$0.60/day (Reddit
  start-fees dominate). Per-model Twitter recall baseline for the week-1 watch:
  claude 712, grok 621, chatgpt 402, gemini 70 (gemini is the starvation
  canary in the merged query).

## 2026-07-01 — quality audit (Fable 5) + fixes

Three-lens audit (frontend/UX, backend/pipeline, public-facing/SEO) with adversarial
verification. Shipped in one batch:

- **Deleted `apify-actor-probe`** from the repo, along with the `.lovable/plan.md`
  standing instruction to deploy it. June bake-off helper, ungated with
  caller-controlled `maxTotalChargeUsd`/`maxItems` (no upper clamp) — an anonymous
  Apify-credit spender if deployed. Verified NOT live at audit time (functions
  gateway returns NOT_FOUND vs 400 for deployed functions), so the fix removes the
  deployable recipe rather than a live hole.
- **Fixed the watchdog scraper-staleness arm**: it had matched short source names
  against `scrape-*` slug run rows since its first commit (2026-05-10), inserting 5
  spurious critical rows hourly (~120/day) while real staleness was invisible. Now
  per-source slug thresholds (14h reddit / 11h others) + a 30h no-success arm over a
  72h runs window. Expected observable: the hourly "Scraper 'X' has not run in >12h"
  error_log noise stops after redeploy.
- **Privacy page** now carries the retention policy (~90 days for posts, with the
  three documented carve-outs: aggregate scores, rumor source refs, article quotes)
  and a removal channel (GitHub issues / LinkedIn) — the prerendered meta had promised
  both since May without the page delivering either.
- Rumors/TrendingComplaints error states (outages no longer masquerade as empty
  states), `Promise.all` on the landing RPC pair, chart `role="img"` labels +
  section-level ErrorBoundaries, sitemap lastmod, ItemList JSON-LD on /research,
  404 noindex + canonical suppression (useHead extension), RSS author email removed,
  dead code removed (`classification-queue.ts`, `triggerAggregateVibes`, `fadeUp`,
  `getKnownSurfacesForModel`, duplicate `getPacificDateLabel`, duplicate safe-URL
  helpers), drain fallback defaults aligned to prod (200/20), origin-side 5-min cache
  on `fetch-vendor-status`, eslint edge-function override + GitHub Actions CI.
- **Post-deploy measurement:** the `fetch-vendor-status` in-memory cache never hits in
  production — verified via a `codeVersion` response marker (added specifically because
  Lovable deploys can't otherwise be distinguished from stale code) plus rapid-burst
  probes: the Supabase edge runtime did not reuse isolate module state across requests
  even on a pinned TCP connection. The cache stays in (harmless, and correct if the
  runtime ever changes) but provides no throttling; a real throttle would need shared
  state, which contradicts the function's no-DB/no-service-role design. Accepted.
- Watchdog fix verified live by direct scheduler-body invocation: 5 scrapers checked,
  zero staleness alerts; it immediately surfaced a real pre-existing signal instead:
  50 posts in failed classification state (at the >=50 alert threshold). Open
  follow-up: run `reclassify-posts?mode=reset_failed&error_pattern=transient`
  (dry_run=1 first) via the temporary-helper route to recover them.
- Deferred consciously: scheduler-gate spoofability (documented as accepted risk in
  `AGENT-REFERENCE.md`), chatter cursor tie-skip (needs a migration), reclassify-posts
  broken `find_multi_model_misclassified` branch (fix at next redeploy of that fn).

## 2026-05-16 — methodology + scoring + scraper + historical-numbers audit

Full end-to-end audit. Read-only snapshot pulled 16,496 posts (Feb 15 – May 16) and all
335 daily score rows from public REST. Findings + actions:

- **All four research article numbers verified exact (+0.0)**: Feb 15–18 baseline (claude 71.0 / chatgpt 80.8 / gemini 76.0 / grok 48.5) and Mar 26 – Apr 10 cache-bug window (claude 47.6 / chatgpt 32.0 / gemini 38.4 / grok 34.6). Per-model eligible-post totals (claude 932, chatgpt 1006, gemini 440, grok 259) also reproduce.
- **Reaggregate-vibes 30-day dry-run produced zero score changes** across 124 rows (31/model × 4). Pipeline is fully idempotent against current state. No apply needed.
- **Classifier-drift check (90 days, per-model per-week ratios)**: a 22–37pp neutral-share collapse the week of Mar 16–22 is fully explained by the documented Mar 20–22 pipeline overhaul (Lovable AI gateway → Gemini Flash-Lite → 3.1 Flash-Lite, then Apr 25 → 2.5 Flash). Not active drift; one-time transition. Disclosure added to `how-llm-vibes-classifies-sentiment`.
- **2026-05-07 backfill** via temporary `audit-may16` helper edge fn (deleted post-run): twitter 7→114, HN 1→18, totals 145→269. HN Algolia date-range run inserted 0 (all dedup/filter), Apify date-range run inserted 20 to twitter; remaining post growth came from later scraper cycles.
- **Vendor status-page correlation (90-day window, ±48h match)**: 20 anomalies detected, 5 explained by Anthropic / OpenAI / xAI status events, 15 unexplained (mostly because vendor feeds only retain ~30 days, so March drops lack a live entry). xAI feed IS available at `status.x.ai/feed.xml` — earlier CLAUDE.md note ("no public status feed") was outdated.
- **scraper_runs + error_log return [] HTTP 200 to anon**: RLS denial assumed (admin panel queries via service-role). Not investigated this session — follow-up.

## Design-system primitives — PR provenance

Provenance for the shared design primitives (the live rules are in `CLAUDE.md`). Built
across Apr 2026 polish PRs #5/#7, May 2026 Round 2 PRs #18–#25, Round 3 PRs #27–#36:

- `Surface.tsx`: `tight` size removed R3-06; `tone="accent"` left-border variant removed R2-07.
- `FilterChip.tsx`: `variant` rect/pill prop removed R2-03.
- `Tag.tsx`: added R3-03; replaced every shadcn `<Badge>` and hand-rolled pill (severity, correlation, research tags, "Updated", translation).
- `ModelCard.tsx` deduped R3-04 (`showSparkline`); `ChatterPost.tsx` deduped R3-05 (`extraMeta`, `hideModel`).
- `SectionHeader.tsx`: `icon` prop removed R2-02; sentence-case titles R3-08.
- `BarList.tsx`: added R2-06.
- `ScoreMetaBadge` + `DataFreshnessIndicator` deleted in Round 2 — don't reintroduce.
- Type ladder: `text-hero` rung added R3-01. Severity/staleness tint rules R3-02 / R3-07.
