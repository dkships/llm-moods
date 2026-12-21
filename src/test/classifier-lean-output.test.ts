import { afterEach, describe, expect, it, vi } from "vitest";

import { classifyBatchTargeted, type ClassifierOutputFormat } from "../../supabase/functions/_shared/classifier";

const ITEMS = [
  { text: "Claude broke my build", targetModel: "Claude" },
  { text: "Claude for Work is rolling out today", targetModel: "Claude" },
  { text: "Claude is great at tests", targetModel: "Claude" },
];

const relevant = (post: number, sentiment: string) => ({
  post,
  relevant: true,
  sentiment,
  complaint_category: sentiment === "negative" ? "coding_quality" : null,
  praise_category: sentiment === "positive" ? "coding_quality" : null,
  confidence: 0.9,
  language: null,
  english_translation: null,
});

function stubReply(results: unknown[]) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
    new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ results }) } }] }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const classify = (outputFormat?: ClassifierOutputFormat) =>
  classifyBatchTargeted(ITEMS, "test-key", 20, undefined, { model: "gpt-6.2-sol", outputFormat });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lean classifier output", () => {
  it("reads a short result for an irrelevant post", async () => {
    stubReply([relevant(1, "negative"), { post: 2, relevant: false }, relevant(3, "positive")]);

    const results = await classify("lean");

    expect(results.map((r) => r.status)).toEqual(["classified", "irrelevant", "classified"]);
    expect(results.map((r) => r.sentiment)).toEqual(["negative", null, "positive"]);
  });

  // The July 2026 attempt matched by position, so a skipped post moved every
  // later label up by one.
  it("retries a skipped post without shifting its neighbours", async () => {
    stubReply([relevant(1, "negative"), relevant(3, "positive")]);

    const results = await classify("lean");

    expect(results.map((r) => r.sentiment)).toEqual(["negative", null, "positive"]);
    expect(results[1]).toMatchObject({ status: "parse_error", error: "missing_result_index" });
  });

  it("asks for keyed results and leaves no trace of the full contract", async () => {
    const fetchMock = stubReply([]);

    await classify("lean");
    const body = String(fetchMock.mock.calls[0][1].body);

    expect(body).toContain("Never skip a post");
    expect(body).toContain("BETTER THAN BEFORE");
    expect(body).not.toContain("one result per post in the same order");
    expect(JSON.parse(body).response_format.json_schema.schema.properties.results.items.anyOf).toHaveLength(2);
  });

  it("swaps the category notes for a prompt eval", async () => {
    const fetchMock = stubReply([]);

    await classifyBatchTargeted(ITEMS, "test-key", 20, undefined, { model: "gpt-6.1-sol", categoryNotes: "\n- trial wording" });
    const body = String(fetchMock.mock.calls[0][1].body);

    expect(body).toContain("- trial wording");
    expect(body).not.toContain("BETTER THAN BEFORE");
  });
});
