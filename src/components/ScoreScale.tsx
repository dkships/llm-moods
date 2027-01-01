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
  /** The model's usual score; a bar runs from here to the marker. */
  usual?: number | null;
  muted?: boolean;
  /** open: that day isn't over, so the marker is hollow, as on the chart. */
  day?: "open" | "over";
  className?: string;
}

/**
 * One score on the 0–100 scale. The parent sets the height, so scales stacked
 * in rows share continuous zone lines and read as a single plot:
 *
 *   0 ───────────│───●▓▓▓▓│──────────── 100
 *               40        65
 *
 * Decorative: every caller also prints the score and its gap as text.
 */
const ScoreScale = ({ score, usual = null, muted = false, day = "over", className = "" }: ScoreScaleProps) => {
  return (
    <div className={`relative ${className}`} aria-hidden="true">
      {[BAD_VIBES_MAX, MIXED_VIBES_MAX].map((bound) => (
        <span key={bound} className="absolute inset-y-0 w-px bg-border" style={{ left: `${bound}%` }} />
      ))}
      <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-border" />
      {usual !== null && (
        <span
          className="absolute top-1/2 h-[9px] -translate-y-1/2 rounded-full bg-usual"
          style={{ left: `${clampScore(Math.min(usual, score))}%`, width: `${Math.abs(score - usual)}%` }}
        />
      )}
      <span
        className={`scale-marker absolute top-1/2 h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-background ${muted ? "opacity-80" : ""}`}
        style={{ left: `${clampScore(score)}%`, background: getVibeStatus(score).color }}
      >
        {day === "open" && <span className="absolute inset-[3.5px] rounded-full bg-background" data-hollow="" />}
      </span>
    </div>
  );
};

export default ScoreScale;
