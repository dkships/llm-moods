import type { ModelWithVibes, VersionSentiment } from "@/hooks/useVibesData";
import { MIXED_VIBES_MAX } from "@/lib/vibe-scale";
import type { WeekShift } from "@/lib/week-shift";

type ComparedModel = Pick<ModelWithVibes, "latestScore" | "usualScore" | "isStale" | "isLatestCarryForward">;
type BoardModel = ComparedModel & Pick<ModelWithVibes, "isScoreToday" | "week">;

// Scores move about 3 points on an ordinary day, so a smaller gap isn't news.
const NOTABLE_GAP = 5;
const ABOUT_USUAL = "About usual";

/** True when a fresh score sits well away from the model's own average. */
export function isUnusual({ latestScore, usualScore, isStale, isLatestCarryForward }: ComparedModel): boolean {
  if (isStale || isLatestCarryForward || usualScore === null) {
    return false;
  }
  return Math.abs(latestScore - usualScore) >= NOTABLE_GAP;
}

// Why a score can't be compared with the model's average, if it can't.
function missingText({ usualScore, isStale, isLatestCarryForward }: ComparedModel): string | null {
  if (isStale) {
    return "Score out of date";
  }
  if (isLatestCarryForward) {
    return "No new posts";
  }
  return usualScore === null ? "Too new to compare" : null;
}

/** "7 below usual": the latest score against the model's own average. */
export function usualText(model: ComparedModel): string {
  const missing = missingText(model);
  if (missing) {
    return missing;
  }
  if (!isUnusual(model) || model.usualScore === null) {
    return ABOUT_USUAL;
  }

  const gap = model.latestScore - model.usualScore;
  return `${Math.abs(gap)} ${gap > 0 ? "above" : "below"} usual`;
}

const WEEK_LINES = {
  higher: "Higher this week",
  lower: "Lower this week",
  steady: ABOUT_USUAL,
} as const;

export interface BoardLine {
  text: string;
  /** True for an unusual day or week, which the board shows in stronger type. */
  isNotable: boolean;
}

/** The line under a model's name on the board: an unusual day first, then the week. */
export function boardLine(model: BoardModel): BoardLine {
  const missing = missingText(model);
  if (missing) {
    return { text: missing, isNotable: false };
  }
  if (isUnusual(model)) {
    return { text: model.isScoreToday ? `${usualText(model)} so far today` : usualText(model), isNotable: true };
  }

  const direction = model.week?.direction ?? "steady";
  return { text: WEEK_LINES[direction], isNotable: direction !== "steady" };
}

const WEEK_ANSWERS = {
  higher: "No, a better one than usual.",
  lower: "Yes, worse than usual.",
  lowerButGood: "Lower than usual, but still good.",
  steady: "No more than usual.",
} as const;

/** The model page's answer to "Is Claude having a bad week?". */
export function weekAnswer(name: string, week: WeekShift | null): string {
  if (!week) {
    return `We can't tell right now. ${name} has too few daily scores to compare the past 7 days with the four weeks before.`;
  }

  const comparison = week.direction === "steady"
    ? "about the same as the four weeks before"
    : `against ${Math.round(week.before)} in the four weeks before`;
  const isStillGood = week.direction === "lower" && Math.round(week.average) > MIXED_VIBES_MAX;
  const answer = WEEK_ANSWERS[isStillGood ? "lowerButGood" : week.direction];
  return `${answer} ${name} averaged ${Math.round(week.average)} over the past 7 days, ${comparison}.`;
}

/** The same comparison for a Compare table cell: "52, down from 58". */
export function weekPhrase(week: WeekShift | null): string {
  if (!week) {
    return "Too few scores";
  }
  if (week.direction === "steady") {
    return `${Math.round(week.average)}, about the same`;
  }
  return `${Math.round(week.average)}, ${week.direction === "higher" ? "up" : "down"} from ${Math.round(week.before)}`;
}

// "2026-12-31" -> "Dec 31", the same in every reader's time zone.
function shortDay(day: string): string {
  return new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const countPosts = (count: number): string => `${count} ${count === 1 ? "post" : "posts"}`;

/** What the score under the headline rests on: "So far today, 34 posts", or the day it is from. */
export function scoreDayText(
  { scoreDay, isScoreToday, eligiblePosts }: Pick<ModelWithVibes, "scoreDay" | "isScoreToday" | "eligiblePosts">,
): string | null {
  if (isScoreToday) {
    return `So far today, ${countPosts(eligiblePosts)}`;
  }
  return scoreDay && shortDay(scoreDay);
}

/** "54% positive, from 272 posts since Dec 21", or why there is no share yet. */
export function versionText({ posts, positivePct, since }: Pick<VersionSentiment, "posts" | "positivePct" | "since">): string {
  if (positivePct === null) {
    return `${countPosts(posts)} ${posts === 1 ? "names" : "name"} it so far, too few for a share.`;
  }
  return `${positivePct}% positive, from ${countPosts(posts)} since ${shortDay(since)}`;
}
