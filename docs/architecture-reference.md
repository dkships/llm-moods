# Architecture Reference

Reference material moved out of `CLAUDE.md` (2026-07-07). Operating rules live in `CLAUDE.md` and `AGENTS.md`; deep pipeline detail (classifier, scrapers, rumors, frontend catalog) in `AGENT-REFERENCE.md`; audit records in `OPERATIONS-HISTORY.md`.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18.3 + TypeScript 5.8 |
| Build | Vite 8 (SWC plugin) |
| Routing | React Router 7 (lazy-loaded pages) |
| UI | shadcn/ui (Radix + Tailwind 3.4) |
| Charts | In-house SVG (`src/components/LineChart.tsx`) |
| State | TanStack React Query 5 |
| Backend | Supabase (PostgreSQL + Edge Functions) |
| Edge Functions | 21 Deno functions (6 active scrapers + utilities) |
| Sentiment AI | GPT-6.1 Sol via OpenAI Chat Completions; provider pluggable via `CLASSIFIER_MODEL` (claude-*/gpt-*/else Gemini) |

## Key Routes

- `/` — Landing page (hero + model preview grid)
- `/dashboard` — All models with scores against their usual level, chatter feed
- `/model/:slug` — Model detail (history chart, complaint/source breakdown, posts, vendor events overlay, recent-incident card, official status card with anomaly correlation, surface-tagged recent posts)
- `/compare` — Side-by-side two-model comparison (score, 30-day trend, complaints, sentiment mix, recent chatter)
- `/rankings` — "Top models" in the nav (2027-01-01): which model to pick for five jobs, a table of current models, and score against price. Live data through `get_public_ranking_boards()`, with a committed snapshot behind it
- `/research` — Research index (long-form articles index)
- `/research/:slug` — Research article (live embedded charts via `chart-model` markdown sentinel; first article ships with CSV download + Dataset JSON-LD)
- `/benchmark` — Ship Sense benchmark leaderboard (static snapshot from github.com/dkships/ship-sense; regenerate via `npm run sync:shipsense` after each official run)
- `/rumors` — Rumors radar: auto-aggregated community chatter about *unreleased* models (version + stage + hedged ETA + rumored benefit + signals), ranked by cross-platform corroboration. DB-driven via `get_public_rumors`.
- `/privacy` — Privacy & data practices + content-removal channel (GitHub issues / LinkedIn; no email on public surfaces)
- `/admin/scrapers` — Scraper run monitor + score anomalies panel. **Dev-only** (gated on `import.meta.env.DEV`; production bundles physically exclude the chunk).
- `/og/:slug` — Dev-only OG card preview at fixed 1200×630 for capturing per-article share images.

## Database Schema

| Table | Purpose |
|-------|---------|
| `models` | Tracked LLM models (slug, name, accent_color) |
| `scraped_posts` | Raw posts with sentiment + complaint classification + translation |
| `vibes_scores` | Aggregated daily/hourly scores (0-100) |
| `ranking_boards` | One row per benchmark source or price list for Top models, rewritten daily by `sync-model-rankings` (2027-01-01) |
| `model_versions` / `version_sentiment` | Release names to look for in posts; the daily count of sentiment per version (2027-01-01) |
| `model_keywords` | Keyword → model matching for scrapers (incl. upcoming-version + codename rows for the rumors radar) |
| `scraper_config` | Runtime scraper settings (subreddits, etc.) |
| `scraper_runs` | Audit log per scraper execution |
| `error_log` | Debug error tracking |
| `model_rumors` | Rumors-radar accumulator: one row per (model_slug, version_key), corroboration counts + hedged ETA + signals |
| `classifier_usage_daily` | Token ledger: one row per day × model × service_tier, incremented by the drain via `record_classifier_usage` (2026-08-22). Cost source of truth |
| `scheduler_tokens` / `service_locks` | pg_cron auth token; mutex for drain/score refresh |
| `vendor_incidents` / `vendor_status_snapshots` | Official status-page incidents snapshotted every 6 h from `fetch-vendor-status` via pg_net (2026-09-20); pending-request bookkeeping. Public read: `get_public_vendor_incidents` |

`classification_queue` and `api_quota_usage` (+ `claim_api_quota`) were dropped 2026-08-22 — dead since May.

`scraped_posts` also carries `rumor_checked_at` / `rumor_data` (rumor-extraction state) and `topic` / `topic_version` / `topic_attempts` (written by `label-topics`, 2027-01-01).

**RPC Functions:** `get_landing_vibes()` (headline skips a thin current day since 2026-09-20), `get_complaint_breakdown()`, `get_source_breakdown()`, `get_trending_complaints()`, `get_public_rumors()`, `get_public_vendor_incidents()`, `get_public_ranking_boards()`, `get_public_topic_breakdown()`, `get_public_version_sentiment()` (public read), `get_rumor_candidates()` (service-role only)

## Cron architecture (May 2026)

The pipeline runs as independent pg_cron rows, each within its own 400 s edge-function budget. No orchestrator. Migration: `20260508183000_decompose_pipeline_to_independent_crons.sql`.

| Cron | Schedule (UTC) | PT | Function |
|---|---|---|---|
| `scrape-reddit-apify-3x` | `0 4 * * *` | 21:00 PT | `scrape-reddit-apify` (**1×/day × 20 posts/sub** since 2026-08-22 — Apify budget; job name unchanged) |
| `scrape-reddit-apify-second` | `0 16 * * *` | 08:00 PT | `scrape-reddit-apify` with `slot: "second"`: the `split_subreddit` rows only, 10 posts each (since 2026-12-10) |
| `scrape-hackernews-3x` | `2 4,12,21 * * *` | +2 min | `scrape-hackernews` |
| `scrape-bluesky-3x` | `4 4,12,21 * * *` | +4 min | `scrape-bluesky` |
| `scrape-twitter-3x` | `6 4,16 * * *` | 21/09 PT | `scrape-twitter` (**2×/day** since 2026-08-22 — Apify budget; job name unchanged) |
| ~~`scrape-mastodon-3x`~~ | — | — | `scrape-mastodon` **unscheduled 2026-08-22** (83% of its posts classified irrelevant; function + config kept, re-schedule via `cron.schedule`) |
| `scrape-appstore-3x` | `10 4,12,21 * * *` | +10 min | `scrape-appstore` (Apple review RSS, free/keyless; added 2026-07-10) |
| ~~`scrape-github-issues-3x`~~ | — | — | `scrape-github-issues` **unscheduled 2026-09-01** (39% of classifier volume, 73% irrelevant, negative-only; `github` also excluded from scoring; function + config kept) |
| `scrape-openrouter-3x` | `14 4,12,21 * * *` | +14 min | `scrape-openrouter` (newly-listed tracked-vendor models → rumors radar; added 2026-08-22) |
| `drain-classification-queue-2min` | `*/2 * * * *` | every 2 min | `drain-classification-queue` (body: `limit=200`, `batch_size=20` → 10 classifier calls/pass) |
| `aggregate-vibes-q30` | `20,50 * * * *` | every 30 min, offset | `aggregate-vibes` (refreshes last 7 days; `queued_posts` heals as drain catches up, `failed_posts` only via `reclassify-posts?mode=reset_failed`) |
| `pipeline-watchdog-1h` | `17 * * * *` | hourly at :17 | `pipeline-watchdog` |
| `label-topics-10min` | `7-59/10 * * * *` | every 10 min | `label-topics` (one topic per positive or negative post; never touches sentiment or scores) |
| `sync-model-rankings-daily` | `40 9 * * *` | 01:40 PT | `sync-model-rankings` (Epoch, Arena, LiveBench and models.dev into `ranking_boards`) |
| `refresh-version-sentiment-daily` | `25 13 * * *` | 05:25 PT | SQL only: `refresh_version_sentiment()` |
| `cleanup-stuck-scraper-runs` | `*/30 * * * *` | every 30 min | (SQL only — marks runs >30 min as failed) |
| `cleanup-old-posts-weekly` | `0 8 * * 0` | Sun 01:00 PT | `cleanup-old-posts` |
| `aggregate-rumors-hourly` | `40 * * * *` | hourly at :40 | `aggregate-rumors` (rumors radar; hourly fast lane since `20260711210000_rumor_discovery_fast_lane.sql` — replaced the 2×/day `aggregate-rumors-2x` row) |
| `vendor-status-request-6h` / `vendor-status-ingest-6h` | `5 */6 * * *` / `10 */6 * * *` | every 6 h | SQL only: pg_net POST to `fetch-vendor-status` per vendor, then `ingest_vendor_status_snapshots()` upserts `vendor_incidents` (added 2026-09-20) |
| `vacuum-pg-net-responses-daily` / `prune-cron-run-log-daily` | `30 9 * * *` / `35 9 * * *` | 01:30 PT | SQL only: `VACUUM (ANALYZE) net._http_response` (autovacuum never sees this table) and a 14-day prune of `cron.job_run_details` (added 2026-12-10) |

Drain capacity: every 2 min at `limit=200`, `batch_size=20` ≈ 6,000 posts/hr. The watchdog writes `severity='critical'` rows into `error_log`. Drain/queue mechanics, failed-vs-queued semantics, and watchdog thresholds: `AGENT-REFERENCE.md`.

## Scrapers (Edge Functions)

Reddit (Apify), Hacker News (Algolia API — stories + comments since 2026-07-10), Bluesky (AT Protocol), Twitter/X (Apify), Mastodon (public API, 5 instances; hashtag timelines only — unauthenticated phrase search was dead and removed 2026-07-10), App Store reviews (Apple RSS, free/keyless, added 2026-07-10). Lemmy was dropped in Phase 12 (yielded 0.4 posts/run for 18 wasted Gemini calls; mostly Reddit cross-posts). Free scrapers run on their own pg_cron rows at the three Pacific-time windows (05:00, 14:00, 21:00 PT), staggered by minute; the paid Apify scrapers run less often (Reddit 1×/day, Twitter 2×/day) so the $29/mo plan lasts the month — it was exhausted around day 17 before 2026-08-22. Mastodon is unscheduled (2026-08-22). Scrapers insert posts as `classification_status='pending'`; classification is drained by the separate `drain-classification-queue` cron, and `aggregate-vibes` runs independently to refresh scores.

**Tracked models:** Claude, ChatGPT, Gemini, Grok (DeepSeek and Perplexity were removed 2026-03-21).

### Known reliability issues

- **Reddit scraper swapped to `harshmaur/reddit-scraper` (June 2026, bake-off winner).** Root cause of the old failures: `trudax~reddit-scraper-lite` relied on Reddit's public `.json` API, which Reddit shut down (403) in May 2026 → ~75% degraded runs / ~14 items. harshmaur is HTML-parsing on residential proxies (bake-off: 100% success, fast, posts+comments). Actor is config-driven (`scraper_config.actor_id`); revert by setting it back to `trudax/reddit-scraper-lite`.

## Environment Variables & Secrets

**Frontend (VITE_ prefix):**
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` — public anon credentials, hardcoded as fallbacks in `src/integrations/supabase/client.ts`. Safe to expose (RLS enforces security).
- No setup needed locally. To point at another project, set both in a gitignored `.env`.

**Edge Functions (Supabase secrets — never commit these):**
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
- `OPENAI_API_KEY` — production sentiment classifier (GPT-6.1 Sol); added 2026-08-08 for the GPT-5.6 cutover
- `CLASSIFIER_MODEL` — active classifier model id (`gpt-6.1-sol`); the cutover/rollback switch
- `ANTHROPIC_API_KEY` — Claude provider key for `CLASSIFIER_MODEL` rollback (e.g. `claude-haiku-4-5-20251001`, the pre-2026-08-08 production model); dedicated `llm-moods-classifier` key
- `GEMINI_API_KEY` — the **paid spillover / second-opinion grader**, not the primary classifier (the only Gemini key; billing must stay active on its Google project — pacing details in `AGENT-REFERENCE.md`).
- `LOVABLE_API_KEY` — Lovable AI gateway key (no longer used by scrapers, kept for Lovable platform)
- `APIFY_API_TOKEN` — Apify token (Reddit + Twitter, and any future Apify-based source); `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD`
- Actual secret store (verified 2026-06-20) is exactly: `CLASSIFIER_MODEL`, `ANTHROPIC_API_KEY`, `RUN_PIPELINE_TRIGGER_SECRET`, `GEMINI_API_KEY`, `APIFY_API_TOKEN`, `BLUESKY_APP_PASSWORD`, `BLUESKY_HANDLE`, `LOVABLE_API_KEY`, plus `OPENAI_API_KEY` (added 2026-08-08 for the GPT-5.6 classifier). Earlier-documented `MASTODON_URL/TOKEN`, `DISCOURSE_*`, `GITHUB_TOKEN`, `LEMMY_*` are **not** present — Mastodon runs on public endpoints (no token); those integrations are inert.

**Security notes:**
- `.gitignore` excludes every `.env*` file
- All tables have RLS enabled. As of PR #38 (2026-05-24) there are **no anon read policies** on `models` / `scraped_posts` / `vibes_scores` / `model_keywords` — a direct anon read gets "permission denied" (table grants revoked 2026-12-21). Public reads go through `SECURITY DEFINER` `get_public_*` RPCs (defined in `20260523120000_public_rpc_security_hardening.sql`); any new public data needs a new such RPC, not a direct table read.
- All edge functions use service role key via `Deno.env.get()`, never hardcoded

## Code Patterns

- **Memoization:** `memo()` on model cards and list items
- **Lazy loading:** Routes, charts
- **Prefetching:** Hover on model cards prefetches detail data
- **React Query:** 10 min stale time for public queries, 30s for scraper monitor
- **Infinite scroll:** Chatter posts (25/page cursor-based on `posted_at`)
- **Sentiment scale:** 0-40 bad (red), 41-65 mixed (amber), 66-100 good (green) — colors flow through `SENTIMENT_HSL` in `src/lib/vibes.ts`
- **Muted text convention:** `text-foreground` for primary statements / scores / headings, `text-text-secondary` for body, `text-text-tertiary` for meta / captions / labels. Avoid arbitrary `text-foreground/{60..90}` opacities in new code (Tailwind aliases live in `tailwind.config.ts`).
- **Head management:** `useHead` hook (`src/hooks/useHead.ts`) sets per-route title, description, OG tags, and canonical URL by mutating existing `<head>` tags in `index.html`
- **Sitemap:** `public/sitemap.xml` is static — update manually when adding/removing tracked models

## Known Limitations

- All Edge Functions have `verify_jwt = false` (application-layer gates instead — see CLAUDE.md)
- Sentiment classification prompt is centralized in `_shared/classifier.ts` (batch + single)
- Error handling in scrapers silently logs to `error_log` table
