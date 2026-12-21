import { describe, expect, it } from "vitest";
import { answerBadDay, joinNames, trendText } from "@/lib/vibe-copy";

const model = (name: string, latestScore: number) => ({ name, latestScore });
const trend = (direction: "up" | "down" | "flat", pts: number) => ({
  trend: { direction, pts },
  isStale: false,
  isLatestCarryForward: false,
});

describe("answerBadDay", () => {
  it("names the best and the tied worst when nobody is in the bad zone", () => {
    expect(answerBadDay([model("ChatGPT", 61), model("Claude", 48), model("Gemini", 70), model("Grok", 48)])).toBe(
      "Not right now. People are happiest with Gemini, at 70 out of 100, and least happy with Claude and Grok, at 48.",
    );
  });

  it("names every model in the bad zone", () => {
    expect(answerBadDay([model("Claude", 40), model("Gemini", 70)])).toBe(
      "Claude is. People are happiest with Gemini, at 70 out of 100.",
    );
    expect(answerBadDay([model("Claude", 30), model("Grok", 20), model("Gemini", 70)])).toMatch(/^Claude and Grok are\./);
  });

  it("handles all bad, all good, level scores and missing data", () => {
    expect(answerBadDay([model("Claude", 30), model("Grok", 20)])).toBe("They all are. Even Claude only reaches 30 out of 100.");
    expect(answerBadDay([model("Claude", 80), model("Grok", 66)])).toMatch(/^No, they're all doing well\./);
    expect(answerBadDay([model("Claude", 50), model("Grok", 50)])).toBe("All 2 models are level at 50 out of 100.");
    expect(answerBadDay([])).toBeNull();
  });
});

describe("trendText", () => {
  it("describes the day-over-day change", () => {
    expect(trendText(trend("up", 3))).toBe("Up 3 since the last score");
    expect(trendText(trend("down", 2))).toBe("Down 2 since the last score");
    expect(trendText(trend("flat", 0))).toBe("No change since the last score");
    expect(trendText({ ...trend("up", 3), isStale: true })).toBe("Score out of date");
    expect(trendText({ ...trend("up", 3), isLatestCarryForward: true })).toBe("No new posts");
  });
});

describe("joinNames", () => {
  it("joins lists of any length", () => {
    expect(joinNames([])).toBe("");
    expect(joinNames(["A", "B", "C"])).toBe("A, B and C");
  });
});
