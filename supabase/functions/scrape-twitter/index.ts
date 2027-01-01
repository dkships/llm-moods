import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {
  abortApifyRun,
  APIFY_DATASET_TIMEOUT_MS,
  APIFY_START_TIMEOUT_MS,
  apifyDatasetItemsUrl,
  apifyHeaders,
  apifyRunUrl,
  checkApifyBudget,
  fetchApifyRun,
  scrubApifyRun,
  withLedgerCost,
} from "../_shared/apify-budget.ts";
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
  type KeywordEntry,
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
import { expandRumorPlaceholder, loadRumorTerms } from "../_shared/search-terms.ts";
import { matchTrustedPost, TRUSTED_HANDLE_KEY, trustedAuthorSet } from "../_shared/trusted-authors.ts";

const SOURCE = "scrape-twitter";
// Deploy-verification marker, written into scraper_runs.metadata. Bump on change.
// 2026-11-17.1 = the rumor lane's {ACTIVE_RUMORS} placeholder is filled from
// the live radar instead of a hand-kept codename list.
// 2026-12-10.1 = shared insert drops half-cut emoji (no code change here).
// 2026-12-11.1 = `trusted_handle` config rows: those authors' posts skip the
// length and news-share checks and match a codename with no context word.
// 2026-12-21.1 = a dropped status poll no longer loses the run it was polling;
// title dedup reads all 48 hours.
// 2026-12-31.1 = Apify requests time out and polling stops at a fixed time.
// 2027-01-01.1 = tweets are stored as full posts, so they count in full; rows
// from before keep "title_only" and its 0.6 weight.
const CODE_VERSION = "2027-01-01.1";
const ACTOR_TIMEOUT_SECS = 180;
const POLL_INTERVAL_MS = 10_000;
// Outlasts the actor's own limit, so a run that hits it is still read.
const POLL_BUDGET_MS = 200_000;
const APIFY_MAX_TOTAL_CHARGE_USD = 0.15;
// Actor is config-driven (`scraper_config.actor_id`), so it can be swapped with
// no redeploy. xquik/x-tweet-scraper ran from 2026-10-23 to 2026-12-10, when it
// fell from 250 tweets a run to about 40.
const APIDOJO_ACTOR_ID = "apidojo/tweet-scraper";
const DEFAULT_ACTOR_ID = APIDOJO_ACTOR_ID;
const DEFAULT_SEARCH_TERMS = [
  `("claude" OR "claude ai" OR "claude code" OR anthropic OR "chatgpt" OR "chat gpt" OR "openai gpt" OR openai OR "gemini" OR "google gemini" OR "gemini ai" OR "grok" OR "grok ai" OR "xai grok") lang:en -filter:retweets`,
];


function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Pull the quoted tweet's id from an apidojo item, tolerating field-shape drift
// (the exact key isn't contract-guaranteed — verify against a live dataset item
// if quote-dedup ever looks off). Drives the rumor radar's echo collapse.
function extractQuotedStatusId(tweet: any): string | null {
  const direct = tweet.quotedStatusId ?? tweet.quoted_status_id ?? tweet.quoteId ?? tweet.quoteTweetId;
  if (direct) return String(direct);
  const obj = tweet.quoted_tweet ?? tweet.quotedTweet ?? tweet.quote ?? tweet.quotedStatus;
  if (obj && (obj.id ?? obj.id_str)) return String(obj.id ?? obj.id_str);
  const qurl = obj?.url ?? tweet.quotedStatusUrl;
  if (typeof qurl === "string") {
    const m = qurl.match(/status\/(\d+)/);
    if (m) return m[1];
  }
  return null;
}

// apidojo takes `sort`; xquik takes `queryType` and needs a per-query cap so
// every lane gets its share of maxItems (see the empty-lane check below).
function buildActorInput(actorId: string, searchTerms: string[], sort: string, maxItems: number) {
  if (actorId === APIDOJO_ACTOR_ID) {
    return { searchTerms, sort, maxItems };
  }
  return {
    searchTerms,
    queryType: sort,
    maxItems,
    maxItemsPerTarget: Math.ceil(maxItems / searchTerms.length),
    includeSearchTerms: true,
  };
}

// Apify's run usage plus the corrected `ledger_usd` the budget guard sums.
// Called after the run so the item count is known.
function ledgerUsage(summary: ReturnType<typeof buildTwitterSummary>) {
  const run = summary as { actorId?: string; apifyUsage?: unknown };
  return withLedgerCost(run.apifyUsage, run.actorId ?? DEFAULT_ACTOR_ID, summary.apify_items_fetched, APIFY_MAX_TOTAL_CHARGE_USD);
}

function buildTwitterSummary() {
  return {
    source: SOURCE,
    backend: "apify",
    apify_items_fetched: 0,
    posts_found: 0,
    filtered_candidates: 0,
    classified: 0,
    classification_success: 0,
    net_new_rows: 0,
    duplicate_conflicts: 0,
    irrelevant: 0,
    classifierErrors: 0,
    classifierRequestErrors: 0,
    classifierQuotaDeferred: 0,
    classificationQueued: 0,
    dedupSkipped: 0,
    contentSkipped: 0,
    errors: [] as string[],
  };
}

// The caller owns `summary` so its failure path can still record apifyUsage
// (the budget ledger) when this throws after the actor run has started.
async function runApifyPath(
  summary: ReturnType<typeof buildTwitterSummary>,
  supabase: any,
  apifyToken: string,
  modelMap: Record<string, string>,
  keywords: KeywordEntry[],
  existingUrls: Set<string>,
  titleKeys: Set<string>,
  config: Record<string, string[]>,
) {
  const configuredTerms = getConfigValues(config, "search_term");
  const rumorTerms = await loadRumorTerms(supabase);
  const searchTerms = (configuredTerms.length > 0 ? configuredTerms : DEFAULT_SEARCH_TERMS)
    .map((query) => expandRumorPlaceholder(query, rumorTerms));
  const actorId = getConfigValue(config, "actor_id", DEFAULT_ACTOR_ID);
  const apifyInput = buildActorInput(
    actorId,
    searchTerms,
    getConfigValue(config, "sort_mode", "Latest"),
    getConfigNumber(config, "max_items", 50),
  );
  (summary as any).actorId = actorId;
  (summary as any).rumorTerms = rumorTerms.map((t) => t.text);
  const budget = await checkApifyBudget(supabase, APIFY_MAX_TOTAL_CHARGE_USD);
  if (!budget.allowed) {
    return {
      ...summary,
      status: "skipped",
      skipped: true,
      reason: budget.reason,
      errors: [`Apify budget guard skipped run: ${budget.reason}`],
      apifyBudget: budget.usage,
    };
  }

  const startRes = await fetch(apifyRunUrl(actorId.replace("/", "~"), apifyInput.maxItems, {
    timeoutSecs: ACTOR_TIMEOUT_SECS,
    maxTotalChargeUsd: APIFY_MAX_TOTAL_CHARGE_USD,
  }), {
    method: "POST",
    headers: apifyHeaders(apifyToken),
    body: JSON.stringify(apifyInput),
    signal: AbortSignal.timeout(APIFY_START_TIMEOUT_MS),
  });

  if (!startRes.ok) {
    const errorText = await startRes.text().catch(() => "unknown");
    await logToErrorLog(supabase, SOURCE, `Apify start failed HTTP ${startRes.status}: ${errorText.slice(0, 500)}`, "apify-error");
    if (startRes.status === 402 || startRes.status === 403) {
      return {
        ...summary,
        status: "skipped",
        skipped: true,
        reason: `quota_or_auth_${startRes.status}`,
        errors: [`Apify quota/auth error (HTTP ${startRes.status})`],
      };
    }
    throw new Error(`Apify start returned ${startRes.status}`);
  }

  const runData = await startRes.json();
  const apifyRunId = runData.data?.id;
  const datasetId = runData.data?.defaultDatasetId;
  (summary as any).apifyUsage = scrubApifyRun(runData.data);
  if (!apifyRunId || !datasetId) {
    await logToErrorLog(supabase, SOURCE, "No runId/datasetId from Apify", "apify-error");
    throw new Error("Missing runId from Apify");
  }

  let runStatus = "";
  let terminalRunData: any = null;
  const pollDeadline = Date.now() + POLL_BUDGET_MS;
  while (Date.now() < pollDeadline) {
    await delay(POLL_INTERVAL_MS);
    const run = await fetchApifyRun(apifyToken, apifyRunId);
    if (!run) continue;
    runStatus = run.status || "";
    if (["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"].includes(runStatus)) {
      terminalRunData = run;
      (summary as any).apifyUsage = scrubApifyRun(terminalRunData);
      break;
    }
  }

  if (runStatus !== "SUCCEEDED") {
    let errorDetail = "";
    if (!terminalRunData) {
      const abortMetadata = await abortApifyRun(apifyToken, apifyRunId);
      (summary as any).apifyUsage = abortMetadata ?? (summary as any).apifyUsage;
      runStatus = "TIMED-OUT";
    }
    const finalRun = await fetchApifyRun(apifyToken, apifyRunId);
    if (finalRun) {
      (summary as any).apifyUsage = scrubApifyRun(finalRun);
      errorDetail = finalRun.statusMessage || finalRun.exitCode || "";
    }
    await logToErrorLog(supabase, SOURCE, `Apify run status: ${runStatus || "TIMEOUT"} detail: ${errorDetail}`, "apify-error");
    return {
      ...summary,
      errors: [`Apify run ${runStatus || "TIMEOUT"}: ${errorDetail}`],
    };
  }

  const datasetRes = await fetch(apifyDatasetItemsUrl(datasetId, { limit: apifyInput.maxItems }), {
    headers: apifyHeaders(apifyToken),
    signal: AbortSignal.timeout(APIFY_DATASET_TIMEOUT_MS),
  });
  if (!datasetRes.ok) throw new Error("Failed to fetch Apify dataset");

  const rawItems = await datasetRes.json();
  if (!Array.isArray(rawItems)) throw new Error("Invalid dataset response");

  const items = rawItems.filter((item: any) => item.text || item.full_text);
  summary.apify_items_fetched = rawItems.length;
  summary.posts_found = items.length;
  (summary as any).apifyUsage = scrubApifyRun(terminalRunData);
  (summary as any).apifyBudget = budget.usage;
  await logToErrorLog(supabase, SOURCE, `Apify raw=${rawItems.length} tweets=${items.length}`, "apify-debug");

  // xquik tags each item with its query. Without maxItemsPerTarget it spends
  // the whole maxItems on the first lanes and returns 0 for the rest while the
  // run still SUCCEEDS, so surface any empty lane instead of failing silently.
  if (rawItems.some((item: any) => item.searchTerm)) {
    const perQuery: Record<string, number> = {};
    for (const term of apifyInput.searchTerms) {
      perQuery[term] = 0;
    }
    for (const item of rawItems) {
      if (item.searchTerm in perQuery) {
        perQuery[item.searchTerm]++;
      }
    }
    (summary as any).perQueryItems = Object.values(perQuery);
    const emptyLanes = Object.entries(perQuery).filter(([, count]) => count === 0);
    if (emptyLanes.length > 0) {
      await logToErrorLog(
        supabase,
        SOURCE,
        `Empty Twitter lanes (${emptyLanes.length}/${apifyInput.searchTerms.length}): ${emptyLanes.map(([term]) => term.slice(0, 60)).join(" | ")}`,
        "apify-error",
      );
    }
  }

  const cutoff = new Date(Date.now() - 24 * 3600000);
  const trustedAuthors = trustedAuthorSet(getConfigValues(config, TRUSTED_HANDLE_KEY));
  const candidates: {
    text: string;
    matchedSlugs: string[];
    sourceUrl: string;
    title: string;
    createdAt: string;
    engagementScore: number;
    authorHandle: string | null;
    authorVerified: boolean;
    authorFollowers: number | null;
    quotedStatusId: string | null;
  }[] = [];
  const unmatchedSamples: string[] = [];

  for (const tweet of items) {
    if (tweet.isRetweet || tweet.is_retweet) continue;

    const createdAt = new Date(tweet.created_at || tweet.createdAt);
    if (Number.isNaN(createdAt.getTime()) || createdAt < cutoff) continue;

    const text = (tweet.text || tweet.full_text || "").slice(0, 2000);
    if (!text) continue;

    // apidojo: author.userName; xquik: author.username.
    const screenName = tweet.username || tweet.user?.screen_name || tweet.screen_name || tweet.author?.userName || tweet.author?.username || "";
    // A trusted author's whole post can be "6.3-Astra today :)".
    const fromTrustedAuthor = trustedAuthors.has(String(screenName).toLowerCase());

    if (!fromTrustedAuthor && !meetsMinLength(text, "")) {
      summary.contentSkipped++;
      continue;
    }
    // Keep both rumor candidates and GA announcements. The latter let the rumor
    // aggregator retire a just-launched model; both still classify `irrelevant`
    // downstream, so vibes scores are unaffected.
    if (
      !fromTrustedAuthor &&
      isLikelyNonExperienceShare(text, "") &&
      !isRumorOrReleaseCandidate(text, "")
    ) {
      summary.contentSkipped++;
      continue;
    }

    const matchedSlugs = fromTrustedAuthor ? matchTrustedPost(text, keywords) : matchModels(text, keywords);
    if (matchedSlugs.length === 0) {
      if (unmatchedSamples.length < 5) unmatchedSamples.push(text.slice(0, 120));
      continue;
    }
    summary.filtered_candidates++;
    if (fromTrustedAuthor) {
      (summary as any).trustedAuthorPosts = ((summary as any).trustedAuthorPosts ?? 0) + 1;
    }

    // Both actors return an author object with verified + follower signals; capture
    // them so credible leaker tweets can outrank raw Reddit upvote-volume.
    const tweetAuthor = tweet.author || tweet.user || {};
    const authorVerified = Boolean(
      tweet.isVerified || tweet.verified || tweetAuthor.isVerified || tweetAuthor.isBlueVerified || tweetAuthor.verified,
    );
    const authorFollowers = Number(
      tweetAuthor.followers ?? tweetAuthor.followersCount ?? tweetAuthor.followers_count ?? 0,
    ) || null;
    const sourceUrl = tweet.url || (screenName && tweet.id
      ? `https://x.com/${screenName}/status/${tweet.id}`
      : "");
    if (!sourceUrl || existingUrls.has(sourceUrl)) {
      summary.dedupSkipped++;
      continue;
    }

    const title = text.slice(0, 500);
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
      text,
      matchedSlugs,
      sourceUrl,
      title,
      createdAt: createdAt.toISOString(),
      engagementScore: (tweet.favorite_count || tweet.likeCount || 0) + (tweet.retweet_count || tweet.retweetCount || 0),
      authorHandle: screenName || null,
      authorVerified,
      authorFollowers,
      quotedStatusId: extractQuotedStatusId(tweet),
    });
  }

  if (unmatchedSamples.length > 0) {
    await logToErrorLog(supabase, SOURCE, `Unmatched tweets (${unmatchedSamples.length} samples): ${unmatchedSamples.join(" | ")}`, "match-debug");
  }

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    for (const slug of candidate.matchedSlugs) {
      const modelId = modelMap[slug];
      if (!modelId || isDuplicate(titleKeys, candidate.title, modelId)) continue;

      const upsertResult = await upsertPendingScrapedPost(supabase, {
        model_id: modelId,
        source: "twitter",
        source_url: candidate.sourceUrl,
        title: candidate.title.slice(0, 120),
        content: candidate.text.slice(0, 2000),
        content_type: "full_content",
        score: candidate.engagementScore,
        posted_at: candidate.createdAt,
        author_handle: candidate.authorHandle,
        author_verified: candidate.authorVerified,
        author_followers: candidate.authorFollowers,
        quoted_status_id: candidate.quotedStatusId,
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

  return summary;
}

export async function handleScrapeTwitter(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const body = await readJsonBody(req);
  if (
    !isInternalServiceRequest(req)
    && !isRunPipelineTriggerRequest(req)
    && !await isSchedulerRequest(body, "scrape-twitter")
  ) {
    return internalOnlyResponse(corsHeaders);
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let runRecord: RunRecordRow | null = null;
  const apifySummary = buildTwitterSummary();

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

    // Apify (actor per scraper_config.actor_id) is the only backend. A Grok-search path existed until
    // 2026-08-22 but XAI_API_KEY was never in the secret store.
    const apifyToken = Deno.env.get("APIFY_API_TOKEN");
    if (!apifyToken) {
      await updateRunRecord(supabase, runRecord!.id, {
        status: "skipped",
        errors: ["No X credentials (set APIFY_API_TOKEN)"],
        metadata: { reason: "no_credentials" },
        completed_at: new Date().toISOString(),
      });
      return new Response(JSON.stringify({
        source: SOURCE,
        status: "skipped",
        skipped: true,
        reason: "no_credentials",
        errors: ["No X credentials (set APIFY_API_TOKEN)"],
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await logToErrorLog(supabase, SOURCE, "Twitter scraper started", "health-check");

    const { modelMap, keywords } = await loadKeywords(supabase);
    const keywordCounts: Record<string, number> = {};
    for (const keyword of keywords) {
      keywordCounts[keyword.model_slug] = (keywordCounts[keyword.model_slug] || 0) + 1;
    }
    await logToErrorLog(supabase, SOURCE, `Keywords loaded: ${keywords.length} total, by model: ${JSON.stringify(keywordCounts)}`, "keyword-debug");

    const { data: existingData } = await supabase
      .from("scraped_posts")
      .select("source_url")
      .eq("source", "twitter")
      .limit(10000);
    const existingUrls = new Set<string>((existingData || []).map((entry: any) => entry.source_url).filter(Boolean));
    const titleKeys = await loadRecentTitleKeys(supabase);

    const summary = await runApifyPath(apifySummary, supabase, apifyToken, modelMap, keywords, existingUrls, titleKeys, config);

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
        backend: summary.backend,
        irrelevant: summary.irrelevant,
        classifier_errors: summary.classifierErrors,
        classifier_request_errors: summary.classifierRequestErrors,
        classifier_quota_deferred: summary.classifierQuotaDeferred,
        classification_success: summary.classification_success,
        classification_queued: summary.classificationQueued,
        apify_usage: ledgerUsage(summary),
        code_version: CODE_VERSION,
        rumor_terms: (summary as any).rumorTerms ?? [],
        apify_budget: (summary as any).apifyBudget ?? null,
        dedup_skipped: summary.dedupSkipped,
        content_skipped: summary.contentSkipped,
        skipped_reason: (summary as any).reason ?? null,
        actor_id: (summary as any).actorId ?? null,
        per_query_items: (summary as any).perQueryItems ?? null,
      },
      completed_at: completedAt,
    });

    await logToErrorLog(
      supabase,
      SOURCE,
      `Completed (${summary.backend}): fetched=${summary.posts_found} filtered=${summary.filtered_candidates} classified=${summary.classified} inserted=${summary.net_new_rows} duplicateConflicts=${summary.duplicate_conflicts}`,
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
        metadata: {
          error: message,
          apify_usage: ledgerUsage(apifySummary),
          code_version: CODE_VERSION,
        },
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
  Deno.serve(handleScrapeTwitter);
}
