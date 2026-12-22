import { memo } from "react";
import { Link } from "react-router-dom";
import ScoreScale, { ScaleHeader } from "@/components/ScoreScale";
import Sparkline from "@/components/Sparkline";
import { Shimmer } from "@/components/Skeletons";
import type { ModelWithVibes } from "@/hooks/useVibesData";
import { formatComplaintLabel, getModelAccent, getVibeStatus } from "@/lib/vibes";
import { trendShort, trendSuffix } from "@/lib/vibe-copy";

// Phones stack name + score, scale, then notes. From `lg` every model is one
// line of a shared plot, so the four scores compare at a glance.
// The first column never gets narrower than "ChatGPT", even at 320px.
const ROW_GRID =
  "grid grid-cols-[minmax(6.25rem,1fr)_auto] gap-x-2 sm:gap-x-4 lg:grid-cols-[8rem_minmax(0,1fr)_3.75rem_7rem_8rem_9rem] lg:gap-x-7";

const BoardHeader = () => (
  <div className={`${ROW_GRID} border-b border-border pb-2 text-meta text-text-tertiary`} aria-hidden="true">
    <span className="hidden lg:block" />
    <ScaleHeader className="col-span-2 lg:col-span-1" />
    <span className="hidden text-right lg:block">Score</span>
    <span className="hidden lg:block">Change</span>
    <span className="hidden lg:block">Last 10 days</span>
    <span className="hidden lg:block">Top complaint</span>
  </div>
);

interface BoardRowProps {
  model: ModelWithVibes;
  onHover: (slug: string, id: string) => void;
}

const BoardRow = memo(({ model, onHover }: BoardRowProps) => {
  const vibe = getVibeStatus(model.latestScore);
  const isThin = model.scoreBasisStatus === "thin_sample";

  return (
    <li>
      <Link
        to={`/model/${model.slug}`}
        onMouseEnter={() => onHover(model.slug, model.id)}
        className={`${ROW_GRID} group items-center py-5 transition-colors hover:bg-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:min-h-[5.5rem] lg:py-0`}
      >
        <span className="min-w-0">
          <span className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: getModelAccent(model) }} aria-hidden="true" />
            <span className="truncate text-section text-foreground underline-offset-4 group-hover:underline">{model.name}</span>
          </span>
          <span className="mt-0.5 block text-meta text-text-tertiary">
            {vibe.label}
            {isThin && <span title="Today's score rests on a small number of posts">, few posts</span>}
          </span>
        </span>

        <ScoreScale
          score={model.latestScore}
          history={model.sparkline}
          muted={model.isStale}
          className="order-3 col-span-2 mt-3 h-8 lg:order-none lg:col-span-1 lg:mt-0 lg:h-full"
        />

        <span
          className={`text-right text-score ${model.isStale ? "opacity-60" : ""}`}
          style={{ color: vibe.color }}
        >
          {model.latestScore}
          <span className="sr-only"> out of 100</span>
        </span>

        <span className="order-4 mt-2 text-meta text-text-secondary lg:order-none lg:mt-0">
          {trendShort(model)}
          <span className="lg:sr-only">{trendSuffix(model)}</span>
        </span>

        <span className="hidden h-10 lg:block" aria-hidden="true">
          {model.sparkline.length > 1 && <Sparkline data={model.sparkline} accent={getModelAccent(model)} />}
        </span>

        <span className="order-5 mt-2 text-right text-meta text-text-secondary lg:order-none lg:mt-0 lg:text-left">
          {model.topComplaint ? (
            <>
              <span className="text-text-tertiary lg:sr-only">Top complaint: </span>
              {formatComplaintLabel(model.topComplaint)}
            </>
          ) : null}
        </span>
      </Link>
    </li>
  );
});
BoardRow.displayName = "BoardRow";

interface ScoreBoardProps {
  models: ModelWithVibes[];
  onHover: (slug: string, id: string) => void;
}

/** All tracked models on one scale, happiest first. */
const ScoreBoard = ({ models, onHover }: ScoreBoardProps) => {
  const ranked = [...models].sort((a, b) => b.latestScore - a.latestScore || a.name.localeCompare(b.name));

  return (
    <div>
      <BoardHeader />
      <ol className="divide-y divide-border border-b border-border">
        {ranked.map((model) => (
          <BoardRow key={model.id} model={model} onHover={onHover} />
        ))}
      </ol>
      <p className="mt-3 text-meta text-text-tertiary">Grey bars show each model's range over the last 10 days.</p>
    </div>
  );
};

/** Same row boxes as the loaded board, so nothing below it moves. */
export const ScoreBoardSkeleton = ({ rows = 4 }: { rows?: number }) => (
  <div role="status">
    <span className="sr-only">Loading model scores</span>
    <BoardHeader />
    <div className="divide-y divide-border border-b border-border" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`${ROW_GRID} items-center py-5 lg:min-h-[5.5rem] lg:py-0`}>
          <div>
            <Shimmer className="h-[27px] w-28" />
            <Shimmer className="mt-0.5 h-5 w-20" />
          </div>
          <Shimmer className="order-3 col-span-2 mt-3 h-8 lg:order-none lg:col-span-1 lg:mt-0 lg:h-2" />
          <Shimmer className="ml-auto h-11 w-14" />
          <Shimmer className="order-4 mt-2 h-5 w-28 lg:order-none lg:mt-0" />
          <Shimmer className="hidden h-8 w-full lg:block" />
          <Shimmer className="order-5 ml-auto mt-2 h-5 w-28 lg:order-none lg:ml-0 lg:mt-0" />
        </div>
      ))}
    </div>
    <Shimmer className="mt-3 h-5 w-72 max-w-full" />
  </div>
);

export default ScoreBoard;
