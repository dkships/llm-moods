// The 0–100 score is split into three zones. Labels, colors and the zone
// lines drawn on the scale all read these bounds.
export const SCORE_MAX = 100;
export const BAD_VIBES_MAX = 40;
export const MIXED_VIBES_MAX = 65;
export const GOOD_VIBES_MIN = MIXED_VIBES_MAX + 1;

export function clampScore(score: number): number {
  return Math.min(SCORE_MAX, Math.max(0, score));
}
