import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ModelScores from "@/components/ModelScores";
import { topicsByModel } from "@/lib/topic-shares";

const mockUseModels = vi.fn();
const mockUseTopics = vi.fn();

vi.mock("@/hooks/useVibesData", () => ({
  useModelsWithLatestVibes: () => mockUseModels(),
  useTopicBreakdown: (days: number) => mockUseTopics(days),
  usePrefetchModelDetail: () => vi.fn(),
}));

const claude = {
  id: "claude-id",
  name: "Claude",
  slug: "claude",
  latestScore: 49,
  usualScore: 56,
  week: null,
  isScoreToday: false,
  topComplaint: "censorship",
  lastUpdated: "2026-12-31T10:00:00.000Z",
  scoreBasisStatus: "measured",
  isStale: false,
  isLatestCarryForward: false,
};

const complaints = (refusals: number, total: number) =>
  topicsByModel([{ model_slug: "claude", sentiment: "negative", topic: "refuses", posts: refusals, total_posts: total, untagged_posts: 0 }]);

const showScores = (models: object[] | undefined) =>
  mockUseModels.mockReturnValue({ data: models, isLoading: false, isError: false });

const renderScores = () =>
  render(
    <MemoryRouter>
      <ModelScores header={() => null} />
    </MemoryRouter>,
  );

beforeEach(() => {
  mockUseTopics.mockReturnValue({ data: undefined });
});

afterEach(cleanup);

describe("ModelScores", () => {
  it("keeps the loaded scores when a background refresh fails", () => {
    mockUseModels.mockReturnValue({ data: [claude], isLoading: false, isError: true });
    renderScores();

    expect(screen.getByRole("link", { name: /claude.*7 below usual.*49/i })).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load model scores/i)).not.toBeInTheDocument();
  });

  it("says so when there are no scores to show, including offline", () => {
    showScores(undefined);
    renderScores();

    expect(screen.getByText(/couldn't load model scores/i)).toBeInTheDocument();
  });

  it("names a lower week when the day itself is ordinary", () => {
    showScores([{ ...claude, latestScore: 54, week: { average: 52, before: 58, direction: "lower" } }]);
    renderScores();

    expect(screen.getByText("Lower this week")).toHaveClass("text-foreground");
  });

  it("draws an unfinished day hollow, and says what that means", () => {
    showScores([claude, { ...claude, id: "grok-id", name: "Grok", slug: "grok", isScoreToday: true }]);
    const { container } = renderScores();

    const markers = [...container.querySelectorAll(".scale-marker")];
    expect(markers.map((marker) => marker.querySelector("[data-hollow]") !== null)).toEqual([false, true]);
    expect(screen.getByText(/A hollow marker means today isn't finished\./)).toBeInTheDocument();
  });

  it("names the top complaint of the past week", () => {
    showScores([claude]);
    mockUseTopics.mockReturnValue({ data: complaints(20, 60) });
    renderScores();

    expect(mockUseTopics).toHaveBeenCalledWith(7);
    expect(screen.getByRole("link")).toHaveTextContent("Top complaint: Refuses or blocks requests");
  });

  it.each([
    ["few complaints", complaints(9, 12)],
    ["a database without topics", null],
  ])("names no complaint with %s", (_, data) => {
    showScores([claude]);
    mockUseTopics.mockReturnValue({ data });
    renderScores();

    expect(screen.queryByText(/top complaint:/i)).not.toBeInTheDocument();
  });
});
