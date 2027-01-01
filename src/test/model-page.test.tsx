import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VendorStatusEvent } from "@/hooks/useVendorStatus";
import { incidentCountText, listIncidents, scoreCaption, sourcesText } from "@/lib/model-page";
import ModelDetail from "@/pages/ModelDetail";

const hooks = vi.hoisted(() => ({
  models: vi.fn(), model: vi.fn(), history: vi.fn(), sources: vi.fn(), posts: vi.fn(), topics: vi.fn(), versions: vi.fn(), status: vi.fn(),
}));

vi.mock("@/hooks/useVibesData", () => ({
  useModelsWithLatestVibes: hooks.models,
  useModelDetail: hooks.model,
  useVibesHistory: hooks.history,
  useSourceBreakdown: hooks.sources,
  useModelPosts: hooks.posts,
  useTopicBreakdown: hooks.topics,
  useVersionSentiment: hooks.versions,
  usePrefetchModelDetail: () => vi.fn(),
}));
vi.mock("@/hooks/useVendorStatus", () => ({ useVendorStatus: hooks.status }));
vi.mock("@/hooks/useRankings", async () => {
  const [{ RANKINGS_SNAPSHOT }, shipSense, { getModelLaunches }, { buildRankings, fetchedDay, shipSenseInput }] = await Promise.all([
    import("@/data/rankings-snapshot"), import("@/data/ship-sense-snapshot"), import("@/data/vendor-events"), import("@/lib/rankings"),
  ]);
  const rankings = buildRankings({
    boards: RANKINGS_SNAPSHOT,
    shipSense: shipSenseInput(shipSense.SHIP_SENSE_RUN, shipSense.SHIP_SENSE_LINEUP, shipSense.SHIP_SENSE_GENERATIONS),
    launches: getModelLaunches(),
    today: fetchedDay(RANKINGS_SNAPSHOT),
  });
  return { useRankings: () => rankings };
});

const loaded = <Data,>(data: Data) => ({ data, isLoading: false, isError: false });
const LOADING = { data: undefined, isLoading: true, isError: false };
const FAILED = { data: undefined, isLoading: false, isError: true, isLoadingError: true };
// Loaded once, then a background refresh failed.
const OUTDATED = { isError: true, isLoadingError: false };

const claude = {
  id: "claude-id", name: "Claude", slug: "claude", latestScore: 54, scoreDay: "2027-01-01", isScoreToday: true,
  eligiblePosts: 34, isStale: false, week: { average: 52.2, before: 58.1, direction: "lower" },
};
const shares = (...names: string[]) => ({
  state: "ready", totalPosts: 200, unclearPercent: 7,
  topics: names.map((label, i) => ({ topic: `t${i}`, label, posts: 20 - i, percent: 10 - i })),
});
const incident = (id: string, title: string, updatedAt = "2026-12-31T20:00:00Z"): VendorStatusEvent =>
  ({ id, title, updatedAt, summary: null, url: `https://status.example.com/${id}`, severity: "minor" }) as VendorStatusEvent;
const feed = (events: VendorStatusEvent[]) =>
  loaded({ vendor: "anthropic", supported: true, fetchedAt: "", events, publicUrl: "https://status.example.com" });

beforeEach(() => {
  hooks.models.mockReturnValue(loaded([claude]));
  hooks.model.mockReturnValue(loaded({ id: "claude-id", name: "Claude", slug: "claude" }));
  hooks.history.mockReturnValue(loaded([
    { period_start: "2026-12-31T08:00:00+00:00", score: 47, score_basis_status: "measured" },
    { period_start: "2027-01-01T08:00:00+00:00", score: 54, score_basis_status: "measured" },
  ]));
  hooks.sources.mockReturnValue(loaded([{ source: "twitter", count: 30, pct: 30 }, { source: "hackernews", count: 70, pct: 70 }]));
  hooks.posts.mockReturnValue(loaded([
    { id: "p1", source: "hackernews", source_url: "https://example.com/p1", content: "It refused to help.", sentiment: "negative", topic: "refuses", posted_at: "2026-12-31T20:00:00Z" },
  ]));
  hooks.topics.mockReturnValue(loaded({
    claude: {
      positive: shares("Builds apps and games"),
      negative: shares("Bad code, apps or sites", "Refuses or blocks requests", "Acts without permission", "Poor reasoning", "Got worse lately", "Slow or glitchy"),
    },
  }));
  hooks.versions.mockReturnValue(loaded([
    { label: "Claude Opus 5.6", releasedOn: "2026-12-21", since: "2026-12-21", posts: 285, positivePct: 54 },
    { label: "Claude Sonnet 5.6", releasedOn: "2026-12-21", since: "2026-12-21", posts: 12, positivePct: null },
  ]));
  hooks.status.mockReturnValue(feed(["a", "b", "c", "d", "e"].map((id) => incident(id, `Trouble ${id}`))));
});

afterEach(cleanup);

const renderPage = (slug = "claude") => render(
  <MemoryRouter initialEntries={[`/model/${slug}`]}>
    <Routes><Route path="/model/:slug" element={<ModelDetail />} /></Routes>
  </MemoryRouter>,
);
const section = (name: string) => within(screen.getByRole("heading", { level: 2, name }).closest("section")!);

describe("model page", () => {
  it("answers its own headline", () => {
    renderPage();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Is Claude having a bad week?");
    expect(screen.getByText(/^Yes, worse than usual\. Claude averaged 52 over the past 7 days, against 58/)).toBeInTheDocument();
    expect(screen.getByText("Top complaint this week:").parentElement).toHaveTextContent("Top complaint this week: Bad code, apps or sites");
    expect(screen.getByRole("link", { name: "Claude" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Grok" })).toHaveAttribute("href", "/model/grok");
  });

  it("switches the chart between 7 and 30 days", () => {
    renderPage();
    expect(screen.getByRole("group", { name: /past 30 days/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "7 days" }));
    expect(screen.getByRole("group", { name: /past 7 days/ })).toBeInTheDocument();
  });

  it("opens the topics past the first five", () => {
    renderPage();
    expect(screen.queryByText("Slow or glitchy")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show all topics" }));
    expect(screen.getByText("Slow or glitchy")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show top topics" })).toHaveAttribute("aria-expanded", "true");
  });

  it("lists versions, and says when one has too few posts", () => {
    renderPage();
    const versions = section("What people say by version");

    expect(versions.getByText("54% positive, from 285 posts since Dec 21")).toBeInTheDocument();
    expect(versions.getByText("12 posts name it so far, too few for a share.")).toBeInTheDocument();
  });

  it("doesn't call a limited release out", () => {
    hooks.versions.mockReturnValue(loaded([
      { label: "Grok 5", releasedOn: "2026-12-31", since: "2026-12-31", posts: 12, positivePct: null },
      { label: "Grok 4.7", releasedOn: "2026-12-01", since: "2026-12-04", posts: 150, positivePct: 40 },
    ]));
    renderPage("grok");
    const versions = section("What people say by version");

    expect(versions.getByText("Limited access since Dec 31")).toBeInTheDocument();
    expect(versions.getByText("Released Dec 1")).toBeInTheDocument();
  });

  it("keeps what is on screen when a later refresh fails", () => {
    for (const hook of [hooks.models, hooks.model, hooks.history, hooks.posts, hooks.topics, hooks.versions, hooks.status]) {
      hook.mockReturnValue({ ...hook(), ...OUTDATED });
    }
    renderPage();

    expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: /past 30 days/ })).toBeInTheDocument();
  });

  it("shows five standings with their source and who made Ship Sense", () => {
    renderPage();
    const standings = section("Where Claude leads and trails");

    expect(standings.getAllByRole("listitem")).toHaveLength(5);
    expect(standings.getByRole("link", { name: "See top models" })).toHaveAttribute("href", "/rankings");
    expect(standings.getByText(/who runs this site, made Ship Sense/)).toBeInTheDocument();
  });

  it("lists four incidents, then the rest on request", () => {
    renderPage();
    const incidents = section("Official incidents");

    expect(incidents.getByText(/Anthropic reported 5 in the last 30 days/)).toBeInTheDocument();
    expect(incidents.getAllByRole("listitem")).toHaveLength(4);
    fireEvent.click(incidents.getByRole("button", { name: "Show all 5 incidents" }));
    expect(incidents.getAllByRole("listitem")).toHaveLength(5);
  });

  it("leaves topics and versions out while the database has neither", () => {
    hooks.topics.mockReturnValue(loaded(null));
    hooks.versions.mockReturnValue(loaded([]));
    renderPage();

    expect(screen.queryByText("What people like")).not.toBeInTheDocument();
    expect(screen.queryByText("What people say by version")).not.toBeInTheDocument();
    expect(screen.getByText("Where Claude leads and trails")).toBeInTheDocument();
  });

  it("keeps the headline and every section heading while it loads", () => {
    for (const hook of [hooks.models, hooks.model, hooks.history, hooks.sources, hooks.posts, hooks.topics, hooks.versions, hooks.status]) {
      hook.mockReturnValue(LOADING);
    }
    renderPage();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Is Claude having a bad week?");
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "What people like", "What people don't like", "What people say by version", "Where Claude leads and trails", "Official incidents", "Recent posts about Claude",
    ]);
    expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument();
  });

  it("says what failed, section by section", () => {
    for (const hook of [hooks.models, hooks.model, hooks.history, hooks.posts, hooks.topics, hooks.versions, hooks.status]) {
      hook.mockReturnValue(FAILED);
    }
    renderPage();

    for (const failed of ["Claude's score", "the chart", "what people like and don't", "Anthropic's incidents", "posts"]) {
      expect(screen.getByText(`Couldn't load ${failed}. Refresh the page to try again.`)).toBeInTheDocument();
    }
  });

  it("shows the not-found page for a model we don't track", () => {
    renderPage("llama");

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("404");
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  });
});

describe("model page text", () => {
  it("names the sources by share, with X as a plain letter", () => {
    expect(sourcesText([{ source: "twitter", count: 1, pct: 33 }, { source: "hackernews", count: 2, pct: 67 }]))
      .toBe("Where posts came from in the last 30 days: Hacker News 67% and X 33%.");
    expect(sourcesText([])).toBeNull();
  });

  it("says when the score is out of date", () => {
    const old = { scoreDay: "2026-12-28", isScoreToday: false, eligiblePosts: 20 };
    expect(scoreCaption({ ...old, isStale: true })).toBe("Out of date, from Dec 28");
    expect(scoreCaption({ ...old, isStale: false })).toBe("Dec 28");
  });

  // xAI reports one incident once per product, each time with the same id.
  it("counts one incident reported for several products once", () => {
    const merged = listIncidents([
      incident("1", "[Grok (Web)] Models outage"),
      incident("1", "[Grok (iOS)] Models outage"),
      incident("3", "[Grok (Web)] Models outage", "2026-12-28T20:00:00Z"),
    ]);
    expect(merged.map(({ day, title }) => [day, title])).toEqual([["2026-12-31", "Models outage"], ["2026-12-28", "Models outage"]]);
  });

  // OpenAI had two on Dec 8 with one title, and the page said 21 instead of 22.
  it("keeps two incidents apart when only their titles match", () => {
    expect(listIncidents([incident("1", "Elevated errors"), incident("2", "Elevated errors")])).toHaveLength(2);
  });

  it("warns that an empty Google list proves little", () => {
    expect(incidentCountText("google", 0)).toMatch(/^Google reported none .* Google only posts major incidents/);
    expect(incidentCountText("openai", 0)).toBe("OpenAI reported none in the last 30 days.");
  });
});
