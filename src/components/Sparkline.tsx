import { memo } from "react";
import { monotonePath, type PathPoint } from "@/lib/monotone-path";

export interface SparklinePoint {
  score: number;
  isCarryForward: boolean;
}

interface SparklineProps {
  data: SparklinePoint[];
  accent: string;
}

// Internal coordinate space. The SVG scales to the card via
// preserveAspectRatio="none"; the line/dot strokes use vector-effect
// non-scaling-stroke so thickness stays uniform regardless of card width.
// Aspect (~6.25:1) is picked close to the real container (h-12 in a p-6 card)
// so carry-forward markers stay near-circular.
const VB_W = 300;
const VB_H = 48;
const PAD_X = 4;
const PAD_Y = 4;
// Headroom above and below the data, in score points.
const DOMAIN_PAD = 5;

const Sparkline = memo(({ data, accent }: SparklineProps) => {
  const n = data.length;
  if (n < 2) return null;

  const scores = data.map((p) => p.score);
  const domainMin = Math.min(...scores) - DOMAIN_PAD;
  const domainMax = Math.max(...scores) + DOMAIN_PAD;
  const range = domainMax - domainMin || 1;

  const innerW = VB_W - PAD_X * 2;
  const innerH = VB_H - PAD_Y * 2;
  const pts: PathPoint[] = data.map((p, i) => ({
    x: PAD_X + (i / (n - 1)) * innerW,
    y: PAD_Y + (1 - (p.score - domainMin) / range) * innerH,
  }));

  return (
    <svg
      width="100%"
      height="100%"
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      preserveAspectRatio="none"
      role="presentation"
    >
      <path
        d={monotonePath(pts)}
        fill="none"
        stroke={accent}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {pts.map((pt, i) =>
        data[i].isCarryForward ? (
          <circle
            key={i}
            cx={pt.x}
            cy={pt.y}
            r={2.5}
            fill="none"
            stroke={accent}
            strokeWidth={1}
            strokeDasharray="2 1.5"
            vectorEffect="non-scaling-stroke"
          />
        ) : null
      )}
    </svg>
  );
});
Sparkline.displayName = "Sparkline";

export default Sparkline;
