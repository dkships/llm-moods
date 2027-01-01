import { ChevronRight } from "lucide-react";
import { memo } from "react";
import { Link } from "react-router-dom";
import ScoreScale, { ScaleHeader } from "@/components/ScoreScale";
import { Shimmer } from "@/components/Skeletons";
import type { ModelWithVibes } from "@/hooks/useVibesData";
import { leadTopicText, type TopicsByModel } from "@/lib/topic-shares";
import { boardLine } from "@/lib/vibe-copy";
import { getVibeStatus } from "@/lib/vibes";

// Phones stack name + score, scale, then complaint. From `lg` every model is one
// line of a shared plot, so the four scores compare at a glance.
// The first column never gets narrower than "ChatGPT", even at 320px, and on
// one line holds "8 above usual so far today".
const ROW_GRID =
  "grid grid-cols-[minmax(6.25rem,1fr)_auto] gap-x-2 sm:gap-x-4 lg:grid-cols-[11.5rem_minmax(0,1fr)_3.75rem_11rem] lg:gap-x-7";

const BoardHeader = () => (
  <div className={`${ROW_GRID} border-b border-border pb-2 text-meta text-text-tertiary`} aria-hidden="true">
    <span className="hidden lg:block" />
    <ScaleHeader className="col-span-2 lg:col-span-1" />
    <span className="hidden text-right lg:block">Score</span>
    <span className="hidden lg:block">Top complaint</span>
  </div>
);

const BoardNote = () => (
  <p className="mt-3 text-meta text-text-tertiary">
    Usual is a model's average over the four weeks before the past 7 days. The grey bar runs from there to its latest
    score. A hollow marker means today isn't finished.
  </p>
);

interface BoardRowProps {
  model: ModelWithVibes;
  /** null when there are too few complaints to name one, or none sorted yet. */
  topComplaint: string | null;
  onHover: (id: string) => void;
}

const BoardRow = memo(({ model, topComplaint, onHover }: BoardRowProps) => {
  const vibe = getVibeStatus(model.latestScore);
  const line = boardLine(model);
  const isThin = model.scoreBasisStatus === "thin_sample";

  return (
    <li>
      <Link
        to={`/model/${model.slug}`}
        onMouseEnter={() => onHover(model.id)}
        className={`${ROW_GRID} group items-center py-5 transition-colors hover:bg-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:min-h-[5.5rem] lg:py-0`}
      >
        <span className="min-w-0">
          <span className="flex items-center gap-1 text-section text-foreground">
            <span className="truncate underline-offset-4 group-hover:underline">{model.name}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-text-tertiary group-hover:text-foreground" aria-hidden="true" />
          </span>
          <span className={`mt-0.5 block text-meta ${line.isNotable ? "font-medium text-foreground" : "text-text-secondary"}`}>
            {/* The marker's color and position show the zone to everyone else. */}
            <span className="sr-only">{vibe.label}, </span>
            {line.text}
            {isThin && <span title="Today's score rests on a small number of posts">, few posts</span>}
          </span>
        </span>

        <ScoreScale
          score={model.latestScore}
          usual={model.usualScore}
          muted={model.isStale}
          day={model.isScoreToday ? "open" : "over"}
          className="order-3 col-span-2 mt-3 h-8 lg:order-none lg:col-span-1 lg:mt-0 lg:h-full"
        />

        <span
          className={`text-right text-score ${model.isStale ? "opacity-80" : ""}`}
          style={{ color: vibe.color }}
        >
          {model.latestScore}
          <span className="sr-only"> out of 100</span>
        </span>

        {/* Holds its line while empty, because topics can arrive after the scores. */}
        <span className="order-4 col-span-2 mt-2 min-h-5 text-meta text-text-secondary lg:order-none lg:col-span-1 lg:mt-0">
          {topComplaint && (
            <>
              <span className="text-text-tertiary lg:sr-only">Top complaint: </span>
              {topComplaint}
            </>
          )}
        </span>
      </Link>
    </li>
  );
});
BoardRow.displayName = "BoardRow";

interface ScoreBoardProps {
  models: ModelWithVibes[];
  /** The past week's topics. Missing while they load, null on a database without them. */
  topics: TopicsByModel | null | undefined;
  onHover: (id: string) => void;
}

/** All tracked models on one scale, happiest first. */
const ScoreBoard = ({ models, topics, onHover }: ScoreBoardProps) => {
  const ranked = [...models].sort((a, b) => b.latestScore - a.latestScore || a.name.localeCompare(b.name));

  return (
    <div>
      <BoardHeader />
      <ol className="divide-y divide-border border-b border-border">
        {ranked.map((model) => (
          <BoardRow
            key={model.id}
            model={model}
            topComplaint={leadTopicText(topics?.[model.slug]?.negative)}
            onHover={onHover}
          />
        ))}
      </ol>
      <BoardNote />
    </div>
  );
};

const SKELETON_ROWS = 4;

/** Same row boxes as the loaded board, so nothing below it moves. */
export const ScoreBoardSkeleton = () => (
  <div role="status">
    <span className="sr-only">Loading model scores</span>
    <BoardHeader />
    <div className="divide-y divide-border border-b border-border" aria-hidden="true">
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <div key={i}>
          <div className={`${ROW_GRID} items-center py-5 lg:min-h-[5.5rem] lg:py-0`}>
            <div>
              <Shimmer className="h-[27px] w-28" />
              <Shimmer className="mt-0.5 h-5 w-20" />
            </div>
            <Shimmer className="order-3 col-span-2 mt-3 h-8 lg:order-none lg:col-span-1 lg:mt-0 lg:h-2" />
            <Shimmer className="ml-auto h-11 w-14" />
            <Shimmer className="order-4 col-span-2 mt-2 h-5 w-40 lg:order-none lg:col-span-1 lg:mt-0 lg:w-36" />
          </div>
        </div>
      ))}
    </div>
    <BoardNote />
  </div>
);

export default ScoreBoard;
