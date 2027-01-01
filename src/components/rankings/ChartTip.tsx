import { useLayoutEffect, useRef, useState } from "react";
import { formatPrice, formatScore, formatTaskCost, type Staircase } from "@/lib/rankings";
import { dotVerdict } from "./staircase-copy";
import { placeTip, type PlacedDot, type Size } from "./staircase-layout";
import { effortText, readingRange } from "./table-copy";

interface ChartTipProps {
  stair: Staircase;
  spot: PlacedDot;
  plot: Size;
}

/** The details of one dot. It repeats the dot's own label, so screen readers skip it. */
const ChartTip = ({ stair, spot, plot }: ChartTipProps) => {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);

  // Its height depends on the model, so it is measured before it is shown.
  useLayoutEffect(() => {
    const { offsetWidth: width, offsetHeight: height } = box.current!;
    setAt(placeTip(spot, { width, height }, plot));
  }, [spot, plot]);

  const { model } = spot.dot;
  const reading = model.readings[stair.job]!;
  const facts: [string, string | null][] = [
    ["Score", formatScore(stair.job, reading.score)],
    ["Likely range", readingRange(stair.job, reading)],
    ["Tested at", effortText(reading)],
    ["Output price", formatPrice(model.price!.priceOut)],
    ["In practice", reading.costPerTask === null ? null : formatTaskCost(reading.costPerTask)],
  ];

  return (
    <div
      ref={box}
      aria-hidden="true"
      className={`pointer-events-none absolute left-0 top-0 z-10 w-[212px] rounded-lg border border-[hsl(var(--border-hover))] bg-card px-3 py-2.5 text-meta shadow-[var(--shadow-elevated)] sm:w-[248px] sm:px-3.5 sm:py-3 ${at ? "" : "invisible"}`}
      style={at ? { transform: `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)` } : undefined}
    >
      <p className="text-label text-foreground">{model.model}</p>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 tabular-nums">
        {facts.map(([name, value]) => value && (
          <div key={name} className="contents">
            <dt className="text-text-tertiary">{name}</dt>
            <dd className="whitespace-nowrap text-right text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-pretty border-t border-border pt-2 text-text-secondary">{dotVerdict(stair, model)}</p>
    </div>
  );
};

export default ChartTip;
