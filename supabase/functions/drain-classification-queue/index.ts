import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { processPendingClassifications } from "../_shared/classification-state.ts";
import { getClassifierApiKey } from "../_shared/classifier.ts";
import {
  internalOnlyResponse,
  isInternalServiceRequest,
  isRunPipelineTriggerRequest,
  isSchedulerRequest,
  readJsonBody,
} from "../_shared/runtime.ts";
import { claimServiceLock, releaseServiceLock } from "../_shared/score-refresh.ts";
import { corsHeaders, logToErrorLog } from "../_shared/utils.ts";

const SOURCE = "drain-classification-queue";
// Deploy-verification marker (see reference: Lovable deploy prompts sometimes
// ship stale/rewritten code). Bump whenever the drain or its _shared imports
// change; verify after redeploy with a dry_run invocation and check the
// response's code_version. "r1" = the compact-irrelevant revert (2026-07-30);
// 2026-08-22 = OpenAI flex service tier + classifier_usage_daily ledger.
// 2026-11-17 = gpt-6.2 low-effort floor + flex capacity deferral; .2 = gpt-6.2
// runs at standard priority (it rejects flex).
// 2026-11-18 = gpt-6.2 sends instructions as a developer message so they cache.
// 2026-12-21 = request timeouts on every provider, Cloudflare 52x retried, short
// batches re-run one by one, Gemini spillover spend in the ledger.
// 2027-01-01 = standard priority when OpenAI rejects flex, both flex capacity
// codes, topics cleared with every new label (needs the topic columns).
const CODE_VERSION = "2027-01-01.1-lean";
// Fallbacks for invocations that omit limit/batch_size. Match the pg_cron
// production body (limit=200, batch_size=20); batch_size stays at 20 to
// respect the batch-JSON-size cap decision (see AGENT-REFERENCE.md).
const DEFAULT_LIMIT = 200;
const DEFAULT_BATCH_SIZE = 20;
// Outlives the 400 s edge-function budget, so a slow pass can never be joined
// by the next 2-minute cron tick re-selecting (and re-billing) the same rows.
const LOCK_TTL_SECONDS = 420;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const body = await readJsonBody(req);
  if (
    !isInternalServiceRequest(req)
    && !isRunPipelineTriggerRequest(req)
    && !await isSchedulerRequest(body, "drain-classifications")
  ) {
    return internalOnlyResponse(corsHeaders);
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  // Key follows the active CLASSIFIER_MODEL: ANTHROPIC_API_KEY for claude-*,
  // OPENAI_API_KEY for gpt-*, GEMINI_API_KEY otherwise — so the key always
  // matches the provider the model routes to.
  const apiKey = getClassifierApiKey();
  if (!apiKey) {
    await logToErrorLog(supabase, SOURCE, "Classifier API key not configured", "config");
    return new Response(JSON.stringify({ status: "failed", error: "Classifier API key not configured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const lock = await claimServiceLock(supabase, SOURCE, LOCK_TTL_SECONDS);
  if (!lock.claimed) {
    return new Response(JSON.stringify({ status: "skipped", reason: "already_running", code_version: CODE_VERSION }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    // Number(...) || DEFAULT guards a malformed body: a NaN limit/batch_size
    // otherwise propagates through the Math.min/max clamps and silently no-ops
    // the whole pass (the `i < NaN` slice loop never runs).
    const summary = await processPendingClassifications(supabase, apiKey, {
      limit: Number(body.limit) || DEFAULT_LIMIT,
      batchSize: Number(body.batch_size) || DEFAULT_BATCH_SIZE,
      dryRun: body.dry_run === true,
      logError: (msg, ctx) => logToErrorLog(supabase, SOURCE, msg, ctx ?? "classification"),
    });

    return new Response(JSON.stringify({
      status: summary.errors.length > 0 ? "partial" : "success",
      code_version: CODE_VERSION,
      ...summary,
    }, null, 2), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await logToErrorLog(supabase, SOURCE, message, "top-level error");
    return new Response(JSON.stringify({ status: "failed", error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } finally {
    await releaseServiceLock(supabase, SOURCE, lock.owner).catch(() => {});
  }
});
