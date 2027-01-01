import { describe, expect, it } from "vitest";
import { boardLine, scoreDayText, usualText, versionText, weekAnswer, weekPhrase } from "@/lib/vibe-copy";
import { averageScore } from "@/lib/vibe-scale";
import type { WeekShift } from "@/lib/week-shift";

const model = (latestScore: number, usualScore: number | null) => ({
  latestScore,
  usualScore,
  isStale: false,
  isLatestCarryForward: false,
  isScoreToday: false,
  week: null as WeekShift | null,
});

const LOWER: WeekShift = { average: 51.57, before: 57.61, direction: "lower" };
const HIGHER: WeekShift = { average: 49.4, before: 44.2, direction: "higher" };
const STEADY: WeekShift = { average: 60.1, before: 58.9, direction: "steady" };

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

describe("boardLine", () => {
  it("leads with an unusual day, and says when that day is unfinished", () => {
    const unusual = { ...model(56, 48), week: LOWER };

    expect(boardLine(unusual)).toEqual({ text: "8 above usual", isNotable: true });
    expect(boardLine({ ...unusual, isScoreToday: true })).toEqual({ text: "8 above usual so far today", isNotable: true });
  });

  it("falls back to the week, then to usual", () => {
    expect(boardLine({ ...model(54, 55), week: LOWER, isScoreToday: true })).toEqual({ text: "Lower this week", isNotable: true });
    expect(boardLine({ ...model(54, 55), week: HIGHER })).toEqual({ text: "Higher this week", isNotable: true });
    expect(boardLine({ ...model(54, 55), week: STEADY })).toEqual({ text: "About usual", isNotable: false });
    expect(boardLine(model(54, 55))).toEqual({ text: "About usual", isNotable: false });
  });

  it("says first when there is no fresh score", () => {
    const old = { ...model(40, 56), week: LOWER };

    expect(boardLine({ ...old, isStale: true })).toEqual({ text: "Score out of date", isNotable: false });
    expect(boardLine({ ...old, isLatestCarryForward: true })).toEqual({ text: "No new posts", isNotable: false });
    expect(boardLine(model(40, null))).toEqual({ text: "Too new to compare", isNotable: false });
  });
});

describe("weekAnswer", () => {
  it("answers whether the model is having a bad week", () => {
    expect(weekAnswer("Claude", LOWER))
      .toBe("Yes, worse than usual. Claude averaged 52 over the past 7 days, against 58 in the four weeks before.");
    expect(weekAnswer("ChatGPT", STEADY))
      .toBe("No more than usual. ChatGPT averaged 60 over the past 7 days, about the same as the four weeks before.");
    expect(weekAnswer("Grok", HIGHER))
      .toBe("No, a better one than usual. Grok averaged 49 over the past 7 days, against 44 in the four weeks before.");
  });

  it("doesn't call a week bad while the score is still good", () => {
    expect(weekAnswer("Gemini", { average: 69.1, before: 72.6, direction: "lower" }))
      .toBe("Lower than usual, but still good. Gemini averaged 69 over the past 7 days, against 73 in the four weeks before.");
  });

  it("doesn't guess without enough scores", () => {
    expect(weekAnswer("Grok", null))
      .toBe("We can't tell right now. Grok has too few daily scores to compare the past 7 days with the four weeks before.");
  });
});

describe("weekPhrase", () => {
  it("fits the same comparison in a table cell", () => {
    expect(weekPhrase(LOWER)).toBe("52, down from 58");
    expect(weekPhrase(HIGHER)).toBe("49, up from 44");
    expect(weekPhrase(STEADY)).toBe("60, about the same");
    expect(weekPhrase(null)).toBe("Too few scores");
  });
});

describe("scoreDayText", () => {
  it("counts today's posts, or names the day the score is from", () => {
    expect(scoreDayText({ scoreDay: "2027-01-01", isScoreToday: true, eligiblePosts: 34 })).toBe("So far today, 34 posts");
    expect(scoreDayText({ scoreDay: "2027-01-01", isScoreToday: true, eligiblePosts: 1 })).toBe("So far today, 1 post");
    expect(scoreDayText({ scoreDay: "2026-12-31", isScoreToday: false, eligiblePosts: 96 })).toBe("Dec 31");
    expect(scoreDayText({ scoreDay: null, isScoreToday: false, eligiblePosts: 0 })).toBeNull();
  });
});

describe("versionText", () => {
  it("gives a share only from 100 posts on", () => {
    expect(versionText({ posts: 272, positivePct: 54, since: "2026-12-21" })).toBe("54% positive, from 272 posts since Dec 21");
    expect(versionText({ posts: 30, positivePct: null, since: "2026-12-31" })).toBe("30 posts name it so far, too few for a share.");
    expect(versionText({ posts: 1, positivePct: null, since: "2026-12-31" })).toBe("1 post names it so far, too few for a share.");
  });
});

describe("averageScore", () => {
  it("rounds the mean, and needs a week of scores", () => {
    expect(averageScore([50, 50, 50, 50, 50, 50, 54])).toBe(51);
    expect(averageScore([50, 50, 50, 50, 50, 50])).toBeNull();
  });
});
