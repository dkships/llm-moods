import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {
  createRunRecord,
  deriveRunMetrics,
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
  isLikelyNonExperienceShare,
  isLikelyLinkShare,
  loadNoisyAuthors,
  loadRecentTitleKeys,
  isDuplicate,
  logToErrorLog,
  logZeroDataWarning,
  upsertPendingScrapedPost,
} from "../_shared/utils.ts";
import { isRumorOrReleaseCandidate } from "../_shared/rumor-detect.ts";
import { loadRumorTerms } from "../_shared/search-terms.ts";

const SOURCE = "scrape-bluesky";
// Deploy marker, echoed in run metadata. 2026-11-17.1 = config-driven terms,
// radar rumor terms, link-share + noisy-author skips, per-term hit counts.
// 2026-12-10.1 = shared insert drops half-cut emoji (no code change here).
const CODE_VERSION = "2026-12-10.1";
// Fallback only; production reads the `search_term` scraper_config rows (brand
// and product terms plus current model names, edited with SQL, no redeploy).
// Rumor terms are appended at run time from the live radar (_shared/search-terms.ts).
// Neutral terms only: the old negative-skew queries ("Gemini sucks") had no
// positive counterpart and biased the headline score. Searches AND the words.
const DEFAULT_SEARCH_TERMS = [
  "ChatGPT",
  "Claude AI",
  "Claude Code",
  "Gemini AI",
  "Grok AI",
];

// Accounts whose whole timeline is worth reading, not just keyword hits —
// pulled via the public AppView (no auth) and run through the same keyword /
// dedupe gate as search results. testingcatalog.com is the best-known AI
// leak/early-feature aggregator (2026-08-22 audit); its posts about the four
// tracked models feed the rumors radar.
const AUTHOR_FEEDS = ["testingcatalog.com"];

interface BlueskyQuoteView {
  embed?: {
    record?: { uri?: unknown; record?: { uri?: unknown } };
  };
  record?: {
    embed?: { record?: { uri?: unknown } };
  };
}

function quotedPostId(post: BlueskyQuoteView): string | null {
  const uri =
    post?.embed?.record?.uri ??
    post?.embed?.record?.record?.uri ??
    post?.record?.embed?.record?.uri;
  if (typeof uri !== "string") return null;
  const parts = uri.split("/").filter(Boolean);
  return parts[parts.length - 1] || null;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 15000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function authenticateBluesky(handle: string, appPassword: string): Promise<string | null> {
  try {
    const res = await fetchWithTimeout("https://bsky.social/xrpc/com.atproto.server.createSession", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: handle, password: appPassword }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.accessJwt || null;
  } catch {
    return null;
  }
}

export async function handleScrapeBluesky(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const body = await readJsonBody(req);
  if (
    !isInternalServiceRequest(req)
    && !isRunPipelineTriggerRequest(req)
    && !await isSchedulerRequest(body, "scrape-bluesky")
  ) {
    return internalOnlyResponse(corsHeaders);
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let runRecord: RunRecordRow | null = null;

  try {
    const { data: startedRun, error: runError } = await createRunRecord(supabase, {
      source: SOURCE,
      run_kind: "scraper",
      status: "running",
      parent_run_id: typeof body.parent_run_id === "string" ? body.parent_run_id : null,
      triggered_by: body.orchestrated ? "orchestrator" : "manual",
      window_label: typeof body.window_label === "string" ? body.window_label : null,
      window_local_date: typeof body.window_local_date === "string" ? body.window_local_date : null,
      timezone: typeof body.timezone === "string" ? body.timezone : null,
      started_at: new Date().toISOString(),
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

    const blueskyHandle = Deno.env.get("BLUESKY_HANDLE");
    const blueskyAppPassword = Deno.env.get("BLUESKY_APP_PASSWORD");
    if (!blueskyHandle || !blueskyAppPassword) {
      await logToErrorLog(supabase, SOURCE, "Missing BLUESKY credentials", "auth");
      throw new Error("Missing Bluesky credentials");
    }

    const accessJwt = await authenticateBluesky(blueskyHandle, blueskyAppPassword);
    if (!accessJwt) {
      await logToErrorLog(supabase, SOURCE, "Bluesky auth failed", "auth");
      throw new Error("Bluesky authentication failed");
    }

    await logToErrorLog(supabase, SOURCE, "Bluesky scraper started", "health-check");

    const { modelMap, keywords } = await loadKeywords(supabase);
    const config = await loadScraperConfig(supabase, SOURCE);
    const configuredTerms = getConfigValues(config, "search_term");
    const rumorTerms = await loadRumorTerms(supabase);
    const searchTerms = [...new Map(
      [...(configuredTerms.length > 0 ? configuredTerms : DEFAULT_SEARCH_TERMS), ...rumorTerms.map((t) => t.text)]
        .map((term) => [term.toLowerCase(), term] as const),
    ).values()];
    // Accounts with 10+ posts in 14 days and none classified relevant (bots,
    // SEO feeds). Self-updating: one relevant post or 14 quiet days clears them.
    const noisyAuthors = await loadNoisyAuthors(supabase, "bluesky");
    const { data: existing } = await supabase
      .from("scraped_posts")
      .select("source_url")
      .eq("source", "bluesky")
      .limit(10000);
    const existingUrls = new Set((existing || []).map((entry: any) => entry.source_url).filter(Boolean));
    const titleKeys = await loadRecentTitleKeys(supabase);

    const cutoff = new Date(Date.now() - 24 * 3600000);
    const summary = {
      source: SOURCE,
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
      linkShareSkipped: 0,
      noisyAuthorSkipped: 0,
      // Posts kept per search term; a term stuck at 0 is stale.
      termHits: Object.fromEntries(searchTerms.map((term) => [term, 0])) as Record<string, number>,
      errors: [] as string[],
    };

    const candidates: {
      text: string;
      matchedSlugs: string[];
      sourceUrl: string;
      createdAt: string;
      score: number;
      authorHandle: string | null;
      quotedStatusId: string | null;
    }[] = [];
    const candidateUrls = new Set<string>();

    // One gate for search hits and author-feed posts alike: recency, length,
    // non-experience filter, keyword match, URL + title dedupe.
    const considerPost = (post: any, origin: string) => {
      const text = post.record?.text || "";
      const createdAt = post.record?.createdAt ? new Date(post.record.createdAt) : null;
      if (!createdAt || Number.isNaN(createdAt.getTime()) || createdAt < cutoff) return;

      if (!meetsMinLength(text, "")) {
        summary.contentSkipped++;
        return;
      }
      if (
        isLikelyNonExperienceShare(text, "") &&
        !isRumorOrReleaseCandidate(text, "")
      ) {
        summary.contentSkipped++;
        return;
      }
      // Rumor and launch posts stay exempt: the rumors radar reads them even
      // when the classifier marks them irrelevant.
      const isRumor = isRumorOrReleaseCandidate(text, "");
      if (!isRumor && isLikelyLinkShare(text, "")) {
        summary.linkShareSkipped++;
        return;
      }
      if (!isRumor && noisyAuthors.has(post.author?.handle || "")) {
        summary.noisyAuthorSkipped++;
        return;
      }

      const matchedSlugs = matchModels(text, keywords);
      if (matchedSlugs.length === 0) return;
      summary.filtered_candidates++;

      const handle = post.author?.handle || "";
      const uriParts = (post.uri || "").split("/");
      const rkey = uriParts[uriParts.length - 1];
      const sourceUrl = `https://bsky.app/profile/${handle}/post/${rkey}`;
      if (existingUrls.has(sourceUrl) || candidateUrls.has(sourceUrl)) {
        summary.dedupSkipped++;
        return;
      }

      let allDuped = true;
      for (const slug of matchedSlugs) {
        const modelId = modelMap[slug];
        if (modelId && !isDuplicate(titleKeys, text.slice(0, 120), modelId)) {
          allDuped = false;
          break;
        }
      }
      if (allDuped) {
        summary.dedupSkipped++;
        return;
      }

      candidates.push({
        text,
        matchedSlugs,
        sourceUrl,
        createdAt: createdAt.toISOString(),
        score: post.likeCount || 0,
        authorHandle: handle || null,
        quotedStatusId: quotedPostId(post),
      });
      candidateUrls.add(sourceUrl);
      summary.termHits[origin] = (summary.termHits[origin] ?? 0) + 1;
    };

    for (let i = 0; i < searchTerms.length; i++) {
      const term = searchTerms[i];
      if (i > 0) await delay(1000);

      try {
        const url = `https://bsky.social/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(term)}&limit=25&sort=latest`;
        const res = await fetchWithTimeout(url, {
          headers: { Authorization: `Bearer ${accessJwt}`, Accept: "application/json" },
        });
        if (!res.ok) {
          const text = await res.text();
          summary.errors.push(`"${term}": HTTP ${res.status} - ${text.slice(0, 100)}`);
          continue;
        }

        const json = await res.json();
        const posts = json.posts || [];
        summary.posts_found += posts.length;

        for (const post of posts) considerPost(post, term);
      } catch (error) {
        summary.errors.push(`"${term}": ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    for (const actor of AUTHOR_FEEDS) {
      await delay(1000);
      try {
        const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(actor)}&limit=30&filter=posts_no_replies`;
        const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
        if (!res.ok) {
          const text = await res.text();
          summary.errors.push(`@${actor}: HTTP ${res.status} - ${text.slice(0, 100)}`);
          continue;
        }
        const json = await res.json();
        const feedPosts = (json.feed || []).map((item: any) => item?.post).filter(Boolean);
        summary.posts_found += feedPosts.length;
        for (const post of feedPosts) considerPost(post, `@${actor}`);
      } catch (error) {
        summary.errors.push(`@${actor}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index];
      for (const slug of candidate.matchedSlugs) {
        const modelId = modelMap[slug];
        if (!modelId || isDuplicate(titleKeys, candidate.text.slice(0, 120), modelId)) continue;

        const upsertResult = await upsertPendingScrapedPost(supabase, {
          model_id: modelId,
          source: "bluesky",
          source_url: candidate.sourceUrl,
          title: candidate.text.slice(0, 120),
          content: candidate.text.slice(0, 2000),
          content_type: "full_content",
          score: candidate.score,
          posted_at: candidate.createdAt,
          author_handle: candidate.authorHandle,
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
          titleKeys.add(`${modelId}:${candidate.text.slice(0, 80).toLowerCase()}`);
        } else {
          summary.duplicate_conflicts++;
        }
      }
    }

    const derived = deriveRunMetrics(summary);
    await updateRunRecord(supabase, runRecord!.id, {
      status: derived.status,
      posts_found: derived.posts_found,
      posts_classified: derived.posts_classified,
      filtered_candidates: derived.filtered_candidates,
      net_new_rows: derived.net_new_rows,
      duplicate_conflicts: derived.duplicate_conflicts,
      errors: derived.errors,
      metadata: {
        irrelevant: summary.irrelevant,
        classifier_errors: summary.classifierErrors,
        classifier_request_errors: summary.classifierRequestErrors,
        classifier_quota_deferred: summary.classifierQuotaDeferred,
        classification_success: summary.classification_success,
        classification_queued: summary.classificationQueued,
        dedup_skipped: summary.dedupSkipped,
        content_skipped: summary.contentSkipped,
        link_share_skipped: summary.linkShareSkipped,
        noisy_author_skipped: summary.noisyAuthorSkipped,
        noisy_authors: noisyAuthors.size,
        term_hits: summary.termHits,
        rumor_terms: rumorTerms.map((t) => t.text),
        code_version: CODE_VERSION,
      },
      completed_at: new Date().toISOString(),
    });

    await logToErrorLog(
      supabase,
      SOURCE,
      `Completed: fetched=${summary.posts_found} filtered=${summary.filtered_candidates} classified=${summary.classified} irrelevant=${summary.irrelevant} inserted=${summary.net_new_rows} duplicateConflicts=${summary.duplicate_conflicts}`,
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
        metadata: { error: message },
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
  Deno.serve(handleScrapeBluesky);
}
