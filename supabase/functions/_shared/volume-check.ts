// Volume-collapse check for the pipeline watchdog.
//
// A scraper can finish every run "successfully" while its yield falls apart:
// in December 2026 the X actor went from 250 tweets a run to about 40 and
// every run was still recorded as a success, so nothing alerted for 10 days.
// Run status cannot see that; only the count can.
//
//   newest ───────────────────────────────────────────── oldest
//   [ recent: 3 runs ] [ baseline: the healthy runs before them ]
//      all below half       median = the source's usual volume
//
// Zero-import and Deno-free so vitest can load it.

export interface VolumeRun {
  source: string;
  status: string;
  posts_found: number | null;
  started_at: string;
}

export interface VolumeCollapse {
  source: string;
  recent: number[];
  usual: number;
}

// One bad run is noise (a quiet hour, a rate limit); three in a row is a trend.
const RECENT_RUNS = 3;
// Fewer baseline runs than this and the median says little about "usual".
const MIN_BASELINE_RUNS = 8;
// Every recent run must fall below this share of the usual volume.
const COLLAPSE_RATIO = 0.5;
// A source that usually finds a handful of posts has no volume to collapse.
const MIN_USUAL_VOLUME = 20;

const HEALTHY_STATUSES: ReadonlySet<string> = new Set(["success", "partial"]);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle];
  }
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Sources whose latest healthy runs all found far fewer posts than usual. */
export function findVolumeCollapses(runs: VolumeRun[]): VolumeCollapse[] {
  const countsBySource = new Map<string, number[]>();
  const newestFirst = [...runs].sort(
    (a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime(),
  );

  // Failed and skipped runs have their own alerts and no meaningful count.
  for (const run of newestFirst) {
    if (!HEALTHY_STATUSES.has(run.status)) {
      continue;
    }
    const counts = countsBySource.get(run.source) ?? [];
    counts.push(run.posts_found ?? 0);
    countsBySource.set(run.source, counts);
  }

  const collapses: VolumeCollapse[] = [];
  for (const [source, counts] of countsBySource) {
    const recent = counts.slice(0, RECENT_RUNS);
    const baseline = counts.slice(RECENT_RUNS);
    if (recent.length < RECENT_RUNS || baseline.length < MIN_BASELINE_RUNS) {
      continue;
    }

    const usual = median(baseline);
    if (usual < MIN_USUAL_VOLUME) {
      continue;
    }

    const floor = usual * COLLAPSE_RATIO;
    if (recent.every((count) => count < floor)) {
      collapses.push({ source, recent, usual });
    }
  }

  return collapses;
}
