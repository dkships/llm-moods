import { describe, expect, it } from "vitest";
import { findVolumeCollapses, type VolumeRun } from "../../supabase/functions/_shared/volume-check";

const HOUR_MS = 3_600_000;
const NOW = Date.parse("2026-12-10T22:00:00Z");

// Newest first, one run every 12 hours, like the watchdog's query returns them.
function runsFor(source: string, found: number[], status = "success"): VolumeRun[] {
  return found.map((posts_found, index) => ({
    source,
    status,
    posts_found,
    started_at: new Date(NOW - index * 12 * HOUR_MS).toISOString(),
  }));
}

describe("findVolumeCollapses", () => {
  it("flags a source whose latest runs all fall far below its usual volume", () => {
    // The X actor in December 2026: 250 a run for weeks, then 113, 40, 46.
    const runs = runsFor("scrape-twitter", [113, 40, 46, ...Array(12).fill(250)]);

    expect(findVolumeCollapses(runs)).toEqual([
      { source: "scrape-twitter", recent: [113, 40, 46], usual: 250 },
    ]);
  });

  it("stays quiet when one run is low but the others are normal", () => {
    const runs = runsFor("scrape-twitter", [250, 20, 250, ...Array(12).fill(250)]);

    expect(findVolumeCollapses(runs)).toEqual([]);
  });

  it("stays quiet for a steady source and for one with too little history", () => {
    const steady = runsFor("scrape-hackernews", Array(15).fill(200));
    const young = runsFor("scrape-threads", [1, 1, 1, 40, 40]);

    expect(findVolumeCollapses([...steady, ...young])).toEqual([]);
  });

  it("ignores failed and skipped runs on both sides of the comparison", () => {
    const healthy = runsFor("scrape-reddit-apify", [30, 20, 25, ...Array(10).fill(140)]);
    const skipped = runsFor("scrape-reddit-apify", [0, 0, 0, 0], "skipped");

    expect(findVolumeCollapses([...skipped, ...healthy])).toEqual([
      { source: "scrape-reddit-apify", recent: [30, 20, 25], usual: 140 },
    ]);
  });

  it("does not flag a source that usually finds almost nothing", () => {
    const runs = runsFor("scrape-openrouter", [0, 0, 0, ...Array(12).fill(1)]);

    expect(findVolumeCollapses(runs)).toEqual([]);
  });
});
