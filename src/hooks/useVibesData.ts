import { useQuery, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { getPacificDateLabel } from "@/lib/pacific-day";
import { useCallback, useEffect, useRef } from "react";
import type { Database } from "@/integrations/supabase/types";
import { normalizePublicComplaintCategory } from "@/shared/public-taxonomy";
import { getPacificDayWindowSince } from "@/lib/pacific-day";

// `eligible_posts` ships in the migration `<ts>_score_integrity_fixes`.
// The Supabase typegen regenerates `Database` after the migration applies,
// at which point this LandingVibesRow will pick up the field directly. Until
// then we widen with a manual extension so the hook compiles in either state.
type LandingVibesRow = Database["public"]["Functions"]["get_landing_vibes"]["Returns"][number] & {
  eligible_posts?: number | null;
  score_computed_at?: string | null;
  score_period_start?: string | null;
  score_period_end?: string | null;
  latest_score_total_posts?: number | null;
  latest_score_eligible_posts?: number | null;
  recent_posts_7d?: number | null;
  latest_post_posted_at?: string | null;
  latest_post_ingested_at?: string | null;
  score_basis_status?: string | null;
  measurement_period_start?: string | null;
  latest_measurement_period_start?: string | null;
  is_stale?: boolean | null;
  pending_classifications?: number | null;
  carried_from_period_start?: string | null;
  queued_posts?: number | null;
  unclassified_posts?: number | null;
  failed_posts?: number | null;
  failed_classifications?: number | null;
  classification_coverage?: number | null;
  score_confidence?: string | null;
};
type ScrapedPostRow = Database["public"]["Tables"]["scraped_posts"]["Row"];
type ModelRow = Database["public"]["Tables"]["models"]["Row"];

// Scores are recomputed by the aggregate-vibes cron at most ~every 30 min, so a
// 60s stale window only caused redundant refetch churn. 10 min keeps data fresh
// without re-querying on every brief revisit.
const QUERY_STALE_TIME = 10 * 60_000;

interface PublicModelRow {
  id: string;
  name: string;
  slug: string;
  accent_color: string | null;
}

interface PublicVibesScoreRow {
  model_id: string;
  period_start: string;
  score: number;
  total_posts: number | null;
  eligible_posts: number | null;
  score_basis_status?: string | null;
  queued_posts?: number | null;
  failed_posts?: number | null;
  classification_coverage?: number | null;
}

interface PublicChatterRow {
  id: string;
  model_id: string;
  model_name: string | null;
  model_slug: string | null;
  accent_color: string | null;
  source: string;
  source_url: string | null;
  title: string | null;
  content: string | null;
  translated_content: string | null;
  original_language: string | null;
  posted_at: string | null;
}

interface PublicModelPostRow {
  id: string;
  model_id: string;
  source: string;
  source_url: string | null;
  title: string | null;
  content: string | null;
  translated_content: string | null;
  original_language: string | null;
  posted_at: string | null;
  sentiment: string | null;
  complaint_category: string | null;
}

interface PublicRpcClient {
  rpc(
    fn: "get_public_vibes_sparkline",
    args: { days_back: number },
  ): Promise<{ data: PublicVibesScoreRow[] | null; error: { message: string } | null }>;
  rpc(
    fn: "get_public_recent_chatter",
    args: { page_cursor: string | null; page_size: number },
  ): Promise<{ data: PublicChatterRow[] | null; error: { message: string } | null }>;
  rpc(
    fn: "get_public_model_by_slug",
    args: { p_slug: string },
  ): Promise<{ data: PublicModelRow[] | null; error: { message: string } | null }>;
  rpc(
    fn: "get_public_vibes_history",
    args: {
      p_model_id: string;
      p_period: string;
      p_since: string;
      p_until: string | null;
      p_limit: number;
    },
  ): Promise<{ data: PublicVibesScoreRow[] | null; error: { message: string } | null }>;
  rpc(
    fn: "get_public_model_posts",
    args: { p_model_id: string; p_since: string; p_limit: number },
  ): Promise<{ data: PublicModelPostRow[] | null; error: { message: string } | null }>;
}

// The landing page already has both responses in flight from index.html.
// Load the SDK only for a cache miss, a refresh or another data request.
async function getRpcClient() {
  const { supabase } = await import("@/integrations/supabase/client");
  return supabase as PublicRpcClient & typeof supabase;
}

declare global {
  interface Window {
    /** Set by the inline early-fetch script in index.html; single-use. */
    __earlyVibes?: { landing: Promise<Response>; spark: Promise<Response> };
  }
}

// index.html kicks off the two landing RPCs in an inline <head> script so the
// network round-trip overlaps the JS download instead of following it. Cleared
// on first read: interval refetches and retries go through supabase-js.
async function consumeEarlyVibes(): Promise<
  { landing: LandingVibesRow[]; spark: PublicVibesScoreRow[] } | null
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
      let landing: LandingVibesRow[] | null;
      let sparkRows: PublicVibesScoreRow[] | null;
      const early = await consumeEarlyVibes();
      if (early) {
        landing = early.landing;
        sparkRows = early.spark;
      } else {
        const publicRpc = await getRpcClient();
        // Independent RPCs; supabase-js resolves with {data,error} (never rejects),
        // so Promise.all can't short-circuit — check both errors after.
        const [
          { data: landingData, error: lErr },
          { data: sparkData, error: sErr },
        ] = await Promise.all([
          publicRpc.rpc("get_landing_vibes"),
          publicRpc.rpc("get_public_vibes_sparkline", { days_back: 10 }),
        ]);
        if (lErr) throw lErr;
        if (sErr) throw sErr;
        landing = landingData;
        sparkRows = sparkData;
      }

      const sparkByModel = new Map<
        string,
        Array<{
          score: number;
          total_posts: number | null;
          eligible_posts: number | null;
          score_basis_status?: string | null;
          classification_coverage?: number | null;
        }>
      >();
      // Mirrors get_landing_vibes: today's row is provisional while it is
      // still thin, so the card's sparkline ends on the same day as its
      // headline instead of dipping to a one-post reading at noon.
      const todayPacific = getPacificDateLabel(new Date());
      for (const row of sparkRows || []) {
        const isThinToday =
          row.score_basis_status === "thin_sample"
          && getPacificDateLabel(new Date(row.period_start)) === todayPacific;
        if (isThinToday) continue;
        const arr = sparkByModel.get(row.model_id) ?? [];
        arr.push({
          score: row.score,
          total_posts: row.total_posts,
          eligible_posts: (row as { eligible_posts: number | null }).eligible_posts ?? null,
          score_basis_status: (row as { score_basis_status?: string | null }).score_basis_status ?? null,
          classification_coverage: (row as { classification_coverage?: number | null }).classification_coverage ?? null,
        });
        sparkByModel.set(row.model_id, arr);
      }

      return (landing || []).map((m: LandingVibesRow): ModelWithVibes => {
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
      const publicRpc = await getRpcClient();
      const { data, error } = await publicRpc.rpc("get_public_recent_chatter", {
        page_cursor: (pageParam as string | null) ?? null,
        page_size: CHATTER_PAGE_SIZE,
      });
      if (error) throw error;
      return (data || []).map((row) => ({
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
      const publicRpc = await getRpcClient();
      const { data, error: mErr } = await publicRpc.rpc("get_public_model_by_slug", { p_slug: slug! });
      if (mErr) throw mErr;
      const model = data?.[0] ?? null;
      if (!model) return null;
      return model;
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

export function useVibesHistory(
  modelId: string | undefined,
  period: string,
  range: string,
  options?: VibesHistoryOptions,
) {
  const sinceOverride = options?.sinceISO ?? null;
  const untilOverride = options?.untilISO ?? null;
  return useQuery({
    queryKey: ["vibes-history", modelId, period, range, sinceOverride, untilOverride],
    enabled: !!modelId,
    staleTime: QUERY_STALE_TIME,
    queryFn: async () => {
      const now = new Date();
      let sinceISO: string;
      if (sinceOverride) {
        sinceISO = sinceOverride;
      } else if (period === "daily") {
        const match = range.match(/^(\d+)d$/);
        const daysBack = range === "7d" ? 6 : match ? Number(match[1]) - 1 : 29;
        sinceISO = getPacificDayWindowSince(daysBack, now);
      } else if (range === "24h") {
        sinceISO = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
      } else if (range === "7d") {
        sinceISO = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      } else {
        sinceISO = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      }

      const publicRpc = await getRpcClient();
      const { data, error } = await publicRpc.rpc("get_public_vibes_history", {
        p_model_id: modelId!,
        p_period: period,
        p_since: sinceISO,
        p_until: untilOverride,
        p_limit: 120,
      });
      if (error) throw error;
      return data || [];
    },
  });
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

async function fetchComplaintBreakdown(modelId: string): Promise<ComplaintBreakdownItem[]> {
  const publicRpc = await getRpcClient();
  const { data, error } = await publicRpc.rpc("get_complaint_breakdown", { p_model_id: modelId });
  if (error) throw error;
  return aggregateComplaintBreakdown(data || []);
}

async function fetchSourceBreakdown(modelId: string): Promise<SourceBreakdownItem[]> {
  const publicRpc = await getRpcClient();
  const { data, error } = await publicRpc.rpc("get_source_breakdown", { p_model_id: modelId });
  if (error) throw error;
  const total = (data || []).reduce((sum: number, row) => sum + Number(row.count), 0);
  return (data || []).map((row) => ({
    source: row.source,
    count: Number(row.count),
    pct: total > 0 ? Math.round((Number(row.count) / total) * 100) : 0,
  }));
}

export function useComplaintBreakdown(modelId: string | undefined) {
  return useQuery<ComplaintBreakdownItem[]>({
    queryKey: ["complaint-breakdown", modelId],
    enabled: !!modelId,
    staleTime: QUERY_STALE_TIME,
    queryFn: () => fetchComplaintBreakdown(modelId!),
  });
}

export function useSourceBreakdown(modelId: string | undefined) {
  return useQuery<SourceBreakdownItem[]>({
    queryKey: ["source-breakdown", modelId],
    enabled: !!modelId,
    staleTime: QUERY_STALE_TIME,
    queryFn: () => fetchSourceBreakdown(modelId!),
  });
}

// Header copy on /model/:slug claims "recent posts over the last 7 days", so
// the feed below it must respect the same window. Without this filter, a
// quiet model could surface posts weeks old and look mismatched against the
// 7-day post count in the header.
const RECENT_POSTS_WINDOW_DAYS = 7;

export function useModelPosts(modelId: string | undefined, limit = 25, enabled = true) {
  return useQuery<ScrapedPostRow[]>({
    queryKey: ["model-posts", modelId, limit],
    enabled: !!modelId && enabled,
    staleTime: QUERY_STALE_TIME,
    queryFn: async () => {
      const sinceISO = new Date(Date.now() - RECENT_POSTS_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
      const publicRpc = await getRpcClient();
      const { data, error } = await publicRpc.rpc("get_public_model_posts", {
        p_model_id: modelId!,
        p_since: sinceISO,
        p_limit: limit,
      });
      if (error) throw error;
      return (data || []).map((row) => ({
        ...row,
        classification_status: "classified",
      })) as ScrapedPostRow[];
    },
  });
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

      // Coarse cache-warmer with a tighter limit than useVibesHistory (90 vs 120
      // rows, no range filters). Don't try to share queryFn — they're intentionally
      // different shapes; the cached row set will be replaced on actual page load.
      queryClient.prefetchQuery({
        queryKey: ["vibes-history", modelId, "daily", "30d"],
        staleTime: QUERY_STALE_TIME,
        queryFn: async () => {
          const sinceISO = getPacificDayWindowSince(29);
          const publicRpc = await getRpcClient();
          const { data } = await publicRpc.rpc("get_public_vibes_history", {
            p_model_id: modelId,
            p_period: "daily",
            p_since: sinceISO,
            p_until: null,
            p_limit: 90,
          });
          return data || [];
        },
      });

      queryClient.prefetchQuery({
        queryKey: ["complaint-breakdown", modelId],
        staleTime: QUERY_STALE_TIME,
        queryFn: () => fetchComplaintBreakdown(modelId),
      });

      queryClient.prefetchQuery({
        queryKey: ["source-breakdown", modelId],
        staleTime: QUERY_STALE_TIME,
        queryFn: () => fetchSourceBreakdown(modelId),
      });

      queryClient.prefetchQuery({
        queryKey: ["model-posts", modelId, 25],
        staleTime: QUERY_STALE_TIME,
        queryFn: async () => {
          const sinceISO = new Date(Date.now() - RECENT_POSTS_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
          const publicRpc = await getRpcClient();
          const { data } = await publicRpc.rpc("get_public_model_posts", {
            p_model_id: modelId,
            p_since: sinceISO,
            p_limit: 25,
          });
          return (data || []).map((row) => ({
            ...row,
            classification_status: "classified",
          })) as ScrapedPostRow[];
        },
      });
    }, HOVER_INTENT_DEBOUNCE_MS);
  }, [queryClient]);
}
