import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ScoreTrend, { type TrendSeries } from "@/components/ScoreTrend";
import type { VendorEvent } from "@/data/vendor-events";
import { launchMarks, placeLaunchLabels, scoreRange, trendDays, trendPoints } from "@/lib/score-trend";
import type { VibesHistoryRow } from "@/lib/use-chart-data";

const DAY_COUNT = 31;
const dayAt = (i: number) => new Date(Date.UTC(2026, 11, 2 + i)).toISOString().slice(0, 10);

const row = (date: string, score: number, basis = "measured") =>
  ({ period_start: `${date}T08:00:00+00:00`, score, score_basis_status: basis }) as VibesHistoryRow;
const launch = (eventDate: string, models: string[]) =>
  ({ eventDate, eventType: "model_launch", title: "Launch", models }) as unknown as VendorEvent;

// Dec 2 to Jan 1, where Jan 1 is today and Dec 30 had no new posts.
const rows = Array.from({ length: DAY_COUNT }, (_, i) =>
  row(dayAt(i), 50 + (i % 5), dayAt(i) === "2026-12-30" ? "carried_forward" : "measured"));
const today = { scoreDay: "2027-01-01", isScoreToday: true, latestScore: 54 };

const claude: TrendSeries = {
  slug: "claude", name: "Claude", points: trendPoints(rows, today), latestScore: 54, caption: "So far today, 34 posts",
};
const grok: TrendSeries = {
  slug: "grok", name: "Grok", points: trendPoints(rows.slice(0, 29), { scoreDay: "2026-12-30", isScoreToday: false, latestScore: 47 }), latestScore: 47, caption: "Dec 30",
};

// jsdom has no layout, and the lines are only drawn inside a box with a size.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(270);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("trendPoints", () => {
  it("ends on the day of the headline score, so a thin today is not drawn", () => {
    const points = trendPoints(rows, { scoreDay: "2026-12-31", isScoreToday: false, latestScore: 47 });

    expect(points[points.length - 1]).toEqual({ date: "2026-12-31", score: 47, isProvisional: false, isCarried: false });
  });

  it("marks an unfinished today and a day without new posts", () => {
    const points = trendPoints(rows, today);

    expect(points.filter(({ isProvisional }) => isProvisional).map(({ date }) => date)).toEqual(["2027-01-01"]);
    expect(points.filter(({ isCarried }) => isCarried).map(({ date }) => date)).toEqual(["2026-12-30"]);
  });
});

describe("a day the history doesn't have yet", () => {
  // A tab left open overnight: the headline moved on to today, the history hadn't.
  it("still ends on the headline score", () => {
    const yesterday = rows.slice(0, -1);
    const points = trendPoints(yesterday, { scoreDay: "2027-01-01", isScoreToday: true, latestScore: 62 });

    expect(points).toHaveLength(DAY_COUNT);
    expect(points[points.length - 1]).toEqual({ date: "2027-01-01", score: 62, isProvisional: true, isCarried: false });
    expect(trendPoints([], { scoreDay: null, isScoreToday: false, latestScore: 50 })).toEqual([]);
  });
});

describe("scoreRange", () => {
  it("holds the usual level as well as the scores", () => {
    render(<ScoreTrend series={[claude]} days={30} usual={24} isLoading={false} />);
    const label = screen.getByText("Usual 24");

    expect(scoreRange([54, 24]).low).toBe(10);
    expect(Number(label.getAttribute("y"))).toBeLessThan(250);
  });
});

describe("trendDays", () => {
  it("shows the seven finished days and today, or thirty days", () => {
    expect(trendDays([claude], 7)).toHaveLength(8);
    expect(trendDays([claude], 7)[0]).toBe("2026-12-25");
    expect(trendDays([claude], 30)[0]).toBe("2026-12-03");
  });
});

describe("launch names", () => {
  const days = trendDays([claude], 30);
  const names = (events: VendorEvent[]) => launchMarks(events, days).map((mark) => mark.names);

  it("joins versions launched together and drops the family name where it isn't needed", () => {
    expect(names([launch("2026-12-21", ["Claude Opus 5.6", "Claude Sonnet 5.6"])])).toEqual(["Opus and Sonnet 5.6"]);
    expect(names([launch("2026-12-18", ["Gemini Helium"])])).toEqual(["Helium"]);
    expect(names([launch("2026-12-18", ["Gemini 4 Neon"]), launch("2026-12-31", ["Grok 5"])])).toEqual(["Gemini 4 Neon", "Grok 5"]);
  });

  it("keeps incidents off the chart", () => {
    expect(names([{ ...launch("2026-12-21", ["Claude Opus 5.6"]), eventType: "incident_observed" }])).toEqual([]);
  });

  it("puts neighbouring names on either side of their lines", () => {
    const marks = launchMarks([launch("2026-12-16", ["Gemini Titanium"]), launch("2026-12-18", ["Gemini Helium"])], days);
    const placed = (width: number) => placeLaunchLabels(marks, (date) => days.indexOf(date) * 10 + 60, width)
      .map(({ text, side, row: line }) => [text, side, line]);

    expect(placed(400)).toEqual([["Helium launch", "right", 0], ["Titanium launch", "left", 0]]);
    // Too tight for one of them, so neither says "launch".
    expect(placed(300)).toEqual([["Helium", "right", 0], ["Titanium", "left", 0]]);
  });
});

describe("ScoreTrend", () => {
  it("names the chart's range, score and usual level", () => {
    render(<ScoreTrend series={[claude]} days={30} usual={58} isLoading={false} />);

    const chart = screen.getByRole("group", { name: /claude, daily score out of 100, past 30 days/i });
    expect(chart).toHaveAccessibleName(/Latest: Claude 54 \(So far today, 34 posts\)\. Usual is 58/);
    expect(within(chart).getByText("Usual 58")).toBeInTheDocument();
  });

  it("reads one day at a time from the keyboard", () => {
    render(<ScoreTrend series={[claude]} days={30} isLoading={false} events={[launch("2026-12-03", ["Claude Opus 5.6"])]} />);
    const chart = screen.getByRole("group");

    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(screen.getByText("Dec 31", { selector: "p" })).toBeInTheDocument();

    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(screen.getByText("No new posts, so this repeats the day before")).toBeInTheDocument();

    fireEvent.keyDown(chart, { key: "Home" });
    expect(screen.getByText("Opus 5.6 launch", { selector: "p" })).toBeInTheDocument();

    fireEvent.keyDown(chart, { key: "Escape" });
    expect(screen.queryByText("Opus 5.6 launch", { selector: "p" })).not.toBeInTheDocument();
  });

  it("reads both models and says when one has no score", () => {
    render(<ScoreTrend series={[claude, grok]} days={30} usual={58} isLoading={false} />);

    fireEvent.keyDown(screen.getByRole("group"), { key: "End" });
    expect(screen.getByText("Claude 54", { selector: "p" })).toBeInTheDocument();
    // Read whole: without this a screen reader hears only the digits that changed.
    expect(screen.getByText("Claude 54", { selector: "p" }).closest("[aria-live]")).toHaveAttribute("aria-atomic", "true");
    expect(screen.getByText("Grok has no score")).toBeInTheDocument();
    expect(screen.queryByText("Usual 58")).not.toBeInTheDocument();
  });

  it("keeps its scale while scores load, and says so when there are none", () => {
    const { rerender } = render(<ScoreTrend series={[{ ...claude, points: [] }]} days={30} isLoading />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading daily scores");
    expect(screen.getByText("Mixed")).toBeInTheDocument();

    rerender(<ScoreTrend series={[{ ...claude, points: [] }]} days={7} isLoading={false} />);
    expect(screen.getByText("No scores in the past 7 days.")).toBeInTheDocument();
  });
});
