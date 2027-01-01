import type { ModelWithVibes } from "@/hooks/useVibesData";

type ComparedModel = Pick<ModelWithVibes, "latestScore" | "usualScore" | "isStale" | "isLatestCarryForward">;

// Scores move about 3 points on an ordinary day, so a smaller gap isn't news.
const NOTABLE_GAP = 5;

/** True when a fresh score sits well away from the model's own average. */
export function isUnusual({ latestScore, usualScore, isStale, isLatestCarryForward }: ComparedModel): boolean {
  if (isStale || isLatestCarryForward || usualScore === null) {
    return false;
  }
  return Math.abs(latestScore - usualScore) >= NOTABLE_GAP;
}

/** "7 below usual": the latest score against the model's own average. */
export function usualText(model: ComparedModel): string {
  const { latestScore, usualScore, isStale, isLatestCarryForward } = model;
  if (isStale) {
    return "Score out of date";
  }
  if (isLatestCarryForward) {
    return "No new posts";
  }
  if (usualScore === null) {
    return "Too new to compare";
  }

  if (!isUnusual(model)) {
    return "About usual";
  }

  const gap = latestScore - usualScore;
  return `${Math.abs(gap)} ${gap > 0 ? "above" : "below"} usual`;
}
