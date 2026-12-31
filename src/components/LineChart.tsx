/**
 * Small SVG line chart behind VibesChart and ArticleSeriesChart. It covers
 * just what those two need (one x slot per day, gaps, event markers, and a
 * tooltip for mouse, touch and keyboard), which is why it is a few KB where
 * Recharts was 106 KB gzip.
 *
 *   ┌ y ticks ┬───────────── plot ─────────────┐
 *   │   70    │  markers · area · lines · dots │
 *   │   50    │- - - - - - midline - - - - - - │
 *   └─────────┴ x ticks (thinned to fit) ──────┘
 *
 * The drawing is memoized; hovering only re-renders the cursor, the active
 * dots and the tooltip.
 */

import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { visibleXTicks, yTickStride } from "@/lib/chart-scale";
import { CHART_COLORS, CHART_FONT, CHART_X_PADDING } from "@/lib/chart-theme";
import { monotonePath, type PathPoint } from "@/lib/monotone-path";

const TICK_FONT_SIZE = 11;

const MARGIN = { top: 8, right: 12, bottom: 34 };
const X_TICK_OFFSET = 14;
const Y_TICK_OFFSET = 10;
const TOOLTIP_OFFSET = 10;

// SVG text sits on its baseline; these shift it to hang from, or center on, y.
const TEXT_HANGING_DY = "0.71em";
const TEXT_MIDDLE_DY = "0.355em";

const ACTIVE_DOT_RADIUS = 4;
// A measured day with no neighbours has no line to sit on, so it gets a dot.
const LONE_DOT_RADIUS = 2.5;

// Area gradient: a hint of the accent that fades to nothing.
const AREA_TOP_OPACITY = 0.13;

export interface Plot {
  left: number;
  right: number;
  top: number;
  bottom: number;
  x: (index: number) => number;
  y: (value: number) => number;
}

export interface LineSeries {
  id: string;
  values: (number | null)[];
  color: string;
  width: number;
  dash?: string;
  opacity?: number;
  /** Extra mark on a point, e.g. a hollow ring for a caveat. */
  renderDot?: (index: number, x: number, y: number) => ReactNode;
}

export interface LineMarker {
  start: number;
  end: number;
  color: string;
}

interface LineChartProps {
  labels: string[];
  series: LineSeries[];
  /** Values to fill beneath with a gradient of the color. */
  area?: { values: (number | null)[]; color: string };
  yDomain: [number, number];
  yTicks: number[];
  yAxisWidth: number;
  markers: LineMarker[];
  /** Text or lines drawn above the markers and below the series. */
  renderAnnotations?: (plot: Plot) => ReactNode;
  /** Least space between two x labels, in px. */
  minTickGap: number;
  formatLabel?: (label: string) => string;
  formatValue?: (value: number) => string;
  renderTooltip: (index: number) => ReactNode;
  ariaLabel: string;
}

interface Size {
  width: number;
  height: number;
}

interface ActivePoint {
  index: number;
  /** Pointer height inside the chart; the tooltip follows it. */
  y: number;
}

function buildPlot(size: Size, count: number, [min, max]: [number, number], yAxisWidth: number): Plot {
  const left = yAxisWidth;
  const right = size.width - MARGIN.right;
  const { top } = MARGIN;
  const bottom = size.height - MARGIN.bottom;
  const first = left + CHART_X_PADDING;
  const span = right - CHART_X_PADDING - first;
  return {
    left,
    right,
    top,
    bottom,
    x: (index) => (count > 1 ? first + (index / (count - 1)) * span : first + span / 2),
    y: (value) => bottom - ((value - min) / (max - min || 1)) * (bottom - top),
  };
}

// Unbroken runs of points; a null value is a gap in the line.
function toRuns(values: (number | null)[], plot: Plot): PathPoint[][] {
  const runs: PathPoint[][] = [];
  let run: PathPoint[] = [];
  values.forEach((value, i) => {
    if (value == null) {
      run = [];
      return;
    }
    if (run.length === 0) {
      runs.push(run);
    }
    run.push({ x: plot.x(i), y: plot.y(value) });
  });
  return runs;
}

const linePath = (runs: PathPoint[][]) => runs.map(monotonePath).join("");

const areaPath = (runs: PathPoint[][], floor: number) =>
  runs
    .filter((run) => run.length > 1)
    .map((run) => `${monotonePath(run)}L${run[run.length - 1].x},${floor}L${run[0].x},${floor}Z`)
    .join("");

const Marker = ({ marker, plot }: { marker: LineMarker; plot: Plot }) => {
  const start = plot.x(marker.start);
  if (marker.end <= marker.start) {
    return (
      <line x1={start} x2={start} y1={plot.bottom} y2={plot.top} stroke={marker.color} strokeDasharray="3 3" strokeOpacity={0.7} />
    );
  }
  return (
    <rect
      x={start}
      y={plot.top}
      width={plot.x(marker.end) - start}
      height={plot.bottom - plot.top}
      fill={marker.color}
      fillOpacity={0.08}
      stroke={marker.color}
      strokeOpacity={0.35}
    />
  );
};

const SeriesLine = ({ series, plot }: { series: LineSeries; plot: Plot }) => {
  const { renderDot } = series;
  const runs = toRuns(series.values, plot);
  return (
    <>
      <path
        d={linePath(runs)}
        fill="none"
        stroke={series.color}
        strokeWidth={series.width}
        strokeDasharray={series.dash}
        strokeOpacity={series.opacity}
      />
      {runs
        .filter((run) => run.length === 1)
        .map(([point]) => (
          <circle key={point.x} cx={point.x} cy={point.y} r={LONE_DOT_RADIUS} fill={series.color} />
        ))}
      {renderDot && series.values.map((value, i) => value != null && renderDot(i, plot.x(i), plot.y(value)))}
    </>
  );
};

type DrawingProps = Omit<LineChartProps, "renderTooltip" | "ariaLabel" | "yAxisWidth"> & {
  plot: Plot;
  width: number;
};

const Drawing = memo(({
  labels, series, area, yDomain, yTicks, markers, renderAnnotations,
  minTickGap, formatLabel = String, formatValue = String, plot, width,
}: DrawingProps) => {
  const gradientId = useId();
  const tickText = { fill: CHART_COLORS.mutedForeground, fontFamily: CHART_FONT, fontSize: TICK_FONT_SIZE };
  const xTicks = visibleXTicks(labels.map((label, i) => ({ text: formatLabel(label), x: plot.x(i) })), width, minTickGap);
  const stride = yTickStride(yTicks, yDomain, plot.bottom - plot.top);

  return (
    <>
      {xTicks.map((tick) => (
        <text key={tick.index} x={tick.x} y={plot.bottom + X_TICK_OFFSET} dy={TEXT_HANGING_DY} textAnchor="middle" {...tickText}>
          {tick.text}
        </text>
      ))}
      {yTicks.filter((_, i) => i % stride === 0).map((tick) => (
        <text key={tick} x={plot.left - Y_TICK_OFFSET} y={plot.y(tick)} dy={TEXT_MIDDLE_DY} textAnchor="end" {...tickText}>
          {formatValue(tick)}
        </text>
      ))}

      {markers.map((marker, i) => <Marker key={i} marker={marker} plot={plot} />)}
      {renderAnnotations?.(plot)}

      {area && (
        <>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={area.color} stopOpacity={AREA_TOP_OPACITY} />
            <stop offset="100%" stopColor={area.color} stopOpacity={0} />
          </linearGradient>
          <path d={areaPath(toRuns(area.values, plot), plot.bottom)} fill={`url(#${gradientId})`} />
        </>
      )}
      {series.map((s) => <SeriesLine key={s.id} series={s} plot={plot} />)}
    </>
  );
});
Drawing.displayName = "Drawing";

function useElementSize(ref: React.RefObject<HTMLElement>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

// Right of and below the point; flips to the other side when it would leave
// the plot.
function tooltipPosition(at: number, length: number, min: number, max: number): number {
  const after = at + TOOLTIP_OFFSET;
  const fits = after + length <= max;
  return Math.max(fits ? after : at - TOOLTIP_OFFSET - length, min);
}

const LineChart = ({ renderTooltip, ariaLabel, yAxisWidth, ...drawing }: LineChartProps) => {
  const { labels, series, yDomain } = drawing;
  const container = useRef<HTMLDivElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const size = useElementSize(container);
  const [active, setActive] = useState<ActivePoint | null>(null);

  const count = labels.length;
  const [yMin, yMax] = yDomain;
  const isMeasured = size.width > 0 && size.height > 0;
  const plot = useMemo(
    () => buildPlot(size, count, [yMin, yMax], yAxisWidth),
    [size, count, yMin, yMax, yAxisWidth],
  );

  // A range switch can leave the pointer on a day that no longer exists.
  const activeIndex = active && active.index < count ? active.index : null;

  useLayoutEffect(() => {
    if (!tooltip.current || !active || activeIndex == null) {
      return;
    }
    const { offsetWidth, offsetHeight } = tooltip.current;
    const left = tooltipPosition(plot.x(activeIndex), offsetWidth, plot.left, plot.right);
    const top = tooltipPosition(active.y, offsetHeight, plot.top, plot.bottom);
    tooltip.current.style.transform = `translate(${left}px, ${top}px)`;
  });

  // A tapped tooltip stays up until the next tap lands somewhere else.
  const isActive = activeIndex != null;
  useEffect(() => {
    if (!isActive) {
      return;
    }
    const dismiss = (event: Event) => {
      if (!container.current?.contains(event.target as Node)) {
        setActive(null);
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [isActive]);

  const activateAt = (event: PointerEvent) => {
    if (!container.current) {
      return;
    }
    const box = container.current.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    if (count === 0 || x < plot.left || x > plot.right || y < plot.top || y > plot.bottom) {
      setActive(null);
      return;
    }
    const step = count > 1 ? plot.x(1) - plot.x(0) : 1;
    const index = Math.min(Math.max(Math.round((x - plot.x(0)) / step), 0), count - 1);
    setActive({ index, y });
  };

  const activateIndex = (index: number) =>
    setActive({ index: Math.min(Math.max(index, 0), count - 1), y: (plot.top + plot.bottom) / 2 });

  const onKeyDown = (event: KeyboardEvent) => {
    const current = activeIndex ?? count - 1;
    const targets: Record<string, number> = {
      ArrowLeft: current - 1,
      ArrowRight: current + 1,
      Home: 0,
      End: count - 1,
    };
    if (event.key === "Escape") {
      setActive(null);
      return;
    }
    if (count === 0 || !(event.key in targets)) {
      return;
    }
    event.preventDefault();
    activateIndex(targets[event.key]);
  };

  return (
    <div
      ref={container}
      role="group"
      aria-label={ariaLabel}
      tabIndex={0}
      // pan-y: a sideways drag scrubs the chart, a vertical one scrolls the page.
      className="relative h-full w-full touch-pan-y rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onPointerDown={activateAt}
      onPointerMove={activateAt}
      onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}
      onPointerCancel={() => setActive(null)}
      onFocus={(event) => count > 0 && event.currentTarget.matches(":focus-visible") && activateIndex(count - 1)}
      onBlur={() => setActive(null)}
      onKeyDown={onKeyDown}
    >
      {isMeasured && (
        <svg width={size.width} height={size.height} className="absolute inset-0" aria-hidden="true">
          {activeIndex != null && (
            <line
              x1={plot.x(activeIndex)}
              x2={plot.x(activeIndex)}
              y1={plot.top}
              y2={plot.bottom}
              stroke={CHART_COLORS.border}
              strokeDasharray="3 3"
            />
          )}
          <Drawing {...drawing} plot={plot} width={size.width} />
          {activeIndex != null && series.map((s) => s.values[activeIndex] != null && (
            <circle
              key={s.id}
              cx={plot.x(activeIndex)}
              cy={plot.y(s.values[activeIndex])}
              r={ACTIVE_DOT_RADIUS}
              fill={s.color}
            />
          ))}
        </svg>
      )}
      <div
        ref={tooltip}
        aria-live="polite"
        className="pointer-events-none absolute left-0 top-0 z-10 w-max"
      >
        {activeIndex != null && renderTooltip(activeIndex)}
      </div>
    </div>
  );
};

/** Card behind tooltip content, shared by both charts. */
export const ChartTooltip = ({ label, value, color, children }: {
  label: string;
  value: ReactNode;
  color: string;
  children?: ReactNode;
}) => (
  <div
    style={{
      background: CHART_COLORS.card,
      border: `1px solid ${CHART_COLORS.border}`,
      borderRadius: 8,
      boxShadow: "var(--shadow-elevated)",
      padding: "9px 12px",
      fontSize: 12,
      fontFamily: CHART_FONT,
      maxWidth: 260,
    }}
  >
    <p style={{ color: CHART_COLORS.mutedForeground, margin: 0 }}>{label}</p>
    <p style={{ color, margin: "2px 0 0", fontVariantNumeric: "tabular-nums" }}>{value}</p>
    {children}
  </div>
);

export default LineChart;
