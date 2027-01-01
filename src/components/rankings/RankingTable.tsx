import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { controlPill } from "@/components/ControlPill";
import {
  answerFor,
  COLUMN_ORDER,
  effortLine,
  firstView,
  jobLabel,
  levelBands,
  rankBy,
  type PlacedModel,
  type Rankings,
  type SortKey,
} from "@/lib/rankings";
import { glideRows, GLIDE_ROW } from "./glide";
import { INLINE_LINK_CLASS } from "./link-class";
import RankingRow, { FIRST_SCORE_COLUMN, ROW_GRID, WIDE_GRID, type ScoreColumn } from "./RankingRow";
import { LevelStrips } from "./ScoreLane";
import { headAnswer, pickedAbout, pickedAnswer, pickedStatus } from "./table-copy";
import { laneScales, SCORE_COLUMNS } from "./table-scale";

// The place, the name and every column of scores and prices.
const TABLE_COLUMNS = FIRST_SCORE_COLUMN - 1 + COLUMN_ORDER.length;

const FOCUS_CLASS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

// Prices have no marks. Wide screens show the other columns' marks beside them.
const MarkKey = ({ by }: { by: SortKey }) => (
  <ul
    className={`order-3 mb-2 flex-wrap gap-x-5 gap-y-0.5 text-meta text-text-tertiary min-[1200px]:mb-4 min-[1200px]:flex min-[1200px]:gap-x-6 ${by === "price" ? "hidden" : "flex"}`}
    aria-label="How to read the marks"
  >
    <li className="inline-flex items-center gap-2">
      <span className="relative block h-3.5 w-7" aria-hidden="true">
        <span className="absolute inset-x-0 top-1 h-1.5 rounded-full bg-usual" />
        <span className="absolute inset-y-0 left-[13px] w-[3px] rounded-full bg-foreground" />
      </span>
      Score and margin of error
    </li>
    <li className="inline-flex items-center gap-2">
      <span className="block h-4 w-5 border-x border-border bg-secondary" aria-hidden="true" />
      Too close to call
    </li>
  </ul>
);

const PriceUnit = () => (
  <>In / out per 1M<span className="min-[1200px]:sr-only"> tokens</span></>
);

interface HeadProps {
  rankings: Rankings;
  by: SortKey;
  onPick: (key: SortKey) => void;
}

/** Column heads on wide screens, a picker with each job's answer on narrow ones. */
const TableHead = ({ rankings, by, onPick }: HeadProps) => (
  <thead role="rowgroup" className="order-1 block bg-background min-[1200px]:sticky min-[1200px]:top-16 min-[1200px]:z-10">
    <tr
      role="row"
      className={`relative mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4 min-[1200px]:mb-0 min-[1200px]:items-stretch min-[1200px]:gap-0 min-[1200px]:border-b min-[1200px]:border-border ${WIDE_GRID}`}
    >
      {/* Narrow screens don't show it, but a screen reader still needs every column's name. */}
      <th scope="col" role="columnheader" aria-colindex={1} colSpan={2} className="sr-only p-0 text-left text-label text-text-tertiary min-[1200px]:not-sr-only min-[1200px]:col-span-2 min-[1200px]:block min-[1200px]:pt-2.5">
        Model
      </th>
      {COLUMN_ORDER.map((key, index) => {
        const isPicked = key === by;
        const isPrice = key === "price";
        const hasLeader = !isPrice && answerFor(rankings, key).state === "clear";
        const sort = isPrice ? "ascending" : "descending";
        return (
          <th
            key={key}
            scope="col"
            role="columnheader"
            aria-colindex={index + FIRST_SCORE_COLUMN}
            aria-sort={isPicked ? sort : undefined}
            className={`p-0 min-[1200px]:col-span-1 ${isPrice ? "col-span-2" : ""}`}
          >
            <button
              type="button"
              aria-pressed={isPicked}
              onClick={() => onPick(key)}
              className={`relative h-full w-full rounded-md border px-2.5 py-[7px] text-left text-label transition-colors min-[1200px]:flex min-[1200px]:flex-col min-[1200px]:items-start min-[1200px]:justify-start min-[1200px]:rounded-none min-[1200px]:border-0 min-[1200px]:bg-transparent min-[1200px]:py-2.5 min-[1200px]:pl-3 min-[1200px]:pr-1 ${FOCUS_CLASS} ${
                isPrice ? "flex min-h-11 items-center gap-2 sm:block min-[1200px]:gap-0" : "block min-h-14"
              } ${
                isPicked
                  ? "border-foreground/20 bg-foreground/10 text-foreground min-[1200px]:after:absolute min-[1200px]:after:inset-x-0 min-[1200px]:after:-bottom-px min-[1200px]:after:h-0.5 min-[1200px]:after:bg-foreground"
                  : "border-border text-text-secondary hover:border-foreground/30 hover:text-foreground"
              }`}
            >
              <span className="flex items-center gap-[3px]">
                {jobLabel(key)}
                {isPicked && (
                  <svg viewBox="0 0 12 12" className="hidden h-3 w-3 shrink-0 min-[1200px]:block" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 4.75 6 7.75l3-3" />
                  </svg>
                )}
              </span>
              <span className="sr-only">, </span>
              <span
                className={`block text-meta ${isPicked ? "text-text-secondary" : "text-text-tertiary"} ${hasLeader ? "min-[1200px]:text-foreground" : "min-[1200px]:text-text-tertiary"}`}
              >
                {isPrice ? <PriceUnit /> : headAnswer(rankings, key)}
              </span>
            </button>
          </th>
        );
      })}
    </tr>
  </thead>
);

interface ExplainProps {
  rankings: Rankings;
  by: SortKey;
  shown: PlacedModel[];
}

/** What the picked column says, and what to know before trusting it. */
const ExplainRow = ({ rankings, by, shown }: ExplainProps) => {
  const effort = by === "price" ? null : effortLine(rankings, by, shown);
  return (
    <tr role="row" className="relative order-2 block bg-background min-[1200px]:border-b min-[1200px]:border-border">
      <td role="cell" colSpan={TABLE_COLUMNS} className="block p-0 pb-3 text-meta text-text-secondary min-[1200px]:pb-[11px] min-[1200px]:pt-2.5">
        <p className="max-w-[62ch] text-pretty min-[1200px]:max-w-[1000px]">
          <span className="text-foreground min-[1200px]:block">{pickedAnswer(rankings, by)} </span>
          {pickedAbout(by)}
          {effort && ` ${effort}`}
          {by === "ship_sense" && (
            <> <Link to="/benchmark" className={INLINE_LINK_CLASS}>See the Ship Sense benchmark</Link></>
          )}
        </p>
      </td>
    </tr>
  );
};

/** One layer under all the rows, so the strips hold still while rows re-sort. */
const StripLayer = ({ columns }: { columns: ScoreColumn[] }) => (
  <tr aria-hidden="true" className={`absolute inset-0 hidden min-[1200px]:grid ${WIDE_GRID}`}>
    <td />
    <td />
    {columns.map(({ job, scale, bands }) => (
      <td key={job} className="block py-0 pl-[62px] pr-2">
        <span className="relative block h-full">{scale && <LevelStrips scale={scale} bands={bands} />}</span>
      </td>
    ))}
  </tr>
);

/** Names the picked column on narrow screens, where its head has scrolled away. */
const PickedBar = ({ by }: { by: SortKey }) => (
  <tr
    aria-hidden="true"
    className={`sticky top-14 z-10 order-4 min-h-10 items-center border-b border-border bg-background sm:top-16 min-[1200px]:hidden ${ROW_GRID}`}
  >
    <td className="p-0 text-label text-foreground [grid-column:1/3]">{jobLabel(by)}</td>
    <td className="justify-self-end whitespace-nowrap p-0 text-meta text-text-tertiary [grid-column:3/5]">
      {by === "price" ? <PriceUnit /> : "Higher is better"}
    </td>
  </tr>
);

interface RankingTableProps {
  rankings: Rankings;
  by: SortKey;
  onPick: (key: SortKey) => void;
}

const RankingTable = ({ rankings, by, onPick }: RankingTableProps) => {
  const [view, setView] = useState<"short" | "all">("short");
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [status, setStatus] = useState("");
  const rows = useRef<HTMLTableSectionElement>(null);

  const columns = useMemo((): ScoreColumn[] => {
    const scales = laneScales(rankings);
    return SCORE_COLUMNS.map((job) => {
      const { state, level } = answerFor(rankings, job);
      return {
        job,
        scale: scales[job],
        // The strip means "too close to call", so a clear leader doesn't get one.
        bands: state === "close" ? levelBands(rankings, job) : [],
        level: new Set(level.map(({ model }) => model)),
      };
    });
  }, [rankings]);

  const shown = view === "all" ? rankBy(rankings, by) : firstView(rankings, by);
  const shortCount = firstView(rankings, by).length;

  const pick = (key: SortKey) => {
    if (key === by) {
      return;
    }
    glideRows(rows.current, () => {
      onPick(key);
      setStatus(pickedStatus(rankings, key));
    });
  };

  const toggleRow = (model: string) => {
    setOpened((current) => {
      const next = new Set(current);
      if (!next.delete(model)) {
        next.add(model);
      }
      return next;
    });
  };

  const showAll = () => {
    const known = new Set(shown.map(({ model }) => model.model));
    glideRows(rows.current, () => setView("all"));
    // Keyboard and screen reader users carry on at the first new row, not below the list.
    const added = [...(rows.current?.querySelectorAll(`[${GLIDE_ROW}]`) ?? [])]
      .find((row) => !known.has(row.getAttribute(GLIDE_ROW) ?? ""));
    added?.querySelector("button")?.focus({ preventScroll: true });
  };

  // The list shrinks above the button, so scroll by as much to keep it in place.
  const showFirst = (button: HTMLElement) => {
    const before = button.getBoundingClientRect().top;
    glideRows(rows.current, () => setView("short"));
    window.scrollBy({ top: button.getBoundingClientRect().top - before, behavior: "instant" });
  };

  return (
    <section aria-label="Scores by job" className="container flex flex-col pb-12 pt-7 min-[1200px]:block min-[1200px]:pt-10">
      <MarkKey by={by} />
      <table role="table" aria-colcount={TABLE_COLUMNS} className="contents min-[1200px]:block">
        <TableHead rankings={rankings} by={by} onPick={pick} />
        <tbody role="rowgroup" ref={rows} className="contents min-[1200px]:relative min-[1200px]:block">
          <StripLayer columns={columns} />
          <ExplainRow rankings={rankings} by={by} shown={shown} />
          <PickedBar by={by} />
          {shown.map((placed) => (
            <RankingRow
              key={placed.model.model}
              placed={placed}
              by={by}
              columns={columns}
              openState={opened.has(placed.model.model) ? "open" : "closed"}
              onToggle={toggleRow}
            />
          ))}
        </tbody>
      </table>
      <p role="status" className="sr-only">{status}</p>

      <div className="order-5 mt-5">
        {rankings.models.length > shortCount && (
          <button
            type="button"
            className={controlPill()}
            onClick={(event) => (view === "all" ? showFirst(event.currentTarget) : showAll())}
          >
            {view === "all" ? "Show fewer models" : `Show all ${rankings.models.length} models`}
          </button>
        )}
        <div className="mt-5 grid max-w-[72ch] gap-1 text-pretty text-meta text-text-tertiary">
          {rankings.launchLines.map((line) => <p key={line}>{line}</p>)}
          {rankings.notOpenLine && <p>{rankings.notOpenLine}</p>}
          <p>
            A model is listed once two public boards have scored it, if it places in the top 25 on any board here, Ship
            Sense included, or is a model Anthropic, OpenAI, Google or xAI still sells. It leaves when a newer version
            takes over. Open a row for each score's margin of error and the effort setting it was tested at.
          </p>
        </div>
      </div>
    </section>
  );
};

export default RankingTable;
