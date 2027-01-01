import { queryOptions, useQuery, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import type { Database } from "@/integrations/supabase/types";
import { normalizePublicComplaintCategory } from "@/shared/public-taxonomy";
import { getPacificDateLabel, getPacificDayWindowSince } from "@/lib/pacific-day";
import { callRpc, callRpcIfPresent, type RpcRow } from "@/lib/public-api";
import { SCORE_HISTORY_DAYS } from "@/lib/supabase-config";
import { topicsByModel } from "@/lib/topic-shares";
import { averageScore, CHART_HISTORY, USUAL_SCORE_DAYS } from "@/lib/vibe-scale";
import { weekShift, type WeekShift } from "@/lib/week-shift";

type LandingVibesRow = RpcRow<"get_landing_vibes">;
type SparklineRow = RpcRow<"get_public_vibes_sparkline">;
type ScrapedPostRow = Database["public"]["Tables"]["scraped_posts"]["Row"];
type ModelRow = Database["public"]["Tables"]["models"]["Row"];

// Scores are recomputed by the aggregate-vibes cron at most ~every 30 min, so a
// 60s stale window only caused redundant refetch churn. 10 min keeps data fresh
// without re-querying on every brief revisit.
const QUERY_STALE_TIME = 10 * 60_000;

// A daily row starts at Pacific midnight, 07:00 or 08:00 UTC, so its UTC date
// is the Pacific day. Skips getPacificDateLabel, which took 30 ms of page load
// for a month of rows.
function dayOfScore(periodStart: string): string {
  return new Date(periodStart).toISOString().slice(0, "2026-12-31".length);
}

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

export type PostSentiment = "positive" | "negative" | "neutral";

/** A public post. Both labels are null on a database that doesn't send them yet. */
export interface VibePost extends ScrapedPostRow {
  sentiment: PostSentiment | null;
  /** A key for topicLabel() in shared/topics.ts; never show it as it is. */
  topic: string | null;
}

export interface RecentChatterPost extends VibePost {
  models: Pick<ModelRow, "name" | "accent_color" | "slug"> | null;
}

export interface ModelWithVibes {
  id: string;
  name: string;
  slug: string;
  accent_color: string | null;
  latestScore: number;
  /** Average of the four weeks before the past 7 days; null with too few scores. */
  usualScore: number | null;
  /** Past 7 days against the four weeks before; null with too few scores. */
  week: WeekShift | null;
  /** Pacific day the score is for, "2026-12-31"; null before the first score. */
  scoreDay: string | null;
  /** That day is today, so the score can still move. */
  isScoreToday: boolean;
  topComplaint: string | null;
  recentPosts7d: number;
  /** Posts behind the latest score: relevant, at 0.65 confidence or higher. */
  eligiblePosts: number;
  /** Posts that ran out of classification retries. */
  failedPosts: number;
  lastUpdated: string | null;
  scoreBasisStatus: string;
  isStale: boolean;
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
          callRpc("get_public_vibes_sparkline", { days_back: SCORE_HISTORY_DAYS }),
        ]);

      const sparkByModel = new Map<string, SparklineRow[]>();
      // Mirrors get_landing_vibes: today's row is provisional while it is
      // still thin, so the last row here is the day the headline
      // score comes from, not a one-post reading at noon.
      const todayPacific = getPacificDateLabel(new Date());
      for (const row of sparkRows) {
        const isThinToday =
          row.score_basis_status === "thin_sample"
          && dayOfScore(row.period_start) === todayPacific;
        if (isThinToday) continue;
        const arr = sparkByModel.get(row.model_id) ?? [];
        arr.push(row);
        sparkByModel.set(row.model_id, arr);
      }

      return landing.map((m): ModelWithVibes => {
        const allRows = sparkByModel.get(m.model_id) ?? [];
        const latestRow = allRows[allRows.length - 1];
        const isLatestCarryForward = latestRow?.score_basis_status === "carried_forward";

        // A carried-forward row repeats the day before, so it isn't counted.
        const measuredDays = allRows
          .filter((r) => r.score_basis_status !== "carried_forward")
          .map((r) => ({ day: dayOfScore(r.period_start), score: r.score }));
        // The last one is the headline score itself.
        const earlierScores = measuredDays.slice(0, -1).slice(-USUAL_SCORE_DAYS).map(({ score }) => score);

        const scoreDay = m.score_period_start ? dayOfScore(m.score_period_start) : null;
        const topComplaint = normalizePublicComplaintCategory(m.top_complaint);

        const week = weekShift(measuredDays, todayPacific);

        return {
          id: m.model_id,
          name: m.model_name,
          slug: m.model_slug,
          accent_color: m.accent_color,
          latestScore: m.latest_score ?? 50,
          // The same "usual" everywhere. A model with too few scores for a week
          // still gets one from the days it has.
          usualScore: week ? Math.round(week.before) : averageScore(earlierScores),
          week,
          scoreDay,
          isScoreToday: scoreDay === todayPacific,
          topComplaint,
          recentPosts7d: m.recent_posts_7d ?? m.total_posts ?? 0,
          eligiblePosts: m.latest_score_eligible_posts ?? m.eligible_posts ?? 0,
          failedPosts: m.failed_classifications ?? m.failed_posts ?? 0,
          lastUpdated: m.latest_post_ingested_at ?? m.latest_post_posted_at ?? null,
          scoreBasisStatus: m.score_basis_status ?? (isLatestCarryForward ? "carried_forward" : "measured"),
          isStale: Boolean(m.is_stale),
          isLatestCarryForward: (m.score_basis_status ?? null) === "carried_forward" || isLatestCarryForward,
        };
      });
    },
  });
}

const CHATTER_PAGE_SIZE = 25;

// The next page holds posts older than its cursor. A post about two models is
// stored twice with one time, so a cursor at that exact time would skip a copy
// cut off by the page's end. One ms later asks for both; the feed merges them.
function justAfter(time: string): string {
  return new Date(Date.parse(time) + 1).toISOString();
}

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
        sentiment: row.sentiment ?? null,
        topic: row.topic ?? null,
        classification_status: "classified",
        models: row.model_name && row.model_slug
          ? { name: row.model_name, accent_color: row.accent_color, slug: row.model_slug }
          : null,
      })) as RecentChatterPost[];
    },
    getNextPageParam: (lastPage) => {
      if (lastPage.length < CHATTER_PAGE_SIZE) return undefined;
      const last = lastPage[lastPage.length - 1];
      return last?.posted_at ? justAfter(last.posted_at) : undefined;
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
      return rows.map((row) => ({
        ...row,
        sentiment: row.sentiment ?? null,
        topic: row.topic ?? null,
        classification_status: "classified",
      })) as VibePost[];
    },
  });
}

export function useModelPosts(modelId: string | undefined, limit = RECENT_POSTS_LIMIT) {
  return useQuery({ ...modelPostsQuery(modelId!, limit), enabled: !!modelId });
}

/** The board reads a week of topics, the model page and dashboard four. */
export type TopicWindowDays = 7 | 28;
const MODEL_PAGE_TOPIC_DAYS = 28;

function topicsQuery(days: TopicWindowDays) {
  return queryOptions({
    queryKey: ["topic-breakdown", days],
    staleTime: QUERY_STALE_TIME,
    queryFn: async () => {
      const rows = await callRpcIfPresent("get_public_topic_breakdown", { p_days: days });
      return rows && topicsByModel(rows);
    },
  });
}

/** Likes and dislikes of every model, by slug. null means the database has no topics yet: show no panel. */
export function useTopicBreakdown(days: TopicWindowDays) {
  return useQuery(topicsQuery(days));
}

/** What people say about one exact version, such as "Claude Opus 5.6". */
export interface VersionSentiment {
  label: string;
  releasedOn: string;
  /** First day counted. */
  since: string;
  posts: number;
  /** Share of all its posts, neutral ones included; null under 100 posts. */
  positivePct: number | null;
}

// The function sends the releases of the last 60 days, newest first, without
// counts for a version under 100 posts. Those are listed only for the newest
// release, which the page names whatever its sample.
function pickVersions(rows: RpcRow<"get_public_version_sentiment">[]): VersionSentiment[] {
  return rows
    .filter((row) => row.positive !== null || row.released_on === rows[0].released_on)
    .map((row) => ({
      label: row.version_label,
      releasedOn: row.released_on,
      since: row.since,
      posts: row.posts,
      positivePct: row.positive === null ? null : Math.round((row.positive / row.posts) * 100),
    }));
}

const versionsQuery = queryOptions({
  queryKey: ["version-sentiment"],
  staleTime: QUERY_STALE_TIME,
  queryFn: async () => (await callRpcIfPresent("get_public_version_sentiment")) ?? [],
});

/** The versions to list on a model's page. Empty means show no panel. */
export function useVersionSentiment(slug: string | undefined) {
  return useQuery({
    ...versionsQuery,
    select: (rows) => pickVersions(rows.filter((row) => row.model_slug === slug)),
  });
}

// Hover-intent delay: react-query's prefetchQuery already skips refetching a
// query that's still within its own staleTime (every call below passes
// QUERY_STALE_TIME), so a single slug is never re-fetched within 10 minutes.
// What that alone doesn't bound is a fast mouse pass over many model cards —
// each onMouseEnter fires immediately, so scrubbing across N cards fires a full
// set of prefetch calls for each. Debouncing on the callback (reset the pending
// timer on every invocation, same as a mouseenter/mouseleave pair would)
// collapses that fan-out to the one slug the pointer actually settles on.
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

  return useCallback((modelId: string) => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;

      queryClient.prefetchQuery(historyQuery(modelId, "daily", CHART_HISTORY));
      queryClient.prefetchQuery(sourcesQuery(modelId));
      queryClient.prefetchQuery(modelPostsQuery(modelId));
      // One answer covers every model, so these run once, not once per model.
      queryClient.prefetchQuery(topicsQuery(MODEL_PAGE_TOPIC_DAYS));
      queryClient.prefetchQuery(versionsQuery);
    }, HOVER_INTENT_DEBOUNCE_MS);
  }, [queryClient]);
}
