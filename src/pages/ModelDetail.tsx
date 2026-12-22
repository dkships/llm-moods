import { useParams, Link } from "react-router-dom";
import { OUTLINE_BUTTON_CLASS } from "@/lib/button-class";
import { useMemo, useState, lazy, Suspense } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import NotFound from "@/pages/NotFound";
import Surface from "@/components/Surface";
import SectionHeader from "@/components/SectionHeader";
import FilterChip from "@/components/FilterChip";
import ChatterPost, { POST_LIST_CLASS } from "@/components/ChatterPost";
import ScoreScale, { ScaleHeader } from "@/components/ScoreScale";
import { trendText } from "@/lib/vibe-copy";
import useHead from "@/hooks/useHead";
import {
  useModelDetail, useVibesHistory, useComplaintBreakdown,
  useSourceBreakdown, useModelPosts, useModelsWithLatestVibes,
  usePrefetchModelDetail,
} from "@/hooks/useVibesData";
import { getResearchPostsForModel } from "@/data/research-posts";
import { TRACKED_MODELS } from "@/data/tracked-models";
import { detectProductSurface } from "@/lib/product-surface";
import StatusCard from "@/components/StatusCard";
import BarList from "@/components/BarList";
import Tag from "@/components/Tag";
import { useDailyChartData, useChartEvents, useStatusIncidentMarkers } from "@/lib/use-chart-data";
import { useVendorStatus } from "@/hooks/useVendorStatus";
import { VENDOR_BY_MODEL, type ModelSlug } from "@/data/vendor-events";
import { eventGlyph } from "@/lib/chart-events";
import {
  getVibeStatus, formatComplaintLabel, SOURCE_LABELS,
  getModelAccent, toWholePercents,
} from "@/lib/vibes";
import { ChartSkeleton, BarsSkeleton, ChatterSkeleton, Shimmer } from "@/components/Skeletons";


const LazyVibesChart = lazy(() => import("@/components/VibesChart"));

const TIME_RANGES = ["24h", "7d", "30d"] as const;

interface ModelTabsProps {
  models: { slug: string; name: string; id?: string }[];
  current: string | undefined;
  onHover?: (slug: string, id: string) => void;
}

const ModelTabs = ({ models, current, onHover }: ModelTabsProps) => (
  <nav aria-label="Models" className="-mx-4 mb-8 overflow-x-auto px-4 [scrollbar-width:none] sm:mb-10 [&::-webkit-scrollbar]:hidden">
    <ul className="flex min-w-max gap-1 border-b border-border">
      {models.map((m) => (
        <li key={m.slug}>
          <Link
            to={`/model/${m.slug}`}
            onMouseEnter={() => m.id && onHover?.(m.slug, m.id)}
            aria-current={m.slug === current ? "page" : undefined}
            className={`relative inline-flex min-h-11 items-center px-3 text-label transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
              m.slug === current
                ? "text-foreground after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:bg-foreground"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            {m.name}
          </Link>
        </li>
      ))}
    </ul>
  </nav>
);

const ModelHeading = ({ name, accent }: { name: string; accent: string }) => (
  <h1 className="flex items-center gap-3 text-page text-foreground">
    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: accent }} aria-hidden="true" />
    {name}
  </h1>
);

/** Everything known before the score arrives, in the boxes the score will fill. */
const LoadingHeader = ({ slug }: { slug: string | undefined }) => {
  const known = TRACKED_MODELS.find((m) => m.slug === slug);

  return (
    <section className="container page-intro min-h-[calc(100svh-3.5rem)] sm:min-h-[calc(100svh-4rem)]">
      <ModelTabs models={TRACKED_MODELS} current={slug} />
      <div className="grid items-end gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="flex items-end justify-between gap-6">
          <div className="min-w-0">
            {known ? <ModelHeading name={known.name} accent={getModelAccent(known)} /> : <Shimmer className="h-10 w-48" />}
            <Shimmer className="mt-2 h-12 w-40" />
          </div>
          <Shimmer className="h-16 w-24" />
        </div>
        <div>
          <ScaleHeader />
          <Shimmer className="h-10 w-full" />
          <Shimmer className="mt-2 h-5 w-64" />
        </div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">Loading model data</p>
    </section>
  );
};

const ModelDetail = () => {
  const { slug } = useParams<{ slug: string }>();
  const [timeRange, setTimeRange] = useState<typeof TIME_RANGES[number]>("30d");
  const [surfaceFilter, setSurfaceFilter] = useState<string>("all");

  const { data: fetchedModel, isLoading: modelLoading, isError: modelError } = useModelDetail(slug);
  const { data: allModels, isLoading: landingLoading, isError: landingError } = useModelsWithLatestVibes();
  const enriched = allModels?.find((m) => m.slug === slug);
  const prefetch = usePrefetchModelDetail();

  // Synthesize a model from the dashboard cache while useModelDetail is in flight.
  // This eliminates the full-page skeleton stutter on Dashboard → ModelDetail
  // navigation; the dedicated query still resolves and replaces this when it lands.
  const model = fetchedModel ?? (enriched ? {
    id: enriched.id,
    name: enriched.name,
    slug: enriched.slug,
    accent_color: enriched.accent_color,
  } as typeof fetchedModel : null);

  const period = timeRange === "24h" ? "hourly" : "daily";
  const { data: vibesHistory, isLoading: historyLoading, isError: historyError } = useVibesHistory(model?.id, period, timeRange);
  const { data: complaints, isLoading: complaintsLoading, isError: complaintsError } = useComplaintBreakdown(model?.id);
  const { data: sources, isLoading: sourcesLoading, isError: sourcesError } = useSourceBreakdown(model?.id);

  const { data: recentPosts, isLoading: postsLoading, isError: postsError } = useModelPosts(model?.id, 25);


  const latestScore = enriched?.latestScore ?? 50;
  const recentPosts7d = enriched?.recentPosts7d ?? enriched?.totalPosts ?? 0;
  const latestEligiblePosts = enriched?.eligiblePosts ?? 0;
  const failedPosts = enriched?.failedPosts ?? 0;
  const vibe = getVibeStatus(latestScore);
  const accent = getModelAccent(model);

  // Lexical product-surface tagging on recent posts. Same regex map applies to all four
  // tracked models — see src/lib/product-surface.ts for per-model patterns.
  const postsWithSurface = (recentPosts || []).map((post) => ({
    post,
    surface: detectProductSurface(slug ?? "", `${post.title || ""} ${post.content || ""}`),
  }));

  const surfaceCounts = new Map<string, number>();
  for (const { surface } of postsWithSurface) {
    if (!surface) continue;
    surfaceCounts.set(surface.label, (surfaceCounts.get(surface.label) ?? 0) + 1);
  }
  const availableSurfaceLabels = Array.from(surfaceCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label]) => label);

  const filteredPostsWithSurface = surfaceFilter === "all"
    ? postsWithSurface
    : postsWithSurface.filter(({ surface }) => surface?.label === surfaceFilter);

  // Surface distribution among negative posts in the loaded recent window.
  const negativeBySurface = new Map<string, number>();
  let totalNegativePosts = 0;
  for (const { post, surface } of postsWithSurface) {
    if (post.sentiment !== "negative") continue;
    totalNegativePosts++;
    const key = surface?.label ?? "Unspecified";
    negativeBySurface.set(key, (negativeBySurface.get(key) ?? 0) + 1);
  }
  const sortedSurfaceCounts = Array.from(negativeBySurface.entries()).sort((a, b) => b[1] - a[1]);
  const surfacePercents = toWholePercents(sortedSurfaceCounts.map(([, count]) => count));
  const negativeSurfaceRows = sortedSurfaceCounts.map(([label], i) => ({
    label,
    pct: surfacePercents[i],
  }));

  // Only surface this panel when there is a real product-surface signal — a
  // lone "Unknown 100%" bar carries no information (asymmetric-caveat pattern).
  const hasMeaningfulSurfaceRows = negativeSurfaceRows.some((r) => r.label !== "Unspecified");

  useHead({
    title: model ? `${model.name} sentiment score — LLM Vibes` : "Model sentiment score — LLM Vibes",
    // Must stay byte-identical to the models block in scripts/prerender-routes.ts.
    description: model
      ? `How people feel about ${model.name}, scored 0–100 each day from Reddit, Hacker News, X, and Bluesky posts and App Store reviews. See the trend, top complaints, and official incidents.`
      : undefined,
    url: slug ? `/model/${slug}` : undefined,
    // Belt-and-braces for bad slugs: the nested <NotFound/> usually carries
    // this, but only because its child effect happens to run last.
    // A failed fetch is not a bad slug, so it must not deindex the page.
    noindex: !modelLoading && !modelError && !model,
    jsonLd: model && slug
      ? {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: "https://llmvibes.ai/" },
            { "@type": "ListItem", position: 2, name: "Dashboard", item: "https://llmvibes.ai/dashboard" },
            { "@type": "ListItem", position: 3, name: model.name, item: `https://llmvibes.ai/model/${slug}` },
          ],
        }
      : undefined,
  });

  // Daily chart hooks must run unconditionally (above any early-return) to
  // satisfy the rules of hooks. The values are unused on the loading/not-found
  // paths but the calls themselves still have to happen each render.
  const dailyChart = useDailyChartData(vibesHistory, timeRange === "7d" ? 7 : 30);
  const timelineEvents = useChartEvents(slug ?? "", dailyChart.dateLabels);
  // Official status incidents ride the same chart as the hand-kept timeline,
  // so downtime lines up with the score without anyone editing a file. The
  // StatusCard below issues the same query; React Query serves both from one
  // fetch. An unknown slug falls back to Anthropic's feed and is discarded
  // with the rest of the page by the NotFound branch.
  const vendor = VENDOR_BY_MODEL[(slug ?? "") as ModelSlug] ?? "anthropic";
  const { data: vendorStatus } = useVendorStatus(vendor);
  const incidentEvents = useStatusIncidentMarkers(vendorStatus?.events, dailyChart.dateLabels);
  const dailyEvents = useMemo(() => [...timelineEvents, ...incidentEvents], [timelineEvents, incidentEvents]);

  if ((!model && (modelLoading || landingLoading)) || (model && !enriched && landingLoading)) {
    return <LoadingHeader slug={slug} />;
  }

  if (!model && modelError) {
    return (
          <section className="container flex min-h-[calc(100svh-14rem)] items-center justify-center py-16">
            <div className="text-center">
              <h1 className="mb-4 text-page text-foreground">Couldn't load this model</h1>
              <p className="text-body text-text-secondary mb-8">Check your connection and reload the page.</p>
              <Link to="/dashboard" className={OUTLINE_BUTTON_CLASS}>Back to dashboard</Link>
            </div>
          </section>
    );
  }

  if (!model) {
    return <NotFound />;
  }

  // The 24h hourly path uses different label semantics ("3pm", "Now") and has
  // no event overlay — so we keep its derivation inline rather than forcing it
  // through the daily hook.
  const { chartData, chartEvents } = (() => {
    if (timeRange !== "24h") {
      return { chartData: dailyChart.chartData, chartEvents: dailyEvents };
    }
    const history = vibesHistory || [];
    const data = history.map((v, i, arr) => {
      const date = new Date(v.period_start);
      const now = new Date();
      const isLast = i === arr.length - 1;
      const isRecent = isLast && (now.getTime() - date.getTime()) < 2 * 60 * 60 * 1000;
      let label: string;
      if (isRecent) {
        label = "Now";
      } else {
        const h = date.getHours();
        const suffix = h >= 12 ? "pm" : "am";
        const h12 = h % 12 || 12;
        label = `${h12}${suffix}`;
      }
      return {
        day: label,
        score: v.score,
        eligiblePosts: v.eligible_posts ?? null,
        scoreBasisStatus: v.score_basis_status ?? null,
        queuedPosts: v.queued_posts ?? null,
      };
    });
    return { chartData: data, chartEvents: [] as ReturnType<typeof useChartEvents> };
  })();

  const relatedPost = getResearchPostsForModel(slug ?? "")[0];

  return (
    <>
          {/* Model Header */}
          <section className="container page-intro">
            <ModelTabs models={allModels ?? TRACKED_MODELS} current={slug} onHover={prefetch} />

            <div className="grid items-end gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
              <div className="flex items-end justify-between gap-6">
                <div className="min-w-0">
                  <ModelHeading name={model.name} accent={accent} />
                  {enriched && (
                    <p className="mt-2 text-body text-text-secondary">
                      {vibe.label}
                      <span className="block text-text-tertiary">{trendText(enriched)}</span>
                    </p>
                  )}
                </div>
                {enriched && (
                  <p className="text-score-xl" style={{ color: vibe.color }}>
                    {latestScore}
                    <span className="sr-only"> out of 100</span>
                  </p>
                )}
              </div>
              {enriched ? (
                <div>
                  <ScaleHeader />
                  <ScoreScale score={latestScore} history={enriched.sparkline} muted={enriched.isStale} className="h-10" />
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-meta text-text-tertiary">
                    <span>
                      {`${latestEligiblePosts.toLocaleString()} posts in this score, ${recentPosts7d.toLocaleString()} collected in 7 days`}
                    </span>
                    {enriched.isStale && (
                      <Tag tone="warning" title="Score not refreshed with new posts recently">Stale</Tag>
                    )}
                    {enriched.scoreBasisStatus === "thin_sample" && (
                      <Tag tone="warning" title="Today's score rests on a small number of high-confidence posts">Few posts</Tag>
                    )}
                    {failedPosts > 0 && (
                      <Tag tone="warning" title="Posts that couldn't be classified after several attempts">
                        {failedPosts.toLocaleString()} unclassified
                      </Tag>
                    )}
                  </div>
                </div>
              ) : landingError ? (
                <p className="text-body text-text-secondary">Couldn't load the score. Refresh the page to try again.</p>
              ) : (
                <div className="space-y-3" role="status" aria-live="polite">
                  <Shimmer className="h-10 w-full" />
                  <Shimmer className="h-5 w-52" />
                </div>
              )}
            </div>
          </section>

          {relatedPost && (
            <section className="container pb-8">
              <p className="border-y border-border py-4 text-body text-text-secondary">
                From our research:{" "}
                <Link
                  to={`/research/${relatedPost.slug}`}
                  className="rounded-md text-foreground underline decoration-track underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  {relatedPost.title}
                </Link>
              </p>
            </section>
          )}

          {/* Main Content: Two Columns */}
          <section className="container pb-12">
            {/* md step added: this jumped straight from one column to three, so
                768-1023px tablets stacked chart, status, complaints and sources
                into a single full-width column and stretched the fixed h-64
                chart into a very wide, very short strip. */}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {/* Left Column — Chart + Official Status stacked */}
              <div className="space-y-6 md:col-span-2">
                <Surface>
                  {historyError ? (
                    <p className="py-8 text-center text-body text-text-tertiary" role="status" aria-live="polite">
                      Couldn't load the chart. Refresh the page to try again.
                    </p>
                  ) : historyLoading ? (
                    <div role="status" aria-live="polite">
                      <span className="sr-only">Loading sentiment history</span>
                      <ChartSkeleton />
                    </div>
                  ) : chartData.every((d) => d.score == null) ? (
                    // A window that predates collection for this model resolves
                    // successfully with an all-null grid; without this branch the
                    // panel renders a bare axis box that reads as broken.
                    // EmbeddedModelChart already guards the same case.
                    <>
                      <SectionHeader title="Score over time" />
                      <p className="py-8 text-center text-body text-text-tertiary">
                        No scores in this period. Try another time range.
                      </p>
                      <div className="mt-4 flex gap-2" role="group" aria-label="Chart time range">
                        {TIME_RANGES.map((r) => (
                          <FilterChip key={r} pressed={timeRange === r} onClick={() => setTimeRange(r)}>
                            {r}
                          </FilterChip>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <SectionHeader title="Score over time" />
                      <div className="h-64">
                        <ErrorBoundary
                          fallback={
                            <p className="py-8 text-center text-body text-text-tertiary" role="status" aria-live="polite">
                              Couldn't draw the chart. Refresh the page to try again.
                            </p>
                          }
                        >
                          <Suspense fallback={<div className="h-64 animate-pulse rounded bg-secondary/40" />}>
                            <LazyVibesChart chartData={chartData} accent={accent} timeRange={timeRange} events={chartEvents} />
                          </Suspense>
                        </ErrorBoundary>
                      </div>
                      <div className="mt-4 flex gap-2" role="group" aria-label="Chart time range">
                        {TIME_RANGES.map((r) => (
                          <FilterChip
                            key={r}
                            pressed={timeRange === r}
                            onClick={() => setTimeRange(r)}
                          >
                            {r}
                          </FilterChip>
                        ))}
                      </div>
                      {chartEvents.length > 0 && (
                        <div className="mt-4 border-t border-border pt-3">
                          <p className="mb-2 text-meta text-text-tertiary">Known events on this chart</p>
                          <ul className="space-y-2">
                            {chartEvents.map((evt, i) => (
                              <li key={`legend-${i}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-meta">
                                <span
                                  className="w-3 shrink-0 text-center"
                                  style={{ color: evt.color }}
                                  aria-hidden="true"
                                >
                                  {evt.endLabel ? "▬" : eventGlyph(evt.kind)}
                                </span>
                                <span className="text-text-secondary">{evt.title}</span>
                                <span className="text-text-tertiary">
                                  {evt.startLabel}{evt.endLabel ? ` to ${evt.endLabel}` : ""}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                </Surface>

                <StatusCard modelSlug={slug ?? ""} />
              </div>

              {/* Right Column — Negative-by-surface (conditional) + Complaints + Sources */}
              <div className="space-y-6">
                {hasMeaningfulSurfaceRows && (
                  <Surface>
                    <SectionHeader title="Negative posts by product" />
                    <BarList
                      ramp
                      max={100}
                      accent={accent}
                      items={negativeSurfaceRows.map((row) => ({ label: row.label, value: row.pct }))}
                    />
                  </Surface>
                )}

                <Surface>
                  <SectionHeader title="Complaint breakdown" meta="Last 30 days" />
                  {complaintsError ? (
                    <p className="text-body text-text-tertiary" role="status" aria-live="polite">Couldn't load complaints. Refresh the page to try again.</p>
                  ) : complaintsLoading ? (
                    <div role="status" aria-live="polite">
                      <span className="sr-only">Loading complaint breakdown</span>
                      <BarsSkeleton count={5} />
                    </div>
                  ) : complaints && complaints.length > 0 ? (
                    <BarList
                      max={100}
                      accent={accent}
                      items={complaints.map((c) => ({ label: formatComplaintLabel(c.category), value: c.pct }))}
                    />
                  ) : (
                    <p className="text-body text-text-tertiary">No complaints in the last 30 days.</p>
                  )}
                </Surface>

                <Surface>
                  <SectionHeader title="Sources" meta="Share of posts, last 30 days" />
                  {sourcesError ? (
                    <p className="text-body text-text-tertiary" role="status" aria-live="polite">Couldn't load sources. Refresh the page to try again.</p>
                  ) : sourcesLoading ? (
                    <div role="status" aria-live="polite">
                      <span className="sr-only">Loading source breakdown</span>
                      <BarsSkeleton count={3} />
                    </div>
                  ) : sources && sources.filter((s) => s.pct > 0).length > 0 ? (
                    <BarList
                      max={100}
                      accent={accent}
                      items={sources.filter((s) => s.pct > 0).map((s) => ({ label: SOURCE_LABELS[s.source] || s.source, value: s.pct }))}
                    />
                  ) : (
                    <p className="text-body text-text-tertiary">No posts in the last 30 days.</p>
                  )}
                </Surface>
              </div>
            </div>
          </section>

          {/* Recent Posts */}
          <section className="container pb-12">
            <SectionHeader
              title={`Recent posts about ${model.name}`}
              className="mb-3"
            />
            {availableSurfaceLabels.length > 0 && (
              <div className="relative mb-6 -mx-4 sm:mx-0">
                <div
                  className="flex snap-x snap-proximity gap-2 overflow-x-auto px-4 pb-1 sm:flex-wrap sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]"
                  role="group"
                  aria-label="Filter recent posts by product"
                >
                  <FilterChip
                    pressed={surfaceFilter === "all"}
                    onClick={() => setSurfaceFilter("all")}
                    className="snap-start"
                  >
                    All ({postsWithSurface.length})
                  </FilterChip>
                  {availableSurfaceLabels.map((label) => (
                    <FilterChip
                      key={label}
                      pressed={surfaceFilter === label}
                      onClick={() => setSurfaceFilter(label)}
                      className="snap-start"
                    >
                      {label} ({surfaceCounts.get(label) ?? 0})
                    </FilterChip>
                  ))}
                </div>
                <div
                  className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent sm:hidden"
                  aria-hidden="true"
                />
              </div>
            )}

            {postsError ? (
              <p className="py-8 text-center text-body text-text-tertiary" role="status" aria-live="polite">
                Couldn't load posts. Refresh the page to try again.
              </p>
            ) : postsLoading ? (
              <div className={POST_LIST_CLASS} role="status" aria-live="polite">
                {Array.from({ length: 5 }).map((_, i) => <ChatterSkeleton key={i} />)}
              </div>
            ) : filteredPostsWithSurface.length === 0 && surfaceFilter !== "all" ? (
              <p className="py-8 text-center text-body text-text-tertiary">
                No recent posts mention {surfaceFilter}. Try another filter.
              </p>
            ) : filteredPostsWithSurface.length === 0 ? (
              <p className="py-8 text-center text-body text-text-tertiary">
                No posts in the last 7 days.
              </p>
            ) : (
              <div className={POST_LIST_CLASS}>
                {filteredPostsWithSurface.map(({ post, surface }) => (
                  <ChatterPost
                    key={post.id}
                    post={post}
                    extraMeta={surface?.label ?? null}
                    hideModel
                  />
                ))}
              </div>
            )}
          </section>
    </>
  );
};

export default ModelDetail;
