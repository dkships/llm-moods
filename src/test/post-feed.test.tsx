import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatterPost from "@/components/ChatterPost";
import { mergePosts, type FeedPost } from "@/components/dashboard/merge-posts";
import PostFeed from "@/components/PostFeed";

afterEach(cleanup);

function post(id: string, fields: Partial<FeedPost> = {}): FeedPost {
  return {
    id,
    source: "hackernews",
    source_url: `https://example.com/${id}`,
    content: `Text of ${id}`,
    posted_at: "2026-12-31T13:48:00.000Z",
    sentiment: "negative",
    topic: "refuses",
    ...fields,
  } as FeedPost;
}

const about = (name: string) => ({ models: { name, accent_color: null, slug: name.toLowerCase() } });
const batch = (size: number, fields: Partial<FeedPost> = {}, from = 0) =>
  Array.from({ length: size }, (_, i) => post(`post-${from + i}`, fields));

describe("ChatterPost", () => {
  // The grid used to stretch the text to the height of the taller column beside
  // it, which left room for the top half of a third line under the clamp.
  it("keeps the clamped text at its own height", () => {
    render(<ChatterPost post={post("one")} verdicts={[]} models={[]} />);

    expect(screen.getByRole("link")).toHaveClass("md:items-start");
  });

  it("writes the source X as a plain letter", () => {
    render(<ChatterPost post={post("one", { source: "twitter" })} verdicts={[]} models={[]} />);

    expect(screen.getByText(/^X, /)).toBeInTheDocument();
  });
});

describe("mergePosts", () => {
  it("shows a post that names two models once, with both names", () => {
    const url = "https://example.com/same";
    const rows = mergePosts([
      post("a", { source_url: url, ...about("Claude") }),
      post("b", { source_url: url, ...about("ChatGPT") }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].verdicts).toEqual([{ sentiment: "negative", detail: ", refuses or blocks requests" }]);
    expect(rows[0].models).toEqual(["Claude", "ChatGPT"]);
  });

  it("says which model each opinion is about when they differ", () => {
    const url = "https://example.com/same";
    const rows = mergePosts([
      post("a", { source_url: url, ...about("ChatGPT"), topic: "rival_better" }),
      post("b", { source_url: url, ...about("Claude"), sentiment: "positive", topic: "beats_rivals" }),
      post("c", { source_url: url, ...about("Gemini"), topic: "slow_broken" }),
    ]);

    expect(rows.map(({ verdicts, models }) => ({ verdicts, models }))).toEqual([{
      verdicts: [
        { sentiment: "negative", detail: " about ChatGPT and Gemini" },
        { sentiment: "positive", detail: " about Claude" },
      ],
      models: [],
    }]);
  });

  it("drops a topic it has no words for, and the label of an older database", () => {
    const [unknown, none] = mergePosts([post("a", { topic: "no_reason" }), post("b", { sentiment: null, topic: null })]);

    expect(unknown.verdicts).toEqual([{ sentiment: "negative", detail: "" }]);
    expect(none.verdicts).toEqual([]);
  });
});

describe("PostFeed", () => {
  it("opens each row with the sentiment and topic, then the source", () => {
    render(<PostFeed posts={[post("one", about("Claude"))]} isLoading={false} showModel="show" />);

    const row = screen.getByRole("link");
    expect(row).toHaveTextContent(/^Negative, refuses or blocks requestsClaudeHacker News, .+ agoText of one$/);
    expect(within(row).getByText("Negative")).toHaveClass("text-destructive-text");
  });

  it("leaves the model out on a page about one model", () => {
    render(<PostFeed posts={[post("one", about("Claude"))]} isLoading={false} showModel="hide" />);

    expect(screen.queryByText("Claude")).not.toBeInTheDocument();
  });

  it("narrows to one sentiment and back", () => {
    const posts = [post("bad"), post("good", { sentiment: "positive", topic: "builds" }), post("flat", { sentiment: "neutral", topic: null })];
    render(<PostFeed posts={posts} isLoading={false} showModel="hide" />);

    fireEvent.click(screen.getByRole("button", { name: "Positive" }));
    expect(screen.getByRole("button", { name: "Positive" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("link").map((row) => row.getAttribute("href"))).toEqual(["https://example.com/good"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 post shown");

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });

  it("hides the filter when the posts carry no labels", () => {
    render(<PostFeed posts={[post("one", { sentiment: null, topic: null })]} isLoading={false} showModel="hide" />);

    expect(screen.queryByRole("group", { name: "Posts to show" })).not.toBeInTheDocument();
  });

  it("shows loaded posts a page at a time before it asks for more", () => {
    const onLoadMore = vi.fn();
    render(<PostFeed posts={batch(5)} isLoading={false} showModel="hide" pageSize={3} hasMore onLoadMore={onLoadMore} />);
    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(onLoadMore).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Show more posts" }));
    expect(screen.getAllByRole("link")).toHaveLength(5);
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it("fetches on until a filtered list is full, once per batch", () => {
    const onLoadMore = vi.fn();
    const feed = (posts: FeedPost[], isLoading = false) => (
      <PostFeed posts={posts} isLoading={isLoading} showModel="hide" pageSize={2} hasMore onLoadMore={onLoadMore} />
    );
    const first = batch(3);
    const { rerender } = render(feed(first));
    fireEvent.click(screen.getByRole("button", { name: "Positive" }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);

    // The request failed: no new posts, so it isn't repeated until asked.
    rerender(feed(first, true));
    rerender(feed(first));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Show more posts" }));
    expect(onLoadMore).toHaveBeenCalledTimes(2);

    // The next batch holds one match, still short of the page.
    rerender(feed([...first, ...batch(1, { sentiment: "positive", topic: null }, 3)]));
    expect(onLoadMore).toHaveBeenCalledTimes(3);
  });

  it("keeps focus on the button while it loads, and ignores it", () => {
    const onLoadMore = vi.fn();
    render(<PostFeed posts={batch(5)} isLoading showModel="hide" pageSize={3} hasMore onLoadMore={onLoadMore} />);
    const button = screen.getByRole("button", { name: "Loading…" });
    button.focus();
    fireEvent.click(button);

    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });

  it("says when more posts didn't load", () => {
    render(<PostFeed posts={batch(3)} isLoading={false} showModel="hide" pageSize={3} hasMore loadMoreState="failed" onLoadMore={vi.fn()} />);

    expect(screen.getByText("Couldn't load more posts. Try again.")).toHaveAttribute("role", "status");
    expect(screen.getByRole("button", { name: "Show more posts" })).toBeInTheDocument();
  });

  it("says why the list is empty", () => {
    const { rerender } = render(<PostFeed posts={[]} isLoading={false} showModel="hide" />);
    expect(screen.getByText("No posts in the last 7 days.")).toBeInTheDocument();

    rerender(<PostFeed posts={batch(1)} isLoading={false} showModel="hide" />);
    fireEvent.click(screen.getByRole("button", { name: "Positive" }));
    expect(screen.getByText("None of the latest posts are positive.")).toBeInTheDocument();
  });
});
