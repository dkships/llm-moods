import { describe, expect, it } from "vitest";

import { refreshScores } from "../../supabase/functions/_shared/score-refresh";
import { isDuplicate, loadKeywords, loadRecentTitleKeys } from "../../supabase/functions/_shared/utils";
import { fakeSupabase } from "./helpers/fake-supabase";

describe("loadRecentTitleKeys", () => {
  const titledPosts = Array.from({ length: 2208 }, (_, i) => ({ title: `Post number ${i}`, model_id: "m" }));

  // 48 hours held 2,208 titled posts on 2026-12-21, and PostgREST returns 1,000.
  it("reads past PostgREST's 1000-row cap", async () => {
    const client = fakeSupabase((q) => (q.table === "scraped_posts" ? { data: titledPosts } : undefined));

    const keys = await loadRecentTitleKeys(client);

    expect(isDuplicate(keys, "Post number 3", "m")).toBe(true);
    expect(isDuplicate(keys, "Post number 2207", "m")).toBe(true);
    // Pages only line up when the order is unique.
    expect(client.queries[0].filters).toContainEqual(["order", "id", expect.anything()]);
  });

  it("logs a failed read and keeps the keys it has", async () => {
    let page = 0;
    const client = fakeSupabase((q) => {
      if (q.table !== "scraped_posts") {
        return undefined;
      }
      page += 1;
      return page === 1 ? { data: titledPosts } : { error: { message: "statement timeout" } };
    });

    const keys = await loadRecentTitleKeys(client);

    expect(keys.size).toBe(1000);
    expect(client.queries.some((q) => q.table === "error_log" && q.action === "insert")).toBe(true);
  });
});

describe("loadKeywords", () => {
  // With no keywords every post is dropped, after the Apify run was paid for,
  // and the run still logs success.
  it.each(["models", "model_keywords"])("throws when the %s read fails", async (table) => {
    const client = fakeSupabase((q) => (q.table === table ? { error: { message: "boom" } } : { data: [] }));

    await expect(loadKeywords(client)).rejects.toThrow(/boom/);
  });
});

describe("refreshScores queries", () => {
  const model = { id: "model-1", name: "Claude", slug: "claude" };
  const now = new Date("2026-05-08T16:00:00.000Z");
  const post = {
    model_id: model.id, sentiment: "positive", complaint_category: null, confidence: 1, score: 1,
    content_type: "full_content", source: "reddit", posted_at: "2026-05-08T15:00:00.000Z",
    created_at: "2026-05-08T15:00:00.000Z", classification_status: "classified",
  };

  // Multi-model posts share a posted_at, so it alone can't order pages: a tied
  // row on a page boundary is read twice or not at all.
  it("pages posts in a unique order", async () => {
    const client = fakeSupabase((q) => (q.table === "scraped_posts" ? { data: [post] } : undefined));

    await refreshScores(client, [model], { daysBack: 0, includeHourly: false, now });

    const pagedReads = client.queries.filter((q) => q.table === "scraped_posts");
    expect(pagedReads).toHaveLength(2);
    for (const read of pagedReads) {
      expect(read.filters.filter(([method]) => method === "order").map(([, column]) => column)).toEqual(["posted_at", "id"]);
    }
  });

  it("writes the new scores before deleting old ones when replacing a range", async () => {
    const client = fakeSupabase((q) => (q.table === "scraped_posts" ? { data: [post] } : undefined));

    await refreshScores(client, [model], { daysBack: 0, includeHourly: false, replaceRange: true, now });

    const writes = client.queries.filter((q) => q.table === "vibes_scores" && q.action !== "select");
    expect(writes.map((q) => q.action)).toEqual(["upsert", "delete"]);
    const computedAt = (writes[0].values as { score_computed_at: string }[])[0].score_computed_at;
    expect(writes[1].filters).toContainEqual(["or", `score_computed_at.is.null,score_computed_at.lt.${computedAt}`]);
  });

  it("keeps the old scores when writing the new ones fails", async () => {
    const client = fakeSupabase((q) => {
      if (q.table === "scraped_posts") {
        return { data: [post] };
      }
      return q.action === "upsert" ? { error: { message: "timeout" } } : undefined;
    });

    await expect(refreshScores(client, [model], { daysBack: 0, includeHourly: false, replaceRange: true, now }))
      .rejects.toThrow(/timeout/);
    expect(client.queries.some((q) => q.action === "delete")).toBe(false);
  });
});
