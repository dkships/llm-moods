import type { SparklinePoint } from "@/components/Sparkline";
import { BAD_VIBES_MAX, MIXED_VIBES_MAX, SCORE_MAX, clampScore } from "@/lib/vibe-scale";
import { getVibeStatus } from "@/lib/vibes";

const ZONES = [
  { label: "Bad", from: 0, to: BAD_VIBES_MAX },
  { label: "Mixed", from: BAD_VIBES_MAX, to: MIXED_VIBES_MAX },
  { label: "Good", from: MIXED_VIBES_MAX, to: SCORE_MAX },
] as const;

/** Zone names above a scale, or above a column of them. */
export const ScaleHeader = ({ className = "" }: { className?: string }) => (
  <div className={`relative h-5 text-meta text-text-tertiary ${className}`} aria-hidden="true">
    {ZONES.map((zone) => (
      <span
        key={zone.label}
        className="absolute text-center"
        style={{ left: `${zone.from}%`, width: `${zone.to - zone.from}%` }}
      >
        {zone.label}
      </span>
    ))}
  </div>
);

interface ScoreScaleProps {
  score: number;
  /** Recent daily scores; their spread is drawn as a band behind the marker. */
  history?: SparklinePoint[];
  muted?: boolean;
  className?: string;
}

/**
 * One score on the 0–100 scale. The parent sets the height, so scales stacked
 * in rows share continuous zone lines and read as a single plot:
 *
 *   0 ───────────│─────▓▓●▓│──────────── 100
 *               40        65
 *
 * Decorative: every caller also prints the score as text.
 */
const ScoreScale = ({ score, history = [], muted = false, className = "" }: ScoreScaleProps) => {
  const scores = history.map((point) => clampScore(point.score));
  const low = scores.length > 1 ? Math.min(...scores) : null;
  const high = scores.length > 1 ? Math.max(...scores) : null;

  return (
    <div className={`relative ${className}`} aria-hidden="true">
      {[BAD_VIBES_MAX, MIXED_VIBES_MAX].map((bound) => (
        <span key={bound} className="absolute inset-y-0 w-px bg-border" style={{ left: `${bound}%` }} />
      ))}
      <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-secondary" />
      {low !== null && high !== null && (
        <span
          className="absolute top-1/2 h-[9px] -translate-y-1/2 rounded-full bg-track"
          style={{ left: `${low}%`, width: `${high - low}%` }}
        />
      )}
      <span
        className={`scale-marker absolute top-1/2 h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-background ${muted ? "opacity-60" : ""}`}
        style={{ left: `${clampScore(score)}%`, background: getVibeStatus(score).color }}
      />
    </div>
  );
};

export default ScoreScale;
