import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {
  createRunRecord,
  deriveRunMetrics,
  internalOnlyResponse,
  isInternalServiceRequest,
  isRunPipelineTriggerRequest,
  isSchedulerRequest,
  isUniqueViolation,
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
  loadRecentTitleKeys,
  isDuplicate,
  logToErrorLog,
  logZeroDataWarning,
  upsertPendingScrapedPost,
} from "../_shared/utils.ts";
import { isRumorOrReleaseCandidate } from "../_shared/rumor-detect.ts";

const SOURCE = "scrape-hackernews";
// Recorded on every run, so a deploy can be confirmed from scraper_runs.
const CODE_VERSION = "2026-12-31.2-search-timeout";
const ALGOLIA_BASE = "https://hn.algolia.com/api/v1/search_by_date";
const SEARCH_TIMEOUT_MS = 15_000;
// Neutral model/brand terms only. The negative-leaning queries ("Claude
// hallucinates", "ChatGPT dumber", "Gemini fails") were removed: with no
// positive counterpart they oversampled negativity (and HN skews news/benchmark
// already). The relevance gate + pre-filters drop the news that slips through.
const STORY_SEARCH_TERMS = [
  "Claude",
  "ChatGPT",
  "Gemini",
  "Grok",
  "OpenAI",
];

// Comments are where HN model-experience sentiment actually lives (story titles
// skew news/announcement and mostly classify irrelevant). Same free Algolia
// endpoint, tags=comment. Attribution stays precise because matchModels runs on
// the comment text itself — a comment must name the model to be ingested.
// The cap bounds classification cost (~60 comments × 3 runs/day ≈ $1-2/mo Haiku).
const MAX_COMMENTS_PER_RUN = 60;
// Quietest first: the cap used to fill up on Claude and ChatGPT, so Gemini and
// Grok comments were never searched. Grok and Gemini add about 11 a run.
const COMMENT_SEARCH_TERMS = ["Grok", "Gemini", "ChatGPT", "Claude", "OpenAI"];
const MIN_COMMENT_CHARS = 40;
const LOOKBACK_MS = 24 * 3600000;

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function handleScrapeHackerNews(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const body = await readJsonBody(req);
  if (
    !isInternalServiceRequest(req)
    && !isRunPipelineTriggerRequest(req)
    && !await isSchedulerRequest(body, "scrape-hackernews")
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

    await logToErrorLog(supabase, SOURCE, "HN scraper started", "health-check");

    const { modelMap, keywords } = await loadKeywords(supabase);
    const { data: existing } = await supabase
      .from("scraped_posts")
      .select("source_url")
      .eq("source", "hackernews")
      .gte("posted_at", new Date(Date.now() - LOOKBACK_MS).toISOString());
    const existingUrls = new Set((existing || []).map((entry: any) => entry.source_url).filter(Boolean));
    const titleKeys = await loadRecentTitleKeys(supabase);

    const oneDayAgo = Math.floor((Date.now() - LOOKBACK_MS) / 1000);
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
      errors: [] as string[],
      stories: 0,
      comments: 0,
    };

    const storyCandidates: {
      text: string;
      body: string;
      matchedSlugs: string[];
      sourceUrl: string;
      title: string;
      score: number;
      postedAt: string;
      authorHandle: string | null;
    }[] = [];
    const candidateUrls = new Set<string>();

    for (const term of STORY_SEARCH_TERMS) {
      try {
        const url = `${ALGOLIA_BASE}?query=${encodeURIComponent(term)}&tags=story&numericFilters=created_at_i>${oneDayAgo}&hitsPerPage=50`;
        const res = await fetch(url, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
        if (!res.ok) {
          summary.errors.push(`Story ${term}: ${res.status}`);
          await delay(1000);
          continue;
        }

        const data = await res.json();
        const hits = data.hits || [];
        summary.stories += hits.length;
        summary.posts_found += hits.length;

        for (const hit of hits) {
          if (!hit.title) continue;
          if (!hit.created_at) {
            summary.contentSkipped++;
            continue;
          }
          // Ask HN / Tell HN self-post bodies are the most experience-dense HN
          // stories ("Ask HN: has Claude gotten worse?") — previously discarded.
          const storyText = stripHtmlTags(hit.story_text || "");
          if (!meetsMinLength(hit.title, storyText)) {
            summary.contentSkipped++;
            continue;
          }
          if (
            isLikelyNonExperienceShare(hit.title, storyText || hit.url || "") &&
            !isRumorOrReleaseCandidate(hit.title, storyText || hit.url || "")
          ) {
            summary.contentSkipped++;
            continue;
          }

          const sourceUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
          if (existingUrls.has(sourceUrl) || candidateUrls.has(sourceUrl)) {
            summary.dedupSkipped++;
            continue;
          }

          const matchedSlugs = matchModels(`${hit.title} ${storyText} ${hit.url || ""}`, keywords);
          if (matchedSlugs.length === 0) continue;
          summary.filtered_candidates++;

          let allDuped = true;
          for (const slug of matchedSlugs) {
            const modelId = modelMap[slug];
            if (modelId && !isDuplicate(titleKeys, hit.title, modelId)) {
              allDuped = false;
              break;
            }
          }
          if (allDuped) {
            summary.dedupSkipped++;
            continue;
          }

          storyCandidates.push({
            text: hit.title,
            body: storyText,
            matchedSlugs,
            sourceUrl,
            title: hit.title,
            score: hit.points || 0,
            postedAt: hit.created_at,
            authorHandle: typeof hit.author === "string" ? hit.author : null,
          });
          candidateUrls.add(sourceUrl);
        }
      } catch (error) {
        summary.errors.push(`Story ${term}: ${error instanceof Error ? error.message : "unknown"}`);
      }

      await delay(500);
    }

    for (let i = 0; i < storyCandidates.length; i++) {
      const candidate = storyCandidates[i];
      for (const slug of candidate.matchedSlugs) {
        const modelId = modelMap[slug];
        if (!modelId || isDuplicate(titleKeys, candidate.title, modelId)) continue;

        const upsertResult = await upsertPendingScrapedPost(supabase, {
          model_id: modelId,
          source: "hackernews",
          source_url: candidate.sourceUrl,
          title: candidate.title.slice(0, 500),
          content: (candidate.body || candidate.title).slice(0, 2000),
          content_type: candidate.body ? "title_and_body" : "title_only",
          score: candidate.score,
          posted_at: candidate.postedAt,
          author_handle: candidate.authorHandle,
        });

        if (upsertResult.error) {
          summary.errors.push(upsertResult.error);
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

    // Comment pass: same free Algolia endpoint, tags=comment. Comment text must
    // itself name a model to match (no community shortcut), so attribution is
    // safe without parent-story context; the classifier's targeted prompt and
    // DEFAULT-TO-NOT-RELEVANT rule filter tangential mentions.
    const commentCandidates: {
      body: string;
      matchedSlugs: string[];
      sourceUrl: string;
      score: number;
      postedAt: string;
      authorHandle: string | null;
    }[] = [];

    for (const term of COMMENT_SEARCH_TERMS) {
      if (commentCandidates.length >= MAX_COMMENTS_PER_RUN) break;
      try {
        const url = `${ALGOLIA_BASE}?query=${encodeURIComponent(term)}&tags=comment&numericFilters=created_at_i>${oneDayAgo}&hitsPerPage=50&typoTolerance=false`;
        const res = await fetch(url, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
        if (!res.ok) {
          summary.errors.push(`Comment ${term}: ${res.status}`);
          await delay(1000);
          continue;
        }

        const data = await res.json();
        const hits = data.hits || [];
        summary.comments += hits.length;
        summary.posts_found += hits.length;

        for (const hit of hits) {
          if (commentCandidates.length >= MAX_COMMENTS_PER_RUN) break;
          if (!hit.created_at || !hit.comment_text) continue;

          const bodyText = stripHtmlTags(hit.comment_text);
          if (bodyText.length < MIN_COMMENT_CHARS) {
            summary.contentSkipped++;
            continue;
          }
          if (
            isLikelyNonExperienceShare("", bodyText) &&
            !isRumorOrReleaseCandidate("", bodyText)
          ) {
            summary.contentSkipped++;
            continue;
          }

          const sourceUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
          if (existingUrls.has(sourceUrl) || candidateUrls.has(sourceUrl)) {
            summary.dedupSkipped++;
            continue;
          }

          const matchedSlugs = matchModels(bodyText, keywords);
          if (matchedSlugs.length === 0) continue;
          summary.filtered_candidates++;

          commentCandidates.push({
            body: bodyText,
            matchedSlugs,
            sourceUrl,
            score: hit.points || 0,
            postedAt: hit.created_at,
            authorHandle: typeof hit.author === "string" ? hit.author : null,
          });
          candidateUrls.add(sourceUrl);
        }
      } catch (error) {
        summary.errors.push(`Comment ${term}: ${error instanceof Error ? error.message : "unknown"}`);
      }

      await delay(500);
    }

    for (const candidate of commentCandidates) {
      for (const slug of candidate.matchedSlugs) {
        const modelId = modelMap[slug];
        if (!modelId) continue;

        const upsertResult = await upsertPendingScrapedPost(supabase, {
          model_id: modelId,
          source: "hackernews",
          source_url: candidate.sourceUrl,
          title: null,
          content: candidate.body.slice(0, 2000),
          content_type: "comment",
          score: candidate.score,
          posted_at: candidate.postedAt,
          author_handle: candidate.authorHandle,
        });

        if (upsertResult.error) {
          summary.errors.push(upsertResult.error);
          continue;
        }

        if (upsertResult.inserted) {
          summary.net_new_rows++;
          summary.classificationQueued++;
          existingUrls.add(candidate.sourceUrl);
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
        stories: summary.stories,
        comments: summary.comments,
        irrelevant: summary.irrelevant,
        classifier_errors: summary.classifierErrors,
        classifier_request_errors: summary.classifierRequestErrors,
        classifier_quota_deferred: summary.classifierQuotaDeferred,
        classification_success: summary.classification_success,
        classification_queued: summary.classificationQueued,
        dedup_skipped: summary.dedupSkipped,
        content_skipped: summary.contentSkipped,
        code_version: CODE_VERSION,
      },
      completed_at: new Date().toISOString(),
    });

    await logToErrorLog(
      supabase,
      SOURCE,
      `Completed: fetched=${summary.posts_found} classified=${summary.classified} irrelevant=${summary.irrelevant} inserted=${summary.net_new_rows} duplicateConflicts=${summary.duplicate_conflicts}`,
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
  Deno.serve(handleScrapeHackerNews);
}
