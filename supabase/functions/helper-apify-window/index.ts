// TEMPORARY helper (2026-12-27): start an Apify search on X or Reddit for a
// past date window, then read its posts back, for a research article. Writes
// nothing to the database. Delete this function and its deployment afterwards.
import {
  apifyDatasetItemsUrl,
  apifyHeaders,
  apifyRunStatusUrl,
  apifyRunUrl,
} from "../_shared/apify-budget.ts";
import {
  internalOnlyResponse,
  isInternalServiceRequest,
  isSchedulerRequest,
  readJsonBody,
} from "../_shared/runtime.ts";
import { corsHeaders } from "../_shared/utils.ts";

const CODE_VERSION = "2026-12-27.2-helper-window";
const PIPELINE = "helper-apify-window";
const ACTORS = {
  x: "apidojo~tweet-scraper",
  reddit: "harshmaur~reddit-scraper-pro",
} as const;
type ActorKey = keyof typeof ACTORS;

const MAX_ITEMS = 2000;
const MAX_CHARGE_USD = 1;
const ACTOR_TIMEOUT_SECS = 900;

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify({ codeVersion: CODE_VERSION, ...payload }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// deno-lint-ignore no-explicit-any
function compactPost(item: any) {
  return {
    id: item.id,
    at: item.createdAt,
    by: item.author?.userName ?? item.authorName ?? item.username,
    title: item.title,
    text: item.fullText ?? item.text ?? item.body ?? item.selftext,
    url: item.url ?? item.postUrl,
    likes: item.likeCount ?? item.score ?? item.upVotes,
    replies: item.replyCount ?? item.commentsCount,
    lang: item.lang,
    is_reply: item.isReply,
    sub: item.subreddit ?? item.communityName,
    kind: item.dataType,
  };
}

async function startRun(token: string, actor: ActorKey, body: Record<string, unknown>) {
  const maxItems = Math.min(MAX_ITEMS, Math.max(1, Number(body.max_items) || 1));
  const res = await fetch(apifyRunUrl(ACTORS[actor], maxItems, {
    timeoutSecs: ACTOR_TIMEOUT_SECS,
    maxTotalChargeUsd: MAX_CHARGE_USD,
  }), {
    method: "POST",
    headers: apifyHeaders(token),
    body: JSON.stringify(body.input ?? {}),
  });
  if (!res.ok) {
    return jsonResponse({ error: `Apify start HTTP ${res.status}` }, 502);
  }
  const run = (await res.json())?.data;
  return jsonResponse({ run_id: run?.id, dataset_id: run?.defaultDatasetId });
}

async function readRun(token: string, runId: string, body: Record<string, unknown>) {
  const statusRes = await fetch(apifyRunStatusUrl(runId), { headers: apifyHeaders(token) });
  if (!statusRes.ok) {
    return jsonResponse({ error: `Apify status HTTP ${statusRes.status}` }, 502);
  }
  const run = (await statusRes.json())?.data;
  const itemsRes = await fetch(apifyDatasetItemsUrl(run.defaultDatasetId, { limit: MAX_ITEMS }), {
    headers: apifyHeaders(token),
  });
  const items = itemsRes.ok ? await itemsRes.json() : [];
  return jsonResponse({
    status: run?.status,
    usage_usd: run?.usageTotalUsd,
    item_count: items.length,
    sample: body.raw_sample ? items.slice(0, 1) : undefined,
    items: items.map(compactPost),
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  const body = await readJsonBody(req);
  if (!isInternalServiceRequest(req) && !await isSchedulerRequest(body, PIPELINE)) {
    return internalOnlyResponse(corsHeaders);
  }

  const token = Deno.env.get("APIFY_API_TOKEN");
  if (!token) {
    return jsonResponse({ error: "APIFY_API_TOKEN missing" }, 500);
  }

  if (typeof body.run_id === "string") {
    return await readRun(token, body.run_id, body);
  }
  if (body.actor !== "x" && body.actor !== "reddit") {
    return jsonResponse({ error: "actor must be x or reddit" }, 400);
  }
  return await startRun(token, body.actor, body);
});
