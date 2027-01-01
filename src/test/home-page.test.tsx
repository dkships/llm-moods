import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHIP_SENSE_NOTE } from "@/components/home/TopModels";
import { RANKINGS_TEASER } from "@/data/rankings-teaser";
import { formatDate } from "@/lib/format-date";
import { shipSenseDisclosure, type RankingsTeaser } from "@/lib/rankings";
import Index from "@/pages/Index";

vi.mock("@/hooks/useVibesData", () => ({
  useModelsWithLatestVibes: () => ({ data: undefined, isLoading: true }),
  useTopicBreakdown: () => ({ data: undefined }),
  usePrefetchModelDetail: () => vi.fn(),
}));

const loadLiveTeaser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/live-rankings", () => ({ loadLiveTeaser }));

const DAY_MS = 86_400_000;

// The rows on show depend on how old their scores are, so the clock is fixed.
function openHome(daysLater = 0) {
  vi.useFakeTimers({ now: Date.parse(RANKINGS_TEASER.asOf) + daysLater * DAY_MS, toFake: ["Date"] });
  render(<MemoryRouter><Index /></MemoryRouter>);
}

beforeEach(() => {
  loadLiveTeaser.mockReset().mockResolvedValue(RANKINGS_TEASER);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Home", () => {
  it("explains the score right under the board", () => {
    openHome();
    expect(screen.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual([
      "How the score works",
      "Research",
      "Top models",
    ]);
  });

  it("lists each job with its answer and price", () => {
    openHome();
    const section = screen.getByRole("region", { name: "Top models" });
    const rows = within(section).getAllByRole("listitem");

    expect(rows.map(({ textContent }) => textContent)).toEqual(
      RANKINGS_TEASER.jobs.map(({ job, answer, verdict, price }) => `${job}${answer || verdict}${price ?? ""}`),
    );
    expect(within(section).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/rankings"]);
  });

  // Home once kept naming an old leader while /rankings had moved on.
  it("takes the live boards' answers once the section comes near", async () => {
    const [first, ...rest] = RANKINGS_TEASER.jobs;
    const live: RankingsTeaser = { ...RANKINGS_TEASER, jobs: [{ ...first, answer: "Newcomer 9" }, ...rest] };
    loadLiveTeaser.mockResolvedValue(live);
    openHome();
    await waitFor(() => expect(screen.getByText("Newcomer 9")).toBeInTheDocument());
  });

  it("keeps the published answers when the live boards don't load", async () => {
    loadLiveTeaser.mockRejectedValue(new Error("offline"));
    openHome();
    await waitFor(() => expect(loadLiveTeaser).toHaveBeenCalled());
    expect(screen.getAllByText(RANKINGS_TEASER.jobs[0].answer.split(/ or |, level/)[0]).length).toBeGreaterThan(0);
  });

  it("says what the prices are, and how far to trust the grading", () => {
    openHome();
    expect(screen.getByText(/not what the ChatGPT or Claude app costs/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "known limitations" })).toHaveAttribute(
      "href", "/research/how-llm-vibes-classifies-sentiment#known-limitations");
  });

  it("dates the scores from the oldest to the newest", () => {
    openHome();
    const days = RANKINGS_TEASER.jobs.map(({ asOf }) => asOf).sort();
    const [oldest, newest] = [days[0], days[days.length - 1]].map((day) => formatDate(day, "short"));
    expect(screen.getByText((text) => text.includes(`Scores from ${oldest} to ${newest}`))).toBeInTheDocument();
  });

  it("drops the rankings once their scores are over 45 days old", async () => {
    openHome(46);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Top models" })).not.toBeInTheDocument());
  });

  it("says who made Ship Sense in the same words as the rankings page", () => {
    openHome();
    expect(SHIP_SENSE_NOTE).toBe(shipSenseDisclosure([], "short"));
    expect(screen.getByText((text) => text.includes(SHIP_SENSE_NOTE))).toBeInTheDocument();
  });
});
