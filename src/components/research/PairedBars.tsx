import Surface from "@/components/Surface";

/**
 * Static paired horizontal bars for research articles: one row per topic and
 * two bars on one shared scale (e.g. share of launch claims against share of
 * complaints). Data is a frozen snapshot baked into the article body, like
 * ShareBars. Every bar carries its number, so color never works alone.
 */

export interface PairedBarSeries {
  label: string;
  color: string;
}

export interface PairedBarRow {
  label: string;
  /** Percentages, in the same order as `series`. */
  values: [first: number, second: number];
}

interface PairedBarsProps {
  title: string;
  series: [first: PairedBarSeries, second: PairedBarSeries];
  rows: PairedBarRow[];
  /** Accessible description of what the chart shows, with its numbers. */
  ariaLabel: string;
}

const FULL_WIDTH_PCT = 100;

const PairedBars = ({ title, series, rows, ariaLabel }: PairedBarsProps) => {
  const scaleMax = Math.max(...rows.flatMap((row) => row.values));

  return (
    <Surface className="not-prose my-6">
      <figure role="img" aria-label={ariaLabel} className="m-0">
        <figcaption className="text-label text-text-tertiary">{title}</figcaption>

        <ul className="mt-3 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-meta text-text-secondary" aria-hidden="true">
          {series.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: item.color }} />
              {item.label}
            </li>
          ))}
        </ul>

        <div className="mt-5 space-y-4" aria-hidden="true">
          {rows.map((row) => (
            <div key={row.label} className="sm:grid sm:grid-cols-[11rem_1fr] sm:items-center sm:gap-x-4">
              <div className="mb-1 text-meta text-foreground sm:mb-0">{row.label}</div>

              <div className="space-y-0.5">
                {row.values.map((value, index) => (
                  <div key={series[index].label} className="flex items-center gap-2">
                    <div className="h-2.5 flex-1">
                      <div
                        className="h-full rounded-r"
                        style={{
                          width: `${(value / scaleMax) * FULL_WIDTH_PCT}%`,
                          background: series[index].color,
                        }}
                      />
                    </div>
                    <span className="w-9 text-right text-meta tabular-nums text-text-secondary">{Math.round(value)}%</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </figure>
    </Surface>
  );
};

export default PairedBars;
