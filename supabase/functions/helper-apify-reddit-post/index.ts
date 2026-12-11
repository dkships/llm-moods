// TEMPORARY one-shot helper (2026-12-11): scrape one Reddit post and its
// comments through the configured Apify Reddit actor, and return the items.
// Writes nothing. Delete this function and its deployment after the run.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { apifyDatasetItemsUrl, apifyRunUrl } from "../_shared/apify-budget.ts";
import {
  getConfigValue,
  internalOnlyResponse,
  isInternalServiceRequest,
  isSchedulerRequest,
  loadScraperConfig,
  readJsonBody,
} from "../_shared/runtime.ts";
import { corsHeaders } from "../_shared/utils.ts";

const CODE_VERSION = "2026-12-11.1-helper-reddit-post";
const PIPELINE = "helper-apify-reddit-post";
const REDDIT_SOURCE = "scrape-reddit-apify";
const REDDIT_POST_URL = /^https:\/\/www\.reddit\.com\/r\/[A-Za-z0-9_]{2,21}\/comments\/[a-z0-9]+\/[A-Za-z0-9_]*\/?$/;

const MAX_COMMENTS = 200;
const MAX_CHARGE_USD = 0.3;
const ACTOR_TIMEOUT_SECS = 170;
const POLL_TIMEOUT_MS = 150_000;
const POLL_INTERVAL_MS = 5_000;
const TERMINAL_STATUSES = ["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"];
// Bulky media fields are noise for reading a comment thread.
const DROPPED_KEYS = /html|thumbnail|image|media|preview|gallery|video/i;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function compactItem(item: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(item)) {
    if (value === null || value === "" || DROPPED_KEYS.test(key)) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

async function readRun(runId: string, token: string): Promise<{ status: string; usageUsd: number; datasetId: string | null }> {
  const res = await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${token}`);
  if (!res.ok) {
    return { status: "", usageUsd: 0, datasetId: null };
  }
  const data = (await res.json())?.data;
  return {
    status: data?.status ?? "",
    usageUsd: data?.usageTotalUsd ?? 0,
    datasetId: data?.defaultDatasetId ?? null,
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  const body = await readJsonBody(req);
  if (!isInternalServiceRequest(req) && !await isSchedulerRequest(body, PIPELINE)) {
    return internalOnlyResponse(corsHeaders);
  }

  const apifyToken = Deno.env.get("APIFY_API_TOKEN");
  if (!apifyToken) {
    return jsonResponse({ codeVersion: CODE_VERSION, error: "APIFY_API_TOKEN missing" }, 500);
  }

  // `run_id` re-reads a run that outlived the first call's poll window.
  let runId: string | null = typeof body.run_id === "string" ? body.run_id : null;
  if (!runId) {
    const postUrl = typeof body.post_url === "string" ? body.post_url : "";
    if (!REDDIT_POST_URL.test(postUrl)) {
      return jsonResponse({ codeVersion: CODE_VERSION, error: "post_url must be a reddit post URL" }, 400);
    }

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const config = await loadScraperConfig(supabase, REDDIT_SOURCE);
    const actorId = getConfigValue(config, "actor_id", "harshmaur/reddit-scraper").replace("/", "~");

    const startRes = await fetch(apifyRunUrl(actorId, apifyToken, MAX_COMMENTS + 1, {
      timeoutSecs: ACTOR_TIMEOUT_SECS,
      maxTotalChargeUsd: MAX_CHARGE_USD,
    }), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        startUrls: [{ url: postUrl }],
        maxPostsCount: 1,
        crawlCommentsPerPost: true,
        maxCommentsPerPost: MAX_COMMENTS,
        proxy: { useApifyProxy: true, apifyProxyGroups: ["RESIDENTIAL"] },
      }),
    });
    if (!startRes.ok) {
      const text = await startRes.text().catch(() => "");
      return jsonResponse({ codeVersion: CODE_VERSION, error: `start HTTP ${startRes.status}: ${text.slice(0, 300)}` }, 502);
    }
    runId = (await startRes.json())?.data?.id ?? null;
    if (!runId) {
      return jsonResponse({ codeVersion: CODE_VERSION, error: "missing run id" }, 502);
    }
  }

  let run = await readRun(runId, apifyToken);
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (!TERMINAL_STATUSES.includes(run.status) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    run = await readRun(runId, apifyToken);
  }

  let items: Record<string, unknown>[] = [];
  if (run.datasetId) {
    const itemsRes = await fetch(apifyDatasetItemsUrl(run.datasetId, apifyToken));
    if (itemsRes.ok) {
      const raw = await itemsRes.json();
      items = Array.isArray(raw) ? raw.map(compactItem) : [];
    }
  }

  return jsonResponse({
    codeVersion: CODE_VERSION,
    run_id: runId,
    status: run.status,
    usage_usd: run.usageUsd,
    item_count: items.length,
    items,
  });
});
