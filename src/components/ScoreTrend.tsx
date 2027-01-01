/**
 * Daily scores that run into today's place on the upright 0-100 scale, with the
 * score printed beside it.
 *
 *   Good  |            Opus 5.6 launch    ┃
 *     65 -|-------------------:-----------┃-
 *   Mixed | Usual 58 - - ~~/\~:~~\_/~~~...◯  54
 *     40 -|-------------------:-----------┃-  So far today, 34 posts
 *   Bad   |                               ┃
 *          Dec 4     Dec 11     Dec 18  Today
 *
 * The frame is plain HTML placed in percents, so the static page already has
 * it. TrendDrawing adds the lines once the plot has been measured.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode, RefObject } from "react";
import { Shimmer } from "@/components/Skeletons";
import TrendDrawing, { TrendCursor } from "@/components/model/TrendDrawing";
import type { VendorEvent } from "@/data/vendor-events";
import {
  DEFAULT_RANGE, buildPlot, dayName, depthOf, launchMarks, scoreRange, trendDays, trendSummary,
  type LaunchMark, type Plot, type PlotSize, type ScoreRange, type TrendLayout, type TrendSeries,
} from "@/lib/score-trend";
import { BAD_VIBES_MAX, MIXED_VIBES_MAX } from "@/lib/vibe-scale";
import { getVibeStatus } from "@/lib/vibes";

export type { TrendPoint, TrendSeries } from "@/lib/score-trend";

interface ScoreTrendProps {
  /** One model, or two to compare. The first is drawn solid and bright, the second dashed and dimmer. */
  series: TrendSeries[];
  days: 7 | 30;
  /** Dashed line across the chart. Like the launches, only drawn for a single model. */
  usual?: number | null;
  events?: VendorEvent[];
  isLoading: boolean;
}

const NO_EVENTS: VendorEvent[] = [];

// The chart gives up height first, so the lists under it stay above the fold.
// A page with more or less around it sets --trend-h.
const HOST_CLASS =
  "relative h-[236px] rounded-md md:h-[var(--trend-h,clamp(212px,calc(100svh-592px),360px))]";

// Insets of the plot. Its right edge is the scale; words and scores sit outside.
const PLOT_CLASS: Record<TrendLayout, string> = {
  one: "absolute bottom-7 left-0 right-14 top-2.5 md:left-[52px] md:right-[184px]",
  two: "absolute bottom-7 left-0 right-14 top-2.5 md:left-[52px] md:right-[240px]",
};

const percent = (share: number): string => `${share * 100}%`;

// Left of the plot on wide screens, right of the scale on phones.
const ZONE_WORD_CLASS =
  "absolute left-full ml-[18px] -translate-y-1/2 text-meta text-text-tertiary md:-left-[52px] md:ml-0";

// Two models print their names where the lines start on a phone.
const ZONE_LINE_START: Record<TrendLayout, string> = { one: "left-0", two: "left-[62px] md:left-0" };

interface FrameProps {
  range: ScoreRange;
  layout: TrendLayout;
}

/** Zone names, the two zone lines and the scale itself. */
const Frame = ({ range, layout }: FrameProps) => {
  const words: [string, number][] = [
    ["Good", (MIXED_VIBES_MAX + range.high) / 2],
    [String(MIXED_VIBES_MAX), MIXED_VIBES_MAX],
    ["Mixed", (BAD_VIBES_MAX + MIXED_VIBES_MAX) / 2],
    [String(BAD_VIBES_MAX), BAD_VIBES_MAX],
    ["Bad", (range.low + BAD_VIBES_MAX) / 2],
  ];

  return (
    <div aria-hidden="true">
      {[BAD_VIBES_MAX, MIXED_VIBES_MAX].map((bound) => (
        <span
          key={bound}
          className={`absolute -right-2.5 h-px bg-track/80 ${ZONE_LINE_START[layout]}`}
          style={{ top: percent(depthOf(bound, range)) }}
        />
      ))}
      {words.map(([word, score]) => (
        <span key={word} className={ZONE_WORD_CLASS} style={{ top: percent(depthOf(score, range)) }}>{word}</span>
      ))}
      {/* It fades out because the scale carries on to 0 and 100. */}
      <span className="absolute -bottom-0.5 -right-[1.5px] -top-1.5 w-[3px] bg-[linear-gradient(transparent,hsl(var(--border))_12%,hsl(var(--border))_88%,transparent)]" />
    </div>
  );
};

// Half the height of one of two scores, and the least space between them.
const HALF_LABEL_PX = 26;
const LABEL_SPACING_PX = 60;
// Puts the middle of the numeral, not of the whole label, level with the marker.
const NUMERAL_SHIFT_PX = 13;

// Level with its own marker, but never on top of the other score.
function labelTop(score: number, other: number | null, range: ScoreRange, isUpper: boolean): string {
  const at = percent(depthOf(score, range));
  if (other === null) {
    return `clamp(40px, calc(${at} + ${NUMERAL_SHIFT_PX}px), calc(100% - 30px))`;
  }

  const middle = percent(depthOf((score + other) / 2, range));
  const half = LABEL_SPACING_PX / 2;
  const far = HALF_LABEL_PX + LABEL_SPACING_PX;
  return isUpper
    ? `clamp(${HALF_LABEL_PX}px, min(${at}, calc(${middle} - ${half}px)), calc(100% - ${far}px))`
    : `clamp(${far}px, max(${at}, calc(${middle} + ${half}px)), calc(100% - ${HALF_LABEL_PX}px))`;
}

const END_LABEL_CLASS = "absolute left-full -translate-y-1/2 whitespace-nowrap";

/** The scores beside the scale, on wide screens. Screen readers get them from the chart's label. */
const EndLabels = ({ series, range }: { series: TrendSeries[]; range: ScoreRange }) => {
  if (series.length === 1) {
    const [{ latestScore, caption }] = series;
    return latestScore !== null && (
      <div aria-hidden="true" className={`${END_LABEL_CLASS} hidden pl-7 md:block`} style={{ top: labelTop(latestScore, null, range, true) }}>
        <p className="-ml-[3px] text-score-xl" style={{ color: getVibeStatus(latestScore).color }}>{latestScore}</p>
        <p className="mt-1.5 text-meta text-text-tertiary">{caption}</p>
      </div>
    );
  }

  return series.map(({ slug, name, latestScore, caption }, i) => {
    if (latestScore === null) {
      return null;
    }
    const other = series[1 - i].latestScore;
    const isUpper = other !== null && (latestScore > other || (latestScore === other && i === 0));
    return (
      <div key={slug} aria-hidden="true" className={`${END_LABEL_CLASS} hidden items-center gap-3 pl-[26px] md:flex`} style={{ top: labelTop(latestScore, other, range, isUpper) }}>
        <p className="text-score" style={{ color: getVibeStatus(latestScore).color }}>{latestScore}</p>
        <div>
          <p className={`text-section ${i === 0 ? "text-foreground" : "text-muted-foreground"}`}>{name}</p>
          <p className="text-meta text-text-tertiary">{caption}</p>
        </div>
      </div>
    );
  });
};

/** The chart's box without any scores: while they load, or when there are none. */
const EmptyTrend = ({ layout, children }: { layout: TrendLayout; children: ReactNode }) => (
  <div className={HOST_CLASS}>
    <div className={PLOT_CLASS[layout]}>
      <Frame range={DEFAULT_RANGE} layout={layout} />
      {children}
    </div>
  </div>
);

function usePlotSize(ref: RefObject<HTMLElement>): PlotSize | null {
  const [size, setSize] = useState<PlotSize | null>(null);
  useLayoutEffect(() => {
    const plot = ref.current;
    if (!plot) {
      return;
    }
    const measure = () => setSize(plot.clientWidth > 0
      // The plot is only inset on the left where the zone names stand there.
      ? { width: plot.clientWidth, height: plot.clientHeight, isWide: plot.offsetLeft > 0 }
      : null);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(plot);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

// A tapped day stays open until the next tap lands somewhere else.
function useTapOutside(ref: RefObject<HTMLElement>, isOpen: boolean, close: () => void) {
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const dismiss = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) {
        close();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [ref, isOpen, close]);
}

const TOOLTIP_OFFSET_PX = 14;
// Starts below the top row of launch names.
const TOOLTIP_TOP_PX = 18;

// Beside the day, toward the roomier side, and clear of the lines it describes.
function tooltipStyle(date: string, scores: number[], plot: Plot): CSSProperties {
  const x = plot.x(date);
  const ys = scores.map(plot.y);
  const isRoomAbove = Math.min(...ys) > plot.height - Math.max(...ys);
  return {
    ...(x < plot.width / 2 ? { left: x + TOOLTIP_OFFSET_PX } : { right: plot.width - x + TOOLTIP_OFFSET_PX }),
    ...(isRoomAbove ? { top: TOOLTIP_TOP_PX } : { bottom: 0 }),
  };
}

interface DayTooltipProps {
  date: string;
  series: TrendSeries[];
  marks: LaunchMark[];
  plot: Plot;
}

const DayTooltip = ({ date, series, marks, plot }: DayTooltipProps) => {
  const readings = series.map(({ slug, name, points }) => ({ slug, name, point: points.find((point) => point.date === date) }));
  const scores = readings.flatMap(({ point }) => (point ? [point.score] : []));
  const launch = marks.find((mark) => mark.date === date);
  const day = dayName(date, series);

  return (
    <div
      className="pointer-events-none absolute z-10 w-max max-w-[min(240px,45%)] rounded-lg border border-border bg-card px-3 py-2 text-meta text-text-secondary shadow-[var(--shadow-elevated)]"
      style={tooltipStyle(date, scores, plot)}
    >
      <p className="text-text-tertiary">{day === "Today" ? "Today so far" : day}</p>
      {readings.map(({ slug, name, point }) => (
        <p key={slug} className="text-label text-foreground">
          {series.length === 1 ? "Score" : name} {point ? point.score : "has no score"}
        </p>
      ))}
      {readings.some(({ point }) => point?.isCarried) && <p>No new posts, so this repeats the day before</p>}
      {launch && <p>{launch.names} launch</p>}
    </div>
  );
};

interface LoadedTrendProps {
  series: TrendSeries[];
  days: 7 | 30;
  dates: string[];
  usual: number | null;
  events: VendorEvent[];
  layout: TrendLayout;
}

// How far outside the days the pointer still counts.
const POINTER_SLACK_PX = 14;

const LoadedTrend = ({ series, days, dates, usual, events, layout }: LoadedTrendProps) => {
  const host = useRef<HTMLDivElement>(null);
  const plotBox = useRef<HTMLDivElement>(null);
  const size = usePlotSize(plotBox);
  const [chosenDate, setChosenDate] = useState<string | null>(null);

  const range = useMemo(
    () => scoreRange([
      ...series.flatMap(({ points }) => points.filter(({ date }) => dates.includes(date)).map(({ score }) => score)),
      ...(usual === null ? [] : [usual]),
    ]),
    [series, dates, usual],
  );
  const plot = useMemo(() => size && buildPlot(size, dates, range, layout), [size, dates, range, layout]);
  const marks = useMemo(() => launchMarks(events, dates), [events, dates]);

  // A range switch can leave the reader on a day that is no longer drawn.
  const active = chosenDate !== null && dates.includes(chosenDate) ? chosenDate : null;
  const close = useMemo(() => () => setChosenDate(null), []);
  useTapOutside(host, active !== null, close);

  const readDayAt = (event: PointerEvent) => {
    if (!plot || !plotBox.current) {
      return;
    }
    const x = event.clientX - plotBox.current.getBoundingClientRect().left;
    if (x < plot.firstX - POINTER_SLACK_PX || x > plot.width + POINTER_SLACK_PX) {
      close();
      return;
    }
    setChosenDate(dates.reduce((best, date) => (Math.abs(plot.x(date) - x) < Math.abs(plot.x(best) - x) ? date : best)));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      close();
      return;
    }
    const last = dates.length - 1;
    const at = active === null ? last : dates.indexOf(active);
    const target = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last }[event.key];
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    setChosenDate(dates[Math.min(Math.max(target, 0), last)]);
  };

  return (
    <div
      ref={host}
      role="group"
      aria-label={trendSummary(series, days, usual)}
      tabIndex={0}
      // pan-y: a sideways drag reads the days, a vertical one scrolls the page.
      className={`${HOST_CLASS} touch-pan-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background`}
      onPointerDown={readDayAt}
      onPointerMove={readDayAt}
      onPointerLeave={(event) => event.pointerType === "mouse" && close()}
      onPointerCancel={close}
      onFocus={(event) => event.currentTarget.matches(":focus-visible") && setChosenDate(dates[dates.length - 1])}
      onBlur={close}
      onKeyDown={onKeyDown}
    >
      <div ref={plotBox} className={PLOT_CLASS[layout]}>
        <Frame range={range} layout={layout} />
        {plot && (
          <svg width={plot.width} height={plot.height} className="absolute inset-0 overflow-visible" aria-hidden="true">
            <TrendDrawing series={series} plot={plot} usual={usual} marks={marks} />
            {active !== null && <TrendCursor date={active} series={series} plot={plot} />}
          </svg>
        )}
        <EndLabels series={series} range={range} />
        {/* Read whole: otherwise only the digits that changed are heard. */}
        <div aria-live="polite" aria-atomic="true">
          {active !== null && plot && <DayTooltip date={active} series={series} marks={marks} plot={plot} />}
        </div>
      </div>
    </div>
  );
};

const ScoreTrend = ({ series, days, usual = null, events = NO_EVENTS, isLoading }: ScoreTrendProps) => {
  const layout: TrendLayout = series.length > 1 ? "two" : "one";
  const dates = useMemo(() => trendDays(series, days), [series, days]);

  if (isLoading) {
    return (
      <EmptyTrend layout={layout}>
        <div className="absolute left-full top-1/2 hidden -translate-y-1/2 pl-7 md:block" aria-hidden="true">
          <Shimmer className={layout === "one" ? "h-[98px] w-32" : "h-[104px] w-44"} />
        </div>
        <p className="sr-only" role="status">Loading daily scores</p>
      </EmptyTrend>
    );
  }

  if (dates.length === 0) {
    return (
      <EmptyTrend layout={layout}>
        <p className="absolute inset-x-4 top-1/2 -translate-y-1/2 text-center text-body text-text-secondary">
          No scores in the past {days} days.
        </p>
      </EmptyTrend>
    );
  }

  const isSingle = layout === "one";
  return (
    <LoadedTrend
      // The two layouts inset the plot differently, so each is measured afresh.
      key={layout}
      series={series}
      days={days}
      dates={dates}
      usual={isSingle ? usual : null}
      events={isSingle ? events : NO_EVENTS}
      layout={layout}
    />
  );
};

export default ScoreTrend;
