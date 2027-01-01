import type { CSSProperties } from "react";
import { COLUMN_ORDER, type JobKey, type LevelBand, type Rankings } from "@/lib/rankings";

/** Lowest and highest score a column's lanes can show. */
export interface LaneScale {
  min: number;
  max: number;
}

export type LaneScales = Partial<Record<JobKey, LaneScale>>;

/** The columns that hold scores, in page order. */
export const SCORE_COLUMNS = COLUMN_ORDER.filter((key): key is JobKey => key !== "price");

// Keeps the first and last mark off the edge of its lane.
const EDGE_SHARE = 0.03;
const BAND_PADDING_PX = 6;

/**
 * One scale per column, over every listed model. The short table uses it too,
 * so nothing shifts sideways when the reader opens the full list.
 */
export function laneScales({ models }: Rankings): LaneScales {
  const scales: LaneScales = {};
  for (const job of SCORE_COLUMNS) {
    const readings = models.flatMap((model) => model.readings[job] ?? []);
    if (readings.length === 0) {
      continue;
    }
    const low = Math.min(...readings.map(({ lo, score }) => lo ?? score));
    const high = Math.max(...readings.map(({ hi, score }) => hi ?? score));
    const edge = (high - low || 1) * EDGE_SHARE;
    scales[job] = { min: low - edge, max: high + edge };
  }
  return scales;
}

/** Where a score sits in its lane, in percent. */
export function lanePercent({ min, max }: LaneScale, score: number): number {
  return ((score - min) / (max - min)) * 100;
}

/** A band with a little padding, which stops halfway to the next model. */
export function bandStyle({ low, high, lowLimit, highLimit }: LevelBand, scale: LaneScale): CSSProperties {
  const at = (score: number | null, edge: number) => (score === null ? edge : lanePercent(scale, score));
  return {
    left: `max(${at(low, 0)}% - ${BAND_PADDING_PX}px, ${at(lowLimit, 0)}%)`,
    right: `max(${100 - at(high, 100)}% - ${BAND_PADDING_PX}px, ${100 - at(highLimit, 100)}%)`,
  };
}
