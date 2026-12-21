/**
 * fetch-vendor-status
 *
 * Returns the last ~30 days of public status events for a given vendor:
 *   - anthropic: status.claude.com    (Atom)
 *   - openai:    status.openai.com    (Atom)
 *   - google:    status.cloud.google.com (JSON)
 *   - xai:       status.x.ai (RSS)
 *
 * No DB access. No service-role key. Pure outbound HTTP to public URLs,
 * cached for 10 minutes at the CDN.
 */

import { corsHeaders } from "../_shared/utils.ts";

type Vendor = "anthropic" | "openai" | "google" | "xai";
type Severity = "critical" | "major" | "minor" | "maintenance" | "unknown";

interface VendorStatusEvent {
  id: string;
  title: string;
  updatedAt: string;
  summary: string | null;
  url: string | null;
  severity: Severity;
}

interface VendorStatusResponse {
  vendor: Vendor;
  supported: boolean;
  fetchedAt: string;
  events: VendorStatusEvent[];
  message?: string;
  error?: string;
}

const STATUS_URLS: Record<Vendor, string> = {
  // status.anthropic.com 302-redirects to status.claude.com (verified 2026-06-20);
  // use the canonical host directly to avoid relying on redirect-following.
  anthropic: "https://status.claude.com/history.atom",
  openai: "https://status.openai.com/history.atom",
  google: "https://status.cloud.google.com/incidents.json",
  xai: "https://status.x.ai/feed.xml",
};

const VENDOR_PUBLIC_URL: Record<Vendor, string> = {
  anthropic: "https://status.claude.com",
  openai: "https://status.openai.com",
  google: "https://status.cloud.google.com",
  xai: "https://status.x.ai",
};

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

/**
 * Unwrap <![CDATA[...]]> sections so their inner text isn't stripped by
 * the subsequent HTML-tag remover. OpenAI's Atom feed wraps every title
 * and summary in CDATA; Anthropic's does not.
 */
function unwrapCdata(text: string): string {
  return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

function stripHtml(html: string): string {
  return unwrapCdata(html)
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyAtomSeverity(title: string, summary: string): Severity {
  const haystack = `${title} ${summary}`.toLowerCase();
  if (/scheduled (maintenance|window)/.test(haystack)) return "maintenance";
  // Whole words only: "File Download errors" is not an outage.
  if (/\b(major|critical|outages?|down|downtime|unavailable|severe)\b/.test(haystack)) return "major";
  if (/(elevated errors?|degraded|partial|increased latency)/.test(haystack)) return "minor";
  return "unknown";
}

function extractTag(entry: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i");
  const match = entry.match(re);
  if (!match) return null;
  return decodeXmlEntities(match[1]);
}

function extractAttr(entry: string, tag: string, attr: string): string | null {
  const re = new RegExp(`<${tag}[^>]*\\s${attr}="([^"]*)"`, "i");
  const match = entry.match(re);
  return match ? decodeXmlEntities(match[1]) : null;
}

function parseAtomFeed(xml: string, cutoffMs: number): VendorStatusEvent[] {
  const events: VendorStatusEvent[] = [];
  const entryMatches = xml.matchAll(/<entry[^>]*>([\s\S]*?)<\/entry>/gi);
  for (const match of entryMatches) {
    const entry = match[1];
    const id = extractTag(entry, "id") ?? "";
    const titleRaw = extractTag(entry, "title") ?? "";
    const updatedAt = extractTag(entry, "updated") ?? extractTag(entry, "published") ?? "";
    const summaryRaw = extractTag(entry, "summary") ?? extractTag(entry, "content") ?? "";
    const url = extractAttr(entry, "link", "href");

    if (!updatedAt) continue;
    const updatedMs = Date.parse(updatedAt);
    if (Number.isNaN(updatedMs) || updatedMs < cutoffMs) continue;

    const title = stripHtml(titleRaw).slice(0, 200);
    const summary = stripHtml(summaryRaw).slice(0, 500);

    events.push({
      id: id || `${title}-${updatedAt}`,
      title,
      updatedAt: new Date(updatedMs).toISOString(),
      summary: summary || null,
      url,
      severity: classifyAtomSeverity(title, summary),
    });
  }
  return events;
}

function parseRssFeed(xml: string, cutoffMs: number): VendorStatusEvent[] {
  const events: VendorStatusEvent[] = [];
  const itemMatches = xml.matchAll(/<item[^>]*>([\s\S]*?)<\/item>/gi);
  for (const match of itemMatches) {
    const item = match[1];
    const id = extractTag(item, "guid") ?? "";
    const titleRaw = extractTag(item, "title") ?? "";
    const updatedAt = extractTag(item, "pubDate") ?? extractTag(item, "updated") ?? "";
    const summaryRaw = extractTag(item, "description") ?? extractTag(item, "content:encoded") ?? "";
    const url = extractTag(item, "link");

    if (!updatedAt) continue;
    const updatedMs = Date.parse(updatedAt);
    if (Number.isNaN(updatedMs) || updatedMs < cutoffMs) continue;

    const title = stripHtml(titleRaw).slice(0, 200);
    const summary = stripHtml(summaryRaw).slice(0, 500);

    events.push({
      id: id || `${title}-${updatedAt}`,
      title,
      updatedAt: new Date(updatedMs).toISOString(),
      summary: summary || null,
      url,
      severity: classifyAtomSeverity(title, summary),
    });
  }
  return events;
}

interface GoogleIncident {
  id?: string;
  number?: string;
  external_desc?: string;
  begin?: string;
  modified?: string;
  most_recent_update?: { when?: string };
  uri?: string;
  severity?: string;
  status_impact?: string;
  affected_products?: { title: string }[];
}

function classifyGoogleSeverity(severity: string | undefined): Severity {
  switch ((severity ?? "").toLowerCase()) {
    case "high":
      return "major";
    case "medium":
      return "minor";
    case "low":
      return "minor";
    default:
      return "unknown";
  }
}

function parseGoogleIncidents(json: GoogleIncident[], cutoffMs: number): VendorStatusEvent[] {
  // Filter to incidents that mention Gemini / generative AI / Vertex AI products,
  // since the Google Cloud feed covers everything from Compute Engine to Workspace.
  const GEMINI_KEYWORDS = /(gemini|generative|vertex|ai studio|generativelanguage)/i;
  const events: VendorStatusEvent[] = [];
  for (const incident of json) {
    const products = (incident.affected_products ?? []).map((p) => p.title).join(" ");
    const desc = incident.external_desc ?? "";
    if (!GEMINI_KEYWORDS.test(`${products} ${desc}`)) continue;

    const updatedAtRaw = incident.most_recent_update?.when ?? incident.modified ?? incident.begin ?? "";
    const updatedMs = Date.parse(updatedAtRaw);
    if (Number.isNaN(updatedMs) || updatedMs < cutoffMs) continue;

    events.push({
      id: incident.id ?? incident.number ?? `${desc}-${updatedAtRaw}`,
      title: desc.slice(0, 200) || products.slice(0, 200) || "Google Cloud incident",
      updatedAt: new Date(updatedMs).toISOString(),
      summary: products ? `Affected: ${products}` : null,
      url: incident.uri ? `https://status.cloud.google.com${incident.uri}` : null,
      severity: classifyGoogleSeverity(incident.severity),
    });
  }
  return events;
}

// A hung status page must not hold the visitor's request open.
const STATUS_TIMEOUT_MS = 10_000;

async function fetchVendorStatus(vendor: Vendor): Promise<VendorStatusResponse> {
  const fetchedAt = new Date().toISOString();
  const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;

  const url = STATUS_URLS[vendor];
  try {
    const res = await fetch(url, {
      headers: {
        "user-agent": "llmvibes-status-fetcher/1.0 (+https://llmvibes.ai)",
        accept: vendor === "google" ? "application/json" : "application/atom+xml, application/rss+xml, application/xml",
      },
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
    });
    if (!res.ok) {
      return {
        vendor,
        supported: true,
        fetchedAt,
        events: [],
        error: `Upstream HTTP ${res.status}`,
      };
    }
    const body = await res.text();
    const events =
      vendor === "google"
        ? parseGoogleIncidents(JSON.parse(body) as GoogleIncident[], cutoffMs)
        : vendor === "xai"
        ? parseRssFeed(body, cutoffMs)
        : parseAtomFeed(body, cutoffMs);
    events.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return { vendor, supported: true, fetchedAt, events };
  } catch (e) {
    return {
      vendor,
      supported: true,
      fetchedAt,
      events: [],
      error: `Fetch failed: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

const SUPPORTED_VENDORS: Vendor[] = ["anthropic", "openai", "google", "xai"];

function isVendor(value: string): value is Vendor {
  return (SUPPORTED_VENDORS as string[]).includes(value);
}

// The function is unauthenticated (frontend calls it directly), so without an
// origin-side cache any caller could make it hammer the vendor status feeds.
// Best-effort per warm isolate; the Cache-Control header below only throttles
// browsers/CDN, not this origin.
// Bump CODE_VERSION on changes to this file — Lovable deploys can silently
// ship stale code, and the response field is the only external deploy check.
const CODE_VERSION = "2026-12-21.1";
const ORIGIN_CACHE_TTL_MS = 5 * 60 * 1000;
const originCache = new Map<Vendor, { result: VendorStatusResponse; expiresAt: number }>();

async function fetchVendorStatusCached(vendor: Vendor): Promise<VendorStatusResponse> {
  const hit = originCache.get(vendor);
  if (hit && hit.expiresAt > Date.now()) return hit.result;
  const result = await fetchVendorStatus(vendor);
  // Don't cache failures — the next call should retry the upstream.
  if (!result.error) {
    originCache.set(vendor, { result, expiresAt: Date.now() + ORIGIN_CACHE_TTL_MS });
  }
  return result;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  let vendor: string | null = null;
  if (req.method === "POST") {
    try {
      const body = await req.json();
      vendor = typeof body?.vendor === "string" ? body.vendor : null;
    } catch {
      // fall through to URL parse
    }
  }
  if (!vendor) {
    const url = new URL(req.url);
    vendor = url.searchParams.get("vendor");
  }

  if (!vendor || !isVendor(vendor)) {
    return new Response(
      JSON.stringify({ error: "Missing or unsupported vendor. Use anthropic, openai, google, or xai." }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const result = await fetchVendorStatusCached(vendor);
  const responseBody = { ...result, publicUrl: VENDOR_PUBLIC_URL[vendor], codeVersion: CODE_VERSION };

  // An upstream failure is a 502, not a 200 with zero events: otherwise the
  // 6-hourly ingest stores it as a quiet period and the status card claims
  // "All operational". Failures are never cached, so the next call retries.
  if (result.error) {
    return new Response(JSON.stringify(responseBody), {
      status: 502,
      headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }

  return new Response(JSON.stringify(responseBody), {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=600, stale-while-revalidate=120",
    },
  });
});
