// Geometry for the price chart. Positions are shares of the plot's width and
// height, so the build can print the chart before anyone knows how wide it is.
// Only dots that touch and the names beside them need pixels.

import type { JobKey, RankedModel, Staircase } from "@/lib/rankings";

export interface ChartDot {
  model: RankedModel;
  /** Share of the plot's width, from the left. */
  x: number;
  /** Shares of the plot's height, from the top. */
  y: number;
  highY: number | null;
  lowY: number | null;
  /** True for the leader and everyone too close to it to call. */
  isLevel: boolean;
}

export interface AxisTick {
  at: number;
  label: string;
}

export interface ChartPlan {
  /** Cheapest first. */
  dots: ChartDot[];
  /** The models on the line, cheapest first. */
  steps: ChartDot[];
  xTicks: AxisTick[];
  yTicks: AxisTick[];
}

export interface Size {
  width: number;
  height: number;
}

export const LEVEL_RADIUS = 6.5;
export const PLAIN_RADIUS = 5;

// Each mark is about double the one before it, as the axis is a log scale.
const PRICE_TICKS = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 40, 80, 160, 320];
// Room beside the cheapest and the dearest model, as a multiple of their price.
const PRICE_ROOM = 1.25;

const Y_TICK_COUNT = 6;
const Y_ROOM_BELOW = 0.06;
const Y_ROOM_ABOVE = 0.02;
const TICK_SLACK = 1e-9;

export function dotRadius({ isLevel }: ChartDot): number {
  return isLevel ? LEVEL_RADIUS : PLAIN_RADIUS;
}

// 40 split in six -> steps of 10.
function niceStep(span: number, count: number): number {
  const rough = span / count;
  const unit = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].map((factor) => factor * unit).find((step) => step >= rough - TICK_SLACK)!;
}

function scoreTicks(low: number, high: number): { value: number; label: string }[] {
  const step = niceStep(high - low, Y_TICK_COUNT);
  const digits = Math.max(0, -Math.floor(Math.log10(step) + TICK_SLACK));
  const ticks: { value: number; label: string }[] = [];
  for (let index = Math.ceil(low / step); index * step <= high + TICK_SLACK; index++) {
    const value = index * step;
    const text = Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    ticks.push({ value, label: value < 0 ? `\u2212${text}` : text });
  }
  return ticks;
}

/** Null when no model has both a score and a price. */
export function planChart({ job, points, steps, level }: Staircase, formatPrice: (dollars: number) => string): ChartPlan | null {
  const readingOf = (model: RankedModel, key: JobKey = job) => model.readings[key]!;
  const priceOf = (model: RankedModel) => model.price!.priceOut;
  // A log scale has no zero, so a free model sits on the left edge.
  const prices = points.map(priceOf).filter((price) => price > 0);
  if (prices.length === 0) {
    return null;
  }

  const [cheap, dear] = [Math.log(Math.min(...prices) / PRICE_ROOM), Math.log(Math.max(...prices) * PRICE_ROOM)];
  const xOf = (price: number) => (price > 0 ? (Math.log(price) - cheap) / (dear - cheap) : 0);

  const lowest = Math.min(...points.map((model) => readingOf(model).score));
  const highest = Math.max(...points.map((model) => readingOf(model).hi ?? readingOf(model).score));
  const span = highest - lowest || 1;
  const [bottom, top] = [lowest - span * Y_ROOM_BELOW, highest + span * Y_ROOM_ABOVE];
  const yOf = (score: number) => (top - score) / (top - bottom);

  const dots = points.map((model): ChartDot => {
    const { score, lo, hi } = readingOf(model);
    return {
      model,
      x: xOf(priceOf(model)),
      y: yOf(score),
      highY: hi === null ? null : yOf(hi),
      lowY: lo === null ? null : yOf(lo),
      isLevel: level.includes(model),
    };
  });

  return {
    dots,
    steps: steps.map((model) => dots.find((dot) => dot.model === model)!),
    xTicks: PRICE_TICKS.map((price) => ({ at: xOf(price), label: formatPrice(price) })).filter(({ at }) => at >= 0 && at <= 1),
    yTicks: scoreTicks(bottom, top).map(({ value, label }) => ({ at: yOf(value), label })),
  };
}

const MAX_SPREAD_PASSES = 30;
const SPREAD_GAP_PX = 1;

/** A dot in pixels, after touching dots have been moved apart. */
export interface PlacedDot {
  dot: ChartDot;
  x: number;
  y: number;
  radius: number;
}

/** Two models at one price and nearly one score sit side by side. */
export function spreadDots(dots: ChartDot[], { width, height }: Size): PlacedDot[] {
  const placed = dots.map((dot) => ({ dot, x: dot.x * width, y: dot.y * height, radius: dotRadius(dot) }));
  for (let pass = 0; pass < MAX_SPREAD_PASSES; pass++) {
    let hasMoved = false;
    placed.forEach((a, index) => {
      for (const b of placed.slice(index + 1)) {
        const room = a.radius + b.radius + SPREAD_GAP_PX;
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        if (Math.hypot(dx, dy) >= room) {
          continue;
        }
        const push = (Math.sqrt(room * room - dy * dy) - Math.abs(dx)) / 2 + 0.05;
        const direction = dx >= 0 ? 1 : -1;
        a.x -= push * direction;
        b.x += push * direction;
        hasMoved = true;
      }
    });
    if (!hasMoved) {
      break;
    }
  }
  return placed;
}

const HOVER_REACH_PX = 34;

/** The dot nearest to a point, if one is close enough to mean. */
export function nearestDot(placed: PlacedDot[], x: number, y: number): PlacedDot | null {
  const distance = (spot: PlacedDot) => Math.hypot(spot.x - x, spot.y - y);
  const [nearest] = [...placed].sort((a, b) => distance(a) - distance(b));
  return nearest && distance(nearest) < HOVER_REACH_PX ? nearest : null;
}

export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

/** Left and right walk by price, up and down by score. */
export function neighborDot(placed: PlacedDot[], from: PlacedDot, key: ArrowKey): PlacedDot | null {
  const isByPrice = key === "ArrowLeft" || key === "ArrowRight";
  const order = [...placed].sort((a, b) => (isByPrice ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x));
  const step = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
  return order[order.indexOf(from) + step] ?? null;
}

const TIP_GAP_PX = 20;
const TIP_DOT_ROOM_PX = 14;
const NARROW_PLOT_PX = 600;

export function isNarrowPlot({ width }: Size): boolean {
  return width < NARROW_PLOT_PX;
}

/**
 * Where the details box goes. On a narrow plot it sits top left, where models
 * would be both cheap and strong and so none are, unless the dot is there.
 */
export function placeTip({ dot, x, y }: PlacedDot, tip: Size, plot: Size): { x: number; y: number } {
  const highY = (dot.highY ?? dot.y) * plot.height;
  const lowY = (dot.lowY ?? dot.y) * plot.height;
  if (isNarrowPlot(plot)) {
    const isCovered = x - TIP_DOT_ROOM_PX < tip.width && Math.min(highY, y - TIP_DOT_ROOM_PX) < tip.height;
    if (!isCovered) {
      return { x: 0, y: 0 };
    }
    const below = Math.max(lowY, y + TIP_DOT_ROOM_PX) + TIP_GAP_PX / 2;
    const hasRoomBelow = below + tip.height <= plot.height;
    return {
      x: Math.min(Math.max(x - tip.width / 2, 0), plot.width - tip.width),
      y: hasRoomBelow ? below : Math.min(highY, y - TIP_DOT_ROOM_PX) - TIP_GAP_PX / 2 - tip.height,
    };
  }
  const right = x + TIP_GAP_PX;
  return {
    x: right + tip.width > plot.width ? x - TIP_GAP_PX - tip.width : right,
    y: Math.max(Math.min(y - tip.height / 2, plot.height - tip.height), 0),
  };
}
