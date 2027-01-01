import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHIP_SENSE_LINEUP } from "@/data/ship-sense-snapshot";

const stripMotionProps = ({
  animate,
  custom,
  exit,
  initial,
  transition,
  variants,
  viewport,
  whileHover,
  whileInView,
  ...rest
}: Record<string, unknown>) => rest;

vi.mock("framer-motion", async () => {
  const ReactModule = await import("react");

  const createMotionComponent = (tag: keyof React.JSX.IntrinsicElements) =>
    ReactModule.forwardRef<HTMLElement, Record<string, unknown>>(({ children, ...props }, ref) =>
      ReactModule.createElement(tag, { ref, ...stripMotionProps(props) }, children as React.ReactNode),
    );

  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    MotionConfig: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    motion: new Proxy({}, { get: (_, tag: string) => createMotionComponent(tag as keyof React.JSX.IntrinsicElements) }),
    useReducedMotion: () => false,
  };
});

const mockUseModelsWithLatestVibes = vi.fn();
const mockUseRecentChatter = vi.fn();
const mockUsePrefetchModelDetail = vi.fn();
const mockUseModelDetail = vi.fn();
const mockUseVibesHistory = vi.fn();
const mockUseComplaintBreakdown = vi.fn();
const mockUseSourceBreakdown = vi.fn();
const mockUseModelPosts = vi.fn();

vi.mock("@/hooks/useVibesData", () => ({
  useModelsWithLatestVibes: () => mockUseModelsWithLatestVibes(),
  useRecentChatter: () => mockUseRecentChatter(),
  usePrefetchModelDetail: () => mockUsePrefetchModelDetail(),
  useModelDetail: () => mockUseModelDetail(),
  useVibesHistory: () => mockUseVibesHistory(),
  useComplaintBreakdown: () => mockUseComplaintBreakdown(),
  useSourceBreakdown: () => mockUseSourceBreakdown(),
  useModelPosts: () => mockUseModelPosts(),
  useTopicBreakdown: () => ({ data: null, isLoading: false }),
  useVersionSentiment: () => ({ data: [], isLoading: false }),
}));

vi.mock("@/components/VibesChart", () => ({
  default: () => <div data-testid="vibes-chart">Chart</div>,
}));

const mockModels = [
  {
    id: "chatgpt-id",
    name: "ChatGPT",
    slug: "chatgpt",
    accent_color: "#10b981",
    latestScore: 59,
    usualScore: 56,
    topComplaint: "reasoning",
    recentPosts7d: 328,
    eligiblePosts: 2,
    lastUpdated: "2026-04-29T10:00:00.000Z",
    scoreBasisStatus: "measured",
    isLatestCarryForward: false,
  },
  {
    id: "claude-id",
    name: "Claude",
    slug: "claude",
    accent_color: "#f59e0b",
    latestScore: 50,
    usualScore: 56,
    topComplaint: "general_drop",
    recentPosts7d: 281,
    eligiblePosts: 24,
    lastUpdated: "2026-04-29T10:00:00.000Z",
    scoreBasisStatus: "measured",
    isLatestCarryForward: false,
  },
];

const mockPost = {
  id: "post-1",
  complaint_category: "reasoning",
  content: "OpenAI API errors made ChatGPT unreliable again.",
  created_at: "2026-04-29T10:00:00.000Z",
  model_id: "chatgpt-id",
  original_language: null,
  posted_at: "2026-04-29T09:00:00.000Z",
  praise_category: null,
  sentiment: "negative",
  source: "reddit",
  source_url: "https://example.com/post-1",
  title: "OpenAI API errors are back",
  translated_content: null,
};

beforeEach(() => {
  mockUsePrefetchModelDetail.mockReturnValue(vi.fn());
  mockUseModelsWithLatestVibes.mockReturnValue({
    data: mockModels,
    isLoading: false,
    isError: false,
  });
  mockUseRecentChatter.mockReturnValue({
    data: { pages: [[{ ...mockPost, models: { name: "ChatGPT", accent_color: "#10b981", slug: "chatgpt" } }]] },
    isLoading: false,
    isError: false,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  });
  mockUseModelDetail.mockReturnValue({
    data: { id: "chatgpt-id", name: "ChatGPT", slug: "chatgpt", accent_color: "#10b981" },
    isLoading: false,
  });
  mockUseVibesHistory.mockReturnValue({
    data: [{ period_start: "2026-04-18T00:00:00.000Z", score: 59 }],
    isLoading: false,
    isError: false,
  });
  mockUseComplaintBreakdown.mockReturnValue({
    data: [{ category: "reasoning", count: 10, pct: 100 }],
    isLoading: false,
    isError: false,
  });
  mockUseSourceBreakdown.mockReturnValue({
    data: [{ source: "reddit", count: 10, pct: 100 }],
    isLoading: false,
    isError: false,
  });
  mockUseModelPosts.mockReturnValue({
    data: [mockPost],
    isLoading: false,
    isError: false,
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function renderAt(route: string) {
  window.history.pushState({}, "", route);
  const { default: App } = await import("@/App");
  render(<App />);
}

describe("public app routes", () => {
  it("renders the landing page smoke path", async () => {
    await renderAt("/");

    expect(await screen.findByRole("heading", { name: /is your ai having a bad day/i })).toBeInTheDocument();
    expect(screen.getByText(/skip to main content/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /chatgpt.*mixed signals.*59/i })).toBeInTheDocument();
  });

  it("renders the dashboard route with freshness status", async () => {
    await renderAt("/dashboard");

    // waitFor (re-querying each attempt) instead of a one-shot findByRole:
    // the route tree can transiently remount under lazy + Suspense in jsdom,
    // detaching the first matched node before the assertion runs.
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "What people say about each AI" })).toBeInTheDocument();
    });
    await waitFor(() => {
      const freshnessStatus = screen.getAllByRole("status").find((element) =>
        /^updated\b/i.test(element.textContent || ""),
      );
      expect(freshnessStatus).toBeDefined();
    });
    expect(screen.queryByText(/recent volume:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^low confidence$/i)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^recent posts$/i })).toBeInTheDocument();
  });

  it("renders the benchmark route", async () => {
    await renderAt("/benchmark");

    // Same waitFor rationale as the dashboard case: lazy + Suspense can
    // transiently remount the tree in jsdom.
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^ship sense$/i })).toBeInTheDocument();
    });
    // Static snapshot data, no hooks to mock: the board leader and a
    // generations verdict row should both be present. Read from the snapshot
    // so the daily sync can change the leader without failing this test.
    expect(screen.getAllByText(SHIP_SENSE_LINEUP[0].label).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: /new models against the ones they replaced/i })).toBeInTheDocument();
    // Both the Footer ("GitHub" -> llm-moods) and the page header pill are
    // links named "GitHub"; the pill is the one pointing at the benchmark repo.
    const githubLinks = screen.getAllByRole("link", { name: /^github$/i });
    expect(
      githubLinks.filter(
        (a) => a.getAttribute("href") === "https://github.com/dkships/ship-sense",
      ),
    ).toHaveLength(1);
  });

  it("renders the model route with its chart controls", async () => {
    await renderAt("/model/chatgpt");

    expect(await screen.findByRole("heading", { level: 1, name: "Is ChatGPT having a bad week?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: /recent posts about chatgpt/i })).toBeInTheDocument();
  });

  it("renders an empty recent-post state on the all filter", async () => {
    mockUseModelPosts.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    });

    await renderAt("/model/chatgpt");

    expect(await screen.findByText(/no posts in the last 7 days/i)).toBeInTheDocument();
  });

  // Picking a model rewrites the address. Counted as a new page, that scrolled to
  // the top and took the keyboard focus off the menu.
  it("keeps the focus and the scroll position when only the query changes", async () => {
    await renderAt("/compare");
    const [menu] = await screen.findAllByRole("combobox");
    menu.focus();
    vi.mocked(window.scrollTo).mockClear();

    fireEvent.change(menu, { target: { value: "grok" } });

    await waitFor(() => expect(menu).toHaveValue("grok"));
    expect(menu).toHaveFocus();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("renders the compare route with its default pair", async () => {
    await renderAt("/compare");

    expect(await screen.findByRole("heading", { level: 1, name: "Compare Claude and ChatGPT" })).toBeInTheDocument();
  });

  it("selects models from the ?a=&b= query params", async () => {
    await renderAt("/compare?a=grok&b=gemini");

    expect(await screen.findByLabelText("First model")).toHaveValue("grok");
    expect(screen.getByLabelText("Second model")).toHaveValue("gemini");
  });

  it("renders the not found route", async () => {
    await renderAt("/does-not-exist");

    expect(await screen.findByText(/this page doesn't exist/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to home/i })).toBeInTheDocument();
  });
});
