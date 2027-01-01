// Words around the price chart. The sentence above it comes from src/lib/rankings.ts.

import { formatPrice, formatScore, type RankedModel, type Staircase } from "@/lib/rankings";
import { readingRange } from "./table-copy";

/** What one dot means next to the others. */
export function dotVerdict({ job, steps, level }: Staircase, model: RankedModel): string {
  const [leader] = level;
  if (model === leader) {
    return level.length > 1 ? "The highest score, but too close to call." : "The highest score.";
  }
  if (level.includes(model)) {
    return `Too close to ${leader.model} to call.`;
  }

  const limit = model.price!.priceOut;
  const best = [...steps].reverse().find(({ price }) => price!.priceOut <= limit);
  if (!best || best === model) {
    return `The best score for ${formatPrice(limit)} or less.`;
  }
  const isHigher = best.readings[job]!.score > model.readings[job]!.score;
  const cost = best.price!.priceOut === limit ? "the same price" : formatPrice(best.price!.priceOut);
  return `${best.model} scores ${isHigher ? "higher" : "the same"} for ${cost}.`;
}

/** A dot read aloud: "Claude Opus 5.6, 176.5, likely 170.8 to 182.8, $20. The highest score." */
export function dotLabel(stair: Staircase, model: RankedModel): string {
  const reading = model.readings[stair.job]!;
  const range = readingRange(stair.job, reading);
  const facts = [
    model.model,
    formatScore(stair.job, reading.score),
    range && `likely ${range}`,
    formatPrice(model.price!.priceOut),
  ];
  return `${facts.filter(Boolean).join(", ")}. ${dotVerdict(stair, model)}`;
}

/** From DeepSeek's own price page, read on Jan 1, 2027. models.dev lists the off-peak price. */
export const PEAK_PRICE_NOTE =
  "DeepSeek prices are off-peak. They double on weekdays from 01:00 to 04:00 and 06:00 to 10:00 UTC.";

/** Who is missing from the chart; empty when nobody is. */
export function unpricedNote({ unpriced }: Staircase): string {
  if (unpriced === 0) {
    return "";
  }
  return unpriced === 1
    ? "One more model has no list price, so it is only in the table."
    : `${unpriced} more models have no list price, so they are only in the table.`;
}
