import { queryOptions, useQuery, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import type { Database } from "@/integrations/supabase/types";
import { normalizePublicComplaintCategory } from "@/shared/public-taxonomy";
import { getPacificDateLabel, getPacificDayWindowSince } from "@/lib/pacific-day";
import { callRpc } from "@/lib/public-api";
import { SPARKLINE_FETCH_DAYS } from "@/lib/supabase-config";

type PublicFunctions = Database["public"]["Functions"];
type LandingVibesRow = PublicFunctions["get_landing_vibes"]["Returns"][number];
type SparklineRow = PublicFunctions["get_public_vibes_sparkline"]["Returns"][number];
type ScrapedPostRow = Database["public"]["Tables"]["scraped_posts"]["Row"];
type ModelRow = Database["public"]["Tables"]["models"]["Row"];

// Scores are recomputed by the aggregate-vibes cron at most ~every 30 min, so a
// 60s stale window only caused redundant refetch churn. 10 min keeps data fresh
// without re-querying on every brief revisit.
const QUERY_STALE_TIME = 10 * 60_000;


declare global {
  interface Window {
    /** Set by the inline early-fetch script in index.html; single-use. */
    __earlyVibes?: { landing: Promise<Response>; spark: Promise<Response> };
  }
}

// index.html kicks off the two landing RPCs in an inline <head> script so the
// network round-trip overlaps the JS download instead of following it. Cleared
// on first read: interval refetches and retries go through callRpc.
async function consumeEarlyVibes(): Promise<
  { landing: LandingVibesRow[]; spark: SparklineRow[] } | null
> {
  if (typeof window === "undefined") return null;
  const early = window.__earlyVibes;
  if (!early) return null;
  window.__earlyVibes = undefined;
  try {
    const [lRes, sRes] = await Promise.all([early.landing, early.spark]);
    if (!lRes.ok || !sRes.ok) return null;
    const [landing, spark] = await Promise.all([lRes.json(), sRes.json()]);
    if (!Array.isArray(landing) || !Array.isArray(spark)) return null;
    return { landing, spark };
  } catch {
    return null;
  }
}

export interface SparklinePoint {
  score: number;
  isCarryForward: boolean;
  eligiblePosts: number;
  scoreBasisStatus?: string | null;
  classificationCoverage?: number | null;
}

export interface ComplaintBreakdownItem {
  category: string;
  count: number;
  pct: number;
}

export interface SourceBreakdownItem {
  source: string;
  count: number;
  pct: number;
}

export interface RecentChatterPost extends ScrapedPostRow {
  models: Pick<ModelRow, "name" | "accent_color" | "slug"> | null;
}

export interface ModelWithVibes {
  id: string;
  name: string;
  slug: string;
  accent_color: string | null;
  latestScore: number;
  vibe: number;
  trend: { direction: "up" | "down" | "flat"; pts: number };
  sparkline: SparklinePoint[];
  topComplaint: string | null;
  totalPosts: number;
  latestScoreTotalPosts: number;
  recentPosts7d: number;
  /** Eligible posts (confidence ≥ 0.65) backing the latest score. Drives the
   *  confidence tier chip on dashboard cards and headers. */
  eligiblePosts: number;
  queuedPosts: number;
  /** Posts that exhausted classification retries; surfaced as "abandoned" in the UI.
   * Distinct from queuedPosts so the dashboard can differentiate work-in-progress
   * (drain will still attempt) from dead posts (only recoverable via reset_failed). */
  failedPosts: number;
  unclassifiedPosts: number;
  classificationCoverage: number;
  scoreConfidence: "high" | "medium" | "low";
  lastUpdated: string | null;
  scoreComputedAt: string | null;
  latestPostPostedAt: string | null;
  latestPostIngestedAt: string | null;
  scorePeriodStart: string | null;
  scorePeriodEnd: string | null;
  scoreBasisStatus: string;
  measurementPeriodStart: string | null;
  latestMeasurementPeriodStart: string | null;
  carriedFromPeriodStart: string | null;
  isStale: boolean;
  pendingClassifications: number;
  /** Latest daily row had zero scraped posts — score is carried forward from
   * the previous day. UI should soften the trend chip and mark the chart point. */
  isLatestCarryForward: boolean;
}

export function useModelsWithLatestVibes() {
  return useQuery<ModelWithVibes[]>({
    queryKey: ["models-with-vibes"],
    refetchInterval: 30 * 60 * 1000,
    refetchIntervalInBackground: false,
    staleTime: QUERY_STALE_TIME,
    queryFn: async () => {
      const early = await consumeEarlyVibes();
      const [landing, sparkRows] = early
        ? [early.landing, early.spark]
        : await Promise.all([
          callRpc("get_landing_vibes"),
          callRpc("get_public_vibes_sparkline", { days_back: SPARKLINE_FETCH_DAYS }),
        ]);

      const sparkByModel = new Map<string, SparklineRow[]>();
      // Mirrors get_landing_vibes: today's row is provisional while it is
      // still thin, so the card's sparkline ends on the same day as its
      // headline instead of dipping to a one-post reading at noon.
      const todayPacific = getPacificDateLabel(new Date());
      for (const row of sparkRows) {
        const isThinToday =
          row.score_basis_status === "thin_sample"
          && getPacificDateLabel(new Date(row.period_start)) === todayPacific;
        if (isThinToday) continue;
        const arr = sparkByModel.get(row.model_id) ?? [];
        arr.push(row);
        sparkByModel.set(row.model_id, arr);
      }

      return landing.map((m): ModelWithVibes => {
        const allRows = sparkByModel.get(m.model_id) ?? [];
        const recent = allRows.slice(-7);
        const sparkline: SparklinePoint[] = recent.map((r) => ({
          score: r.score,
          isCarryForward: r.score_basis_status === "carried_forward",
          eligiblePosts: r.eligible_posts ?? 0,
          scoreBasisStatus: r.score_basis_status ?? null,
          classificationCoverage: r.classification_coverage ?? null,
        }));
        const latestRow = recent[recent.length - 1];
        const isLatestCarryForward = latestRow?.score_basis_status === "carried_forward";

        const trendPts = m.previous_score != null ? m.latest_score - m.previous_score : 0;
        const topComplaint = normalizePublicComplaintCategory(m.top_complaint);
        const scoreConfidence = m.score_confidence === "high" || m.score_confidence === "medium" || m.score_confidence === "low"
          ? m.score_confidence
          : "low";

        return {
          id: m.model_id,
          name: m.model_name,
          slug: m.model_slug,
          accent_color: m.accent_color,
          latestScore: m.latest_score ?? 50,
          vibe: m.latest_score ?? 50,
          trend: {
            direction: trendPts > 0 ? "up" : trendPts < 0 ? "down" : "flat",
            pts: Math.abs(trendPts),
          },
          sparkline,
          topComplaint,
          totalPosts: m.recent_posts_7d ?? m.total_posts ?? 0,
          latestScoreTotalPosts: m.latest_score_total_posts ?? 0,
          recentPosts7d: m.recent_posts_7d ?? m.total_posts ?? 0,
          eligiblePosts: m.latest_score_eligible_posts ?? m.eligible_posts ?? 0,
          queuedPosts: m.pending_classifications ?? m.queued_posts ?? 0,
          failedPosts: m.failed_classifications ?? m.failed_posts ?? 0,
          unclassifiedPosts: m.unclassified_posts ?? 0,
          classificationCoverage: Number(m.classification_coverage ?? 1),
          scoreConfidence,
          lastUpdated: m.latest_post_ingested_at ?? m.latest_post_posted_at ?? null,
          scoreComputedAt: m.score_computed_at ?? m.last_updated ?? null,
          latestPostPostedAt: m.latest_post_posted_at ?? null,
          latestPostIngestedAt: m.latest_post_ingested_at ?? null,
          scorePeriodStart: m.score_period_start ?? null,
          scorePeriodEnd: m.score_period_end ?? null,
          scoreBasisStatus: m.score_basis_status ?? (isLatestCarryForward ? "carried_forward" : "measured"),
          measurementPeriodStart: m.measurement_period_start ?? null,
          latestMeasurementPeriodStart: m.latest_measurement_period_start ?? m.measurement_period_start ?? null,
          carriedFromPeriodStart: m.carried_from_period_start ?? null,
          isStale: Boolean(m.is_stale),
          pendingClassifications: m.pending_classifications ?? m.queued_posts ?? 0,
          isLatestCarryForward: (m.score_basis_status ?? null) === "carried_forward" || isLatestCarryForward,
        };
      });
    },
  });
}

const CHATTER_PAGE_SIZE = 25;

export function useRecentChatter(enabled = true) {
  return useInfiniteQuery<RecentChatterPost[]>({
    queryKey: ["recent-chatter"],
    staleTime: QUERY_STALE_TIME,
    enabled,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const data = await callRpc("get_public_recent_chatter", {
        page_cursor: (pageParam as string | null) ?? null,
        page_size: CHATTER_PAGE_SIZE,
      });
      return data.map((row) => ({
        id: row.id,
        model_id: row.model_id,
        source: row.source,
        source_url: row.source_url,
        title: row.title,
        content: row.content,
        translated_content: row.translated_content,
        original_language: row.original_language,
        posted_at: row.posted_at,
        classification_status: "classified",
        models: row.model_name && row.model_slug
          ? { name: row.model_name, accent_color: row.accent_color, slug: row.model_slug }
          : null,
      })) as RecentChatterPost[];
    },
    getNextPageParam: (lastPage) => {
      if (lastPage.length < CHATTER_PAGE_SIZE) return undefined;
      const last = lastPage[lastPage.length - 1];
      return last?.posted_at ?? undefined;
    },
  });
}

export function useModelDetail(slug: string | undefined) {
  return useQuery({
    queryKey: ["model-detail", slug],
    enabled: !!slug,
    staleTime: QUERY_STALE_TIME,
    queryFn: async () => {
      const [model] = await callRpc("get_public_model_by_slug", { p_slug: slug! });
      return model ?? null;
    },
  });
}

/** Optional fixed-range override for useVibesHistory. When provided, the hook
 * filters period_start to [sinceISO, untilISO] exactly, ignoring the `range`
 * string. Used by research-article embedded charts that need to stay pinned to
 * a historical window regardless of when the article is read. */
interface VibesHistoryOptions {
  sinceISO?: string;
  untilISO?: string;
}

const HISTORY_ROW_LIMIT = 120;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const DEFAULT_HISTORY_DAYS = 30;

function historySince(period: string, range: string): string {
  if (range === "24h") {
    return new Date(Date.now() - DAY_MS).toISOString();
  }
  const days = Number(range.match(/^(\d+)d$/)?.[1] ?? DEFAULT_HISTORY_DAYS);
  // Daily rows are bucketed on Pacific days, so the window starts on one.
  return period === "daily"
    ? getPacificDayWindowSince(days - 1)
    : new Date(Date.now() - days * DAY_MS).toISOString();
}

// The page and the hover prefetch share one definition per query. Written out
// twice, the prefetch once used a different key (warming nothing) and cached a
// failed request as an empty result.
function historyQuery(modelId: string, period: string, range: string, options?: VibesHistoryOptions) {
  const since = options?.sinceISO ?? null;
  const until = options?.untilISO ?? null;
  return queryOptions({
    queryKey: ["vibes-history", modelId, period, range, since, until],
    staleTime: QUERY_STALE_TIME,
    queryFn: () =>
      callRpc("get_public_vibes_history", {
        p_model_id: modelId,
        p_period: period,
        p_since: since ?? historySince(period, range),
        p_until: until,
        p_limit: HISTORY_ROW_LIMIT,
      }),
  });
}

export function useVibesHistory(
  modelId: string | undefined,
  period: string,
  range: string,
  options?: VibesHistoryOptions,
) {
  return useQuery({ ...historyQuery(modelId!, period, range, options), enabled: !!modelId });
}

// Two raw DB categories can normalize to the same public key (e.g. `reliability`
// and `api_reliability` both collapse to `api_reliability`). Aggregate counts
// by normalized key before computing percentages, otherwise React sees
// duplicate keys when the breakdown is rendered.
function aggregateComplaintBreakdown(rows: { category: string | null; count: number | string | bigint | null }[]): ComplaintBreakdownItem[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const cat = normalizePublicComplaintCategory(row.category);
    if (!cat) continue;
    totals.set(cat, (totals.get(cat) ?? 0) + Number(row.count ?? 0));
  }
  const total = Array.from(totals.values()).reduce((sum, v) => sum + v, 0);
  return Array.from(totals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([category, count]) => ({
      category,
      count,
      pct: total > 0 ? Math.round((count / total) * 100) : 0,
    }));
}

function complaintsQuery(modelId: string) {
  return queryOptions({
    queryKey: ["complaint-breakdown", modelId],
    staleTime: QUERY_STALE_TIME,
    queryFn: async () => aggregateComplaintBreakdown(await callRpc("get_complaint_breakdown", { p_model_id: modelId })),
  });
}

function sourcesQuery(modelId: string) {
  return queryOptions({
    queryKey: ["source-breakdown", modelId],
    staleTime: QUERY_STALE_TIME,
    queryFn: async (): Promise<SourceBreakdownItem[]> => {
      const rows = await callRpc("get_source_breakdown", { p_model_id: modelId });
      const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
      return rows.map((row) => ({
        source: row.source,
        count: Number(row.count),
        pct: total > 0 ? Math.round((Number(row.count) / total) * 100) : 0,
      }));
    },
  });
}

export function useComplaintBreakdown(modelId: string | undefined) {
  return useQuery({ ...complaintsQuery(modelId!), enabled: !!modelId });
}

export function useSourceBreakdown(modelId: string | undefined) {
  return useQuery({ ...sourcesQuery(modelId!), enabled: !!modelId });
}

// Header copy on /model/:slug claims "recent posts over the last 7 days", so
// the feed below it must respect the same window. Without this filter, a
// quiet model could surface posts weeks old and look mismatched against the
// 7-day post count in the header.
const RECENT_POSTS_WINDOW_DAYS = 7;
const RECENT_POSTS_LIMIT = 25;

function modelPostsQuery(modelId: string, limit = RECENT_POSTS_LIMIT) {
  return queryOptions({
    queryKey: ["model-posts", modelId, limit],
    staleTime: QUERY_STALE_TIME,
    queryFn: async () => {
      const rows = await callRpc("get_public_model_posts", {
        p_model_id: modelId,
        p_since: new Date(Date.now() - RECENT_POSTS_WINDOW_DAYS * DAY_MS).toISOString(),
        p_limit: limit,
      });
      return rows.map((row) => ({ ...row, classification_status: "classified" })) as ScrapedPostRow[];
    },
  });
}

export function useModelPosts(modelId: string | undefined, limit = RECENT_POSTS_LIMIT) {
  return useQuery({ ...modelPostsQuery(modelId!, limit), enabled: !!modelId });
}

// Hover-intent delay: react-query's prefetchQuery already skips refetching a
// query that's still within its own staleTime (all four calls below pass
// QUERY_STALE_TIME), so a single slug is never re-fetched within 10 minutes.
// What that alone doesn't bound is a fast mouse pass over many model cards —
// each onMouseEnter fires immediately, so scrubbing across N cards fires N×4
// prefetch calls. Debouncing on the callback (reset the pending timer on every
// invocation, same as a mouseenter/mouseleave pair would) collapses that fan-out
// to the one slug the pointer actually settles on.
const HOVER_INTENT_DEBOUNCE_MS = 150;

/** Prefetch model detail data on hover */
export function usePrefetchModelDetail() {
  const queryClient = useQueryClient();
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  return useCallback((slug: string, modelId: string) => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;

      queryClient.prefetchQuery(historyQuery(modelId, "daily", "30d"));
      queryClient.prefetchQuery(complaintsQuery(modelId));
      queryClient.prefetchQuery(sourcesQuery(modelId));
      queryClient.prefetchQuery(modelPostsQuery(modelId));
    }, HOVER_INTENT_DEBOUNCE_MS);
  }, [queryClient]);
}
