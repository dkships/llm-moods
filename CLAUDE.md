@AGENTS.md

# LLM Moods (LLM Vibes)

Real-time AI sentiment dashboard for 4 LLM models across 5 social platforms; live at llmvibes.ai (Lovable-hosted). Reference docs: stack/routes/schema/cron tables in `docs/architecture-reference.md`; deep operational detail (classifier, scrapers, rumors pipeline, frontend catalog) in `AGENT-REFERENCE.md`; audit records in `OPERATIONS-HISTORY.md`.

## Lovable Workflow

Beyond the AGENTS.md rules:
- **Finish the job yourself via the Lovable MCP — never hand David manual Lovable steps.** He has standing authorization for the full path: push to `main`, then publish and verify. Do not end a turn with "paste this into Lovable chat" or "click Publish"; that is the failure mode this rule exists to kill.
- **Push without being asked**: after a change builds (`npm run build`), commit AND push to `main` — Lovable only syncs from `main`, so unpushed work is invisible to David.
- **Publishing is a separate step from syncing, and a push alone does NOT reach llmvibes.ai.** Sequence:
  1. Push to `main`.
  2. Confirm Lovable synced: `mcp__lovable__list_projects` → `latest_screenshot_url` embeds the commit sha (`id-preview-<sha>--...`).
  3. `mcp__lovable__deploy_project` with **only** `project_id` (`94f104f7-b72c-4dc6-b12d-e84aa593cba4`) — passing `name` rewrites the published slug. Goes live in ~45 s. Do not wait for an auto-deploy: Lovable does not republish on a git push (a bot push in Sept 2026 sat unpublished for a week).
  4. Verify by hash equality, not by eyeballing: `curl -s https://llmvibes.ai/ | grep -o '/assets/index-[A-Za-z0-9_-]*\.\(css\|js\)'` should match `ls dist/assets/index-*`.
     - Lovable resolves caret ranges fresh instead of honoring `package-lock.json`, so right after a dependency bump the JS hash can differ while the CSS hash matches. Then diff a small live chunk (e.g. `external-link-*.js`) against the local one — a mismatch that is only a chunk-hash reference plus a newer in-range dep version means the source is live.
     - Never verify against `id-preview--<project_id>` — it serves a different, smaller build.
- **Migrations and ad-hoc SQL go through `mcp__lovable__query_database`** (supports DDL and writes), not a chat prompt. Dry-run reads first; a write against production is permanent.
- Edge Function deploys still need `mcp__lovable__send_message` — but that tool has a verified stale-response bug (returns a byte-identical cached reply and has falsely claimed success). Never trust its return value: confirm via `list_messages` plus the actual observable state (a `codeVersion` marker in the function response, or `cron.job` rows).
- Avoid restructuring directories or renaming files Lovable manages. Don't edit `src/components/ui/` (shadcn-managed) or remove the `lovable-tagger` dev dependency.
- Never enter API keys directly in Lovable — use Supabase Edge Function secrets.
- If Lovable and GitHub diverge, Lovable pushes its side to a `lovable-sync` branch for manual PR merge (source: https://docs.lovable.dev/integrations/github) — treat such a branch as real work, not noise.

## Development

```bash
npm run dev    # Vite dev server (localhost:8080)
npm run build  # prebuild runs `tsx scripts/generate-rss.ts` first
npm run lint   # ESLint
npm run test   # Vitest
```

## Edge function auth gates: keep them

Edge functions that hit paid APIs (Anthropic, Apify, Gemini, etc.) MUST keep their `isInternalServiceRequest` gate. The repo and the anon key are public, so an ungated function is a public quota-burner. Do NOT remove an application-layer gate to work around invocation friction.

- Stay gated: `reclassify-posts` and anything that calls Anthropic/Gemini/Apify or performs unbounded writes. `aggregate-vibes`, `cleanup-old-posts` accept service-role JWT **or** the pg_cron scheduler body `{scheduler:"pg_cron", pipeline:"<source>"}`; `reaggregate-vibes` requires service-role or the scheduler token (`pipeline:"reaggregate-vibes"`, sent with `net.http_post` and the token read inside SQL, since 2026-11-17); bare anon gets 403.
- Scraper gates accept three callers: service-role JWT, `RUN_PIPELINE_TRIGGER_SECRET` header, or anon JWT with the pg_cron scheduler body (lets pg_cron invoke scrapers without leaking service-role into a public-repo migration).
- One-shot invocations of gated functions go through a temporary helper edge function, never raw SQL — procedure and gate history in `AGENT-REFERENCE.md`.

## Pipeline (pg_cron)

- Independent pg_cron rows, no orchestrator, each within its own 400 s edge-function budget. Full cron table: `docs/architecture-reference.md`. Live cron diverges from migration history — check `cron.job` for actual state.
- `run-pipeline` / `run-scrapers` were deleted 2026-08-22 (unscheduled since the merged pipeline blew the 400 s budget). `isRunPipelineTriggerRequest` / `RUN_PIPELINE_TRIGGER_SECRET` remain — they gate every function, not just the old orchestrator.
- Classifier cost: `classifier_usage_daily` (per day × model × service_tier, written by the drain) is the source of truth — don't quote doc figures. OpenAI runs on the **flex** service tier (50% of standard) via `OPENAI_SERVICE_TIER` (default `flex`; `auto`/`default` to revert, no redeploy); the drain defers flex capacity 429s (retry on flex in 4 min) and pays `auto` only for rows ≥45 min old; timeouts fall back to `auto` per request. `gpt-6.2-*` has no flex and runs at standard priority.
- Mastodon is unscheduled (2026-08-22, 83% irrelevant); Reddit runs 1×/day × 20 posts/sub across 8 subs (r/Bard added 2026-12-10; r/OpenAI dropped 2027-01-01 at 25.6% relevant; r/LocalLLaMA trialled and dropped 2026-12-10); the four busy subs (`split_subreddit` rows: ClaudeAI, ChatGPT, ClaudeCode, GeminiAI) take 10 posts at 04:00 UTC and 10 at 16:00 because their 20 newest posts cover only 2-3 hours; Twitter 2×/day — the Apify $29 plan was being exhausted ~day 17.
- Threads (`scrape-threads`, Apify) is built and deployed but **unscheduled** (2026-11-17): fresh posts are reachable, but the trial was 4 relevant of 45 at ≈$3 per 100 relevant, mostly horoscopes and prompt-marketing bait. The official Threads API would return the same posts. Details in `AGENT-REFERENCE.md`.
- GitHub issues (`scrape-github-issues`) is unscheduled (2026-09-01): 39% of classifier volume, 73% irrelevant, and bug reports can only score negative, so `SCORE_EXCLUDED_SOURCES` in `_shared/vibes-scoring.ts` also keeps `github` rows out of the score. Re-schedule via `cron.schedule` if it ever earns its cost; the rows still feed the complaints/sources panels.
- Topics (2027-01-01): `label-topics` asks a second, separate question after sentiment, so it can't change a label or a score. Topic shares are good for which topics are common, not for small differences: readers agree with each other 77% of the time and with the labels 74.5%. Change the wording only with a new check (`preview` mode, procedure in `AGENT-REFERENCE.md`).
- Top models (2027-01-01): `sync-model-rankings` stores six public boards a day; every rule and sentence is derived in `src/lib/rankings.ts`, never typed by hand. Run `npx tsx scripts/sync-rankings-snapshot.ts` before a publish so the static page and the Home rows are current. Home hides a row once its scores are 45 days old.
- App Store reviews are capped at 35% of a day's scoring weight (`SOURCE_SHARE_CAPS`); every other source keeps the 50% cap. Consumer star ratings were 55-80% of Gemini's and Grok's relevant volume. The source stays (decided 2027-01-01): without it the average daily score drops about 20 points for Grok, 13 Gemini, 7.5 ChatGPT and 4 Claude, and no replacement was found. To stop it, unschedule `scrape-appstore-3x`.
- Tweets count in full since 2027-01-01 (`full_content`, like Bluesky). Rows from before keep `title_only` and its 0.6 weight, so scores phase in over 28 days and nothing was recomputed: the usual score rises about 2.5 for Grok, 1.6 Gemini, under 1 Claude, about 0 ChatGPT. Until about 2027-02-05 the weekly label can read "steady" where Grok really fell, so don't call a Grok trend from that label alone.
- The published daily score is **fixed-mix** since 2026-11-17 (`computeFixedMixScore`): each source is held at its usual share of the model's weight (trailing 28 days, same caps) and measured against its own usual level, and a thin source is shrunk toward that level. A source mix set by scraper config used to move the number (ChatGPT 50 -> 42 on a day with no App Store rows). `vibes_scores.pooled_score` keeps the old pooled number. History was recomputed from 2026-09-28 only: research charts pin windows through 09-27, so never reaggregate earlier than that, nor with `days_back` above 60 (posts are deleted after 90 days and each score needs the 28 days before it). A new source or subreddit phases in over 28 days and can't jolt a model's score. Backtest in `OPERATIONS-HISTORY.md`.
- Recover transient classification failures: `reclassify-posts?mode=reset_failed&error_pattern=transient` (confirm with `dry_run=1` first). `reclassify-posts?mode=multi_model` fixes historical multi-model posts; run `reaggregate-vibes` after.
- Reddit actor is config-driven (`scraper_config.actor_id`), currently `harshmaur/reddit-scraper-pro` (same author/schema as `harshmaur/reddit-scraper`, 32% cheaper; swapped 2026-10-23, revert via config). Twitter actor is config-driven the same way, currently `apidojo/tweet-scraper` (back since 2026-12-10: `xquik/x-tweet-scraper` fell from 250 tweets a run to about 40 while every run still logged success; to retry xquik, set `actor_id` back and trigger one run). xquik needs `maxItemsPerTarget` or later lanes come back empty on a SUCCEEDED run — empty lanes log as `apify-error`. The hourly watchdog alerts when a scraper's last 3 healthy runs all find under half its usual volume (`_shared/volume-check.ts`). Don't revert to `trudax/reddit-scraper-lite` — it used Reddit's public `.json` API, dead (403) since May 2026. Keep `scraper_config.listing_mode=new_page` (2026-09-01): the actor's `subredditUrls` mode ignores sort and returned mostly days-old posts (10-24 candidates/run); `/new/` listing pages via `startUrls` give 0 stale and ~120 candidates for the same $0.34-0.45. Watch `stale_skipped` in run metadata.
- Search terms (2026-11-17): Bluesky reads `search_term` config rows, and rumor terms on Bluesky and X follow the radar automatically (`_shared/search-terms.ts`, the X rumor lane's `{ACTIVE_RUMORS}`). **On a model launch, also update the current-model-name rows** (e.g. `Opus 5.5`, `GPT-6.2`) alongside `released: true` and `vendor-events.ts` (fill `models`, and `access` for a limited launch, so Top models can list it), and add a `model_versions` row in a new migration; a test fails while a launch has none. Bluesky `term_hits` shows a dead term. Bluesky skips link shares and `get_noisy_authors` accounts, measured to cost 1.8% of relevant posts (OPERATIONS-HISTORY 2026-11-17).
- Twitter lanes are 7 (ChatGPT; Claude; Gemini; Grok; rumor; merged leaker+press roundup since 2026-12-10; `from:icedritual` since 2026-12-11, because his rare posts were crowded out of the roundup) with `max_items` 300. `trusted_handle` config rows name authors whose posts skip the length and context checks (`_shared/trusted-authors.ts`), and `aggregate-rumors` sends every `TRACKED_LEAKER_HANDLES` post to the extractor through `get_leaker_candidates`, lexicon match or not. On the six-lane change: Gemini left the lane it shared with Claude, which gave it 9.5 relevant tweets a day, and a six-lane run returned the full 300. Grok got its own lane because the old merged lane gave it ~2.5 relevant tweets/day; the two `from:` roundups only used ~14 of their 100-tweet floor per run, so merging them was free. Bare `grok` and `@grok` stay out — both matched bot summons ("@grok is this true?"), 100% irrelevant.
- Headline score = latest daily row that is not *today-and-thin*: `get_landing_vibes` skips the current Pacific day while it has `< 5` eligible posts (Grok read "19 · bad vibes · low sample" off one post at noon), and `is_stale` means older than yesterday. The chart still draws today as a dashed provisional tail.
- Official status incidents are persisted every 6 h into `vendor_incidents` by two SQL-only pg_cron rows (`vendor-status-request-6h` → pg_net → `vendor-status-ingest-6h`); public read via `get_public_vendor_incidents`. All four vendors, xAI included. Google rows are rare by nature: `status.cloud.google.com` lists only major incidents (8 in total on 2026-11-18, the last Gemini/Vertex one from 2026-02-27), so an empty Google result is not a parser fault.

## Classifier & scraper invariants

Read `AGENT-REFERENCE.md` before changing `_shared/classifier.ts` or any scraper. Invariants that must hold:
- Classifier model is a pure config flip via `CLASSIFIER_MODEL` (claude-* → Anthropic, gpt-* → OpenAI, else Gemini; keys `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY`).
  - Production model is `gpt-6.1-sol` since 2026-12-21, on flex at `low` effort (17-arm eval in `OPERATIONS-HISTORY.md`): level with or better than 6.2 for about a third of the cost (≈$10/mo vs ≈$28/mo). `gpt-6.2-*` 400s on flex, and both 400 on `reasoning_effort: "none"`; the code handles each. Instructions go out as a separate developer message so they cache (revert: `OPENAI_PROMPT_LAYOUT=single`).
  - Output is `lean`: an irrelevant post returns only `{post, relevant:false}`, and results are placed by post number, never by position. Never drop the `post` key: position-matched short output put labels on the wrong posts in July 2026. Revert: `CLASSIFIER_OUTPUT_FORMAT=full`.
  - Spillover is `gemini-helium` (`GEMINI_FALLBACK_MODEL`). Google retires ids silently and reroutes them to a weaker model, so check its deprecations page when touching Gemini ids.
  - Rollback, no redeploy (all providers stay live): `CLASSIFIER_MODEL=gpt-6.2-sol` (previous production, standard priority), then `gpt-6-sol`, `claude-sonnet-5-6` or `gemini-helium`.
  - Run model evals with `classifier-eval-batch` (procedure in `AGENT-REFERENCE.md`). The OpenAI/Anthropic keys exist only as edge secrets — never ask David for keys.
- Strict tool use (`strict:true`) stays OFF — nullable-union schema 400s under the structured-output subset (verified in prod 2026-06-02)
- Reddit comment ingestion stays disabled (`include_comments=false`) until a comment→parent-post attribution fix exists
- `maxTotalChargeUsd` is the authoritative Apify per-run cost cap. The guard in `_shared/apify-budget.ts` sums **this pipeline's own runs** from `scraper_runs.metadata.apify_usage` (rolling 30d / 24h) — never account-wide Apify usage, which is shared with unrelated actors and blocked LLM Vibes for a week in Aug 2026. It sums `ledger_usd` (event-price estimate or Apify's figure, whichever is higher), so an actor swap must also update `ACTOR_EVENT_PRICES` in that file.
- There is no `GEMINI_FREE_API_KEY` — spillover and the self-bias oracle use the paid `GEMINI_API_KEY` (billing must stay active)

## Rumors radar (`/rumors`)

Pipeline detail is in `AGENT-REFERENCE.md`; read it before touching anything rumor-related.

- Recurring manual touch: refresh the codename/next-version `model_keywords` rows and the `FAMILY_ALIASES` + `COMPETITOR_DENY` + `NON_MODEL_DENY` seeds in `_shared/rumor-canon.ts` each cycle.
- `NON_MODEL_DENY` drops right-vendor names that aren't model versions (product surfaces, feature flags, image-gen checkpoints). The extractor's released-set prompt is generated from `FAMILY_ALIASES`.
- To hide a just-launched model instantly with zero backend deploy, set `released: true` on its alias entry — that covers display only; `aggregate-rumors` needs a redeploy before the extractor prompt and the write-time filters see a catalog edit (it is the sole edge function importing `rumor-canon.ts`).
- ETAs are always framed as unconfirmed community estimates, never forecasts.

## Ship Sense benchmark (`/benchmark`)

`.github/workflows/sync-ship-sense.yml` polls github.com/dkships/ship-sense daily, regenerates the snapshot, and **pushes to `main` on its own** — expect bot commits touching `src/data/ship-sense-{snapshot,teaser}.ts` and `public/benchmark/og.png`, and always `git fetch` before local edits. It verifies with lint + test + build before pushing.

- **A bot push does not reach llmvibes.ai**: Lovable syncs main into the editor but never republishes on its own (docs: "later changes are not automatically pushed live"; verified 2026-09-14, the site sat one commit behind for a week), and the Lovable MCP is OAuth-only so CI cannot publish.
- Each push opens or updates a `publish-needed` issue — run the publish sequence from the Lovable Workflow section and close the issue.

- Those three files are generated. Edit `scripts/sync-ship-sense.ts` (derivation, ported from ship-sense `src/leaderboard.py`) or `src/data/ship-sense.ts` (types + prose helpers) instead; `npm run sync:shipsense` regenerates locally, `-- --dry-run` reports without writing.
- Everything the page renders is derived, including the scored-window eyebrow and the provenance sentence. Don't reintroduce hand-copied counts, dates, or model names — they defeat the unattended sync. Same for the tests: assert internal consistency, never a model count.
- A new run_id or version does **not** auto-push; the workflow opens an issue, because a re-scored bank can change the README-sourced copy this repo keeps by hand (`SHIP_SENSE_DIMENSIONS`, the method/limitations paragraphs). Re-run with `force` to push anyway.
- Scoring dates are reconstructed from `price_verified` (Ship Sense verifies prices at scoring time) — see `scoringDates()` in `scripts/ship-sense-derive.ts`. If it ever disagrees with the ship-sense README, the README wins.

## Frontend design rules

Full pattern catalog (vendor events overlay, surface tagging, anomaly detection, status integration, research-article system, prerender/OG pipeline, primitive APIs) is in `AGENT-REFERENCE.md` — read the relevant entry before touching those areas. Always-on rules:

- Use the shared primitives, don't re-inline: `Surface.tsx` (card wrapper), `FilterChip.tsx`/`Tag.tsx` (the only two pills), `ScoreBoard.tsx` (all models on one scale), `ScoreTrend.tsx` (daily scores running into the 0-100 scale, one model or two), `TopicList.tsx` (topic shares), `PostFeed.tsx`/`ChatterPost.tsx` (posts), `SectionHeader.tsx`/`PageHeader.tsx`.
- **Type ladder** is 9 rungs (`hero / score-xl / score / page / section / lead / body / meta / label`, in `src/index.css`), all Space Grotesk in sentence case: no monospace labels, no tracked caps, no strings joined with middle dots. Add `tabular-nums` only in aligned number columns — pick a rung, never hand-rolled `text-[Npx]` / `text-lg` / `text-xs uppercase tracking-wide`.
- **Sentiment colors** derive only from `SENTIMENT_HSL` in `src/lib/vibes.ts` — no hex literals or palette classes.
- **Muted text**: `text-foreground` for primary/scores/headings, `text-text-secondary` for body, `text-text-tertiary` for meta — no arbitrary `text-foreground/{60..90}` opacities in new code.
- **The shared 0-100 scale is the site's signature** (2026-12-21): band edges live in `src/lib/vibe-scale.ts`, and the words around a score (`usualText`) in `src/lib/vibe-copy.ts`. A score is compared with the model's own four weeks before the past 7 days (the same "usual" on every page), flagged at 5+ points, never with the day before: daily moves average 3 points, and the old "Down 5" flagged a normal Gemini while a slumping Claude read "No change" (2026-12-31). Bad/mixed/good are the only strong colors on a data page.
- **Accent (primary) hue** is reserved for chart stroke and the NavBar. Severity/staleness read through `--destructive`/`--warning` *tints* with neutral text. The research-article surface is a deliberate editorial exception — don't neutralize it.
- Aesthetic direction is **restraint**: flat cards, lists instead of card stacks, no glows or blurred backdrops, single calm border-color hover. The one entrance motion is the scale marker settling into place.
- Data-quality warnings are **asymmetric** — shown only when something is off; silence implies the data is fine.
- **First paint is the static HTML** (2026-12-21): the build renders each page's loading layout into `#root` with its CSS inline, and React replaces it with the same layout. So a page's first render must not read `window`, the URL query or the clock, and its loading state must fill the same boxes as the loaded one. A new page also goes in `src/pages/registry.ts` and `PAGE_SOURCES` in `scripts/prerender-routes.ts`.
- New public routes must be added to the `scripts/prerender-routes.ts` route table AND `public/sitemap.xml` (static — also update it when tracked models change); social shares must use the literal `.html` path form (Lovable host quirk).

## Secrets

- Edge-function secret store (verified 2026-06-20) is exactly: `CLASSIFIER_MODEL`, `ANTHROPIC_API_KEY`, `RUN_PIPELINE_TRIGGER_SECRET`, `GEMINI_API_KEY`, `APIFY_API_TOKEN`, `BLUESKY_APP_PASSWORD`, `BLUESKY_HANDLE`, `LOVABLE_API_KEY`, plus `OPENAI_API_KEY` (added 2026-08-08 for the GPT-5.6 classifier). No `MASTODON_*`, `DISCOURSE_*`, `GITHUB_TOKEN`, or `LEMMY_*` — those integrations are inert (Mastodon uses public endpoints).
- Frontend `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` are public anon creds, hardcoded as fallbacks in `src/integrations/supabase/client.ts` — safe to expose.

## Accuracy

Before claiming scraper/classifier behavior, check the `_shared/` modules — many features moved out of per-scraper files.
