/**
 * The weekly change: a model's average over the last 7 finished Pacific days
 * against the 28 days before them. Today is never counted.
 *
 *   |------ 28 days before ------|-- past 7 days --| today
 */

const WEEK_DAYS = 7;
const BEFORE_DAYS = 28;

// Fewer scores than this and no statement is made.
const MIN_WEEK_SCORES = 5;
const MIN_BEFORE_SCORES = 14;

// The label turns on at 4 points and stays until the gap is under 3. With one
// limit for both, a model sitting near it would change label every day. The
// last 7 days are replayed to know whether the label was already on, which is
// why the page asks for 42 days of scores (SCORE_HISTORY_DAYS).
const TURN_ON_GAP = 4;
const TURN_OFF_GAP = 3;
const REPLAY_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** One measured daily score. Leave out carried-forward days: they only repeat the day before. */
export interface DailyScore {
  /** Pacific day, "2026-12-31". */
  day: string;
  score: number;
}

export type WeekDirection = "higher" | "lower" | "steady";

export interface WeekShift {
  /** Average of the past 7 days, unrounded. */
  average: number;
  /** Average of the four weeks before them, unrounded. */
  before: number;
  direction: WeekDirection;
}

interface Totals {
  sum: number;
  count: number;
}

const dayNumber = (day: string): number => Date.parse(day) / DAY_MS;

// Scores from day `start` up to, but not including, day `end`.
function totalsBetween(days: DailyScore[], start: number, end: number): Totals {
  const scores = days.filter(({ day }) => dayNumber(day) >= start && dayNumber(day) < end);
  return { sum: scores.reduce((sum, { score }) => sum + score, 0), count: scores.length };
}

// The two averages as they stood on one day, or null with too few scores.
function averagesOn(days: DailyScore[], today: number) {
  const weekStart = today - WEEK_DAYS;
  const week = totalsBetween(days, weekStart, today);
  const before = totalsBetween(days, weekStart - BEFORE_DAYS, weekStart);
  if (week.count < MIN_WEEK_SCORES || before.count < MIN_BEFORE_SCORES) {
    return null;
  }

  return {
    average: week.sum / week.count,
    before: before.sum / before.count,
    // One division, so a gap of exactly 4 doesn't come out as 3.9999999.
    gap: (week.sum * before.count - before.sum * week.count) / (week.count * before.count),
  };
}

function nextDirection(current: WeekDirection, gap: number): WeekDirection {
  const heading = gap > 0 ? "higher" : "lower";
  const neededGap = heading === current ? TURN_OFF_GAP : TURN_ON_GAP;
  return Math.abs(gap) >= neededGap ? heading : "steady";
}

/** How the past week compares with the four weeks before it; null with too few scores to say. */
export function weekShift(measuredDays: DailyScore[], today: string): WeekShift | null {
  let direction: WeekDirection = "steady";
  let latest: ReturnType<typeof averagesOn> = null;

  for (let daysBack = REPLAY_DAYS - 1; daysBack >= 0; daysBack -= 1) {
    latest = averagesOn(measuredDays, dayNumber(today) - daysBack);
    direction = latest ? nextDirection(direction, latest.gap) : "steady";
  }

  return latest && { average: latest.average, before: latest.before, direction };
}
