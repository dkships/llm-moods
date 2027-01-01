import type { ReactNode } from "react";
import { Shimmer } from "@/components/Skeletons";
import type { ModelWithVibes } from "@/hooks/useVibesData";
import { topicCellText } from "@/lib/compare";
import { formatPricePair, formatScore, jobLabel, type JobKey, type PairRow, type RankedModel } from "@/lib/rankings";
import type { ModelTopics } from "@/lib/topic-shares";
import { scoreDayText, usualText, weekPhrase } from "@/lib/vibe-copy";
import { getVibeStatus } from "@/lib/vibes";

export interface CompareSide {
  name: string;
  /** Undefined while scores load, or when they can't. */
  model: ModelWithVibes | undefined;
  topics: ModelTopics | undefined;
}

/** hidden: the data isn't available, so the rows are left out. */
export type RowState = "loading" | "ready" | "hidden";

interface CompareTableProps {
  sides: [CompareSide, CompareSide];
  /** One row per job; the two models in it can change from job to job. */
  jobs: PairRow[];
  scores: RowState;
  topics: RowState;
}

// Phones put each label on its own line above the two values.
const ROW_CLASS =
  "grid grid-cols-2 gap-x-4 gap-y-0.5 border-b border-border py-[11px] md:grid-cols-[13rem_1fr_1fr] md:items-start md:gap-x-6 md:py-2 lg:grid-cols-[18rem_1fr_1fr]";

const ScoreCell = ({ model }: { model: ModelWithVibes | undefined }) => {
  if (!model) {
    return <>No score yet</>;
  }
  return (
    <>
      <span className="font-bold" style={{ color: getVibeStatus(model.latestScore).color }}>{model.latestScore}</span>
      , {usualText(model).toLowerCase()}
      {/* From `md` the chart prints this beside the score. */}
      <span className="block text-meta text-text-tertiary md:hidden">{scoreDayText(model)}</span>
    </>
  );
};

const BestCell = ({ best, job }: { best: RankedModel | null; job: JobKey }) => {
  if (!best) {
    return <>Not scored yet</>;
  }
  return <><span className="font-medium">{best.model}</span>, {formatScore(job, best.readings[job]!.score)}</>;
};

const PriceCell = ({ best }: { best: RankedModel | null }) => {
  if (!best) {
    return <>No list price</>;
  }
  return <><span className="font-medium">{best.model}</span>, {best.price ? formatPricePair(best.price) : "no list price"}</>;
};

interface RowSpec {
  key: string;
  label: ReactNode;
  state: RowState;
  /** Height of the loading box; one line of text unless told otherwise. */
  loadingClass?: string;
  cell: (side: CompareSide, index: 0 | 1) => ReactNode;
}

const ONE_LINE = "h-[25.5px]";
// Takes a second line only on the narrowest phones.
const SHORT_LINES = "h-[51px] min-[360px]:h-[25.5px]";
// Most complaints take a second line on a phone.
const COMPLAINT_LINES = "h-[51px] md:h-[25.5px]";
// On a phone a line under the score says which day it is from.
const SCORE_LINES = "h-[65.5px] min-[360px]:h-[45.5px] md:h-[25.5px]";

// "General ability, too close to call": the verdict sits with the job's name.
function jobRow({ job, first, second, verdict }: PairRow): RowSpec {
  return {
    key: job,
    label: (
      <>
        {jobLabel(job)}{job === "ship_sense" && ", on Ship Sense"}
        {verdict && <span className="text-text-secondary">, {verdict}</span>}
      </>
    ),
    state: "ready",
    cell: (_side, index) => <BestCell best={index === 0 ? first : second} job={job} />,
  };
}

function rowSpecs({ jobs, scores, topics }: Omit<CompareTableProps, "sides">): RowSpec[] {
  const [general] = jobs;
  return [
    {
      key: "score",
      label: "Latest score, out of 100",
      state: scores,
      loadingClass: SCORE_LINES,
      cell: ({ model }) => <ScoreCell model={model} />,
    },
    {
      key: "week",
      label: "Past 7 days, against the four weeks before",
      state: scores,
      loadingClass: SHORT_LINES,
      cell: ({ model }) => weekPhrase(model?.week ?? null),
    },
    {
      key: "likes",
      label: "What people like most, past 7 days",
      state: topics,
      loadingClass: SHORT_LINES,
      cell: (side) => topicCellText(side.topics?.positive),
    },
    {
      key: "complaint",
      label: "Top complaint, past 7 days",
      state: topics,
      loadingClass: COMPLAINT_LINES,
      cell: (side) => topicCellText(side.topics?.negative),
    },
    ...jobs.map(jobRow),
    {
      key: "price",
      label: "API price per million tokens",
      state: "ready",
      cell: (_side, index) => <PriceCell best={index === 0 ? general.first : general.second} />,
    },
  ];
}

const CompareRow = ({ row, sides }: { row: RowSpec; sides: CompareTableProps["sides"] }) => (
  <div role="row" className={ROW_CLASS}>
    {/* 3px puts the smaller label on the value's baseline. */}
    <div role="rowheader" className="col-span-full text-meta text-text-tertiary md:col-auto md:pt-[3px]">{row.label}</div>
    {sides.map((side, index) => (
      <div key={side.name} role="cell" className="min-w-0 text-body text-foreground [overflow-wrap:break-word]">
        {row.state === "loading"
          ? <Shimmer className={`max-w-32 ${row.loadingClass ?? ONE_LINE}`} />
          : row.cell(side, index === 0 ? 0 : 1)}
      </div>
    ))}
  </div>
);

/** One row per question, one column per model. */
const CompareTable = ({ sides, ...rows }: CompareTableProps) => (
  <div role="table" aria-label={`${sides[0].name} and ${sides[1].name} side by side`} className="mt-6">
    <div role="row" className={`${ROW_CLASS} pb-2 pt-0 md:pb-1.5 md:pt-0`}>
      <div role="columnheader" className="hidden md:block"><span className="sr-only">Measure</span></div>
      {sides.map(({ name }) => (
        <div key={name} role="columnheader" className="text-section text-foreground">{name}</div>
      ))}
    </div>
    {rowSpecs(rows)
      .filter(({ state }) => state !== "hidden")
      .map((row) => <CompareRow key={row.key} row={row} sides={sides} />)}
  </div>
);

export default CompareTable;
