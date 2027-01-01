import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import CompareTable, { type RowState } from "@/components/compare/CompareTable";
import PairPicker from "@/components/compare/PairPicker";
import FilterChip from "@/components/FilterChip";
import ScoreTrend, { type TrendSeries } from "@/components/ScoreTrend";
import { Shimmer } from "@/components/Skeletons";
import { COMPARE_META } from "@/data/page-meta";
import { PRICE_CREDIT, RANKING_BOARDS, type RankingCredit } from "@/data/rankings";
import { SHIP_SENSE_LINEUP } from "@/data/ship-sense-snapshot";
import { TRACKED_MODELS } from "@/data/tracked-models";
import type { ModelSlug } from "@/data/vendor-events";
import useHead from "@/hooks/useHead";
import { useRankings } from "@/hooks/useRankings";
import { useModelsWithLatestVibes, useTopicBreakdown, useVibesHistory, type ModelWithVibes } from "@/hooks/useVibesData";
import { API_PRICE_NOTE, COMPARE_LIMITS_NOTE, pairWeekText, pickModel, readPair, type Side } from "@/lib/compare";
import { comparePair, shipSenseDisclosure } from "@/lib/rankings";
import { trendPoints, type TrendRange } from "@/lib/score-trend";
import { scoreDayText } from "@/lib/vibe-copy";
import { CHART_HISTORY } from "@/lib/vibe-scale";

const CHART_RANGES: TrendRange[] = [7, 30];
// The chart gives up height first, so the table stays above the fold.
const CHART_HEIGHT_CLASS = "[--trend-h:clamp(212px,calc(100svh-604px),360px)]";

const GENERAL_ABILITY = RANKING_BOARDS.find(({ key }) => key === "epoch")!;

const LINK_CLASS =
  "rounded-sm text-text-secondary underline decoration-track underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

// As many lines as the sentence takes, so the chart below doesn't move.
const WEEK_TEXT_LINES = "min-h-[5.8em] min-[412px]:min-h-[4.35em] md:min-h-[2.9em]";

const SourceLink = ({ source }: { source: RankingCredit }) => (
  <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>{source.sourceName}</a>
);

const WeekTextSkeleton = () => (
  <div role="status" className="flex flex-col gap-[0.5em] pt-[0.25em]">
    <span className="sr-only">Loading scores</span>
    <Shimmer className="h-[0.95em] max-w-2xl" />
    <Shimmer className="h-[0.95em] max-w-md" />
    <Shimmer className="h-[0.95em] max-w-60 md:hidden" />
  </div>
);

const nameOf = (slug: ModelSlug): string => TRACKED_MODELS.find((model) => model.slug === slug)!.name;

const LoadFailure = ({ what }: { what: string }) => (
  <p className="text-body text-text-tertiary" role="status">Couldn't load {what}. Refresh the page to try again.</p>
);

interface TrendChartProps {
  sides: { slug: ModelSlug; name: string; model: ModelWithVibes | undefined }[];
  days: TrendRange;
  isLoadingScores: boolean;
}

const TrendChart = ({ sides, days, isLoadingScores }: TrendChartProps) => {
  const first = useVibesHistory(sides[0].model?.id, "daily", CHART_HISTORY);
  const second = useVibesHistory(sides[1].model?.id, "daily", CHART_HISTORY);
  const histories = [first, second];

  // Not isError: a refresh that fails later keeps the chart it had.
  if (histories.some(({ isLoadingError }) => isLoadingError)) {
    return <LoadFailure what="the chart" />;
  }

  const isLoading = isLoadingScores || histories.some((history) => history.isLoading);
  const series = sides.map(({ slug, name, model }, index): TrendSeries => {
    const rows = histories[index].data;
    return {
      slug,
      name,
      points: rows && model ? trendPoints(rows, model) : [],
      latestScore: model?.latestScore ?? null,
      caption: (model && scoreDayText(model)) ?? "",
    };
  });
  return <ScoreTrend series={series} days={days} isLoading={isLoading} />;
};

const Compare = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [days, setDays] = useState<TrendRange>(30);
  const { data: models, isLoading, isLoadingError } = useModelsWithLatestVibes();
  const { data: topics, isLoading: isLoadingTopics } = useTopicBreakdown(7);
  const rankings = useRankings();

  // The static page has no query. The page guard in prerender-routes.ts hides
  // it when a link names a pair, so reading the query here is safe.
  const pair = readPair(searchParams);
  const describeSide = (slug: ModelSlug) => ({
    slug,
    name: nameOf(slug),
    model: models?.find((model) => model.slug === slug),
    topics: topics?.[slug],
  });
  const first = describeSide(pair.a);
  const second = describeSide(pair.b);

  const isPicked = searchParams.has("a") || searchParams.has("b");
  useHead({
    title: isPicked ? `Compare ${first.name} and ${second.name} — LLM Vibes` : COMPARE_META.title,
    description: COMPARE_META.description,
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

  const handlePick = (side: Side, slug: ModelSlug) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(pickModel(pair, side, slug)).forEach(([key, value]) => next.set(key, value));
    setSearchParams(next, { replace: true });
  };

  const rowState = (hasData: boolean, isPending: boolean): RowState => {
    if (isPending) {
      return "loading";
    }
    return hasData ? "ready" : "hidden";
  };

  return (
    <section className="container pb-14 pt-6">
      <h1 className="sr-only">Compare {first.name} and {second.name}</h1>

      <div className="grid gap-x-8 gap-y-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div>
          <PairPicker pair={pair} onPick={handlePick} />
          <div className={`mt-2.5 max-w-[62ch] text-pretty text-lead text-text-secondary ${WEEK_TEXT_LINES}`}>
            {isLoading && <WeekTextSkeleton />}
            {models && first.model && second.model && (
              <p>{pairWeekText([{ name: first.name, week: first.model.week }, { name: second.name, week: second.model.week }])}</p>
            )}
            {isLoadingError && <LoadFailure what="the scores" />}
          </div>
        </div>
        {!isLoadingError && (
          <div role="group" aria-label="Chart range" className="flex gap-2">
            {CHART_RANGES.map((range) => (
              <FilterChip key={range} pressed={range === days} onClick={() => setDays(range)}>{range} days</FilterChip>
            ))}
          </div>
        )}
      </div>

      {!isLoadingError && (
        <div className={`mt-4 ${CHART_HEIGHT_CLASS}`}>
          <TrendChart sides={[first, second]} days={days} isLoadingScores={isLoading} />
        </div>
      )}

      <CompareTable
        sides={[first, second]}
        jobs={comparePair(rankings, pair.a, pair.b)}
        scores={rowState(Boolean(models), isLoading)}
        topics={rowState(Boolean(topics), isLoadingTopics)}
      />

      <div className="mt-4 max-w-[78ch] space-y-1.5 text-meta text-text-tertiary">
        <p>
          Each job shows the company's highest-scoring model for it. General ability is the <SourceLink source={GENERAL_ABILITY} />, which combines results from many public AI tests into one score.
          Web apps, agent work, and chat are from <a href="https://arena.ai/leaderboard" target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>Arena</a>.{" "}
          <Link to="/benchmark" className={LINK_CLASS}>Ship Sense</Link> tests product judgment. {shipSenseDisclosure(SHIP_SENSE_LINEUP, "short")}
        </p>
        <p>{API_PRICE_NOTE} They come from <SourceLink source={PRICE_CREDIT} />.</p>
        <p>{COMPARE_LIMITS_NOTE} <Link to="/rankings" className={LINK_CLASS}>See top models</Link></p>
      </div>
    </section>
  );
};

export default Compare;
