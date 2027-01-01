/** What the score trend draws: its days, its scale, and where lines and labels go in a plot of a given size. */

import type { ModelWithVibes } from "@/hooks/useVibesData";
import type { ModelSlug, VendorEvent } from "@/data/vendor-events";
import { joinNames } from "@/lib/rankings";
import type { VibesHistoryRow } from "@/lib/use-chart-data";
import { clampScore } from "@/lib/vibe-scale";

/** One measured day of a model's score. A day without a row is a gap in the line. */
export interface TrendPoint {
  /** Pacific day, "2026-12-31". */
  date: string;
  score: number;
  /** The day isn't over, so the score can still move. */
  isProvisional: boolean;
  /** No new posts that day: the score repeats the day before. */
  isCarried: boolean;
}

export interface TrendSeries {
  slug: ModelSlug;
  name: string;
  points: TrendPoint[];
  latestScore: number | null;
  /** Under the score: "So far today, 34 posts". */
  caption: string;
}

export type TrendRange = 7 | 30;

const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (date: string): number => Date.parse(date) / DAY_MS;
const dayLabel = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, "2026-12-31".length);

/**
 * History rows as points, ending on the day the headline score is from. The
 * headline skips a day with too few posts, and the marker has to agree with it.
 * The history can also be the older request, without the headline's day yet.
 */
export function trendPoints(
  rows: VibesHistoryRow[],
  { scoreDay, isScoreToday, latestScore }: Pick<ModelWithVibes, "scoreDay" | "isScoreToday" | "latestScore">,
): TrendPoint[] {
  if (scoreDay === null) {
    return [];
  }
  const points = rows
    .map((row) => {
      const date = new Date(row.period_start).toISOString().slice(0, "2026-12-31".length);
      const isLatest = date === scoreDay;
      return {
        date,
        // The two requests can be minutes apart.
        score: isLatest ? latestScore : row.score,
        isProvisional: isLatest && isScoreToday,
        isCarried: row.score_basis_status === "carried_forward",
      };
    })
    .filter(({ date }) => date <= scoreDay);
  if (!points.some(({ date }) => date === scoreDay)) {
    points.push({ date: scoreDay, score: latestScore, isProvisional: isScoreToday, isCarried: false });
  }
  return points.sort((a, b) => a.date.localeCompare(b.date));
}

// The week view adds today to the 7 finished days the headline averages.
const DAYS_SHOWN: Record<TrendRange, number> = { 7: 8, 30: 30 };

/** Every day on the chart, oldest first, ending on the newest score. */
export function trendDays(series: TrendSeries[], range: TrendRange): string[] {
  const newest = series.flatMap(({ points }) => points.slice(-1)).map(({ date }) => date).sort().pop();
  if (!newest) {
    return [];
  }
  const count = DAYS_SHOWN[range];
  return Array.from({ length: count }, (_, i) => dayLabel(dayNumber(newest) - (count - 1 - i)));
}

export interface ScoreRange {
  low: number;
  high: number;
}

/** What the scale shows while nothing falls outside it, and before scores load. */
export const DEFAULT_RANGE: ScoreRange = { low: 30, high: 90 };
const RANGE_PAD = 5;
const RANGE_STEP = 10;

/** The part of the 0-100 scale to draw: the usual one, widened to hold every score. */
export function scoreRange(scores: number[]): ScoreRange {
  const low = Math.floor((Math.min(...scores, DEFAULT_RANGE.high) - RANGE_PAD) / RANGE_STEP) * RANGE_STEP;
  const high = Math.ceil((Math.max(...scores, DEFAULT_RANGE.low) + RANGE_PAD) / RANGE_STEP) * RANGE_STEP;
  return {
    low: clampScore(Math.min(DEFAULT_RANGE.low, low)),
    high: clampScore(Math.max(DEFAULT_RANGE.high, high)),
  };
}

/** How far down the plot a score sits: 0 at the top, 1 at the bottom. */
export function depthOf(score: number, { low, high }: ScoreRange): number {
  return (high - score) / (high - low);
}

/** Unbroken runs of points; a missing day ends one. */
export function trendRuns(points: TrendPoint[]): TrendPoint[][] {
  const runs: TrendPoint[][] = [];
  for (const [i, point] of points.entries()) {
    const isNext = i > 0 && dayNumber(point.date) - dayNumber(points[i - 1].date) === 1;
    if (isNext) {
      runs[runs.length - 1].push(point);
    } else {
      runs.push([point]);
    }
  }
  return runs;
}

/** "2026-12-31" -> "Dec 31", the same in every reader's time zone. */
export function shortDay(date: string): string {
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** The day's name on the axis and in the tooltip: "Today" only for a day still running. */
export function dayName(date: string, series: TrendSeries[]): string {
  const isToday = series.some(({ points }) => points.some((point) => point.isProvisional && point.date === date));
  return isToday ? "Today" : shortDay(date);
}

export interface LaunchMark {
  date: string;
  /** "Opus and Sonnet 5.6". */
  names: string;
}

// People say "Opus 5.6" and "Helium", and the page already names the family.
// "Gemini 4 Neon" and "Grok 5" make no sense without it.
const spokenName = (model: string): string => model.replace(/^(Claude|Gemini) (?=[A-Za-z])/, "");

// Two launches of one version share the number: "Opus and Sonnet 5.6".
function launchNames(names: string[]): string {
  const versions = new Set(names.map((name) => name.split(" ").pop()));
  const [version] = versions;
  if (names.length < 2 || versions.size > 1 || !version) {
    return joinNames(names);
  }
  return `${joinNames(names.map((name) => name.slice(0, -version.length).trim()))} ${version}`;
}

/** The launches on the chart's days, one mark a day. Nothing else is drawn: an incident next to a dip would read as its cause. */
export function launchMarks(events: VendorEvent[], days: string[]): LaunchMark[] {
  return days.flatMap((date) => {
    const names = events
      .filter(({ eventType, eventDate }) => eventType === "model_launch" && eventDate === date)
      .flatMap(({ models, title }) => models ?? [title.replace(/ launch$/i, "")])
      .map(spokenName);
    return names.length > 0 ? [{ date, names: launchNames(names) }] : [];
  });
}

export interface LaunchLabel {
  date: string;
  text: string;
  side: "left" | "right";
  /** 0 is the top row; 1 is used when the top row is taken. */
  row: number;
}

const LABEL_CHAR_PX = 7;
const LABEL_GAP_PX = 8;
const LABEL_ROWS = [0, 1];

type LabelSpot = LaunchLabel & { from: number; to: number; isCrossing: boolean };

// The newest launch picks its place first.
function placeNames(marks: LaunchMark[], xOf: (date: string) => number, width: number, suffix: string): LabelSpot[] {
  const placed: LabelSpot[] = [];
  for (const { date, names } of [...marks].reverse()) {
    const x = xOf(date);
    const text = names + suffix;
    const length = text.length * LABEL_CHAR_PX + LABEL_GAP_PX;
    const spots = LABEL_ROWS.flatMap((row) =>
      (["right", "left"] as const).map((side) => {
        const from = side === "right" ? x : x - length;
        const to = from + length;
        const isCrossing = marks.some((other) => other.date !== date && xOf(other.date) > from && xOf(other.date) < to);
        return { date, text, side, row, from, to, isCrossing };
      }),
    ).filter(({ row, from, to }) => from >= 0 && to <= width && !placed.some((other) =>
      other.row === row && from < other.to + LABEL_GAP_PX && other.from < to + LABEL_GAP_PX));
    const spot = spots.find(({ isCrossing }) => !isCrossing) ?? spots[0];
    if (spot) {
      placed.push(spot);
    }
  }
  return placed;
}

/**
 * Where each launch's name fits beside its line. All of them say "launch" when
 * that leaves room for every name, and none do otherwise. A name that still
 * fits nowhere is left off; the day's tooltip has it.
 */
export function placeLaunchLabels(marks: LaunchMark[], xOf: (date: string) => number, width: number): LaunchLabel[] {
  const full = placeNames(marks, xOf, width, " launch");
  const isRoomy = full.length === marks.length && !full.some(({ isCrossing }) => isCrossing);
  const labels = isRoomy ? full : placeNames(marks, xOf, width, "");
  return labels.map(({ date, text, side, row }) => ({ date, text, side, row }));
}

export type TrendLayout = "one" | "two";

export interface PlotSize {
  width: number;
  height: number;
  /** Zone names sit left of the plot, scores right of it. */
  isWide: boolean;
}

export interface Plot extends PlotSize {
  firstX: number;
  days: string[];
  x: (date: string) => number;
  y: (score: number) => number;
}

// Room before the first day for "Usual 58", or for two names on a phone.
const LEAD_PX = { one: 72, twoWide: 8, twoNarrow: 62 } as const;
// Today keeps some room on a phone, so its dashed step stays visible.
const MIN_TODAY_GAP_PX = 24;

/** Where each day and score lands in the measured plot; its right edge is the scale. */
export function buildPlot(size: PlotSize, days: string[], range: ScoreRange, layout: TrendLayout): Plot {
  const two = size.isWide ? LEAD_PX.twoWide : LEAD_PX.twoNarrow;
  const firstX = layout === "one" ? LEAD_PX.one : two;
  const last = days.length - 1;
  const todayGap = Math.max((size.width - firstX) / last, MIN_TODAY_GAP_PX);
  return {
    ...size,
    firstX,
    days,
    x: (date) => {
      const i = days.indexOf(date);
      return i === last ? size.width : firstX + (i / (last - 1)) * (size.width - todayGap - firstX);
    },
    y: (score) => depthOf(score, range) * size.height,
  };
}

const MIN_WEEKLY_TICKS_PX = 200;
const MIN_DAILY_TICKS_PX = 480;

/** Days named on the axis: the newest, then every seventh back. A week names each day, or every second on a phone. */
export function tickDays({ days, width, firstX }: Plot): string[] {
  const room = width - firstX;
  const isMonth = days.length === DAYS_SHOWN[30];
  const step = isMonth ? (room < MIN_WEEKLY_TICKS_PX ? 14 : 7) : (room < MIN_DAILY_TICKS_PX ? 2 : 1);
  return days.filter((_, i) => (days.length - 1 - i) % step === 0);
}

/** What a screen reader hears when it lands on the chart. */
export function trendSummary(series: TrendSeries[], range: TrendRange, usual: number | null): string {
  const names = joinNames(series.map(({ name }) => name));
  const latest = series
    .filter(({ latestScore }) => latestScore !== null)
    .map(({ name, latestScore, caption }) => `${name} ${latestScore}${caption && ` (${caption})`}`);
  return [
    `${names}, daily score out of 100, past ${range} days.`,
    latest.length > 0 && `Latest: ${latest.join(", ")}.`,
    usual !== null && `Usual is ${usual}, the average of the four weeks before the past 7 days.`,
    "Use the arrow keys to read each day.",
  ].filter(Boolean).join(" ");
}
