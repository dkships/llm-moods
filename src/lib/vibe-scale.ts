// The 0–100 score is split into three zones. Labels, colors and the zone
// lines drawn on the scale all read these bounds.
export const SCORE_MAX = 100;
export const BAD_VIBES_MAX = 40;
export const MIXED_VIBES_MAX = 65;

/** How many earlier daily scores make up a model's usual score. */
export const USUAL_SCORE_DAYS = 28;
const MIN_USUAL_SCORES = 7;

export function clampScore(score: number): number {
  return Math.min(SCORE_MAX, Math.max(0, score));
}

/** Rounded mean, or null when there are too few scores to call it usual. */
export function averageScore(scores: number[]): number | null {
  if (scores.length < MIN_USUAL_SCORES) {
    return null;
  }
  return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
}
