import { describe, expect, it } from "vitest";
import { usualText } from "@/lib/vibe-copy";
import { averageScore } from "@/lib/vibe-scale";

const model = (latestScore: number, usualScore: number | null) => ({
  latestScore,
  usualScore,
  isStale: false,
  isLatestCarryForward: false,
});

describe("usualText", () => {
  it("reports a gap of 5 points or more", () => {
    expect(usualText(model(49, 56))).toBe("7 below usual");
    expect(usualText(model(61, 56))).toBe("5 above usual");
  });

  it("treats smaller moves as normal", () => {
    expect(usualText(model(68, 71))).toBe("About usual");
    expect(usualText(model(60, 56))).toBe("About usual");
  });

  it("says when there is no fair comparison", () => {
    expect(usualText(model(49, null))).toBe("Too new to compare");
    expect(usualText({ ...model(49, 56), isStale: true })).toBe("Score out of date");
    expect(usualText({ ...model(49, 56), isLatestCarryForward: true })).toBe("No new posts");
  });
});

describe("averageScore", () => {
  it("rounds the mean, and needs a week of scores", () => {
    expect(averageScore([50, 50, 50, 50, 50, 50, 54])).toBe(51);
    expect(averageScore([50, 50, 50, 50, 50, 50])).toBeNull();
  });
});
