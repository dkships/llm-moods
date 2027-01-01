import { describe, expect, it } from "vitest";
import { leadTopicText, topicsByModel } from "@/lib/topic-shares";
import type { TopicRow } from "@/shared/topics";

const TOTAL = 500;

const row = (topic: string, posts: number, rest: Partial<TopicRow> = {}): TopicRow => ({
  model_slug: "claude",
  sentiment: "negative",
  topic,
  posts,
  total_posts: TOTAL,
  untagged_posts: 0,
  ...rest,
});

const complaintsOf = (rows: TopicRow[]) => topicsByModel(rows).claude?.negative;

describe("topicsByModel", () => {
  it("keeps models and sentiments apart", () => {
    const byModel = topicsByModel([
      row("images_voice", 100),
      row("images_voice", 250, { sentiment: "positive" }),
      row("images_voice", 50, { model_slug: "grok" }),
    ]);

    expect(byModel.claude).toMatchObject({
      negative: { state: "ready", topics: [{ posts: 100, percent: 20 }] },
      positive: { state: "ready", topics: [{ posts: 250, percent: 50 }] },
    });
    expect(byModel.grok).toMatchObject({
      negative: { state: "ready", topics: [{ posts: 50, percent: 10 }] },
      positive: { state: "empty" },
    });
  });

  it("has nothing for a model with no rows", () => {
    expect(topicsByModel([row("refuses", 50)]).gemini).toBeUndefined();
  });
});

describe("leadTopicText", () => {
  it("names the top topic", () => {
    expect(leadTopicText(complaintsOf([row("refuses", 150), row("tone", 100), row("no_reason", 250)])))
      .toBe("Refuses or blocks requests");
  });

  it("names every topic that rounds to the same top share", () => {
    // 30.4% and 29.6% both print as 30%; 29% does not.
    const rows = [row("limits_price", 148), row("refuses", 152), row("tone", 145), row("no_reason", 55)];

    expect(leadTopicText(complaintsOf(rows))).toBe("Refuses or blocks requests; usage limits and price");
  });

  it("is blank when there is nothing fair to name", () => {
    const fewPosts = row("refuses", 19, { total_posts: 19 });
    const halfSorted = row("refuses", 250, { untagged_posts: 250 });

    for (const rows of [[fewPosts], [halfSorted], [row("no_reason", TOTAL)], []]) {
      expect(leadTopicText(complaintsOf(rows))).toBeNull();
    }
  });
});
