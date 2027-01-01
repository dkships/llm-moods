import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import TopicList from "@/components/TopicList";
import { topicList, type TopicRow } from "@/shared/topics";

afterEach(cleanup);

const TOTAL = 200;

function rows(posts: Record<string, number>, untagged = 0): TopicRow[] {
  return Object.entries(posts).map(([topic, count]) => ({
    model_slug: "claude",
    sentiment: "negative",
    topic,
    posts: count,
    total_posts: TOTAL,
    untagged_posts: untagged,
  }));
}

const COMPLAINTS = { refuses: 34, bad_code: 60, tone: 20, rival_better: 14, got_worse: 12, slow_broken: 4, no_reason: 56 };

describe("TopicList", () => {
  it("lists the biggest topics with their share, then the posts without a reason", () => {
    render(<TopicList title="What people don't like" list={topicList(rows(COMPLAINTS), "claude", "negative")} limit={3} headingLevel="h2" />);

    expect(screen.getByRole("heading", { level: 2, name: "What people don't like" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Bad code, apps or sites30%",
      "Refuses or blocks requests17%",
      "Annoying tone or writing10%",
    ]);
    expect(screen.getByText("No clear reason: 28%. From 200 posts.")).toBeInTheDocument();
  });

  it("never calls a topic that someone raised 0%", () => {
    const list = topicList(rows({ refuses: 1, no_reason: 0 }).map((row) => ({ ...row, total_posts: 300 })), "claude", "negative");
    render(<TopicList title="Claude" list={list} />);

    expect(screen.getByRole("listitem")).toHaveTextContent("Refuses or blocks requests<1%");
  });

  it("shows no shares while posts wait for a topic", () => {
    render(<TopicList title="Claude" list={topicList(rows(COMPLAINTS, TOTAL / 2), "claude", "negative")} />);

    expect(screen.getByText("Still sorting recent posts into topics.")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it("says so when there are no posts", () => {
    render(<TopicList title="Claude" list={{ state: "empty" }} />);

    expect(screen.getByText("No posts yet.")).toBeInTheDocument();
  });
});
