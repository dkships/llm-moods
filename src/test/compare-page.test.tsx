import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMPARE_META } from "@/data/page-meta";
import { pairWeekText, pickModel, readPair, topicCellText } from "@/lib/compare";
import { topicsByModel } from "@/lib/topic-shares";
import { comparePair, formatScore, jobLabel, type Rankings } from "@/lib/rankings";
import type { WeekShift } from "@/lib/week-shift";
import Compare from "@/pages/Compare";
import type { TopicRow } from "@/shared/topics";

const mockUseModels = vi.fn();
const mockUseTopics = vi.fn();
const mockUseHistory = vi.fn();
const mockRankings = vi.hoisted(() => ({ current: null as unknown as Rankings }));

vi.mock("@/hooks/useVibesData", () => ({
  useModelsWithLatestVibes: () => mockUseModels(),
  useTopicBreakdown: (days: number) => mockUseTopics(days),
  useVibesHistory: (id: string | undefined) => mockUseHistory(id),
}));

// The committed boards, without a request for newer ones.
vi.mock("@/hooks/useRankings", async () => {
  const { RANKINGS_SNAPSHOT } = await import("@/data/rankings-snapshot");
  const { SHIP_SENSE_GENERATIONS, SHIP_SENSE_LINEUP, SHIP_SENSE_RUN } = await import("@/data/ship-sense-snapshot");
  const { buildRankings, fetchedDay, shipSenseInput } = await import("@/lib/rankings");
  mockRankings.current = buildRankings({
    boards: RANKINGS_SNAPSHOT,
    shipSense: shipSenseInput(SHIP_SENSE_RUN, SHIP_SENSE_LINEUP, SHIP_SENSE_GENERATIONS),
    launches: [],
    today: fetchedDay(RANKINGS_SNAPSHOT),
  });
  return { useRankings: () => mockRankings.current };
});

const WEEKS: Record<"lower" | "steady", WeekShift> = {
  lower: { average: 52, before: 58, direction: "lower" },
  steady: { average: 60, before: 59, direction: "steady" },
};

const model = (slug: string, name: string, latestScore: number, week: WeekShift | null) => ({
  id: `${slug}-id`, slug, name, latestScore, week,
  usualScore: latestScore,
  lastUpdated: "2026-12-31T10:00:00.000Z",
  scoreDay: "2026-12-31",
  isScoreToday: false,
  eligiblePosts: 40,
  isLatestCarryForward: false,
});

const MODELS = [
  model("claude", "Claude", 54, WEEKS.lower),
  model("chatgpt", "ChatGPT", 61, WEEKS.steady),
  model("gemini", "Gemini", 69, WEEKS.steady),
  model("grok", "Grok", 47, null),
];

const topicRow = (model_slug: string, sentiment: string, topic: string, untagged_posts = 0): TopicRow =>
  ({ model_slug, sentiment, topic, posts: 30, total_posts: 100, untagged_posts });

const TOPICS = topicsByModel([
  topicRow("claude", "negative", "bad_code"),
  topicRow("claude", "positive", "builds"),
  topicRow("chatgpt", "negative", "wrong_answers"),
  topicRow("chatgpt", "positive", "daily_help"),
]);

const renderPage = (query = "") =>
  render(<MemoryRouter initialEntries={[`/compare${query}`]}><Compare /></MemoryRouter>);
const picked = () => [screen.getByLabelText("First model"), screen.getByLabelText("Second model")]
  .map((select) => (select as HTMLSelectElement).value);
const rowNamed = (name: RegExp) => screen.getByRole("rowheader", { name }).closest("[role=row]") as HTMLElement;
const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  mockUseModels.mockReturnValue({ data: MODELS, isLoading: false, isError: false });
  mockUseTopics.mockReturnValue({ data: TOPICS, isLoading: false });
  mockUseHistory.mockReturnValue({
    data: [{ period_start: "2026-12-30T08:00:00.000Z", score: 55 }, { period_start: "2026-12-31T08:00:00.000Z", score: 54 }],
    isLoading: false,
    isError: false,
  });
});

afterEach(cleanup);

describe("the pair in the address", () => {
  const pairOf = (query: string) => Object.values(readPair(new URLSearchParams(query))).join(" ");

  it("reads both sides and repairs a broken link", () => {
    expect(pairOf("a=gemini&b=grok")).toBe("gemini grok");
    expect(pairOf("")).toBe("claude chatgpt");
    expect(pairOf("a=nope&b=nope")).toBe("claude chatgpt");
    expect(pairOf("a=grok&b=grok")).toBe("grok claude");
    expect(pairOf("a=claude")).toBe("claude chatgpt");
    expect(pairOf("b=claude")).toBe("chatgpt claude");
  });

  it("swaps when one side picks the other side's model", () => {
    const pair = { a: "claude", b: "chatgpt" } as const;
    expect(pickModel(pair, "a", "chatgpt")).toEqual({ a: "chatgpt", b: "claude" });
    expect(pickModel(pair, "b", "claude")).toEqual({ a: "chatgpt", b: "claude" });
    expect(pickModel(pair, "b", "grok")).toEqual({ a: "claude", b: "grok" });
  });
});

describe("the sentences", () => {
  const claude = { name: "Claude", week: WEEKS.lower };
  const chatgpt = { name: "ChatGPT", week: WEEKS.steady };

  it("names the period once and compares each model with itself", () => {
    expect(pairWeekText([claude, chatgpt]))
      .toBe("Over the past 7 days, Claude averaged 52, down from 58 in the four weeks before. ChatGPT averaged 60, about the same.");
    expect(pairWeekText([chatgpt, claude]))
      .toBe("Over the past 7 days, ChatGPT averaged 60, about the same as in the four weeks before. Claude averaged 52, down from 58.");
  });

  it("says when a model has too few daily scores", () => {
    expect(pairWeekText([{ name: "Grok", week: null }, claude]))
      .toBe("Grok has too few daily scores to compare. Over the past 7 days, Claude averaged 52, down from 58 in the four weeks before.");
    expect(pairWeekText([{ name: "Grok", week: null }, { name: "Gemini", week: null }]))
      .toBe("Grok and Gemini have too few daily scores to compare.");
  });

  it("explains a topic it can't name", () => {
    const sorting = topicsByModel([topicRow("grok", "negative", "bad_code", 50)]);
    expect(topicCellText(sorting.grok?.negative)).toBe("Still sorting recent posts");
    expect(topicCellText(undefined)).toBe("Too few posts");
  });
});

describe("Compare", () => {
  it("shows Claude and ChatGPT until a pair is picked", () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Compare Claude and ChatGPT" })).toBeInTheDocument();
    expect(picked()).toEqual(["claude", "chatgpt"]);
    expect(document.title).toBe(COMPARE_META.title);

    expect(rowNamed(/latest score/i)).toHaveTextContent(/54, about usual.*61, about usual/);
    expect(rowNamed(/four weeks before/i)).toHaveTextContent(/52, down from 58.*60, about the same/);
    expect(rowNamed(/like most/i)).toHaveTextContent("Builds apps and games");
    expect(rowNamed(/top complaint/i)).toHaveTextContent(/Bad code, apps or sites.*Wrong or made-up answers/);
  });

  it("opens the pair a link names", () => {
    renderPage("?a=gemini&b=grok");
    expect(picked()).toEqual(["gemini", "grok"]);
    expect(document.title).toBe("Compare Gemini and Grok — LLM Vibes");
  });

  it("swaps the two and keeps the chart range", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "7 days" }));
    pick("First model", "chatgpt");

    expect(picked()).toEqual(["chatgpt", "claude"]);
    expect(screen.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
  });

  it("draws one chart for both models", () => {
    renderPage();
    expect(screen.getAllByRole("group", { name: /daily score out of 100/i })).toHaveLength(1);
    expect(screen.getByRole("group", { name: /^claude and chatgpt, daily score/i })).toBeInTheDocument();
  });

  it("leaves out percentages and incidents, and says why once", () => {
    renderPage();
    const table = screen.getByRole("table");
    expect(table).not.toHaveTextContent("%");
    expect(table).not.toHaveTextContent(/incident/i);
    expect(screen.getAllByText(/leaves out topic percentages and incident counts/i)).toHaveLength(1);
  });

  it("compares the two on every job, with the verdict beside its name", () => {
    renderPage();
    for (const { job, first, second, verdict } of comparePair(mockRankings.current, "claude", "chatgpt")) {
      const row = rowNamed(new RegExp(`^${jobLabel(job)}`));
      expect(within(row).getByRole("rowheader").textContent).toBe(
        `${jobLabel(job)}${job === "ship_sense" ? ", on Ship Sense" : ""}${verdict ? `, ${verdict}` : ""}`);
      expect(within(row).getAllByRole("cell").map(({ textContent }) => textContent)).toEqual(
        [first, second].map((best) => `${best!.model}, ${formatScore(job, best!.readings[job]!.score)}`));
    }
  });

  it("says the prices aren't what an app costs", () => {
    renderPage();
    expect(rowNamed(/^API price/)).toHaveTextContent(/\$.+ in and \$.+ out/);
    expect(screen.getByText(/not what the ChatGPT or Claude app costs/)).toBeInTheDocument();
  });

  // A failed refresh used to replace the chart with "Couldn't load the chart".
  it("keeps what is on screen when a later refresh fails", () => {
    mockUseModels.mockReturnValue({ data: MODELS, isLoading: false, isError: true, isLoadingError: false });
    mockUseHistory.mockReturnValue({ ...mockUseHistory(), isError: true, isLoadingError: false });
    renderPage();
    expect(screen.queryByText(/couldn't load/i)).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: /daily score out of 100/i })).toBeInTheDocument();
  });

  it("drops the topic rows on a database without them", () => {
    mockUseTopics.mockReturnValue({ data: null, isLoading: false });
    renderPage();
    expect(screen.queryByRole("rowheader", { name: /top complaint/i })).not.toBeInTheDocument();
    expect(rowNamed(/latest score/i)).toBeInTheDocument();
  });

  it("keeps every row in place while the scores load", () => {
    renderPage();
    const loadedRows = screen.getAllByRole("rowheader").length;
    cleanup();

    mockUseModels.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    mockUseTopics.mockReturnValue({ data: undefined, isLoading: true });
    mockUseHistory.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    renderPage();
    expect(screen.getAllByRole("rowheader")).toHaveLength(loadedRows);
    expect(screen.getByText("Loading scores")).toBeInTheDocument();
  });

  it("keeps the rankings when the scores don't load", () => {
    mockUseModels.mockReturnValue({ data: undefined, isLoading: false, isError: true, isLoadingError: true });
    renderPage();
    expect(screen.getByText(/couldn't load the scores/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "7 days" })).not.toBeInTheDocument();
    expect(screen.queryByRole("rowheader", { name: /latest score/i })).not.toBeInTheDocument();
    expect(within(rowNamed(/general ability/i)).getAllByRole("cell")).toHaveLength(2);
  });
});
