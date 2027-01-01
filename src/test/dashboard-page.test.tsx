import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { topicsByModel } from "@/lib/topic-shares";
import Dashboard from "@/pages/Dashboard";
import type { TopicRow } from "@/shared/topics";

const mockUseTopics = vi.fn();
const mockUseChatter = vi.fn();

vi.mock("@/hooks/useVibesData", () => ({
  useModelsWithLatestVibes: () => ({ data: undefined, isLoading: true }),
  usePrefetchModelDetail: () => vi.fn(),
  useTopicBreakdown: (days: number) => mockUseTopics(days),
  useRecentChatter: () => mockUseChatter(),
}));

const row = (model_slug: string, sentiment: string, topic: string): TopicRow =>
  ({ model_slug, sentiment, topic, posts: 30, total_posts: 100, untagged_posts: 0 });

const TOPICS = topicsByModel([
  row("claude", "negative", "bad_code"),
  row("claude", "positive", "builds"),
  row("chatgpt", "negative", "wrong_answers"),
  row("chatgpt", "positive", "daily_help"),
]);

const POST = {
  id: "post-1",
  source: "reddit",
  source_url: "https://example.com/post-1",
  content: "It rewrote a file I told it to leave alone.",
  posted_at: "2026-12-31T09:00:00.000Z",
  sentiment: "negative",
  topic: "acts_alone",
  models: { name: "Claude", accent_color: null, slug: "claude" },
};

const loadedChatter = {
  data: { pages: [[POST]] },
  isLoading: false,
  isLoadingError: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
};

const renderPage = () => render(<MemoryRouter><Dashboard /></MemoryRouter>);
const modelItem = (name: string) => screen.getByRole("button", { name }).closest("li") as HTMLElement;

beforeEach(() => {
  mockUseTopics.mockReturnValue({ data: TOPICS, isLoading: false });
  mockUseChatter.mockReturnValue(loadedChatter);
});

afterEach(cleanup);

describe("Dashboard", () => {
  it("gives each model its own list and switches between complaints and praise", () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 2, name: "What people complain about" })).toBeInTheDocument();
    expect(modelItem("Claude")).toHaveTextContent("Bad code, apps or sites30%");
    expect(modelItem("ChatGPT")).toHaveTextContent("Wrong or made-up answers30%");
    expect(screen.getByText(/so compare topics within a model/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Praise" }));
    expect(screen.getByRole("heading", { level: 2, name: "What people like" })).toBeInTheDocument();
    expect(modelItem("Claude")).toHaveTextContent("Builds apps and games30%");
  });

  it("opens the first list on phones and the others on request", () => {
    renderPage();
    expect(screen.getByRole("button", { name: "ChatGPT" })).toHaveAttribute("aria-expanded", "true");

    const claude = screen.getByRole("button", { name: "Claude" });
    expect(claude).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(claude);
    expect(claude).toHaveAttribute("aria-expanded", "true");
  });

  it("leaves the topics out on a database without them", () => {
    mockUseTopics.mockReturnValue({ data: null, isLoading: false });
    renderPage();

    expect(screen.queryByText("What people complain about")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Recent posts" })).toBeInTheDocument();
  });

  it("says so when the topics don't load", () => {
    mockUseTopics.mockReturnValue({ data: undefined, isLoading: false });
    renderPage();

    expect(screen.getByText(/topics didn't load/i)).toBeInTheDocument();
  });

  it("names the model of each recent post", () => {
    renderPage();

    const post = screen.getByRole("link", { name: /it rewrote a file/i });
    expect(within(post).getByText("Claude")).toBeInTheDocument();
    expect(post).toHaveTextContent(/^Negative, acts without permission/);
  });

  it("keeps the posts it has when a later batch fails", () => {
    mockUseChatter.mockReturnValue({ ...loadedChatter, isError: true, hasNextPage: true });
    renderPage();
    expect(screen.getByText(/it rewrote a file/i)).toBeInTheDocument();
    cleanup();

    mockUseChatter.mockReturnValue({ ...loadedChatter, data: undefined, isLoadingError: true });
    renderPage();
    expect(screen.getByText(/recent posts didn't load/i)).toBeInTheDocument();
  });
});
