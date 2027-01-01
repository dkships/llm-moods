// Gives each positive or negative post one plain topic ("Refuses or blocks
// requests", "Helps with life and work"), for the panels that say what people
// like and dislike.
//
// Runs on its own cron row, after classification and apart from it: it reads
// rows that already have a sentiment and writes only topic, topic_version and
// topic_attempts, so it cannot slow or change a sentiment label or a score.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {
  createUsageCollector,
  modelMentionText,
  recordClassifierUsage,
  targetModelLabel,
  type PendingModelMentionRow,
} from "../_shared/classification-state.ts";
import { getClassifierApiKey } from "../_shared/classifier.ts";
import {
  internalOnlyResponse,
  isInternalServiceRequest,
  isRunPipelineTriggerRequest,
  isSchedulerRequest,
  readJsonBody,
} from "../_shared/runtime.ts";
import { claimServiceLock, releaseServiceLock } from "../_shared/score-refresh.ts";
import {
  countsAsTry,
  planTopicBatches,
  requestTopics,
  TOPIC_MODEL,
  TOPIC_VERSION,
  type TopicBatch,
  type TopicCandidate,
  type TopicFailure,
  type TopicSentiment,
  type TopicVariant,
} from "../_shared/topics.ts";
import { corsHeaders, logToErrorLog } from "../_shared/utils.ts";

const SOURCE = "label-topics";
// Deploy check: bump with this file or a _shared import, then read it back from
// a dry_run call after the redeploy.
const CODE_VERSION = "2027-01-01.5";

// The panels read 28 days; older posts are never labelled.
const LABEL_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
// After this many unusable answers a row stays unlabelled for good.
const MAX_ATTEMPTS = 3;

// 200 rows is ten requests: about a day of posts, or 1/60 of the 30-day backfill.
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 400;
const PARALLEL_REQUESTS = 4;
// The platform ends a run at 400 s. No batch starts after this, so the last one
// still has its full request timeout (120 s) to finish and be saved.
const START_WINDOW_MS = 200_000;
// Outlives the 400 s limit, so two runs can never pay for the same rows.
const LOCK_TTL_SECONDS = 420;

type TopicRow = PendingModelMentionRow & TopicCandidate;
const TOPIC_ROW_COLUMNS =
  "id, model_id, title, content, source_url, classification_attempts, sentiment, topic_attempts, models(name, slug)";
type LogError = (msg: string, ctx?: string) => Promise<void>;

interface LabelSummary {
  selected: number;
  labelled: number;
  // Asked without a usable answer, and counted as a try.
  unanswered: number;
  // Why the run ended early; null when it finished its batches.
  stopped: string | null;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify({ codeVersion: CODE_VERSION, ...body }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Every post that get_public_topic_breakdown counts, and no other filter: one
// left out here would count as "not sorted yet" for its whole 28 days. Rows
// never tried come first, newest first, so rows that keep failing cannot hold up
// the rest. Served by idx_scraped_posts_topic_queue.
async function loadUnlabelled(supabase: any, limit: number): Promise<TopicRow[]> {
  const { data, error } = await supabase
    .from("scraped_posts")
    .select(TOPIC_ROW_COLUMNS)
    .is("topic", null)
    .eq("classification_status", "classified")
    .in("sentiment", ["positive", "negative"])
    .gte("posted_at", new Date(Date.now() - LABEL_WINDOW_DAYS * DAY_MS).toISOString())
    .or(`topic_attempts.is.null,topic_attempts.lt.${MAX_ATTEMPTS}`)
    .order("topic_attempts", { ascending: true, nullsFirst: true })
    .order("posted_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Failed to load unlabelled posts: ${error.message}`);
  }
  return (data ?? []) as TopicRow[];
}

interface PreviewRequest extends TopicVariant {
  ids: string[];
}

// Ids go in the request's URL, which has a length limit.
const PREVIEW_LOAD_SIZE = 100;

const topicPosts = (rows: TopicRow[]) =>
  rows.map((row) => ({ target: targetModelLabel(row), text: modelMentionText(row) }));

// Asks about chosen posts with another prompt or effort and returns the answers
// without saving them, so a change can be checked against hand labels first.
async function previewTopics(supabase: any, preview: PreviewRequest, apiKey: string, logError: LogError) {
  const rows: TopicRow[] = [];
  for (let i = 0; i < preview.ids.length; i += PREVIEW_LOAD_SIZE) {
    const { data, error } = await supabase
      .from("scraped_posts")
      .select(TOPIC_ROW_COLUMNS)
      .in("id", preview.ids.slice(i, i + PREVIEW_LOAD_SIZE))
      .in("sentiment", ["positive", "negative"]);
    if (error) {
      throw new Error(`Failed to load preview posts: ${error.message}`);
    }
    rows.push(...(data ?? []));
  }

  const usage = createUsageCollector();
  const batches = planTopicBatches(rows.map((row) => ({ ...row, topic_attempts: null })));
  const topics: Record<string, string | null> = {};
  const lastStart = Date.now() + START_WINDOW_MS;
  let next = 0;
  const worker = async () => {
    while (next < batches.length && Date.now() < lastStart) {
      const batch = batches[next++];
      const hooks = { onUsage: usage.onUsage, logError };
      const reply = await requestTopics(topicPosts(batch.rows), batch.sentiment, apiKey, hooks, preview);
      batch.rows.forEach((row, i) => {
        topics[row.id] = reply.kind === "answered" ? reply.topics[i] : null;
      });
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_REQUESTS }, worker));
  await recordClassifierUsage(supabase, usage.totals(), logError);
  return topics;
}

// Writes one update per topic in the batch. The sentiment filter drops a row
// that was reclassified while the request was out: its topic no longer fits.
async function saveTopics(supabase: any, batch: TopicBatch<TopicRow>, topics: (string | null)[]): Promise<void> {
  const idsByTopic = new Map<string | null, string[]>();
  batch.rows.forEach((row, i) => {
    idsByTopic.set(topics[i], [...(idsByTopic.get(topics[i]) ?? []), row.id]);
  });

  for (const [topic, ids] of idsByTopic) {
    // A batch is either all first tries or one retried row, so its rows share a count.
    const values = topic === null
      ? { topic_attempts: (batch.rows[0].topic_attempts ?? 0) + 1 }
      : { topic, topic_version: TOPIC_VERSION };
    const { error } = await supabase
      .from("scraped_posts")
      .update(values)
      .in("id", ids)
      .eq("sentiment", batch.sentiment);
    if (error) {
      throw new Error(`Failed to save topics: ${error.message}`);
    }
  }
}

async function labelRows(supabase: any, rows: TopicRow[], apiKey: string, logError: LogError): Promise<LabelSummary> {
  const summary: LabelSummary = { selected: rows.length, labelled: 0, unanswered: 0, stopped: null };
  const usage = createUsageCollector();
  const batches = planTopicBatches(rows);
  const lastStart = Date.now() + START_WINDOW_MS;
  const answered = new Set<TopicSentiment>();
  const failures: { batch: TopicBatch<TopicRow>; kind: TopicFailure }[] = [];

  const save = async (batch: TopicBatch<TopicRow>, topics: (string | null)[]) => {
    await saveTopics(supabase, batch, topics);
    const labelled = topics.filter((topic) => topic !== null).length;
    summary.labelled += labelled;
    summary.unanswered += topics.length - labelled;
  };

  // Saved batch by batch, so a run that is cut off keeps what it paid for.
  const labelBatch = async (batch: TopicBatch<TopicRow>) => {
    const reply = await requestTopics(topicPosts(batch.rows), batch.sentiment, apiKey, { onUsage: usage.onUsage, logError });
    if (reply.kind === "answered" && reply.topics.every((topic) => topic === null)) {
      // An empty answer: judged below, like a request that got no reply.
      failures.push({ batch, kind: "no_reply" });
      return;
    }
    if (reply.kind === "answered") {
      answered.add(batch.sentiment);
      await save(batch, reply.topics);
      return;
    }

    failures.push({ batch, kind: reply.kind });
    // Refused posts say nothing about the next batch; any other failure may
    // repeat itself on all of them.
    if (reply.kind !== "refused") {
      summary.stopped = reply.reason;
    }
  };

  // A failed save ends the run: paying for answers we cannot keep is waste.
  const stopOnError = async (e: unknown) => {
    summary.stopped = e instanceof Error ? e.message : String(e);
    await logError(summary.stopped, "topics-save-error");
  };

  let next = 0;
  const worker = async () => {
    while (next < batches.length && summary.stopped === null) {
      if (Date.now() > lastStart) {
        summary.stopped = "out of time";
        return;
      }
      await labelBatch(batches[next++]).catch(stopOnError);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_REQUESTS }, worker));

  if (failures.length > 0 && answered.size === 0 && summary.stopped === null) {
    const isRefusal = failures.every(({ kind }) => kind === "refused");
    if (!isRefusal) {
      summary.stopped = "no usable topics";
      await logError(`No usable topics in ${failures.length} requests`, "topics-empty");
    }
  }

  // Judged last, when it is known which questions the service did answer.
  for (const { batch, kind } of failures) {
    if (countsAsTry(kind, batch.sentiment, answered)) {
      await save(batch, batch.rows.map(() => null)).catch(stopOnError);
    }
  }

  await recordClassifierUsage(supabase, usage.totals(), logError);
  return summary;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const body = await readJsonBody(req);
  if (
    !isInternalServiceRequest(req)
    && !isRunPipelineTriggerRequest(req)
    && !await isSchedulerRequest(body, SOURCE)
  ) {
    return internalOnlyResponse(corsHeaders);
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const logError: LogError = (msg, ctx) => logToErrorLog(supabase, SOURCE, msg, ctx);
  const apiKey = getClassifierApiKey(TOPIC_MODEL);
  if (!apiKey) {
    await logError("OPENAI_API_KEY not configured", "config");
    return jsonResponse({ status: "failed", error: "OPENAI_API_KEY not configured" }, 500);
  }

  const lock = await claimServiceLock(supabase, SOURCE, LOCK_TTL_SECONDS);
  if (!lock.claimed) {
    return jsonResponse({ status: "skipped", reason: "already_running" });
  }

  try {
    if (body.preview) {
      const topics = await previewTopics(supabase, body.preview as PreviewRequest, apiKey, logError);
      return jsonResponse({ status: "success", topics });
    }

    const limit = Math.max(1, Math.min(Number(body.limit) || DEFAULT_LIMIT, MAX_LIMIT));
    const rows = await loadUnlabelled(supabase, limit);
    if (body.dry_run === true) {
      return jsonResponse({ status: "success", dry_run: true, selected: rows.length });
    }

    const summary = await labelRows(supabase, rows, apiKey, logError);
    return jsonResponse({ status: summary.stopped ? "partial" : "success", topicVersion: TOPIC_VERSION, ...summary });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await logError(message, "top-level error");
    return jsonResponse({ status: "failed", error: message }, 500);
  } finally {
    await releaseServiceLock(supabase, SOURCE, lock.owner).catch(() => {});
  }
});
