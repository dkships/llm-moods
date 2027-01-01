import {
  classifyBatchTargeted,
  GEMINI_FALLBACK_MODEL,
  FLEX_UNAVAILABLE,
  isClassifierFailure,
  providerForModel,
  resolveClassifierModel,
  type ClassifyResult,
  type FlexFallback,
  type UsageSample,
} from "./classifier.ts";

type DenoGlobal = typeof globalThis & {
  Deno?: { env: { get(name: string): string | undefined } };
};

// Date of the current prompt and output contract. Rows tagged `…2026-07-30` are
// output of a reverted experiment (OPERATIONS-HISTORY.md): treat as suspect.
const CLASSIFIER_VERSION_DATE = "2026-12-21";

// Provenance tag stored on each row. Derived from the active model so it tracks
// the Gemini→Claude cutover automatically — setting CLASSIFIER_MODEL flips both
// the model and this tag. Nothing reads it for scoring; it's an audit trail that
// locates the model boundary in the data.
export function currentClassifierVersion(model?: string): string {
  return `targeted-${model ?? resolveClassifierModel()}-${CLASSIFIER_VERSION_DATE}`;
}

// Gemini spillover: when a non-Gemini model (Claude or GPT) is the active
// classifier, posts that hit a transient classifier_error are retried through
// Gemini so a primary-provider blip doesn't stall the queue. Uses the paid GEMINI_API_KEY (the production setup as of
// 2026-06 — owner accepts the small cost; Gemini is cheap; there is no separate
// free-tier key). Bounded by the Gemini path's serial pacing and 429 early-break
// (the Postgres quota bucket, claim_api_quota, was dropped on 2026-08-22).
export type ModelMentionClassificationStatus = "pending" | "retry" | "classified" | "irrelevant" | "failed";

export interface PendingModelMentionRow {
  id: string;
  model_id: string;
  title: string | null;
  content: string | null;
  source_url: string | null;
  classification_attempts: number | null;
  created_at?: string | null;
  models?: { name?: string | null; slug?: string | null } | { name?: string | null; slug?: string | null }[] | null;
}

export interface ClassificationStateOptions {
  classifierVersion?: string;
  maxAttempts?: number;
  now?: Date;
}

// Per-pass token ledger, summed from the classifier's UsageSample hook and
// persisted to classifier_usage_daily (see record_classifier_usage). Before
// 2026-08-22 production threw this away, so real spend was only measurable by
// the manual canary harness.
export interface ClassifierUsageTotals {
  model: string;
  service_tier: string;
  calls: number;
  prompt_tokens: number;
  cached_tokens: number;
  completion_tokens: number;
}

export interface PendingClassificationSummary {
  selected: number;
  processed: number;
  classified: number;
  irrelevant: number;
  retry: number;
  failed: number;
  dry_run: boolean;
  errors: string[];
  usage?: ClassifierUsageTotals[];
}

interface PendingClassificationQueryBuilder {
  select: (columns: string) => PendingClassificationQueryBuilder;
  in: (column: string, values: string[]) => PendingClassificationQueryBuilder;
  or: (query: string) => PendingClassificationQueryBuilder;
  order: (
    column: string,
    options?: { ascending?: boolean; nullsFirst?: boolean },
  ) => PendingClassificationQueryBuilder;
  limit: (count: number) => Promise<{ data: unknown[] | null; error: { message: string } | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (column: string, value: string) => Promise<{ error: { message: string } | null }>;
  };
}

interface PendingClassificationClient {
  from: (table: "scraped_posts") => PendingClassificationQueryBuilder;
}

function clippedText(value: string | null | undefined, maxLength: number): string {
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

// Subreddit context for reddit rows: dedicated-community posts often refer to
// the model implicitly ("it just deleted my repo" in r/ClaudeAI) and were being
// classified irrelevant because the model saw no mention of the target. The
// prefix (not suffix — the classifier truncates long text from the end) pairs
// with the IMPLICIT TARGET rule in BATCH_CLASSIFY_TARGETED_PROMPT.
const REDDIT_SUBREDDIT_FROM_URL = /reddit\.com\/r\/([^/?#]+)/i;

export function modelMentionText(row: PendingModelMentionRow): string {
  const title = clippedText(row.title, 500);
  const content = clippedText(row.content, 3500);
  const base = `${title} ${content}`.replace(/\s+/g, " ").trim();
  if (!base) return base;
  const subreddit = row.source_url?.match(REDDIT_SUBREDDIT_FROM_URL)?.[1];
  return subreddit ? `(posted in r/${subreddit}) ${base}` : base;
}

export function targetModelLabel(row: PendingModelMentionRow): string {
  const relatedModel = Array.isArray(row.models) ? row.models[0] : row.models;
  return relatedModel?.slug || relatedModel?.name || row.model_id;
}

// Rows this old pay standard price on a flex capacity 429 instead of waiting
// another flex retry. Kept under pipeline-watchdog's QUEUE_OLDEST_WARN_MIN (60)
// so deferral never trips the queue-age alarm.
const FLEX_DEFER_MAX_AGE_MS = 45 * 60 * 1000;

export function flexFallbackFor(rows: Pick<PendingModelMentionRow, "created_at">[], now: Date): FlexFallback {
  const oldest = Math.min(...rows.map((r) => (r.created_at ? Date.parse(r.created_at) : now.getTime())));
  return now.getTime() - oldest >= FLEX_DEFER_MAX_AGE_MS ? "auto" : "defer";
}

function retryAt(result: ClassifyResult, attempts: number, now: Date): string {
  const retryAfterMs = result.retry_after_ms && result.retry_after_ms > 0
    ? result.retry_after_ms
    : Math.min(24 * 60 * 60 * 1000, 15 * 60 * 1000 * (2 ** Math.max(0, attempts - 1)));
  return new Date(now.getTime() + retryAfterMs).toISOString();
}

// A topic is the reason behind one sentiment, so a new sentiment clears it and
// label-topics asks again. Needs the columns of 20270101211000_post_topics.sql:
// without them PostgREST rejects the whole update.
const NO_TOPIC = { topic: null, topic_version: null, topic_attempts: null };

export function buildClassificationStateUpdate(
  row: Pick<PendingModelMentionRow, "classification_attempts">,
  result: ClassifyResult,
  options: ClassificationStateOptions = {},
): Record<string, unknown> {
  const now = options.now ?? new Date();
  // A flex deferral is a pacing signal, not an attempt: counting it would push
  // the row toward the 5-attempt dead-letter during a long flex outage.
  const consumesAttempt = result.error_type !== FLEX_UNAVAILABLE;
  const nextAttempts = (row.classification_attempts ?? 0) + (consumesAttempt ? 1 : 0);
  const classifierVersion = options.classifierVersion ?? currentClassifierVersion();
  const maxAttempts = options.maxAttempts ?? 5;

  if (isClassifierFailure(result)) {
    const finalFailure = nextAttempts >= maxAttempts && result.status !== "quota_deferred";
    return {
      classification_status: finalFailure ? "failed" : "retry",
      classification_attempts: nextAttempts,
      next_classification_at: finalFailure ? null : retryAt(result, nextAttempts, now),
      classified_at: null,
      classifier_version: classifierVersion,
      last_classification_error: result.error ?? result.status ?? "classifier_error",
    };
  }

  if (!result.relevant) {
    return {
      classification_status: "irrelevant",
      classification_attempts: nextAttempts,
      next_classification_at: null,
      classified_at: now.toISOString(),
      classifier_version: classifierVersion,
      last_classification_error: null,
      sentiment: null,
      complaint_category: null,
      praise_category: null,
      confidence: 0,
      original_language: result.language ?? null,
      translated_content: result.english_translation ?? null,
      ...NO_TOPIC,
    };
  }

  return {
    classification_status: "classified",
    classification_attempts: nextAttempts,
    next_classification_at: null,
    classified_at: now.toISOString(),
    classifier_version: classifierVersion,
    last_classification_error: null,
    sentiment: result.sentiment,
    complaint_category: result.complaint_category,
    praise_category: result.praise_category,
    confidence: result.confidence,
    original_language: result.language ?? null,
    translated_content: result.english_translation ?? null,
    ...NO_TOPIC,
  };
}

function statusFromUpdate(payload: Record<string, unknown>): ModelMentionClassificationStatus {
  return payload.classification_status as ModelMentionClassificationStatus;
}

// Mutates `results` in place: retries only the rows that came back as a transient
// classifier_error through Gemini (GEMINI_API_KEY) and merges any positive
// recoveries. Returns the indices recovered. No-op unless a non-Gemini model is
// the active classifier and GEMINI_API_KEY is set.
//
// Correctness guards (so a spillover blip can never corrupt good data):
//   - Only classifier_error indices are retried. quota_deferred is left alone —
//     it's a pacing signal, not a failure, and re-running it wastes free quota.
//   - Only a `classified` spillover result replaces the original. A still-failing
//     or (possibly truncation-padded) irrelevant result leaves Claude's error in
//     place, so the row stays retry/failed and self-heals on the next drain —
//     never silently overwritten with a padding sentinel.
//   - Only the failed rows are re-sent, so Claude successes are never reprocessed
//     or double-charged.
async function applyGeminiSpillover(
  items: { text: string; targetModel: string }[],
  results: ClassifyResult[],
  batchSize: number,
  onUsage: (sample: UsageSample) => void,
  logError?: (msg: string, ctx?: string) => Promise<void>,
): Promise<ReadonlySet<number>> {
  const recovered = new Set<number>();
  if (providerForModel(resolveClassifierModel()) === "gemini") return recovered;
  const env = (globalThis as DenoGlobal).Deno?.env;
  const geminiKey = env?.get("GEMINI_API_KEY");
  if (!geminiKey) return recovered;

  const failedIdx: number[] = [];
  for (let i = 0; i < results.length; i++) {
    if (results[i]?.status === "classifier_error") failedIdx.push(i);
  }
  if (failedIdx.length === 0) return recovered;

  const spill = await classifyBatchTargeted(
    failedIdx.map((idx) => items[idx]),
    geminiKey,
    batchSize,
    logError,
    { model: GEMINI_FALLBACK_MODEL, onUsage },
  );

  for (let k = 0; k < failedIdx.length; k++) {
    const candidate = spill[k];
    if (candidate && candidate.status === "classified") {
      results[failedIdx[k]] = candidate;
      recovered.add(failedIdx[k]);
    }
  }
  if (recovered.size > 0 && logError) {
    await logError(
      `Gemini spillover recovered ${recovered.size}/${failedIdx.length} primary classifier errors`,
      "spillover-recovered",
    );
  }
  return recovered;
}

// Sums per-request usage by model and tier, ready for recordClassifierUsage.
export function createUsageCollector() {
  const usageByKey = new Map<string, ClassifierUsageTotals>();

  const onUsage = (sample: UsageSample) => {
    const tier = sample.serviceTier ?? "default";
    const key = `${sample.model}|${tier}`;
    const totals = usageByKey.get(key) ?? {
      model: sample.model,
      service_tier: tier,
      calls: 0,
      prompt_tokens: 0,
      cached_tokens: 0,
      completion_tokens: 0,
    };
    totals.calls += 1;
    totals.prompt_tokens += sample.promptTokens ?? 0;
    totals.cached_tokens += sample.cacheReadTokens ?? 0;
    totals.completion_tokens += sample.completionTokens ?? 0;
    usageByKey.set(key, totals);
  };

  return { onUsage, totals: () => [...usageByKey.values()] };
}

// Best-effort daily rollup (one row per day x model x tier). The test client
// has no rpc(); production's supabase-js does. Never fails the pass.
export async function recordClassifierUsage(
  supabase: unknown,
  usage: ClassifierUsageTotals[],
  logError?: (msg: string, ctx?: string) => Promise<void>,
): Promise<void> {
  const rpc = (supabase as { rpc?: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }> }).rpc;
  if (typeof rpc !== "function") return;
  for (const u of usage) {
    try {
      const { error } = await rpc.call(supabase, "record_classifier_usage", {
        p_model: u.model,
        p_service_tier: u.service_tier,
        p_calls: u.calls,
        p_prompt_tokens: u.prompt_tokens,
        p_cached_tokens: u.cached_tokens,
        p_completion_tokens: u.completion_tokens,
      });
      if (error && logError) await logError(`record_classifier_usage failed: ${error.message}`, "usage-ledger");
    } catch (e) {
      if (logError) await logError(`record_classifier_usage threw: ${e instanceof Error ? e.message : String(e)}`, "usage-ledger");
    }
  }
}

export async function processPendingClassifications(
  supabase: PendingClassificationClient,
  apiKey: string,
  options: {
    limit?: number;
    batchSize?: number;
    dryRun?: boolean;
    now?: Date;
    logError?: (msg: string, ctx?: string) => Promise<void>;
    classifierVersion?: string;
  } = {},
): Promise<PendingClassificationSummary> {
  const limit = Math.max(1, Math.min(options.limit ?? 40, 200));
  const batchSize = Math.max(1, Math.min(options.batchSize ?? 20, 50));
  const dryRun = options.dryRun ?? false;
  const now = options.now ?? new Date();
  const summary: PendingClassificationSummary = {
    selected: 0,
    processed: 0,
    classified: 0,
    irrelevant: 0,
    retry: 0,
    failed: 0,
    dry_run: dryRun,
    errors: [],
  };

  const { data, error } = await supabase
    .from("scraped_posts")
    .select("id, model_id, title, content, source_url, classification_attempts, created_at, models(name, slug)")
    .in("classification_status", ["pending", "retry"])
    .or(`next_classification_at.is.null,next_classification_at.lte.${now.toISOString()}`)
    .order("next_classification_at", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) throw new Error(`Failed to load pending classifications: ${error.message}`);

  const rows = ((data ?? []) as PendingModelMentionRow[]).filter((row) => modelMentionText(row).length > 0);
  summary.selected = rows.length;
  if (rows.length === 0 || dryRun) return summary;

  const items = rows.map((row) => ({ text: modelMentionText(row), targetModel: targetModelLabel(row) }));
  const usage = createUsageCollector();
  const results = await classifyBatchTargeted(items, apiKey, batchSize, options.logError, {
    flexFallback: flexFallbackFor(rows, now),
    onUsage: usage.onUsage,
  });

  // Recover transient primary-model errors via Gemini before writing, so each
  // row is written exactly once with its final (possibly recovered) result.
  const spilled = await applyGeminiSpillover(items, results, batchSize, usage.onUsage, options.logError);

  // Recorded after the spillover, so its Gemini spend is in the ledger too.
  const usageTotals = usage.totals();
  if (usageTotals.length > 0) {
    summary.usage = usageTotals;
    await recordClassifierUsage(supabase, usageTotals, options.logError);
  }

  // Constant for the pass — hoisted out of the per-row loop.
  const classifierVersion = options.classifierVersion ?? currentClassifierVersion();
  const spilloverVersion = currentClassifierVersion(GEMINI_FALLBACK_MODEL);

  // Build the updates sequentially (cheap; keeps the status-counter tallies
  // deterministic), then fan the writes out with bounded concurrency. One
  // sequential .update().eq() per row was up to 200 serialized PostgREST round
  // trips (~5-10s) per pass; a bulk RPC is cleaner but needs a migration and the
  // payloads aren't column-uniform across statuses, so concurrent single-row
  // updates are the no-migration win that preserves exact per-row semantics.
  const writes: { id: string; update: Record<string, unknown> }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const result = results[i];
    if (!result) continue;

    const update = buildClassificationStateUpdate(row, result, {
      now,
      classifierVersion: spilled.has(i) ? spilloverVersion : classifierVersion,
    });
    const status = statusFromUpdate(update);
    summary[status === "classified" ? "classified" : status === "irrelevant" ? "irrelevant" : status === "failed" ? "failed" : "retry"]++;
    writes.push({ id: row.id, update });
  }

  const WRITE_CONCURRENCY = 12;
  let nextWrite = 0;
  const writer = async () => {
    while (true) {
      const idx = nextWrite++;
      if (idx >= writes.length) return;
      const w = writes[idx];
      const { error: updateError } = await supabase
        .from("scraped_posts")
        .update(w.update)
        .eq("id", w.id);
      if (updateError) {
        summary.errors.push(`${w.id}: ${updateError.message}`);
      } else {
        summary.processed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(WRITE_CONCURRENCY, writes.length) }, () => writer()));

  return summary;
}
