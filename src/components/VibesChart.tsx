import { memo, useCallback, useMemo } from "react";
import LineChart, { ChartTooltip, type LineSeries, type Plot } from "@/components/LineChart";
import { LIMITED_SAMPLE_THRESHOLD } from "@/lib/vibes";
import { eventGlyph, type ChartEventMarker } from "@/lib/chart-events";
import { computeYDomain, computeYTicks, type YDomain } from "@/lib/chart-scale";
import { pickEventLabels, pickMidlineSpot, type EventLabelPlacement } from "@/lib/chart-label-layout";
import { CHART_COLORS, CHART_FONT, CHART_X_PADDING } from "@/lib/chart-theme";
import type { DailyChartPoint } from "@/lib/use-chart-data";

const Y_AXIS_WIDTH_PX = 32;
const MIN_X_TICK_GAP_PX = 52;

// Event labels sit at the top of the plot. Markers in the right third of the
// window flip their label to the left of the line so it never runs off the
// edge.
const LABEL_FLIP_FRACTION = 2 / 3;
const EVENT_LABEL_OFFSET = 6;
const EVENT_LABEL_FONT_SIZE = 10;
// Vertical step between label rows when two labels share the top row.
const EVENT_LABEL_ROW_HEIGHT_PX = 14;

// In-chart event labels need room. Below this plot width they are
// dropped entirely (the "Known events" legend under the chart still names
// every marker), and above it a label that would touch another kept label
// flips sides or drops a row, and is omitted only when neither fits (see
// chart-label-layout.ts).
const MIN_LABELED_PLOT_WIDTH = 456;

// Gap between the midline and its label, above (baseline) or below (cap).
const MIDLINE_LABEL_GAP_ABOVE_PX = 5;
const MIDLINE_LABEL_GAP_BELOW_PX = 12;
const MIDLINE_LABEL_INSET_PX = 4;

// The dashed 50 line is where positive and negative chatter balance out.
const MIDLINE_SCORE = 50;
const MIDLINE_LABEL = "balanced";

interface VibesChartProps {
  chartData: DailyChartPoint[];
  accent: string;
  timeRange: string;
  events?: ChartEventMarker[];
  /** Shared y-domain so side-by-side charts use one scale (Compare). Defaults
   * to a domain fitted to this chart's own data. */
  yDomain?: YDomain;
}

function isLimitedSample(datum: DailyChartPoint): boolean {
  return (
    !datum.isCarryForward
    && datum.eligiblePosts != null
    && datum.eligiblePosts > 0
    && datum.eligiblePosts < LIMITED_SAMPLE_THRESHOLD
  );
}

function eventsOnDay(events: ChartEventMarker[], dayIndex: Record<string, number>, day: string): ChartEventMarker[] {
  const i = dayIndex[day];
  if (i == null) return [];
  return events.filter((event) => {
    const start = dayIndex[event.startLabel];
    const end = event.endLabel ? dayIndex[event.endLabel] : start;
    if (start == null || end == null) return false;
    return i >= start && i <= end;
  });
}

interface VibesTooltipProps {
  datum: DailyChartPoint;
  accent: string;
  events: ChartEventMarker[];
  dayIndex: Record<string, number>;
}

const noteStyle = { color: CHART_COLORS.mutedForeground, fontSize: 11, margin: "5px 0 0" } as const;

const VibesTooltip = ({ datum, accent, events, dayIndex }: VibesTooltipProps) => {
  if (datum.score == null) return null;
  // Asymmetric warnings only — silence implies the data is fine. Mirrors the
  // carry-forward convention: a special note appears on the rare days that
  // need a caveat, normal days show only the score.
  const limited = isLimitedSample(datum);
  const queuedCount = datum.queuedPosts ?? 0;
  const failedCount = datum.failedPosts ?? 0;
  const isPartialCoverage = datum.scoreBasisStatus === "partial_coverage" || queuedCount > 0;
  const showAbandoned = failedCount > 0;
  const dayEvents = eventsOnDay(events, dayIndex, datum.day);
  return (
    <ChartTooltip label={datum.day} value={`score: ${datum.score}`} color={accent}>
      {datum.isProvisional && (
        <p style={noteStyle}>
          Still filling — {datum.eligiblePosts ?? 0} posts scored so far
        </p>
      )}
      {datum.isCarryForward && (
        <p style={noteStyle}>No new posts — previous score carried forward</p>
      )}
      {limited && !datum.isProvisional && (
        <p style={noteStyle}>Limited sample — {datum.eligiblePosts} high-confidence posts</p>
      )}
      {isPartialCoverage && (
        <p style={noteStyle}>
          Partial data{queuedCount > 0 ? ` — ${queuedCount} posts still processing` : ""}
        </p>
      )}
      {showAbandoned && (
        <p style={noteStyle}>{failedCount} posts couldn't be classified</p>
      )}
      {dayEvents.length > 0 && (
        <ul style={{ listStyle: "none", margin: "7px 0 0", padding: "7px 0 0", borderTop: `1px solid ${CHART_COLORS.border}` }}>
          {dayEvents.map((event, i) => (
            <li key={`tip-evt-${i}`} style={{ display: "flex", gap: 6, alignItems: "baseline", color: CHART_COLORS.foreground, fontSize: 11, margin: i === 0 ? 0 : "3px 0 0" }}>
              <span aria-hidden="true" style={{ color: event.color }}>{eventGlyph(event.kind)}</span>
              <span>{event.title}</span>
            </li>
          ))}
        </ul>
      )}
    </ChartTooltip>
  );
};

// Dot vocabulary (all hollow rings so a caveat never reads as a data point):
//   provisional  r4, solid ring, 2px    — today, still filling
//   partial      r4, solid ring, 1.5px  — posts still queued for classification
//   carry-fwd    r4, dashed ring        — zero posts, yesterday's score copied
//   limited      r3, solid ring, 1.5px  — fewer than LIMITED_SAMPLE_THRESHOLD posts
//   normal       no dot
const statusDot = (datum: DailyChartPoint, accent: string, x: number, y: number) => {
  const ring = { cx: x, cy: y, fill: CHART_COLORS.card, stroke: accent } as const;
  if (datum.isProvisional) {
    return <circle key={datum.day} {...ring} r={4} strokeWidth={2} />;
  }
  if (datum.scoreBasisStatus === "partial_coverage" || (datum.queuedPosts ?? 0) > 0) {
    return <circle key={datum.day} {...ring} r={4} strokeWidth={1.5} />;
  }
  if (datum.isCarryForward) {
    return <circle key={datum.day} {...ring} r={4} strokeWidth={1.5} strokeDasharray="2 2" />;
  }
  if (isLimitedSample(datum)) {
    return <circle key={datum.day} {...ring} r={3} strokeWidth={1.5} />;
  }
  return null;
};

// Split the scores so the still-filling day draws as a dashed tail. Only the
// last point can be provisional; everything before it is settled history. The
// tail starts on the last settled point, and draws the ring for its end only.
function toSeries(chartData: DailyChartPoint[], accent: string): LineSeries[] {
  const last = chartData.length - 1;
  const hasTail = last >= 0 && Boolean(chartData[last].isProvisional);
  const settled: LineSeries = {
    id: "settled",
    values: chartData.map((d, i) => (hasTail && i === last ? null : d.score)),
    color: accent,
    width: 2.5,
    renderDot: (i, x, y) => statusDot(chartData[i], accent, x, y),
  };
  if (!hasTail) {
    return [settled];
  }

  const tail: LineSeries = {
    id: "tail",
    values: chartData.map((d, i) => (i >= last - 1 ? d.score : null)),
    color: accent,
    width: 2,
    dash: "4 3",
    opacity: 0.8,
    renderDot: (i, x, y) => (i === last ? statusDot(chartData[i], accent, x, y) : null),
  };
  return [settled, tail];
}

function buildAriaLabel(chartData: DailyChartPoint[], timeRange: string): string {
  const scored = chartData.filter((d) => typeof d.score === "number");
  if (scored.length === 0) return "Sentiment score chart: no score data for this period.";
  const latest = scored[scored.length - 1];
  const first = scored[0];
  const delta = Math.round((latest.score as number) - (first.score as number));
  const trend = delta > 0 ? `up ${delta} points` : delta < 0 ? `down ${Math.abs(delta)} points` : "flat";
  const provisional = latest.isProvisional ? " The latest point is today's provisional score." : "";
  return `Sentiment score chart, ${timeRange} range: latest score ${latest.score} at ${latest.day}, ${trend} across the visible period.${provisional}`;
}

// Label placement per event index: none on a narrow chart, otherwise each
// label goes where it clears the others (see pickEventLabels).
function eventLabelPlacements(
  events: ChartEventMarker[],
  dayIndex: Record<string, number>,
  dayCount: number,
  plotWidth: number,
): Map<number, EventLabelPlacement> {
  if (plotWidth < MIN_LABELED_PLOT_WIDTH || dayCount === 0) {
    return new Map<number, EventLabelPlacement>();
  }

  const markers = events.flatMap((event, index) => {
    const day = dayIndex[event.startLabel];
    if (!event.shortLabel || day == null) {
      return [];
    }
    return [{ index, day, text: event.shortLabel }];
  });
  return pickEventLabels(markers, {
    dayCount,
    plotWidth: plotWidth - 2 * CHART_X_PADDING,
    flipAfterDay: dayCount * LABEL_FLIP_FRACTION,
  });
}

interface EventLabelsProps {
  events: ChartEventMarker[];
  dayIndex: Record<string, number>;
  dayCount: number;
  plot: Plot;
}

const EventLabels = ({ events, dayIndex, dayCount, plot }: EventLabelsProps) => {
  const placements = eventLabelPlacements(events, dayIndex, dayCount, plot.right - plot.left);
  return (
    <>
      {Array.from(placements, ([index, { side, row }]) => {
        const event = events[index];
        const direction = side === "left" ? -1 : 1;
        // A left-hand label hangs off the marker's far edge, as a range's
        // label sits inside its band.
        const day = dayIndex[side === "left" ? event.endLabel ?? event.startLabel : event.startLabel];
        return (
          <text
            key={index}
            x={plot.x(day) + direction * EVENT_LABEL_OFFSET}
            y={plot.top + EVENT_LABEL_OFFSET + row * EVENT_LABEL_ROW_HEIGHT_PX}
            dy="0.71em"
            textAnchor={side === "left" ? "end" : "start"}
            fill={event.color}
            fontSize={EVENT_LABEL_FONT_SIZE}
            fontFamily={CHART_FONT}
            opacity={0.9}
          >
            {event.shortLabel}
          </text>
        );
      })}
    </>
  );
};

interface MidlineProps {
  chartData: DailyChartPoint[];
  yDomain: YDomain;
  markerDays: number[];
  plot: Plot;
}

// The dashed 50 line, with "balanced" written at the spot pickMidlineSpot
// chose so the score line never runs through the word.
const Midline = ({ chartData, yDomain, markerDays, plot }: MidlineProps) => {
  const spot = pickMidlineSpot(chartData.map((d) => d.score), {
    yDomain,
    plotWidth: plot.right - plot.left - 2 * CHART_X_PADDING,
    plotHeight: plot.bottom - plot.top,
    midline: MIDLINE_SCORE,
    text: MIDLINE_LABEL,
    markerDays,
  });
  const y = plot.y(MIDLINE_SCORE);
  const labelY = spot.side === "above" ? y - MIDLINE_LABEL_GAP_ABOVE_PX : y + MIDLINE_LABEL_GAP_BELOW_PX;
  // A lone point sits mid-plot, but its label still starts at the left edge.
  const startX = spot.startDay === 0 ? plot.left + CHART_X_PADDING : plot.x(spot.startDay);
  return (
    <>
      <line x1={plot.right} x2={plot.left} y1={y} y2={y} stroke={CHART_COLORS.border} strokeDasharray="4 4" />
      <text
        x={startX + MIDLINE_LABEL_INSET_PX}
        y={labelY}
        fill={CHART_COLORS.mutedForeground}
        fontSize={EVENT_LABEL_FONT_SIZE}
        fontFamily={CHART_FONT}
        opacity={0.7}
      >
        {MIDLINE_LABEL}
      </text>
    </>
  );
};

const NO_EVENTS: ChartEventMarker[] = [];

const VibesChart = memo(({ chartData, accent, timeRange, events = NO_EVENTS, yDomain }: VibesChartProps) => {
  const [yMin, yMax] = yDomain ?? computeYDomain(chartData);

  const dayIndex = useMemo(() => {
    const index: Record<string, number> = {};
    chartData.forEach((d, i) => {
      index[d.day] = i;
    });
    return index;
  }, [chartData]);

  const drawing = useMemo(() => {
    const scores = chartData.map((d) => d.score);
    return {
      labels: chartData.map((d) => d.day),
      series: toSeries(chartData, accent),
      area: { values: scores, color: accent },
      yDomain: [yMin, yMax] as YDomain,
      yTicks: computeYTicks([yMin, yMax]),
      markers: events.flatMap((event) => {
        const start = dayIndex[event.startLabel];
        const end = event.endLabel ? dayIndex[event.endLabel] : start;
        return start == null || end == null ? [] : [{ start, end, color: event.color }];
      }),
    };
  }, [chartData, accent, events, dayIndex, yMin, yMax]);

  const showMidline = yMin <= MIDLINE_SCORE && yMax >= MIDLINE_SCORE;
  const renderAnnotations = useCallback(
    (plot: Plot) => (
      <>
        {showMidline && (
          <Midline
            chartData={chartData}
            yDomain={[yMin, yMax]}
            markerDays={events.map((e) => dayIndex[e.startLabel]).filter((d) => d != null)}
            plot={plot}
          />
        )}
        <EventLabels events={events} dayIndex={dayIndex} dayCount={chartData.length} plot={plot} />
      </>
    ),
    [chartData, events, dayIndex, showMidline, yMin, yMax],
  );

  return (
    <LineChart
      {...drawing}
      yAxisWidth={Y_AXIS_WIDTH_PX}
      minTickGap={MIN_X_TICK_GAP_PX}
      renderAnnotations={renderAnnotations}
      renderTooltip={(i) => (
        <VibesTooltip datum={chartData[i]} accent={accent} events={events} dayIndex={dayIndex} />
      )}
      ariaLabel={buildAriaLabel(chartData, timeRange)}
    />
  );
});
VibesChart.displayName = "VibesChart";

export default VibesChart;
