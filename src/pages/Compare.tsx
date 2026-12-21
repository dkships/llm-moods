import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import ErrorBoundary from "@/components/ErrorBoundary";
import Surface from "@/components/Surface";
import SectionHeader from "@/components/SectionHeader";
import PageHeader from "@/components/PageHeader";
import FilterChip from "@/components/FilterChip";
import ModelCard from "@/components/ModelCard";
import ChatterPost, { POST_LIST_CLASS } from "@/components/ChatterPost";
import BarList from "@/components/BarList";
import useHead from "@/hooks/useHead";
import {
  useModelsWithLatestVibes, useVibesHistory, useComplaintBreakdown, useModelPosts,
} from "@/hooks/useVibesData";
import type { ModelWithVibes } from "@/hooks/useVibesData";
import { useDailyChartData } from "@/lib/use-chart-data";
import { formatComplaintLabel, getModelAccent, toWholePercents } from "@/lib/vibes";
import { computeYDomain, type YDomain } from "@/lib/chart-scale";
import { normalizeSentiment } from "@/shared/public-taxonomy";
import { ChartSkeleton, BarsSkeleton, ChatterSkeleton, CardSkeleton } from "@/components/Skeletons";

const LazyVibesChart = lazy(() => import("@/components/VibesChart"));

const CHART_DAYS = 30;
const RECENT_POSTS_LIMIT = 3;

// A disabled chip is the model already picked on the other side. It keeps
// full-strength tertiary text (the old opacity-40 was unreadable) and reads
// as unavailable through a dashed border and inert hover instead.
const TAKEN_CHIP_CLASS = "cursor-not-allowed border-dashed disabled:hover:border-border disabled:hover:text-text-tertiary disabled:active:scale-100";

type TrendSeries = ReturnType<typeof useTrendSeries>;

function useTrendSeries(model: ModelWithVibes) {
  const { data: history, isLoading, isError } = useVibesHistory(model.id, "daily", "30d");
  const { chartData } = useDailyChartData(history, CHART_DAYS);
  return { chartData, isLoading, isError };
}

// Both trend charts share one y-scale. Independently fitted domains made a
// 10-point swing on one side look as steep as a 30-point swing on the other.
function ChartRow({ modelA, modelB }: { modelA: ModelWithVibes; modelB: ModelWithVibes }) {
  const seriesA = useTrendSeries(modelA);
  const seriesB = useTrendSeries(modelB);
  const yDomain = computeYDomain([...seriesA.chartData, ...seriesB.chartData]);

  return (
    <>
      <ChartCell model={modelA} series={seriesA} yDomain={yDomain} />
      <ChartCell model={modelB} series={seriesB} yDomain={yDomain} />
    </>
  );
}

interface ChartCellProps {
  model: ModelWithVibes;
  series: TrendSeries;
  yDomain: YDomain;
}

function ChartCell({ model, series, yDomain }: ChartCellProps) {
  const accent = getModelAccent(model);
  const { chartData, isLoading, isError } = series;

  return (
    <Surface>
      <SectionHeader title={`${model.name} 30-day trend`} />
      {isError ? (
        <p className="py-6 text-center text-body text-text-tertiary" role="status" aria-live="polite">
          Couldn't load the chart. Refresh the page to try again.
        </p>
      ) : isLoading ? (
        <div role="status" aria-live="polite">
          <span className="sr-only">Loading {model.name} sentiment history</span>
          <ChartSkeleton />
        </div>
      ) : chartData.every((d) => d.score == null) ? (
        <p className="py-6 text-center text-body text-text-tertiary">
          No scores in the last 30 days.
        </p>
      ) : (
        <div className="h-40 sm:h-48">
          <ErrorBoundary
            fallback={
              <p className="py-6 text-center text-body text-text-tertiary" role="status" aria-live="polite">
                Couldn't draw the chart. Refresh the page to try again.
              </p>
            }
          >
            <Suspense fallback={<div className="h-full animate-pulse rounded bg-secondary/40" />}>
              <LazyVibesChart chartData={chartData} accent={accent} timeRange="30d" yDomain={yDomain} />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
    </Surface>
  );
}

function ComplaintsCell({ model }: { model: ModelWithVibes }) {
  const accent = getModelAccent(model);
  const { data: complaints, isLoading, isError } = useComplaintBreakdown(model.id);
  const top3 = (complaints ?? []).slice(0, 3);

  return (
    <Surface>
      <SectionHeader title={`${model.name} top complaints`} meta="Last 30 days" />
      {isError ? (
        <p className="text-body text-text-tertiary" role="status" aria-live="polite">Couldn't load complaints. Refresh the page to try again.</p>
      ) : isLoading ? (
        <div role="status" aria-live="polite">
          <span className="sr-only">Loading {model.name} complaint breakdown</span>
          <BarsSkeleton count={3} />
        </div>
      ) : top3.length > 0 ? (
        <BarList
          max={100}
          accent={accent}
          items={top3.map((c) => ({ label: formatComplaintLabel(c.category), value: c.pct }))}
        />
      ) : (
        <p className="text-body text-text-tertiary">No complaints in the last 30 days.</p>
      )}
    </Surface>
  );
}

// There is no public breakdown of praise categories (praise_category never
// leaves the backend — no get_praise_breakdown RPC, and get_public_model_posts
// / get_public_recent_chatter don't select it; see AGENTS.md Definition of
// Done: anon reads only go through get_public_* RPCs, so it can't be read
// around). `sentiment` on the recent-posts RPC is the closest real public
// signal, so this renders the positive/neutral/negative mix over the same
// last-7-days window as the Recent posts panel below instead of fabricating
// a category list.
function SentimentMixCell({ model }: { model: ModelWithVibes }) {
  const accent = getModelAccent(model);
  const { data: posts, isLoading, isError } = useModelPosts(model.id, 25);

  const counts = { positive: 0, neutral: 0, negative: 0 };
  for (const post of posts ?? []) {
    const sentiment = normalizeSentiment(post.sentiment);
    if (sentiment) counts[sentiment] += 1;
  }
  const total = counts.positive + counts.neutral + counts.negative;
  const rows = [
    { label: "Positive", count: counts.positive },
    { label: "Neutral", count: counts.neutral },
    { label: "Negative", count: counts.negative },
  ];
  const percents = toWholePercents(rows.map((r) => r.count));

  return (
    <Surface>
      <SectionHeader title={`${model.name} sentiment mix`} meta="Last 7 days" />
      {isError ? (
        <p className="text-body text-text-tertiary" role="status" aria-live="polite">Couldn't load recent posts. Refresh the page to try again.</p>
      ) : isLoading ? (
        <div role="status" aria-live="polite">
          <span className="sr-only">Loading {model.name} sentiment mix</span>
          <BarsSkeleton count={3} />
        </div>
      ) : total > 0 ? (
        <BarList
          max={100}
          accent={accent}
          items={rows.map((r, i) => ({ label: r.label, value: percents[i] }))}
        />
      ) : (
        <p className="text-body text-text-tertiary">No posts in the last 7 days.</p>
      )}
    </Surface>
  );
}

function RecentPostsCell({ model }: { model: ModelWithVibes }) {
  const { data: posts, isLoading, isError } = useModelPosts(model.id, 25);
  const recent = (posts ?? []).slice(0, RECENT_POSTS_LIMIT);

  return (
    <div>
      <SectionHeader title={`Recent posts about ${model.name}`} />
      {isError ? (
        <p className="py-4 text-center text-body text-text-tertiary" role="status" aria-live="polite">
          Couldn't load posts. Refresh the page to try again.
        </p>
      ) : isLoading ? (
        <div className={POST_LIST_CLASS} role="status" aria-live="polite">
          <span className="sr-only">Loading {model.name} recent posts</span>
          {Array.from({ length: RECENT_POSTS_LIMIT }).map((_, i) => <ChatterSkeleton key={i} />)}
        </div>
      ) : recent.length > 0 ? (
        <div className={POST_LIST_CLASS}>
          {recent.map((post) => (
            <ChatterPost key={post.id} post={post} hideModel layout="stacked" />
          ))}
        </div>
      ) : (
        <p className="py-4 text-center text-body text-text-tertiary">No posts in the last 7 days.</p>
      )}
    </div>
  );
}

const Compare = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: models, isLoading: modelsLoading, isError: modelsError } = useModelsWithLatestVibes();

  const sortedByScore = [...(models ?? [])].sort((a, b) => b.latestScore - a.latestScore);
  const aSlug = searchParams.get("a");
  const bSlug = searchParams.get("b");

  const modelA = (aSlug && (models ?? []).find((m) => m.slug === aSlug)) || sortedByScore[0];
  let modelB = (bSlug && (models ?? []).find((m) => m.slug === bSlug)) || sortedByScore[1];
  if (modelA && modelB && modelB.slug === modelA.slug) {
    modelB = sortedByScore.find((m) => m.slug !== modelA.slug) ?? modelB;
  }

  const title = modelA && modelB
    ? `Compare ${modelA.name} vs ${modelB.name} — LLM Vibes`
    : "Compare AI models — LLM Vibes";

  useHead({
    title,
    description: "Compare Claude, ChatGPT, Gemini, and Grok two at a time: score, 30-day trend, top complaints, sentiment mix, and recent posts.",
    url: "/compare",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: "https://llmvibes.ai/" },
        { "@type": "ListItem", position: 2, name: "Compare", item: "https://llmvibes.ai/compare" },
      ],
    },
  });

  const selectModel = (slot: "a" | "b", slug: string) => {
    const next = new URLSearchParams(searchParams);
    next.set(slot, slug);
    setSearchParams(next, { replace: true });
  };

  return (
    <>
      <section className="container page-intro">
        <PageHeader
          title="Compare AI models"
          description="Pick two models to see their scores, trends, complaints, and recent posts side by side."
        />
      </section>

      <section className="container min-h-svh pb-8">
        {modelsLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2" role="status" aria-live="polite">
            <span className="sr-only">Loading models</span>
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : modelsError ? (
          <Surface className="text-center" role="status" aria-live="polite">
            <p className="text-section text-foreground">Couldn't load model scores</p>
            <p className="mt-2 text-body text-text-tertiary">Refresh the page to try again.</p>
          </Surface>
        ) : !modelA || !modelB ? (
          <Surface className="text-center">
            <p className="text-body text-text-tertiary">Fewer than two models have scores right now. Refresh the page to try again.</p>
          </Surface>
        ) : (
          <>
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              {(["a", "b"] as const).map((slot) => {
                const [selected, taken] = slot === "a" ? [modelA, modelB] : [modelB, modelA];
                const labelId = `compare-pick-${slot}`;

                return (
                  <div
                    key={slot}
                    role="group"
                    aria-labelledby={labelId}
                    className="grid grid-cols-2 items-center gap-2 min-[420px]:grid-cols-4 sm:grid-cols-[4rem_repeat(4,minmax(0,1fr))]"
                  >
                    <span id={labelId} className="col-span-full text-meta text-text-tertiary sm:col-span-1">
                      Model {slot.toUpperCase()}
                    </span>
                    {(models ?? []).map((m) => (
                      <FilterChip
                        key={m.slug}
                        pressed={m.slug === selected.slug}
                        disabled={m.slug === taken.slug}
                        className={m.slug === taken.slug ? TAKEN_CHIP_CLASS : ""}
                        onClick={() => selectModel(slot, m.slug)}
                      >
                        {m.name}
                      </FilterChip>
                    ))}
                  </div>
                );
              })}
            </div>

            {/* One grid with shared row tracks (not two independent column
                stacks): cells are emitted in A, B pairs per row (header,
                header / chart, chart / …) so each row track's height is
                driven by the taller of the two sides and "Claude's chart"
                always lines up with "ChatGPT's chart". On mobile the grid
                drops to one column but keeps the same interleaved order, so
                adjacent sections stay comparable while scrolling instead of
                requiring a scroll back up to compare. */}
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-x-6 md:gap-y-6">
              <ModelCard m={modelA} />
              <ModelCard m={modelB} />

              <ChartRow modelA={modelA} modelB={modelB} />

              <ComplaintsCell model={modelA} />
              <ComplaintsCell model={modelB} />

              <SentimentMixCell model={modelA} />
              <SentimentMixCell model={modelB} />

              <RecentPostsCell model={modelA} />
              <RecentPostsCell model={modelB} />
            </div>
          </>
        )}
      </section>
    </>
  );
};

export default Compare;
