/** The part of ScoreTrend that needs pixels: lines, markers, launches and dates, inside an svg the size of the plot. */

import { memo, useEffect, useRef } from "react";
import { monotonePath } from "@/lib/monotone-path";
import {
  dayName, placeLaunchLabels, tickDays, trendRuns,
  type LaunchMark, type Plot, type TrendPoint, type TrendSeries,
} from "@/lib/score-trend";
import { BAD_VIBES_MAX, MIXED_VIBES_MAX } from "@/lib/vibe-scale";
import { getVibeStatus } from "@/lib/vibes";

const SERIES_INK = ["hsl(var(--foreground))", "hsl(var(--muted-foreground))"];
const SERIES_DASH = [undefined, "7 5"];
const NEUTRAL_LINE = "hsl(var(--track))";
const BACKGROUND = "hsl(var(--background))";

const LONE_DOT_RADIUS = 2.5;
const CARRIED_DOT_RADIUS = 3.5;

const SeriesLine = ({ points, plot, ink, dash }: { points: TrendPoint[]; plot: Plot; ink: string; dash?: string }) => {
  const at = (point: TrendPoint) => ({ x: plot.x(point.date), y: plot.y(point.score) });
  const runs = trendRuns(points);
  const newest = points[points.length - 1];
  const today = newest?.isProvisional ? newest : null;
  const settled = runs.map((run) => run.filter((point) => point !== today)).filter((run) => run.length > 0);
  // The dashed step into an unfinished day starts on the day before it.
  const lastRun = runs[runs.length - 1];
  const beforeToday = today && lastRun[lastRun.length - 2];

  return (
    <g stroke={ink} strokeWidth={2} fill="none" strokeLinejoin="round">
      {settled.map((run) => run.length > 1
        ? <path key={run[0].date} d={monotonePath(run.map(at))} strokeDasharray={dash} strokeLinecap={dash ? "butt" : "round"} />
        : <circle key={run[0].date} cx={at(run[0]).x} cy={at(run[0]).y} r={LONE_DOT_RADIUS} fill={ink} stroke="none" />)}
      {points.filter(({ isCarried }) => isCarried).map((point) => (
        <circle key={point.date} cx={at(point).x} cy={at(point).y} r={CARRIED_DOT_RADIUS} fill={BACKGROUND} strokeWidth={1.5} />
      ))}
      {beforeToday && <path d={monotonePath([at(beforeToday), at(today)])} strokeDasharray="3 4" />}
    </g>
  );
};

const LAUNCH_ROW_PX = 18;
const LAUNCH_BASELINE_PX = 10;
const LAUNCH_GAP_PX = 8;
// Launch names keep clear of the scale.
const SCALE_CLEARANCE_PX = 16;

const Launches = ({ marks, plot }: { marks: LaunchMark[]; plot: Plot }) => (
  <>
    {marks.map(({ date }) => (
      <line key={date} x1={plot.x(date)} x2={plot.x(date)} y1={0} y2={plot.height} stroke={NEUTRAL_LINE} strokeDasharray="2 4" />
    ))}
    {placeLaunchLabels(marks, plot.x, plot.width - SCALE_CLEARANCE_PX).map(({ date, text, side, row }) => (
      <text
        key={date}
        x={plot.x(date) + (side === "left" ? -LAUNCH_GAP_PX : LAUNCH_GAP_PX)}
        y={LAUNCH_BASELINE_PX + row * LAUNCH_ROW_PX}
        textAnchor={side === "left" ? "end" : "start"}
        className="fill-text-tertiary text-meta"
        // Keeps the name readable when it has to cross another launch's line.
        stroke={BACKGROUND}
        strokeWidth={4}
        paintOrder="stroke"
      >
        {text}
      </text>
    ))}
  </>
);

// "Usual 58" goes above its line, or below it when a zone line is right above.
const USUAL_LABEL_ROOM_PX = 21;

const UsualLine = ({ usual, plot }: { usual: number; plot: Plot }) => {
  const y = plot.y(usual);
  const x = plot.isWide ? LAUNCH_GAP_PX : 0;
  const isUnderZoneLine = [BAD_VIBES_MAX, MIXED_VIBES_MAX].some((bound) => {
    const gap = y - plot.y(bound);
    return gap > 0 && gap < USUAL_LABEL_ROOM_PX;
  });

  return (
    <>
      <line x1={x} x2={plot.width} y1={y} y2={y} stroke="hsl(var(--muted-foreground))" strokeDasharray="5 4" />
      <text x={x} y={y + (isUnderZoneLine ? 17 : -8)} className="fill-text-secondary text-meta">Usual {usual}</text>
    </>
  );
};

const SETTLE = { duration: 900, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" };

// Settles from the middle of the scale, like the marker on the board. Hollow
// while the day is unfinished.
const Marker = ({ point, plot }: { point: TrendPoint; plot: Plot }) => {
  const mark = useRef<SVGGElement>(null);
  const y = plot.y(point.score);
  const startY = useRef(plot.height / 2 - y);

  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      mark.current?.animate?.([{ transform: `translateY(${startY.current}px)` }, { transform: "none" }], SETTLE);
    }
  }, []);

  const color = getVibeStatus(point.score).color;
  return (
    <g ref={mark}>
      <circle cx={plot.x(point.date)} cy={y} r={11} fill={BACKGROUND} />
      {point.isProvisional
        ? <circle cx={plot.x(point.date)} cy={y} r={5.5} fill="none" stroke={color} strokeWidth={3} />
        : <circle cx={plot.x(point.date)} cy={y} r={7} fill={color} />}
    </g>
  );
};

const NAME_SPACING_PX = 18;

// On a phone the two names stand where their lines start.
const StartNames = ({ series, plot }: { series: TrendSeries[]; plot: Plot }) => {
  const named = series.flatMap((s, i) => {
    const first = s.points.find(({ date }) => plot.days.includes(date));
    return first ? [{ name: s.name, ink: SERIES_INK[i], y: plot.y(first.score) }] : [];
  }).sort((a, b) => a.y - b.y);
  const overlap = named.length === 2 ? Math.max(0, NAME_SPACING_PX - (named[1].y - named[0].y)) / 2 : 0;

  return named.map(({ name, ink, y }, i) => (
    <text key={name} x={0} y={y + (i === 0 ? -overlap : overlap)} dy="0.35em" fill={ink} className="text-meta">{name}</text>
  ));
};

interface DrawingProps {
  series: TrendSeries[];
  plot: Plot;
  usual: number | null;
  marks: LaunchMark[];
}

/** The chart without its cursor, memoized so that reading a day redraws only the cursor. */
const TrendDrawing = memo(({ series, plot, usual, marks }: DrawingProps) => {
  const shown = series.map((s) => s.points.filter(({ date }) => plot.days.includes(date)));
  const newest = shown.map((points) => points[points.length - 1]);
  const [latest] = newest;

  return (
    <>
      {tickDays(plot).map((date) => (
        <text key={date} x={plot.x(date)} y={plot.height + 22} textAnchor="middle" className="fill-text-tertiary text-meta">
          {dayName(date, series)}
        </text>
      ))}
      <Launches marks={marks} plot={plot} />
      {usual !== null && <UsualLine usual={usual} plot={plot} />}
      {usual !== null && latest && (
        <rect
          x={plot.x(latest.date) - 4.5}
          y={Math.min(plot.y(usual), plot.y(latest.score))}
          width={9}
          height={Math.abs(plot.y(usual) - plot.y(latest.score))}
          rx={4.5}
          fill="hsl(var(--usual))"
        />
      )}
      {/* The first model is drawn last, so its line stays on top. */}
      {shown.map((points, i) => (
        <SeriesLine key={series[i].slug} points={points} plot={plot} ink={SERIES_INK[i]} dash={SERIES_DASH[i]} />
      )).reverse()}
      {newest.map((point, i) => point && <Marker key={series[i].slug} point={point} plot={plot} />)}
      {series.length > 1 && !plot.isWide && <StartNames series={series} plot={plot} />}
    </>
  );
});
TrendDrawing.displayName = "TrendDrawing";

interface TrendCursorProps {
  date: string;
  series: TrendSeries[];
  plot: Plot;
}

/** The day being read: a line, and a dot on each score. */
export const TrendCursor = ({ date, series, plot }: TrendCursorProps) => {
  const x = plot.x(date);
  const isNewest = date === plot.days[plot.days.length - 1];

  return (
    <>
      {/* Starts under the launch names, level with the tooltip. */}
      <line x1={x} x2={x} y1={LAUNCH_ROW_PX} y2={plot.height} stroke="hsl(var(--usual))" />
      {!isNewest && series.map(({ slug, points }, i) => {
        const point = points.find((candidate) => candidate.date === date);
        return point && (
          <circle key={slug} cx={x} cy={plot.y(point.score)} r={4.5} fill={SERIES_INK[i]} stroke={BACKGROUND} strokeWidth={2} />
        );
      })}
    </>
  );
};

export default TrendDrawing;
