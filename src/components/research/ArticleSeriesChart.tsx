import { memo, useMemo } from "react";
import LineChart, { ChartTooltip } from "@/components/LineChart";
import Surface from "@/components/Surface";
import { computeEvenTicks } from "@/lib/chart-scale";

/**
 * Static single-series line chart for research-article data that isn't a model
 * sentiment score (share-of-voice, keyword-mention share, etc.). Data is a
 * frozen snapshot baked into the article body — research artifacts cite fixed
 * numbers, so this deliberately does NOT fetch live data the way
 * EmbeddedModelChart does. Drawn by the same LineChart as VibesChart.
 */

const ACCENT = "hsl(var(--primary))";
const LINE_WIDTH = 2.5;
const MIN_X_TICK_GAP_PX = 36;
const DEFAULT_HEIGHT_PX = 220;
// Headroom above the highest value when no y-domain is given.
const AUTO_DOMAIN_HEADROOM = 1.15;
const EMPTY_DOMAIN_MAX = 10;
const NO_EVENTS: ArticleSeriesEvent[] = [];

// "2026-08-07" -> "08-07"
const formatDay = (day: string) => day.slice(5);
const formatPercent = (value: number) => `${value}%`;

export interface ArticleSeriesDatum {
  day: string;
  value: number | null;
}

export interface ArticleSeriesEvent {
  startDay: string;
  endDay?: string;
  color: string;
  title: string;
}

interface ArticleSeriesChartProps {
  data: ArticleSeriesDatum[];
  /** Short y-value unit rendered in the tooltip, e.g. "%" or " posts". */
  valueSuffix?: string;
  /** Accessible one-sentence description of what the chart shows. */
  ariaLabel: string;
  events?: ArticleSeriesEvent[];
  yDomain?: [number, number];
  height?: number;
  /** Mono-cap header rendered above the chart, matching EmbeddedModelChart's frame. */
  title?: string;
}

const ArticleSeriesChart = memo(
  ({ data, valueSuffix = "", ariaLabel, events = NO_EVENTS, yDomain, height = DEFAULT_HEIGHT_PX, title }: ArticleSeriesChartProps) => {
    const isPercent = valueSuffix.trim().startsWith("%");
    const [domainMin, domainMax] = yDomain ?? [undefined, undefined];

    const drawing = useMemo(() => {
      const values = data.map((d) => d.value);
      const measured = values.filter((v): v is number => typeof v === "number");
      const autoMax = measured.length > 0 ? Math.ceil(Math.max(...measured) * AUTO_DOMAIN_HEADROOM) : EMPTY_DOMAIN_MAX;
      const domain: [number, number] = [domainMin ?? 0, domainMax ?? autoMax];
      return {
        labels: data.map((d) => d.day),
        series: [{ id: "value", values, color: ACCENT, width: LINE_WIDTH }],
        yDomain: domain,
        yTicks: computeEvenTicks(domain),
        markers: events.flatMap((event) => {
          const start = data.findIndex((d) => d.day === event.startDay);
          const end = event.endDay ? data.findIndex((d) => d.day === event.endDay) : start;
          return start < 0 || end < 0 ? [] : [{ start, end, color: event.color }];
        }),
      };
    }, [data, events, domainMin, domainMax]);

    return (
      <Surface className="not-prose my-6">
        {title && (
          <h3 className="mb-3 text-mono-cap leading-relaxed text-text-tertiary">{title}</h3>
        )}
        <div className="w-full" style={{ height }}>
          <LineChart
            {...drawing}
            yAxisWidth={isPercent ? 36 : 32}
            minTickGap={MIN_X_TICK_GAP_PX}
            formatLabel={formatDay}
            formatValue={isPercent ? formatPercent : undefined}
            renderTooltip={(i) => data[i].value != null && (
              <ChartTooltip label={data[i].day} value={`${data[i].value}${valueSuffix}`} color={ACCENT} />
            )}
            ariaLabel={ariaLabel}
          />
        </div>
      </Surface>
    );
  },
);
ArticleSeriesChart.displayName = "ArticleSeriesChart";

export default ArticleSeriesChart;
