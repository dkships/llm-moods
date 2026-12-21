/**
 * Smooth SVG paths through data points without overshoot: a peak in the line
 * is always a real data point. Same method as d3's curveMonotoneX (Steffen
 * 1990), so the curves match what Recharts drew.
 */

export interface PathPoint {
  x: number;
  y: number;
}

// Tangent at an inner point, limited so the curve never passes its neighbours.
function innerTangent(prev: PathPoint, at: PathPoint, next: PathPoint): number {
  const h0 = at.x - prev.x;
  const h1 = next.x - at.x;
  const s0 = (at.y - prev.y) / h0;
  const s1 = (next.y - at.y) / h1;
  if (s0 * s1 <= 0) {
    return 0;
  }
  const p = (s0 * h1 + s1 * h0) / (h0 + h1);
  return Math.sign(s0) * 2 * Math.min(Math.abs(s0), Math.abs(s1), Math.abs(p) / 2);
}

function endTangent(a: PathPoint, b: PathPoint, inner: number): number {
  return ((3 * (b.y - a.y)) / (b.x - a.x) - inner) / 2;
}

/** Path data ("M…C…") for one unbroken run of points, ordered by x. */
export function monotonePath(points: PathPoint[]): string {
  const last = points.length - 1;
  if (last < 1) {
    return "";
  }

  const start = `M${points[0].x},${points[0].y}`;
  if (last === 1) {
    return `${start}L${points[1].x},${points[1].y}`;
  }

  const tangents = points.map((point, i) =>
    i === 0 || i === last ? 0 : innerTangent(points[i - 1], point, points[i + 1]),
  );
  tangents[0] = endTangent(points[0], points[1], tangents[1]);
  tangents[last] = endTangent(points[last - 1], points[last], tangents[last - 1]);

  const curves = points.slice(1).map((to, i) => {
    const from = points[i];
    const dx = (to.x - from.x) / 3;
    return `C${from.x + dx},${from.y + dx * tangents[i]},${to.x - dx},${to.y - dx * tangents[i + 1]},${to.x},${to.y}`;
  });
  return start + curves.join("");
}
