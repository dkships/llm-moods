// TEMPORARY one-shot helper (2026-12-27): search X for a past date window
// through the Apify Twitter actor and return the posts, for a research article.
// Writes nothing. Delete this function and its deployment after the run.
import {
  abortApifyRun,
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

const CODE_VERSION = "2026-12-27.1-helper-x-window";
const PIPELINE = "helper-apify-x-window";
const ACTOR_ID = "apidojo~tweet-scraper";

const MAX_ITEMS = 1000;
const MAX_TERMS = 60;
const MAX_CHARGE_USD = 0.5;
const ACTOR_TIMEOUT_SECS = 300;
const POLL_TIMEOUT_MS = 320_000;
const POLL_INTERVAL_MS = 5_000;
const TERMINAL_STATUSES = ["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"];

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify({ codeVersion: CODE_VERSION, ...(payload as object) }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// deno-lint-ignore no-explicit-any
function compactPost(item: any) {
  return {
    id: item.id,
    at: item.createdAt,
    handle: item.author?.userName,
    text: item.fullText ?? item.text,
    likes: item.likeCount,
    lang: item.lang,
    is_reply: item.isReply,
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

  const token = Deno.env.get("APIFY_API_TOKEN");
  if (!token) {
    return jsonResponse({ error: "APIFY_API_TOKEN missing" }, 500);
  }

  const searchTerms = Array.isArray(body.search_terms) ? body.search_terms.slice(0, MAX_TERMS) : [];
  if (searchTerms.length === 0) {
    return jsonResponse({ error: "search_terms is required" }, 400);
  }
  const maxItems = Math.min(MAX_ITEMS, Math.max(1, Number(body.max_items) || 1));

  const startRes = await fetch(apifyRunUrl(ACTOR_ID, maxItems, {
    timeoutSecs: ACTOR_TIMEOUT_SECS,
    maxTotalChargeUsd: MAX_CHARGE_USD,
  }), {
    method: "POST",
    headers: apifyHeaders(token),
    body: JSON.stringify({
      searchTerms,
      sort: "Latest",
      maxItems,
      ...(body.start ? { start: body.start } : {}),
      ...(body.end ? { end: body.end } : {}),
    }),
  });
  if (!startRes.ok) {
    return jsonResponse({ error: `Apify start HTTP ${startRes.status}` }, 502);
  }
  const started = (await startRes.json())?.data;

  let run = started;
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (!TERMINAL_STATUSES.includes(run?.status) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const res = await fetch(apifyRunStatusUrl(started.id), { headers: apifyHeaders(token) });
    if (res.ok) {
      run = (await res.json())?.data;
    }
  }
  if (!TERMINAL_STATUSES.includes(run?.status)) {
    await abortApifyRun(token, started.id);
  }

  const itemsRes = await fetch(apifyDatasetItemsUrl(started.defaultDatasetId, { limit: maxItems }), {
    headers: apifyHeaders(token),
  });
  const items = itemsRes.ok ? await itemsRes.json() : [];
  return jsonResponse({
    status: run?.status,
    usage_usd: run?.usageTotalUsd,
    item_count: items.length,
    items: items.map(compactPost),
  });
});
