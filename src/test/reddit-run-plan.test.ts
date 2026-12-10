import { describe, expect, it } from "vitest";
import { planRedditRun } from "../../supabase/functions/_shared/reddit-run-plan";

const SUBS = ["ClaudeAI", "grok", "ChatGPT"];
const SPLIT = ["claudeai", "ChatGPT"];

describe("planRedditRun", () => {
  it("halves split subreddits in the primary run and keeps the rest whole", () => {
    expect(planRedditRun(SUBS, SPLIT, 20, "primary")).toEqual([
      { sub: "ClaudeAI", posts: 10 },
      { sub: "grok", posts: 20 },
      { sub: "ChatGPT", posts: 10 },
    ]);
  });

  it("scrapes only split subreddits in the second run", () => {
    expect(planRedditRun(SUBS, SPLIT, 20, "second")).toEqual([
      { sub: "ClaudeAI", posts: 10 },
      { sub: "ChatGPT", posts: 10 },
    ]);
  });

  it("spends the same daily posts on a split subreddit as on a whole one", () => {
    const daily = [...planRedditRun(SUBS, SPLIT, 20, "primary"), ...planRedditRun(SUBS, SPLIT, 20, "second")];
    const perSub = (name: string) => daily.filter((q) => q.sub === name).reduce((sum, q) => sum + q.posts, 0);

    expect(perSub("ClaudeAI")).toBe(perSub("grok"));
  });

  it("changes nothing when no subreddit is split", () => {
    expect(planRedditRun(SUBS, [], 20, "primary")).toEqual(SUBS.map((sub) => ({ sub, posts: 20 })));
    expect(planRedditRun(SUBS, [], 20, "second")).toEqual([]);
  });

  it("ignores a split entry that is not a configured subreddit", () => {
    expect(planRedditRun(SUBS, ["Bard"], 20, "second")).toEqual([]);
  });
});
