import type { ModelWithVibes } from "@/hooks/useVibesData";
import { BAD_VIBES_MAX, GOOD_VIBES_MIN } from "@/lib/vibe-scale";

type ScoredModel = Pick<ModelWithVibes, "name" | "latestScore">;
type TrendModel = Pick<ModelWithVibes, "trend" | "isStale" | "isLatestCarryForward">;

/** "Claude", "Claude and Grok", "Claude, Gemini and Grok". */
export function joinNames(names: string[]): string {
  if (names.length < 2) {
    return names.join("");
  }
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Plain-language change since the previous day, e.g. "Up 3 since yesterday". */
export function trendText(model: TrendModel): string {
  if (model.isStale) {
    return "Not updated recently";
  }
  if (model.isLatestCarryForward) {
    return "No new posts";
  }
  if (model.trend.direction === "flat" || model.trend.pts === 0) {
    return "Same as yesterday";
  }
  return `${model.trend.direction === "up" ? "Up" : "Down"} ${model.trend.pts} since yesterday`;
}

/**
 * Answers the landing page's question, "Is your AI having a bad day?", from
 * the live scores. Null until there are at least two models to compare.
 */
export function answerBadDay(models: ScoredModel[]): string | null {
  if (models.length < 2) {
    return null;
  }

  const scores = models.map((m) => m.latestScore);
  const high = Math.max(...scores);
  const low = Math.min(...scores);
  const namesAt = (score: number) => joinNames(models.filter((m) => m.latestScore === score).map((m) => m.name));

  if (high === low) {
    return `All ${models.length} models are level at ${high} out of 100.`;
  }

  const bad = models.filter((m) => m.latestScore <= BAD_VIBES_MAX);
  if (bad.length === models.length) {
    return `They all are. Even ${namesAt(high)} only reaches ${high} out of 100.`;
  }
  if (bad.length > 0) {
    const verb = bad.length === 1 ? "is" : "are";
    return `${joinNames(bad.map((m) => m.name))} ${verb}. People are happiest with ${namesAt(high)}, at ${high} out of 100.`;
  }

  const opening = low >= GOOD_VIBES_MIN ? "No, they're all doing well." : "Not right now.";
  return `${opening} People are happiest with ${namesAt(high)}, at ${high} out of 100, and least happy with ${namesAt(low)}, at ${low}.`;
}
