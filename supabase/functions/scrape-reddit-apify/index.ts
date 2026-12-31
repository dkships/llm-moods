import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { abortApifyRun, APIFY_DATASET_TIMEOUT_MS, APIFY_START_TIMEOUT_MS, apifyDatasetItemsUrl, apifyHeaders, apifyRunUrl, checkApifyBudget, estimateRunCost, fetchApifyRun } from "../_shared/apify-budget.ts";
import {
  createRunRecord,
  deriveRunMetrics,
  getConfigBoolean,
  getConfigNumber,
  getConfigValue,
  getConfigValues,
  internalOnlyResponse,
  isInternalServiceRequest,
  isRunPipelineTriggerRequest,
  isSchedulerRequest,
  isUniqueViolation,
  loadScraperConfig,
  readJsonBody,
  type RunRecordRow,
  updateRunRecord,
} from "../_shared/runtime.ts";
import {
  corsHeaders,
  loadKeywords,
  matchModels,
  meetsMinLength,
  loadRecentTitleKeys,
  isDuplicate,
  isLikelyNonExperienceShare,
  logToErrorLog,
  logZeroDataWarning,
  upsertPendingScrapedPost,
} from "../_shared/utils.ts";
import { isRumorOrReleaseCandidate } from "../_shared/rumor-detect.ts";
import { planRedditRun, type RedditRunSlot } from "../_shared/reddit-run-plan.ts";

const SOURCE = "scrape-reddit-apify";
// Deploy-verification marker, written into scraper_runs.metadata. Bump on change.
// 2026-11-17.1 = trial override (`subreddits` in the request body) and
// r/ChatGPTPro + r/codex mapped to chatgpt.
// 2026-12-10.1 = r/Bard mapped to gemini.
// 2026-12-10.2 = `split_subreddit` rows spread a busy subreddit's daily posts
// over two runs (`slot: "second"` in the scheduler body).
// 2026-12-21.1 = a run that started stays in the cost ledger, and is aborted, when
// a later Apify call fails; title dedup reads all 48 hours.
// 2026-12-31.1 = Apify requests time out; comments stay off without a config row.
const CODE_VERSION = "2026-12-31.1";
// A one-off trial may name at most this many subreddits (gated callers only).
const MAX_TRIAL_SUBREDDITS = 5;
const SUBREDDIT_NAME = /^[A-Za-z0-9_]{2,30}$/;
const APIFY_ACTOR_TIMEOUT_SECS = 120;
const APIFY_POLL_TIMEOUT_SECS = 105;
const APIFY_POLL_INTERVAL_MS = 10_000;
const APIFY_MAX_TOTAL_CHARGE_USD = 0.35;
const REDDIT_MAX_AGE_HOURS = 72;

// Fallback only; production reads the `start_url` config rows (same 5 subs
// since 2026-11-12).
const DEFAULT_START_URLS = [
  "https://www.reddit.com/r/ClaudeAI/new/",
  "https://www.reddit.com/r/ClaudeCode/new/",
  "https://www.reddit.com/r/ChatGPT/new/",
  "https://www.reddit.com/r/GeminiAI/new/",
  "https://www.reddit.com/r/grok/new/",
];

const SUBREDDIT_MODEL_MAP: Record<string, string> = {
  "r/ClaudeAI": "claude",
  "r/claudeai": "claude",
  "r/ClaudeCode": "claude",
  "r/claudecode": "claude",
  "r/ChatGPT": "chatgpt",
  "r/chatgpt": "chatgpt",
  "r/OpenAI": "chatgpt",
  "r/openai": "chatgpt",
  "r/ChatGPTPro": "chatgpt",
  "r/chatgptpro": "chatgpt",
  // OpenAI's coding agent, the counterpart of r/ClaudeCode.
  "r/codex": "chatgpt",
  "r/Codex": "chatgpt",
  "r/GoogleGemini": "gemini",
  "r/googlegemini": "gemini",
  "r/GeminiAI": "gemini",
  "r/geminiai": "gemini",
  "r/GoogleGeminiAI": "gemini",
  "r/googlegeminiai": "gemini",
  // Kept its name from Gemini's Bard days; posts rarely name the model.
  "r/Bard": "gemini",
  "r/bard": "gemini",
  "r/grok": "grok",
  "r/Grok": "grok",
};

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Extract the bare subreddit name from a configured start_url
// ("https://www.reddit.com/r/grok/new/" -> "grok").
function subredditFromUrl(u: string): string | null {
  const m = u.match(/reddit\.com\/r\/([^/?#]+)/i);
  return m ? m[1] : null;
}

// Bounded-concurrency map: runs `fn` over `items` with at most `limit` in flight.
// Used to fan out one Apify run per subreddit (harshmaur exhausts a single run on
// the first subreddit when comments are on, so one run per subreddit is required
// for even coverage) without serializing the whole window.
async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

export async function handleScrapeRedditApify(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const body = await readJsonBody(req);
  if (
    !isInternalServiceRequest(req)
    && !isRunPipelineTriggerRequest(req)
    && !await isSchedulerRequest(body, "scrape-reddit-apify")
  ) {
    return internalOnlyResponse(corsHeaders);
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let runRecord: RunRecordRow | null = null;
  let apifyRunMetadata: Record<string, unknown> | null = null;

  try {
    const config = await loadScraperConfig(supabase, SOURCE);
    if (!getConfigBoolean(config, "enabled", true)) {
      return new Response(JSON.stringify({
        source: SOURCE,
        status: "skipped",
        skipped: true,
        reason: "disabled",
        errors: [],
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const startedAt = new Date().toISOString();
    const { data: startedRun, error: runError } = await createRunRecord(supabase, {
      source: SOURCE,
      run_kind: "scraper",
      status: "running",
      parent_run_id: typeof body.parent_run_id === "string" ? body.parent_run_id : null,
      triggered_by: body.orchestrated ? "orchestrator" : "manual",
      window_label: typeof body.window_label === "string" ? body.window_label : null,
      window_local_date: typeof body.window_local_date === "string" ? body.window_local_date : null,
      timezone: typeof body.timezone === "string" ? body.timezone : null,
      started_at: startedAt,
    });

    if (runError) {
      if (isUniqueViolation(runError)) {
        return new Response(JSON.stringify({
          source: SOURCE,
          status: "skipped",
          skipped: true,
          reason: "already_running",
          errors: [],
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      throw runError;
    }
    runRecord = startedRun;

    const apifyToken = Deno.env.get("APIFY_API_TOKEN");
    if (!apifyToken) {
      await logToErrorLog(supabase, SOURCE, "APIFY_API_TOKEN not configured", "config-error");
      throw new Error("APIFY_API_TOKEN not configured");
    }

    await logToErrorLog(supabase, SOURCE, "Reddit Apify scraper started", "health-check");
    const budget = await checkApifyBudget(supabase, APIFY_MAX_TOTAL_CHARGE_USD);
    if (!budget.allowed) {
      const skipped = {
        source: SOURCE,
        status: "skipped",
        skipped: true,
        reason: budget.reason,
        errors: [`Apify budget guard skipped run: ${budget.reason}`],
        apify_budget: budget.usage,
      };
      await updateRunRecord(supabase, runRecord!.id, {
        status: "skipped",
        errors: skipped.errors,
        metadata: { reason: skipped.reason, apify_budget: budget.usage },
        completed_at: new Date().toISOString(),
      });
      return new Response(JSON.stringify(skipped), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { modelMap, keywords } = await loadKeywords(supabase);
    // Subreddits to scrape: bare names parsed from the configured start_urls
    // (fallback to defaults). Reddit killed its public .json API (403 since
    // May 2026), so the old trudax-lite actor returns almost nothing; the
    // configurable HTML-parsing actor below (harshmaur by default, residential
    // proxy) is the bake-off winner. Default is one run PER subreddit — harshmaur
    // exhausts a single run on the first subreddit when comments are on — fanned
    // out with bounded concurrency so the window fits the function budget. With
    // comments off, `single_run_mode` collapses the window to one run (see below).
    const startUrls = getConfigValues(config, "start_url");
    const configuredSubs = Array.from(new Set(
      (startUrls.length > 0 ? startUrls : DEFAULT_START_URLS)
        .map(subredditFromUrl)
        .filter((s): s is string => Boolean(s)),
    ));
    // A trial run names its own subreddits so the configured ones aren't
    // re-billed. Only gated callers reach this point.
    const trialSubs: string[] = Array.isArray(body.subreddits)
      ? (body.subreddits as unknown[])
        .filter((s): s is string => typeof s === "string" && SUBREDDIT_NAME.test(s))
        .slice(0, MAX_TRIAL_SUBREDDITS)
      : [];

    const actorId = getConfigValue(config, "actor_id", "harshmaur/reddit-scraper").replace("/", "~");
    const includeComments = getConfigBoolean(config, "include_comments", false);
    const maxPostsPerSub = getConfigNumber(config, "max_posts_per_sub", 10);
    const maxCommentsPerPost = getConfigNumber(config, "max_comments_per_post", 4);
    const perRunMaxItems = getConfigNumber(config, "per_run_max_items", 90);

    // A trial scrapes its named subreddits in full; a scheduled run follows
    // the split plan (see _shared/reddit-run-plan.ts).
    const slot: RedditRunSlot = body.slot === "second" ? "second" : "primary";
    const runPlan = trialSubs.length > 0
      ? trialSubs.map((sub) => ({ sub, posts: maxPostsPerSub }))
      : planRedditRun(configuredSubs, getConfigValues(config, "split_subreddit"), maxPostsPerSub, slot);
    if (runPlan.length === 0) {
      throw new Error(`No subreddits to scrape in the ${slot} run`);
    }
    const subreddits: string[] = runPlan.map((quota) => quota.sub);
    const perRunChargeUsd = getConfigNumber(config, "per_run_charge_usd", 0.25);
    const actorTimeoutSecs = Math.min(getConfigNumber(config, "actor_timeout_secs", APIFY_ACTOR_TIMEOUT_SECS), 180);
    const pollTimeoutSecs = Math.min(getConfigNumber(config, "poll_timeout_secs", APIFY_POLL_TIMEOUT_SECS), 170);
    const concurrency = Math.min(getConfigNumber(config, "actor_concurrency", 4), 8);
    // `subredditUrls` is the actor's "full subreddit scrape": it ignores
    // `searchSort` (keyword searches only) and returned 105-144 of 160 items
    // older than 72h on 2026-09-01. `startUrls` accepts listing pages, so
    // "new_page" mode feeds each subreddit's /new/ URL instead. Config flip,
    // no redeploy: scraper_config key `listing_mode` = new_page | subreddit.
    const listingMode = getConfigValue(config, "listing_mode", "subreddit");

    const runForSubreddits = async (subs: string[], postsPerSub: number): Promise<{ items: any[]; status: string; usageUsd: number; started: boolean; error?: string }> => {
      const label = subs.length === 1 ? `r/${subs[0]}` : `${subs.length} subreddits`;
      const runMaxItems = Math.max(perRunMaxItems, postsPerSub * subs.length);
      // Kept outside the try: once a run has started it bills, whatever fails next.
      let started = false;
      let usageUsd = 0;
      try {
        const listingInput = listingMode === "new_page"
          ? { startUrls: subs.map((s) => ({ url: `https://www.reddit.com/r/${s}/new/` })) }
          : { subredditUrls: subs.map((s) => `r/${s}`) };
        const input = {
          ...listingInput,
          searchSort: "new",
          // maxPostsCount is a TOTAL cap across all subredditUrls (per the
          // actor's input schema), so scale it by the subreddit count.
          maxPostsCount: postsPerSub * subs.length,
          crawlCommentsPerPost: includeComments,
          maxCommentsPerPost,
          fastMode: true,
          proxy: { useApifyProxy: true, apifyProxyGroups: ["RESIDENTIAL"] },
        };
        const startRes = await fetch(apifyRunUrl(actorId, runMaxItems, {
          timeoutSecs: actorTimeoutSecs,
          maxTotalChargeUsd: perRunChargeUsd,
        }), {
          method: "POST",
          headers: apifyHeaders(apifyToken),
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(APIFY_START_TIMEOUT_MS),
        });
        if (!startRes.ok) {
          const t = await startRes.text().catch(() => "");
          return { items: [], status: `start_${startRes.status}`, usageUsd: 0, started: false, error: `${label} start HTTP ${startRes.status}: ${t.slice(0, 160)}` };
        }
        const runData = await startRes.json();
        const runId = runData?.data?.id;
        const datasetId = runData?.data?.defaultDatasetId;
        if (!runId || !datasetId) return { items: [], status: "no_run", usageUsd: 0, started: false, error: `${label} missing runId` };
        started = true;

        let status = "";
        const deadline = Date.now() + pollTimeoutSecs * 1000;
        while (Date.now() < deadline) {
          await delay(Math.min(APIFY_POLL_INTERVAL_MS, Math.max(1000, deadline - Date.now())));
          const run = await fetchApifyRun(apifyToken, runId);
          if (!run) continue;
          status = run.status ?? "";
          usageUsd = run.usageTotalUsd ?? usageUsd;
          if (["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"].includes(status)) break;
        }
        if (!["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"].includes(status)) {
          await abortApifyRun(apifyToken, runId);
          status = "TIMED-OUT";
        }
        const dRes = await fetch(apifyDatasetItemsUrl(datasetId, { limit: runMaxItems }), {
          headers: apifyHeaders(apifyToken),
          signal: AbortSignal.timeout(APIFY_DATASET_TIMEOUT_MS),
        });
        const data = dRes.ok ? await dRes.json().catch(() => []) : [];
        const runItems = Array.isArray(data) ? data : [];
        const error = (status !== "SUCCEEDED" && runItems.length === 0) ? `${label}: ${status || "no-status"}, 0 items` : undefined;
        return { items: runItems, status, usageUsd, started: true, error };
      } catch (e) {
        return { items: [], status: "error", usageUsd, started, error: `${label}: ${e instanceof Error ? e.message : String(e)}` };
      }
    };

    // Single-run mode: all subreddits in one actor run — pays one $0.02
    // actor-start fee per window instead of eight (~$6/mo). Off by default;
    // enabled via the `single_run_mode` config row once a validation run
    // confirms even per-sub coverage (maxPostsCount is a TOTAL cap, so a
    // sequential crawl could starve later-listed subs). A request-body
    // `single_run: true` override allows validating without touching config.
    const singleRunMode = body.single_run === true || getConfigBoolean(config, "single_run_mode", false);
    const runResults = singleRunMode
      ? [await runForSubreddits(subreddits, maxPostsPerSub)]
      : await mapWithConcurrency(runPlan, concurrency, (quota) => runForSubreddits([quota.sub], quota.posts));
    const items: any[] = [];
    const runErrors: string[] = [];
    const perSubStatus: Record<string, string> = {};
    let totalUsageUsd = 0;
    if (singleRunMode) {
      const r = runResults[0];
      if (r.items.length) items.push(...r.items);
      totalUsageUsd = r.usageUsd || 0;
      for (const sub of subreddits) perSubStatus[sub] = r.status;
      if (r.error) runErrors.push(r.error);
    } else {
      for (let i = 0; i < subreddits.length; i++) {
        const r = runResults[i];
        if (r.items.length) items.push(...r.items);
        totalUsageUsd += r.usageUsd || 0;
        perSubStatus[subreddits[i]] = r.status;
        if (r.error) runErrors.push(r.error);
      }
    }
    // Fetched-item counts per subreddit — the coverage signal for single_run_mode
    // (inserted-row counts can't prove coverage because dedup discards items the
    // fan-out already ingested).
    const perSubItems: Record<string, number> = {};
    for (const item of items) {
      const community = String(item?.communityName ?? item?.parsedCommunityName ?? "unknown").replace(/^r\//i, "");
      perSubItems[community] = (perSubItems[community] ?? 0) + 1;
    }
    // `total_usage_usd` is Apify's preliminary figure; the budget guard sums
    // `ledger_usd` (see ACTOR_EVENT_PRICES in _shared/apify-budget.ts).
    const runCost = estimateRunCost({
      actorId,
      actorRuns: runResults.filter((r) => r.started).length,
      items: items.length,
      reportedUsd: totalUsageUsd,
      chargeCapUsd: perRunChargeUsd,
    });
    const apifyUsageSummary = { actor: actorId, mode: singleRunMode ? "single_run" : "fan_out", listing_mode: listingMode, slot, subreddits: subreddits.length, per_subreddit_status: perSubStatus, per_subreddit_items: perSubItems, total_usage_usd: Number(totalUsageUsd.toFixed(4)), ...runCost };
    apifyRunMetadata = apifyUsageSummary;

    const posts = items.filter((item: any) => item.dataType === "post");
    const comments = items.filter((item: any) => item.dataType === "comment");
    const { data: existingData } = await supabase
      .from("scraped_posts")
      .select("source_url")
      .eq("source", "reddit")
      .limit(10000);
    const existingUrls = new Set((existingData || []).map((entry: any) => entry.source_url).filter(Boolean));
    const titleKeys = await loadRecentTitleKeys(supabase);

    // 72h, not 24h: the actor does not return newest-first (2026-09-01 run:
    // 144 of 160 items were older than 24h, 10 candidates for $0.45), and URL
    // dedup already stops re-inserts. A 1-3 day old post still lands in its
    // own day's score inside the 7-day refresh window.
    const cutoff = new Date(Date.now() - REDDIT_MAX_AGE_HOURS * 3600000);
    const summary = {
      source: SOURCE,
      backend: "apify",
      apify_items_fetched: items.length,
      posts_found: posts.length,
      comments_found: comments.length,
      filtered_candidates: 0,
      classified: 0,
      net_new_rows: 0,
      duplicate_conflicts: 0,
      irrelevant: 0,
      classifierErrors: 0,
      classifierRequestErrors: 0,
      classifierQuotaDeferred: 0,
      classificationQueued: 0,
      classification_success: 0,
      duplicateSkipped: 0,
      dedupSkipped: 0,
      contentSkipped: 0,
      // Items the actor returned that were older than the 24h cutoff (or had
      // an unparseable date). 160 fetched → ~30 candidates/day with nothing
      // counted in between; this shows whether `searchSort: "new"` is honored.
      staleSkipped: 0,
      errors: [] as string[],
      apifyUsage: apifyUsageSummary,
      apifyBudget: budget.usage,
    };
    for (const e of runErrors) summary.errors.push(e);

    const candidates: {
      fullText: string;
      matchedSlugs: string[];
      sourceUrl: string;
      title: string;
      body: string;
      score: number;
      createdAt: string;
    }[] = [];

    for (const post of posts) {
      const createdAt = new Date(post.createdAt);
      if (Number.isNaN(createdAt.getTime()) || createdAt < cutoff) {
        summary.staleSkipped++;
        continue;
      }

      const title = post.title || "";
      const bodyText = post.body || "";
      const fullText = `${title} ${bodyText}`;

      if (!meetsMinLength(title, bodyText)) {
        summary.contentSkipped++;
        continue;
      }
      // Keep rumor candidates and GA announcements that would otherwise be
      // dropped as news. Both remain `irrelevant` to sentiment scoring.
      if (
        isLikelyNonExperienceShare(title, bodyText) &&
        !isRumorOrReleaseCandidate(title, bodyText)
      ) {
        summary.contentSkipped++;
        continue;
      }

      const matchedSlugs = matchModels(fullText, keywords, SUBREDDIT_MODEL_MAP, post.communityName);
      if (matchedSlugs.length === 0) continue;
      summary.filtered_candidates++;

      const sourceUrl = post.postUrl || post.url || "";
      if (!sourceUrl || existingUrls.has(sourceUrl)) {
        summary.duplicateSkipped++;
        continue;
      }

      let allDuped = true;
      for (const slug of matchedSlugs) {
        const modelId = modelMap[slug];
        if (modelId && !isDuplicate(titleKeys, title, modelId)) {
          allDuped = false;
          break;
        }
      }
      if (allDuped) {
        summary.dedupSkipped++;
        continue;
      }

      candidates.push({
        fullText,
        matchedSlugs,
        sourceUrl,
        title,
        body: bodyText,
        score: post.upVotes || 0,
        createdAt: post.createdAt,
      });
    }

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      for (const slug of candidate.matchedSlugs) {
        const modelId = modelMap[slug];
        if (!modelId || isDuplicate(titleKeys, candidate.title, modelId)) continue;

        const upsertResult = await upsertPendingScrapedPost(supabase, {
          model_id: modelId,
          source: "reddit",
          source_url: candidate.sourceUrl,
          title: candidate.title.slice(0, 120),
          content: (candidate.body || candidate.title).slice(0, 2000),
          content_type: candidate.body ? "title_and_body" : "title_only",
          score: candidate.score,
          posted_at: candidate.createdAt,
        });

        if (upsertResult.error) {
          summary.errors.push(`Insert: ${upsertResult.error}`);
          continue;
        }

        if (upsertResult.inserted) {
          summary.net_new_rows++;
          summary.classificationQueued++;
          existingUrls.add(candidate.sourceUrl);
          titleKeys.add(`${modelId}:${candidate.title.slice(0, 80).toLowerCase()}`);
        } else {
          summary.duplicate_conflicts++;
        }
      }
    }

    // Comment ingestion: each scraped comment becomes its own scraped_posts row.
    // Comments carry the bulk of the quality-sentiment signal ("anyone else seeing
    // Claude get worse?" pile-ons), capped per post upstream (maxCommentsPerPost).
    // Comments rarely name the model, so attribution leans on the subreddit via
    // SUBREDDIT_MODEL_MAP with keyword fallback. Dedup is by a unique per-comment
    // URL so many comments on one post don't collide. content_type "comment" gets
    // full scoring weight (only "title_only" is down-weighted).
    for (const c of comments) {
      const createdAt = new Date(c.createdAt);
      if (Number.isNaN(createdAt.getTime()) || createdAt < cutoff) continue;

      const bodyText = (c.body || "").trim();
      if (bodyText.length < 20) { summary.contentSkipped++; continue; }
      if (
        isLikelyNonExperienceShare("", bodyText) &&
        !isRumorOrReleaseCandidate("", bodyText)
      ) { summary.contentSkipped++; continue; }

      const community = c.communityName || c.parsedCommunityName || "";
      const matchedSlugs = matchModels(bodyText, keywords, SUBREDDIT_MODEL_MAP, community);
      if (matchedSlugs.length === 0) continue;
      summary.filtered_candidates++;

      // Unique per-comment URL so multiple comments on the same post don't dedup-collide.
      const baseUrl = c.commentUrl || c.permalink || c.url || c.postUrl || "";
      const commentId = c.id != null ? String(c.id) : "";
      const commentUrl = baseUrl
        ? (commentId && !baseUrl.includes(commentId) ? `${baseUrl}#${commentId}` : baseUrl)
        : "";
      if (!commentUrl || existingUrls.has(commentUrl)) { summary.duplicateSkipped++; continue; }

      for (const slug of matchedSlugs) {
        const modelId = modelMap[slug];
        if (!modelId) continue;
        const upsertResult = await upsertPendingScrapedPost(supabase, {
          model_id: modelId,
          source: "reddit",
          source_url: commentUrl,
          title: null,
          content: bodyText.slice(0, 2000),
          content_type: "comment",
          score: c.upVotes || c.score || 0,
          posted_at: c.createdAt,
        });
        if (upsertResult.error) { summary.errors.push(`Comment insert: ${upsertResult.error}`); continue; }
        if (upsertResult.inserted) {
          summary.net_new_rows++;
          summary.classificationQueued++;
          existingUrls.add(commentUrl);
        } else {
          summary.duplicate_conflicts++;
        }
      }
    }

    // A run that crawled nothing usable must not resolve as "success". When
    // Reddit 403-blocked the old actor (May 29-31), the actor still returned a
    // clean SUCCEEDED status with 0 posts, so deriveRunMetrics (which only
    // downgrades on a non-empty errors[]) kept marking the run "success" and a
    // 3-day ingest outage stayed invisible. Surface the zero-yield case as an
    // error so the run is downgraded to failed and the watchdog's stale-scraper
    // check can fire. Also catches a future actor output-schema change (items
    // returned but none parse as a post or comment) without us having to predict it.
    if (summary.apify_items_fetched === 0) {
      summary.errors.push("Apify returned 0 items - actor crawl produced no data (possible block/outage)");
    } else if (summary.posts_found === 0 && summary.comments_found === 0) {
      summary.errors.push(`Apify returned ${summary.apify_items_fetched} items but 0 parsed as posts/comments - possible actor output schema change`);
    }

    const derived = deriveRunMetrics(summary);
    const completedAt = new Date().toISOString();
    await updateRunRecord(supabase, runRecord!.id, {
      status: derived.status,
      posts_found: derived.posts_found,
      posts_classified: derived.posts_classified,
      apify_items_fetched: derived.apify_items_fetched,
      filtered_candidates: derived.filtered_candidates,
      net_new_rows: derived.net_new_rows,
      duplicate_conflicts: derived.duplicate_conflicts,
      errors: derived.errors,
      metadata: {
        backend: "apify",
        duplicate_skipped: summary.duplicateSkipped,
        dedup_skipped: summary.dedupSkipped,
        comments_found: summary.comments_found,
        content_skipped: summary.contentSkipped,
        stale_skipped: summary.staleSkipped,
        irrelevant: summary.irrelevant,
        classifier_errors: summary.classifierErrors,
        classifier_request_errors: summary.classifierRequestErrors,
        classifier_quota_deferred: summary.classifierQuotaDeferred,
        classification_success: summary.classification_success,
        classification_queued: summary.classificationQueued,
        apify_usage: summary.apifyUsage,
        apify_budget: summary.apifyBudget,
        code_version: CODE_VERSION,
      },
      completed_at: completedAt,
    });

    await logToErrorLog(
      supabase,
      SOURCE,
      `Completed: posts=${summary.posts_found} comments=${summary.comments_found} stale=${summary.staleSkipped} filtered=${summary.filtered_candidates} inserted=${summary.net_new_rows} duplicateConflicts=${summary.duplicate_conflicts}`,
      "summary",
    );
    await logZeroDataWarning(supabase, SOURCE, summary.posts_found);

    const responseBody = {
      ...summary,
      classification_queued: summary.classificationQueued,
      status: derived.status,
      posts_classified: derived.posts_classified,
    };

    return new Response(JSON.stringify(responseBody, null, 2), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown";
    await logToErrorLog(supabase, SOURCE, message, "top-level error");
    if (runRecord) {
      await updateRunRecord(supabase, runRecord!.id, {
        status: "failed",
        errors: [message],
        metadata: { error: message, apify_usage: apifyRunMetadata, code_version: CODE_VERSION },
        completed_at: new Date().toISOString(),
      });
    }
    return new Response(JSON.stringify({ source: SOURCE, status: "failed", error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}

if (import.meta.main) {
  Deno.serve(handleScrapeRedditApify);
}
