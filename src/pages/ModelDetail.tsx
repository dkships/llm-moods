import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ChipSwitch from "@/components/dashboard/ChipSwitch";
import LikesAndDislikes from "@/components/model/LikesAndDislikes";
import Standings from "@/components/model/Standings";
import VersionRows from "@/components/model/VersionRows";
import PostFeed from "@/components/PostFeed";
import ScoreTrend, { type TrendSeries } from "@/components/ScoreTrend";
import { Shimmer } from "@/components/Skeletons";
import StatusCard from "@/components/StatusCard";
import { modelMeta } from "@/data/page-meta";
import { getResearchPostsForModel } from "@/data/research-posts";
import { TRACKED_MODELS } from "@/data/tracked-models";
import { getEventsForModel, type ModelSlug } from "@/data/vendor-events";
import useHead from "@/hooks/useHead";
import {
  useModelDetail, useModelPosts, useModelsWithLatestVibes, usePrefetchModelDetail, useSourceBreakdown,
  useTopicBreakdown, useVibesHistory, type ModelWithVibes,
} from "@/hooks/useVibesData";
import { scoreCaption, sourcesText, weekQuestion } from "@/lib/model-page";
import { trendPoints } from "@/lib/score-trend";
import { leadTopicText } from "@/lib/topic-shares";
import { weekAnswer } from "@/lib/vibe-copy";
import { CHART_HISTORY } from "@/lib/vibe-scale";
import { getVibeStatus } from "@/lib/vibes";
import NotFound from "@/pages/NotFound";

interface TrackedModel {
  slug: ModelSlug;
  name: string;
}

const RANGES = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
] as const;
type Range = (typeof RANGES)[number]["value"];

const breadcrumbs = ({ slug, name }: TrackedModel) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: "https://llmvibes.ai/" },
    { "@type": "ListItem", position: 2, name: "Dashboard", item: "https://llmvibes.ai/dashboard" },
    { "@type": "ListItem", position: 3, name, item: `https://llmvibes.ai/model/${slug}` },
  ],
});

interface ModelTabsProps {
  current: ModelSlug;
  onHover: (slug: ModelSlug) => void;
}

const ModelTabs = ({ current, onHover }: ModelTabsProps) => (
  <nav aria-label="Models" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    <ul className="flex min-w-max gap-1 border-b border-border">
      {TRACKED_MODELS.map(({ slug, name }) => (
        <li key={slug}>
          <Link
            to={`/model/${slug}`}
            onMouseEnter={() => onHover(slug)}
            aria-current={slug === current ? "page" : undefined}
            className={`relative inline-flex min-h-11 items-center px-3 text-label transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
              slug === current
                ? "text-foreground after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:bg-foreground"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            {name}
          </Link>
        </li>
      ))}
    </ul>
  </nav>
);

/** loading, then ready or failed. */
type ScoreState = "loading" | "ready" | "failed";

interface AnswerProps {
  name: string;
  model: ModelWithVibes | undefined;
  state: ScoreState;
}

// Room for the longest answer at each width, so the chart holds still when it arrives.
const ANSWER_CLASS = "mt-1 min-h-[104px] text-pretty text-lead text-text-secondary min-[375px]:min-h-[78px] md:min-h-[2.9em] xl:min-h-[1.45em]";

const Answer = ({ name, model, state }: AnswerProps) => {
  if (state === "loading") {
    return (
      <div className={ANSWER_CLASS}>
        <Shimmer className="h-[1.45em] max-w-3xl" />
        <p className="sr-only" role="status">Loading {name}'s scores</p>
      </div>
    );
  }
  if (!model) {
    return <p className={ANSWER_CLASS} role="status">Couldn't load {name}'s score. Refresh the page to try again.</p>;
  }
  return (
    <p className={ANSWER_CLASS}>
      {weekAnswer(name, model.week)}
      <span className="sr-only"> Latest score: {model.latestScore} out of 100. {scoreCaption(model)}.</span>
    </p>
  );
};

/** The score on phones, where the chart has no room to print it beside the scale. */
const PhoneScore = ({ model, state }: Pick<AnswerProps, "model" | "state">) => {
  if (state === "loading") {
    return <Shimmer className="h-11 w-36 md:hidden" />;
  }
  return model && (
    <div className="flex items-center gap-3 md:hidden" aria-hidden="true">
      <p className="text-score" style={{ color: getVibeStatus(model.latestScore).color }}>{model.latestScore}</p>
      <p className="max-w-[6rem] text-balance text-meta leading-tight text-text-tertiary">{scoreCaption(model)}</p>
    </div>
  );
};

const RelatedResearch = ({ slug }: { slug: ModelSlug }) => {
  const [post] = getResearchPostsForModel(slug);
  return post && (
    <p className="mt-10 border-t border-border py-5 text-body text-text-secondary">
      From our research:{" "}
      <Link
        to={`/research/${post.slug}`}
        className="rounded-sm text-foreground underline decoration-track underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {post.title}
      </Link>
    </p>
  );
};

const ModelPage = ({ slug, name }: TrackedModel) => {
  const [range, setRange] = useState<Range>("30");

  const { data: allModels, isLoading: isScoreLoading } = useModelsWithLatestVibes();
  const { data: row, isLoading: isRowLoading } = useModelDetail(slug);
  const model = allModels?.find((candidate) => candidate.slug === slug);
  // Either request can name the model first.
  const modelId = row?.id ?? model?.id;
  const isFindingModel = !modelId && (isRowLoading || isScoreLoading);

  const history = useVibesHistory(modelId, "daily", CHART_HISTORY);
  const posts = useModelPosts(modelId);
  // The week the question is about; the lists further down cover four.
  const { data: weekTopics } = useTopicBreakdown(7);
  const weekComplaint = leadTopicText(weekTopics?.[slug]?.negative);
  const { data: sources, isLoading: isSourcesLoading } = useSourceBreakdown(modelId);
  const prefetch = usePrefetchModelDetail();

  const scoreState: ScoreState = isScoreLoading ? "loading" : model ? "ready" : "failed";
  const isChartLoading = isScoreLoading || isFindingModel || history.isLoading;
  const isChartBroken = !isChartLoading && (!model || history.isLoadingError || !modelId);

  const series = useMemo((): TrendSeries[] => [{
    slug,
    name,
    points: model && history.data ? trendPoints(history.data, model) : [],
    latestScore: model?.latestScore ?? null,
    caption: model ? scoreCaption(model) : "",
  }], [slug, name, model, history.data]);
  const events = useMemo(() => getEventsForModel(slug), [slug]);

  useHead({ ...modelMeta(name), url: `/model/${slug}`, jsonLd: breadcrumbs({ slug, name }) });

  const sourceLine = sources && sourcesText(sources);
  const isSourceLineLoading = isFindingModel || isSourcesLoading;
  const postsHeader = (
    <div className="min-w-0 flex-1 basis-72">
      <h2 className="text-section text-foreground">Recent posts about {name}</h2>
      {isSourceLineLoading && <Shimmer className="mt-1 h-[60px] max-w-2xl min-[375px]:h-10 lg:h-5" />}
      {sourceLine && <p className="mt-1 text-meta text-text-tertiary">{sourceLine}</p>}
    </div>
  );

  return (
    <div className="container pb-16 pt-3">
      <ModelTabs
        current={slug}
        onHover={(hovered) => {
          const id = allModels?.find((candidate) => candidate.slug === hovered)?.id;
          if (id) {
            prefetch(id);
          }
        }}
      />

      <header className="mt-5 md:mt-6 md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-x-8">
        <h1 className="text-page text-foreground">{weekQuestion(name)}</h1>
        <div className="md:col-span-2">
          <Answer name={name} model={model} state={scoreState} />
          {/* Holds its lines while the topics load. */}
          <p className="mt-1 min-h-10 text-meta text-text-secondary min-[375px]:min-h-5">
            {weekComplaint && <><span className="text-text-tertiary">Top complaint this week: </span>{weekComplaint}</>}
          </p>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 md:col-start-2 md:row-start-1 md:mt-0">
          <PhoneScore model={model} state={scoreState} />
          <ChipSwitch label="Days on the chart" options={RANGES} value={range} onChange={setRange} />
        </div>
      </header>

      <div className="mt-3 md:mt-4">
        {isChartBroken ? (
          <p className="py-16 text-center text-body text-text-secondary" role="status">
            Couldn't load the chart. Refresh the page to try again.
          </p>
        ) : (
          <ScoreTrend
            series={series}
            days={range === "7" ? 7 : 30}
            usual={model?.week ? model.usualScore : null}
            events={events}
            isLoading={isChartLoading}
          />
        )}
      </div>

      <div className="mt-5">
        <LikesAndDislikes slug={slug} name={name} />
      </div>

      {/* Versions, then incidents, in the left column; standings fill the right one. */}
      <div className="mt-8 grid gap-x-10 gap-y-10 border-t border-border pt-10 md:grid-cols-2 md:grid-rows-[auto_1fr] xl:gap-x-16">
        <VersionRows slug={slug} />
        <div className="md:col-start-2 md:row-span-2 md:row-start-1">
          <Standings slug={slug} name={name} />
        </div>
        <div className="md:col-start-1">
          <StatusCard modelSlug={slug} />
        </div>
      </div>

      <RelatedResearch slug={slug} />

      <section className="border-t border-border pt-10">
        {posts.isLoadingError || (!modelId && !isFindingModel) ? (
          <>
            {postsHeader}
            <p className="mt-5 border-y border-border py-8 text-body text-text-secondary" role="status">
              Couldn't load posts. Refresh the page to try again.
            </p>
          </>
        ) : (
          <PostFeed posts={posts.data ?? []} isLoading={isFindingModel || posts.isLoading} showModel="hide" header={postsHeader} />
        )}
      </section>
    </div>
  );
};

const ModelDetail = () => {
  const { slug } = useParams<{ slug: string }>();
  const tracked = TRACKED_MODELS.find((model) => model.slug === slug);
  // Keyed, so open lists and filters start over on the next model.
  return tracked ? <ModelPage key={tracked.slug} slug={tracked.slug} name={tracked.name} /> : <NotFound />;
};

export default ModelDetail;
