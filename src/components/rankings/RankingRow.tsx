import type { CSSProperties, MouseEvent } from "react";
import {
  formatPrice,
  formatPricePair,
  formatScore,
  jobLabel,
  type JobKey,
  type LevelBand,
  type PlacedModel,
  type RankedModel,
  type SortKey,
} from "@/lib/rankings";
import { GLIDE_ROW } from "./glide";
import ScoreLane from "./ScoreLane";
import { modelFacts, readingDetails, rowPrice } from "./table-copy";
import type { LaneScale } from "./table-scale";

/*
 * One set of markup for every width. From 1200px a row is a grid line with all
 * the columns. Below that it shows only the picked column, and opening the row
 * reveals the others underneath:
 *
 *   1  Claude Opus 5.6      --|--   176.5  +
 *      Anthropic
 *      170.8 to 182.8                          <- opened
 *      Building web apps      -|-   1,914
 */
export const ROW_GRID =
  "grid grid-cols-[20px_minmax(0,1fr)_84px_46px_12px] gap-x-2.5 max-[360px]:grid-cols-[18px_minmax(0,1fr)_52px_46px_12px] max-[360px]:gap-x-2 sm:grid-cols-[28px_minmax(0,11fr)_minmax(0,14fr)_56px_16px] sm:gap-x-4";
export const WIDE_GRID =
  "min-[1200px]:grid-cols-[28px_minmax(0,168px)_repeat(6,minmax(0,1fr))_108px_16px] min-[1200px]:gap-x-0";

// Each column takes two grid lines in an opened row on a narrow screen: one for
// its score, one for the details. The picked column keeps line 1, beside the name.
const FIRST_OPEN_LINE = 4;
const LINES_PER_COLUMN = 3;

/** Counted from 1: the place and the name come before it. Narrow rows leave columns out, so cells say which one they are. */
export const FIRST_SCORE_COLUMN = 3;

const CELL_CLASS =
  "p-0 min-[1200px]:grid min-[1200px]:grid-cols-[50px_minmax(0,1fr)] min-[1200px]:grid-rows-[55px_auto] min-[1200px]:items-center min-[1200px]:pl-3 min-[1200px]:pr-2";
const WIDE_VALUE_CLASS =
  "[grid-column:3/5] [grid-row:var(--line)] whitespace-nowrap text-right min-[1200px]:relative min-[1200px]:[grid-column:1/-1] min-[1200px]:[grid-row:1] min-[1200px]:text-left";

export interface ScoreColumn {
  job: JobKey;
  /** Undefined when no listed model has a score here. */
  scale: LaneScale | undefined;
  bands: LevelBand[];
  /** Names of the leader and everyone too close to it to call. */
  level: Set<string>;
}

interface CellProps {
  model: RankedModel;
  columnIndex: number;
  view: "picked" | "opened" | "closed";
  line: number;
}

function cellProps({ view, line, columnIndex }: CellProps) {
  return {
    role: "cell",
    "aria-colindex": columnIndex,
    className: `${view === "closed" ? "hidden" : "contents"} ${CELL_CLASS} text-meta text-text-tertiary`,
    style: { "--line": view === "picked" ? 1 : line } as CSSProperties,
  };
}

const CellLabel = ({ column, view }: { column: SortKey; view: CellProps["view"] }) =>
  view === "picked" ? <span className="sr-only">{jobLabel(column)}: </span> : (
    <span className="pt-2.5 text-text-secondary [grid-column:2] [grid-row:var(--line)] min-[1200px]:hidden">
      {jobLabel(column)}
    </span>
  );

const ScoreCell = ({ column, isOpen, ...cell }: CellProps & { column: ScoreColumn; isOpen: boolean }) => {
  const { job, scale, bands, level } = column;
  const reading = cell.model.readings[job];
  const isPicked = cell.view === "picked";
  const isLevel = level.has(cell.model.model);
  const narrowGap = isPicked ? "" : "pt-2.5 min-[1200px]:pt-0";

  if (!reading || !scale) {
    return (
      <td {...cellProps(cell)}>
        <CellLabel column={job} view={cell.view} />
        <span className={`${WIDE_VALUE_CLASS} ${narrowGap}`}>No score yet</span>
      </td>
    );
  }

  const tone = isLevel ? "text-foreground" : isPicked ? "text-text-secondary" : "";
  const details = isOpen ? readingDetails(job, reading) : [];
  return (
    <td {...cellProps(cell)}>
      <CellLabel column={job} view={cell.view} />
      <span
        className={`text-right tabular-nums [grid-column:4] [grid-row:var(--line)] min-[1200px]:text-left min-[1200px]:[grid-column:1] min-[1200px]:[grid-row:1] ${isPicked ? "text-body" : ""} ${tone} ${narrowGap}`}
      >
        <span className={isLevel ? "font-medium" : ""}>{formatScore(job, reading.score)}</span>
        {isLevel && <span className="sr-only">{level.size > 1 ? ", too close to call" : ", a clear lead"}</span>}
      </span>
      <ScoreLane
        scale={scale}
        bands={bands}
        reading={reading}
        isLevel={isLevel}
        className={`[grid-column:3] [grid-row:var(--line)] min-[1200px]:[--mid:27.5px] min-[1200px]:[grid-column:2] min-[1200px]:[grid-row:1/3] ${isPicked ? "[--mid:50%]" : "[--mid:calc(50%+5px)]"}`}
      />
      {details.length > 0 && (
        <span className="tabular-nums [grid-column:2/5] [grid-row:calc(var(--line)+1)] min-[1200px]:relative min-[1200px]:-mt-2 min-[1200px]:self-start min-[1200px]:pb-3.5 min-[1200px]:[grid-column:1/-1] min-[1200px]:[grid-row:2]">
          {details.map((detail, index) => (
            <span key={detail} className="min-[1200px]:block">
              {index > 0 && <span className="min-[1200px]:hidden">, </span>}
              {detail}
            </span>
          ))}
        </span>
      )}
    </td>
  );
};

const PriceCell = (cell: CellProps) => {
  const { price } = cell.model;
  const tone = price && cell.view === "picked" ? "text-foreground" : "";
  return (
    <td {...cellProps(cell)}>
      <CellLabel column="price" view={cell.view} />
      <span className={`tabular-nums ${WIDE_VALUE_CLASS} ${tone} ${cell.view === "picked" ? "" : "pt-2.5 min-[1200px]:pt-0"}`}>
        {price ? (
          <>
            <span aria-hidden="true">{formatPrice(price.priceIn)} / {formatPrice(price.priceOut)}</span>
            <span className="sr-only">{formatPricePair(price)}</span>
          </>
        ) : "No list price"}
      </span>
    </td>
  );
};

interface RankingRowProps {
  placed: PlacedModel;
  by: SortKey;
  columns: ScoreColumn[];
  openState: "open" | "closed";
  onToggle: (model: string) => void;
}

const RankingRow = ({ placed: { model, place }, by, columns, openState, onToggle }: RankingRowProps) => {
  const isOpen = openState === "open";
  const viewOf = (key: SortKey) => (key === by ? "picked" : isOpen ? "opened" : "closed");
  const lineOf = (index: number) => FIRST_OPEN_LINE + index * LINES_PER_COLUMN;
  const facts = isOpen ? modelFacts(model) : "";
  const cost = rowPrice(model, by);

  // The whole row opens it. The name is the real button, for keyboards and
  // screen readers, and its clicks arrive here too.
  const toggle = (event: MouseEvent) => {
    const isSelectingText = event.detail > 0 && window.getSelection()?.type === "Range";
    if (!isSelectingText) {
      onToggle(model.model);
    }
  };

  return (
    <tr
      role="row"
      {...{ [GLIDE_ROW]: model.model }}
      onClick={toggle}
      className={`group relative order-4 min-h-[60px] cursor-pointer items-center border-b border-border [@media(hover:hover)]:hover:bg-secondary/30 min-[1200px]:min-h-14 min-[1200px]:items-stretch ${ROW_GRID} ${WIDE_GRID}`}
    >
      <td role="cell" aria-colindex={1} className="p-0 text-meta tabular-nums text-text-tertiary [grid-column:1] [grid-row:1] min-[1200px]:pt-[18px]">
        {place}
      </td>
      <th scope="row" role="rowheader" aria-colindex={2} className="p-0 pb-[9px] pt-[7px] text-left text-body [grid-column:2] [grid-row:1] min-[1200px]:pb-[7px]">
        <button
          type="button"
          aria-expanded={isOpen}
          // Clears the sticky column heads when reached with Shift+Tab.
          className="-ml-1.5 block min-h-11 w-full scroll-mt-12 rounded-md min-[1200px]:scroll-mt-24 pl-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <span className="block font-medium leading-[22px] text-foreground">{model.model}</span>
          <span className="block text-meta text-text-tertiary">
            {model.vendor}
            {cost && <span className="min-[1200px]:hidden">, <span className="whitespace-nowrap">{cost}</span></span>}
          </span>
        </button>
      </th>
      {columns.map((column, index) => (
        <ScoreCell key={column.job} column={column} model={model} view={viewOf(column.job)} line={lineOf(index)} columnIndex={FIRST_SCORE_COLUMN + index} isOpen={isOpen} />
      ))}
      <PriceCell model={model} view={viewOf("price")} line={lineOf(columns.length)} columnIndex={FIRST_SCORE_COLUMN + columns.length} />
      {/* Sits under the name on wide screens, and ends the list on narrow ones. */}
      {facts && (
        <td
          role="cell"
          className="pointer-events-none p-0 pb-4 pt-2.5 text-meta text-text-tertiary [grid-column:2/5] [grid-row:90] min-[1200px]:pb-3.5 min-[1200px]:pt-[55px] min-[1200px]:[grid-column:2] min-[1200px]:[grid-row:1]"
        >
          {facts}
        </td>
      )}
      <td
        role="cell"
        aria-hidden="true"
        className="justify-self-end p-0 text-text-tertiary [grid-column:5] [grid-row:1] group-hover:text-foreground min-[1200px]:pt-[22px] min-[1200px]:[grid-column:10]"
      >
        <svg viewBox="0 0 12 12" width="12" height="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M0.75 6h10.5" />
          <path d="M6 0.75v10.5" className={`origin-center transition-transform duration-200 ${isOpen ? "rotate-90" : ""}`} />
        </svg>
      </td>
    </tr>
  );
};

export default RankingRow;
