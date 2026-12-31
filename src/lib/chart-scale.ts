// Y-axis scale for the sentiment charts. Lives outside VibesChart so a page
// can compute one shared domain for several charts (Compare) without pulling
// the lazily loaded chart bundle into its own chunk.

import { SCORE_MAX } from "@/lib/vibe-scale";

export type YDomain = [number, number];

const SCORE_MIN = 0;
const DOMAIN_PAD = 5;
const DOMAIN_SNAP = 5;
const MIN_DOMAIN_SPAN = 30;
const EMPTY_DOMAIN: YDomain = [20, 100];

// Tick steps: 10 for the usual 30–60 point window, 25 once the window is wide
// enough that 10-point ticks would crowd a short chart.
const FINE_TICK_STEP = 10;
const COARSE_TICK_STEP = 25;
const MAX_FINE_TICK_SPAN = 60;

export function computeYDomain(data: { score: number | null }[]): YDomain {
  // Auto-scale around the visible data with a 5-point pad and snap to multiples of 5.
  // Always cap to [0, 100] since scores can never exceed that range.
  const scores = data.map((d) => d.score).filter((v): v is number => typeof v === "number");
  if (scores.length === 0) {
    return EMPTY_DOMAIN;
  }

  const min = Math.min(...scores);
  const max = Math.max(...scores);
  const lo = Math.max(SCORE_MIN, Math.floor((min - DOMAIN_PAD) / DOMAIN_SNAP) * DOMAIN_SNAP);
  const hi = Math.min(SCORE_MAX, Math.ceil((max + DOMAIN_PAD) / DOMAIN_SNAP) * DOMAIN_SNAP);

  // Keep at least a 30-point span so a flat day doesn't crush the line.
  if (hi - lo < MIN_DOMAIN_SPAN) {
    const mid = (hi + lo) / 2;
    const half = MIN_DOMAIN_SPAN / 2;
    return [
      Math.max(SCORE_MIN, Math.round((mid - half) / DOMAIN_SNAP) * DOMAIN_SNAP),
      Math.min(SCORE_MAX, Math.round((mid + half) / DOMAIN_SNAP) * DOMAIN_SNAP),
    ];
  }
  return [lo, hi];
}

// Evenly stepped ticks inside the domain, e.g. [25, 75] -> [30, 40, 50, 60, 70].
// Recharts' own tick picker lands on uneven values (75/55/40/25) for these
// narrow, 5-snapped domains.
export function computeYTicks([lo, hi]: YDomain): number[] {
  const step = hi - lo > MAX_FINE_TICK_SPAN ? COARSE_TICK_STEP : FINE_TICK_STEP;
  const ticks: number[] = [];
  for (let tick = Math.ceil(lo / step) * step; tick <= hi; tick += step) {
    ticks.push(tick);
  }
  return ticks;
}

const ARTICLE_TICK_COUNT = 5;

// Ticks for an arbitrary [lo, hi], e.g. [0, 100] -> 0, 25, 50, 75, 100. The
// step is rounded up to a multiple of 5% of its order of magnitude, and the
// domain's top always gets a tick.
export function computeEvenTicks([lo, hi]: YDomain): number[] {
  if (hi <= lo) {
    return [lo];
  }
  const rough = (hi - lo) / (ARTICLE_TICK_COUNT - 1);
  const digits = Math.floor(Math.log10(rough)) + 1;
  const unit = 10 ** digits * (digits === 1 ? 0.1 : 0.05);
  const step = Math.ceil(Number((rough / unit).toFixed(9))) * unit;
  const ticks: number[] = [];
  for (let i = 0; lo + i * step < hi - 0.99 * step; i++) {
    ticks.push(Number((lo + i * step).toFixed(6)));
  }
  return [...ticks, hi];
}

const TICK_CHAR_WIDTH_PX = 6.6;
const MIN_Y_TICK_SPACING_PX = 18;

export interface XTick {
  index: number;
  text: string;
  x: number;
}

// The x labels that fit: the last day always shows, then each day from the
// left that clears both its left neighbour and the last label by minGap. Edge
// labels are nudged inside the chart.
export function visibleXTicks(
  candidates: { text: string; x: number }[],
  chartWidth: number,
  minGap: number,
): XTick[] {
  const halfWidth = (text: string) => (text.length * TICK_CHAR_WIDTH_PX) / 2;
  const last = candidates.length - 1;
  if (last < 0) {
    return [];
  }

  const tail = candidates[last];
  const tailTick = { index: last, text: tail.text, x: Math.min(tail.x, chartWidth - halfWidth(tail.text)) };
  const limit = tailTick.x - halfWidth(tail.text) - minGap;

  const ticks: XTick[] = [];
  let from = 0;
  candidates.slice(0, last).forEach(({ text, x }, index) => {
    const half = halfWidth(text);
    const at = index === 0 ? Math.max(x, half) : x;
    if (at - half < from || at + half > limit) {
      return;
    }
    ticks.push({ index, text, x: at });
    from = at + half + minGap;
  });
  return [...ticks, tailTick];
}

/** Draw every nth y tick so labels don't touch on a short chart. */
export function yTickStride(ticks: number[], [lo, hi]: YDomain, plotHeight: number): number {
  if (ticks.length < 2 || plotHeight <= 0) {
    return 1;
  }
  const spacing = ((ticks[1] - ticks[0]) / (hi - lo || 1)) * plotHeight;
  return Math.max(1, Math.ceil(MIN_Y_TICK_SPACING_PX / spacing));
}
