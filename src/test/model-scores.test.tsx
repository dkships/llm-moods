import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ModelScores from "@/components/ModelScores";

const mockUseModels = vi.fn();

vi.mock("@/hooks/useVibesData", () => ({
  useModelsWithLatestVibes: () => mockUseModels(),
  usePrefetchModelDetail: () => vi.fn(),
}));

const claude = {
  id: "claude-id",
  name: "Claude",
  slug: "claude",
  latestScore: 49,
  usualScore: 56,
  topComplaint: "censorship",
  lastUpdated: "2026-12-31T10:00:00.000Z",
  scoreBasisStatus: "measured",
  isStale: false,
  isLatestCarryForward: false,
};

const renderScores = () =>
  render(
    <MemoryRouter>
      <ModelScores header={() => null} />
    </MemoryRouter>,
  );

afterEach(cleanup);

describe("ModelScores", () => {
  it("keeps the loaded scores when a background refresh fails", () => {
    mockUseModels.mockReturnValue({ data: [claude], isLoading: false, isError: true });
    renderScores();

    expect(screen.getByRole("link", { name: /claude.*7 below usual.*49/i })).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load model scores/i)).not.toBeInTheDocument();
  });

  it("says so when there are no scores to show, including offline", () => {
    mockUseModels.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    renderScores();

    expect(screen.getByText(/couldn't load model scores/i)).toBeInTheDocument();
  });
});
