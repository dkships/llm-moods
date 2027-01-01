import { describe, expect, it } from "vitest";
import { weekShift, type DailyScore } from "@/lib/week-shift";

const TODAY = "2027-01-01";

const dayBefore = (daysBack: number) =>
  new Date(Date.parse(TODAY) - daysBack * 86_400_000).toISOString().slice(0, 10);

// Scores listed oldest first, ending yesterday.
const endingYesterday = (scores: number[]): DailyScore[] =>
  scores.map((score, i) => ({ day: dayBefore(scores.length - i), score }));

const repeat = (score: number, days: number): number[] => Array.from({ length: days }, () => score);

describe("weekShift", () => {
  // Live scores, Nov 21 to Dec 31, 2026.
  const claude = endingYesterday([
    66, 67, 64, 62, 62, 67, 59, 54, 62, 59, 66, 64, 66, 64, 67, 65, 62, 58, 59, 58, 53,
    57, 56, 57, 58, 61, 57, 54, 47, 45, 49, 50, 52, 53, 52, 55, 52, 53, 55, 47, 47,
  ]);
  const chatgpt = endingYesterday([
    59, 59, 58, 62, 56, 55, 55, 55, 55, 60, 59, 65, 61, 58, 59, 60, 55, 54, 54, 51, 61,
    66, 66, 63, 57, 57, 58, 54, 56, 59, 62, 63, 62, 59, 60, 64, 58, 60, 58, 62, 56,
  ]);

  it("compares the last 7 full days with the 28 before them, unrounded", () => {
    const week = weekShift(claude, TODAY);

    expect(week?.direction).toBe("lower");
    expect(week?.average).toBeCloseTo(51.571, 3);
    expect(week?.before).toBeCloseTo(57.571, 3);
  });

  it("calls an ordinary week steady", () => {
    expect(weekShift(chatgpt, TODAY)).toMatchObject({ direction: "steady" });
  });

  it("leaves today out", () => {
    expect(weekShift([...claude, { day: TODAY, score: 100 }], TODAY)).toEqual(weekShift(claude, TODAY));
  });

  it("turns on at exactly 4 points, whatever the decimals do", () => {
    // 449 / 7 and 1684 / 28 are 4 apart, but floating point says 3.999999999999993.
    expect(449 / 7 - 1684 / 28).toBeLessThan(4);
    const before = [...repeat(60, 24), ...repeat(61, 4)];
    const week = [...repeat(64, 6), 65];

    expect(weekShift(endingYesterday([...before, ...week]), TODAY)).toMatchObject({ direction: "higher" });
  });

  it("stays on above 3 points once it was on, and not before", () => {
    // The gap was 4 two days ago and is 3.1 now.
    const wasOn = endingYesterday([...repeat(60, 28), ...repeat(56, 7), 58, 58]);
    // The gap grows to 3.6 and never reaches 4.
    const neverOn = endingYesterday([...repeat(60, 28), 57, 57, 57, 56, 56, 56, 56]);

    expect(gapOf(wasOn)).toBeGreaterThan(-4);
    expect(gapOf(wasOn)).toBeLessThan(-3);
    expect(weekShift(wasOn, TODAY)?.direction).toBe("lower");
    expect(gapOf(neverOn)).toBeGreaterThan(-4);
    expect(gapOf(neverOn)).toBeLessThan(-3);
    expect(weekShift(neverOn, TODAY)?.direction).toBe("steady");
  });

  it("turns off under 3 points", () => {
    const faded = endingYesterday([...repeat(60, 28), ...repeat(56, 7), 60, 60, 60]);

    expect(gapOf(faded)).toBeGreaterThan(-3);
    expect(weekShift(faded, TODAY)?.direction).toBe("steady");
  });

  it("says nothing with under 5 scores in the week or under 14 before it", () => {
    const withWeekOf = (days: number) =>
      claude.filter(({ day }) => day < dayBefore(7) || day >= dayBefore(days));

    expect(weekShift(withWeekOf(5), TODAY)).not.toBeNull();
    expect(weekShift(withWeekOf(4), TODAY)).toBeNull();
    expect(weekShift(claude.slice(-7 - 14), TODAY)).not.toBeNull();
    expect(weekShift(claude.slice(-7 - 13), TODAY)).toBeNull();
    expect(weekShift([], TODAY)).toBeNull();
  });
});

function gapOf(days: DailyScore[]): number {
  const week = weekShift(days, TODAY);
  return week ? week.average - week.before : Number.NaN;
}
