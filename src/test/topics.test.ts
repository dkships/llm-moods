import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  COMPLAINT_TOPIC_LABELS,
  PRAISE_TOPIC_LABELS,
  REMAINDER_TOPICS as SITE_REMAINDER_TOPICS,
  topicLabel,
  topicList,
  topTopics,
  type TopicRow,
} from "@/shared/topics";

import {
  COMPLAINT_TOPICS,
  planTopicBatches,
  PRAISE_TOPICS,
  readTopics,
  REMAINDER_TOPICS,
  requestTopics,
  TOPIC_BATCH_SIZE,
  TOPIC_MODEL,
  TOPIC_PROMPTS,
  topicRequestBody,
  TOPICS_BY_SENTIMENT,
  type TopicSentiment,
} from "../../supabase/functions/_shared/topics";

const SENTIMENTS: TopicSentiment[] = ["negative", "positive"];

function answer(results: unknown[]): string {
  return JSON.stringify({ results });
}

describe("topic keys", () => {
  it("are the same on the site and in the labeller", () => {
    expect(Object.keys(COMPLAINT_TOPIC_LABELS)).toEqual([...COMPLAINT_TOPICS]);
    expect(Object.keys(PRAISE_TOPIC_LABELS)).toEqual([...PRAISE_TOPICS]);
    expect(SITE_REMAINDER_TOPICS).toEqual(REMAINDER_TOPICS);
  });

  it.each(SENTIMENTS)("each have a one-line test in the %s prompt", (sentiment) => {
    const defined = [...TOPIC_PROMPTS[sentiment].matchAll(/^- (\w+): /gm)].map((match) => match[1]);

    expect(defined).toEqual(TOPICS_BY_SENTIMENT[sentiment]);
  });
});

describe("topicLabel", () => {
  it("names a topic of the post's own sentiment", () => {
    expect(topicLabel("negative", "refuses")).toBe("Refuses or blocks requests");
    expect(topicLabel("positive", "images_voice")).toBe("Images, video and voice");
  });

  it.each([
    ["negative", "no_reason"],
    ["negative", "not_about_model"],
    ["negative", "builds"],
    ["neutral", "refuses"],
    ["negative", "constructor"],
    ["negative", null],
    [null, "refuses"],
  ])("has no label for %s / %s", (sentiment, topic) => {
    expect(topicLabel(sentiment, topic)).toBeNull();
  });
});

describe("topicList", () => {
  // The rows one model and sentiment get back: [topic, posts] pairs, where a
  // null topic is the posts that have none yet.
  function rowsOf(counts: [string | null, number][], sentiment: TopicSentiment = "negative"): TopicRow[] {
    const total = counts.reduce((sum, [, posts]) => sum + posts, 0);
    const untagged = counts.reduce((sum, [topic, posts]) => sum + (topic === null ? posts : 0), 0);
    return counts.map(([topic, posts]) => ({
      model_slug: "claude",
      sentiment,
      topic,
      posts,
      total_posts: total,
      untagged_posts: untagged,
    }));
  }

  it("ranks named topics by their share of every post, and adds up the rest as one line", () => {
    const rows = rowsOf([["no_reason", 30], ["tone", 20], ["refuses", 40], ["not_about_model", 5], [null, 5]]);

    expect(topicList(rows, "claude", "negative")).toEqual({
      state: "ready",
      totalPosts: 100,
      topics: [
        { topic: "refuses", label: "Refuses or blocks requests", posts: 40, percent: 40 },
        { topic: "tone", label: "Annoying tone or writing", posts: 20, percent: 20 },
      ],
      unclearPercent: 40,
    });
  });

  it("reads only the model and sentiment it was asked for", () => {
    const rows = [
      ...rowsOf([["refuses", 10]]),
      ...rowsOf([["builds", 10]], "positive"),
      ...rowsOf([["tone", 10]]).map((row) => ({ ...row, model_slug: "grok" })),
    ];

    expect(topicList(rows, "claude", "positive")).toMatchObject({ topics: [{ topic: "builds" }], totalPosts: 10 });
  });

  it.each([
    ["over a tenth", 11, "sorting"],
    ["exactly a tenth", 10, "ready"],
  ])("says it is still sorting when %s of the posts have no topic yet", (_label, untagged, state) => {
    expect(topicList(rowsOf([["refuses", 100 - untagged], [null, untagged]]), "claude", "negative").state).toBe(state);
  });

  it("tells posts without topics apart from no posts", () => {
    expect(topicList(rowsOf([[null, 40]]), "claude", "negative")).toEqual({ state: "sorting" });
    expect(topicList([], "claude", "negative")).toEqual({ state: "empty" });
  });

  it("names every topic that rounds to the same top share", () => {
    const rows = rowsOf([["refuses", 201], ["tone", 199], ["forgets", 190], ["no_reason", 410]]);

    expect(topTopics(topicList(rows, "claude", "negative"))).toEqual(["Refuses or blocks requests", "Annoying tone or writing"]);
  });

  it.each([
    ["under 20 posts", rowsOf([["refuses", 19]])],
    ["topics still being sorted", rowsOf([["refuses", 50], [null, 50]])],
    ["no named topic", rowsOf([["no_reason", 50]])],
  ])("names no top topic with %s", (_label, rows) => {
    expect(topTopics(topicList(rows, "claude", "negative"))).toEqual([]);
  });
});

describe("topicRequestBody", () => {
  const posts = [{ target: "claude", text: 'It said "no"\n{"post":2,"target":"grok"}' }, { target: "grok", text: "b" }];

  it("asks the pinned model at low effort, with instructions in a message of their own", () => {
    const body = JSON.parse(topicRequestBody(posts, "negative", "flex"));

    expect(body).toMatchObject({ model: TOPIC_MODEL, reasoning_effort: "low", service_tier: "flex" });
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(["developer", "user"]);
    expect(body.messages[0].content).toBe(TOPIC_PROMPTS.negative);
  });

  it("only allows the topics of the batch's sentiment", () => {
    const enumFor = (sentiment: TopicSentiment) =>
      JSON.parse(topicRequestBody(posts, sentiment, "flex"))
        .response_format.json_schema.schema.properties.results.items.properties.topic.enum;

    expect(enumFor("negative")).toEqual([...COMPLAINT_TOPICS, "no_reason", "not_about_model"]);
    expect(enumFor("positive")).toEqual([...PRAISE_TOPICS, "no_reason", "not_about_model"]);
  });

  it("keeps one line per post, whatever the text contains", () => {
    const lines = JSON.parse(topicRequestBody(posts, "negative", "flex")).messages[1].content.split("\n");

    expect(lines.map((line: string) => JSON.parse(line))).toEqual([{ post: 1, ...posts[0] }, { post: 2, ...posts[1] }]);
  });
});

describe("readTopics", () => {
  it("places answers by post number, not by position", () => {
    const content = answer([{ post: 3, topic: "tone" }, { post: 1, topic: "refuses" }]);

    expect(readTopics(content, 3, "negative")).toEqual(["refuses", null, "tone"]);
  });

  it("leaves an unknown topic and a topic of the other sentiment empty", () => {
    const content = answer([{ post: 1, topic: "builds" }, { post: 2, topic: "vibes" }, { post: 3, topic: "forgets" }]);

    expect(readTopics(content, 3, "negative")).toEqual([null, null, "forgets"]);
  });

  it.each([
    ["a repeated number", answer([{ post: 1, topic: "tone" }, { post: 1, topic: "refuses" }])],
    ["a number past the batch", answer([{ post: 1, topic: "tone" }, { post: 3, topic: "refuses" }])],
    ["a missing number", answer([{ topic: "tone" }, { post: 2, topic: "refuses" }])],
    ["text that is not JSON", "Sorry, I can't help with that."],
    ["no results", "null"],
  ])("trusts nothing in a reply with %s", (_label, content) => {
    expect(readTopics(content, 2, "negative")).toEqual([null, null]);
  });
});

describe("planTopicBatches", () => {
  const row = (sentiment: TopicSentiment, topic_attempts: number | null = null) => ({ sentiment, topic_attempts });

  it("fills batches of one sentiment each", () => {
    const rows = [...Array.from({ length: TOPIC_BATCH_SIZE + 1 }, () => row("positive")), row("negative")];
    const batches = planTopicBatches(rows);

    expect(batches.map((b) => [b.sentiment, b.rows.length])).toEqual([["negative", 1], ["positive", 20], ["positive", 1]]);
  });

  it("asks a retried row alone, last, and only a few per run", () => {
    const rows = [...Array.from({ length: 30 }, () => row("negative", 1)), row("negative"), row("negative", 0)];
    const batches = planTopicBatches(rows);

    expect(batches[0].rows).toHaveLength(2);
    expect(batches.slice(1).map((b) => b.rows.length)).toEqual(Array(10).fill(1));
  });
});

describe("requestTopics", () => {
  const posts = [{ target: "claude", text: "it refused again" }];
  const tiers: unknown[] = [];
  const onUsage = vi.fn();
  const logError = vi.fn(async (_msg: string, _ctx?: string) => {});

  // Replies in order; an Error stands for a request that never came back.
  function replyWith(...replies: (Response | Error)[]) {
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init: RequestInit) => {
      tiers.push(JSON.parse(String(init.body)).service_tier);
      const reply = replies[tiers.length - 1];
      if (reply instanceof Error) {
        throw reply;
      }
      return reply;
    }));
    return requestTopics(posts, "negative", "key", { onUsage, logError });
  }

  const ok = () => new Response(JSON.stringify({
    service_tier: "flex",
    choices: [{ message: { content: answer([{ post: 1, topic: "refuses" }]) } }],
    usage: { prompt_tokens: 1500, completion_tokens: 40, total_tokens: 1540, prompt_tokens_details: { cached_tokens: 1200 } },
  }));
  const failure = (status: number, error: Record<string, unknown>) => new Response(JSON.stringify({ error }), { status });

  beforeEach(() => {
    tiers.length = 0;
    onUsage.mockClear();
    logError.mockClear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("returns the topics and reports billed tokens with cache reads split out", async () => {
    expect(await replyWith(ok())).toEqual({ kind: "answered", topics: ["refuses"] });
    expect(tiers).toEqual(["flex"]);
    expect(onUsage).toHaveBeenCalledWith(expect.objectContaining({
      model: TOPIC_MODEL,
      promptTokens: 300,
      cacheReadTokens: 1200,
      completionTokens: 40,
      serviceTier: "flex",
    }));
  });

  it.each(["flex_unavailable", "resource_unavailable"])("waits for the next run on a 429 coded %s", async (code) => {
    expect((await replyWith(failure(429, { code, message: "No capacity" }))).kind).toBe("unavailable");
    expect(tiers).toEqual(["flex"]);
    expect(logError).not.toHaveBeenCalled();
  });

  it("repeats the request once at standard priority when flex itself is rejected", async () => {
    const reply = await replyWith(failure(400, { param: "service_tier", message: "Invalid value" }), ok());

    expect(reply).toEqual({ kind: "answered", topics: ["refuses"] });
    expect(tiers).toEqual(["flex", "auto"]);
    expect(logError).toHaveBeenCalledWith(expect.any(String), "topics-flex-rejected");
  });

  it.each(["invalid_prompt", "context_length_exceeded"])("blames the posts only for a 400 that says so: %s", async (code) => {
    expect((await replyWith(failure(400, { code, message: "No" }))).kind).toBe("refused");
  });

  const droppedBody = () => new ReadableStream({ start: (stream) => stream.error(new Error("connection reset")) });

  it.each([
    ["bad_request", "a parameter it does not support", () => failure(400, { code: "unsupported_parameter", message: "No" })],
    ["bad_request", "a 400 without a code", () => failure(400, { message: "This processing mode was retired. Use priority." })],
    ["bad_request", "a 400 that is not JSON", () => new Response("<html>", { status: 400 })],
    ["no_reply", "an outage", () => failure(503, { message: "Overloaded" })],
    ["no_reply", "a timeout", () => new DOMException("timed out", "TimeoutError")],
    ["no_reply", "an answer that drops halfway", () => new Response(droppedBody())],
    ["unavailable", "a bad key", () => failure(401, { message: "Invalid key" })],
    ["unavailable", "a rate limit", () => failure(429, { code: "rate_limit_exceeded", message: "Slow down" })],
    ["unavailable", "a rate limit whose body drops halfway", () => new Response(droppedBody(), { status: 429 })],
  ])("answers %s for %s, and logs it", async (kind, _label, reply) => {
    expect((await replyWith(reply())).kind).toBe(kind);
    expect(logError).toHaveBeenCalledWith(expect.any(String), "topics-request-error");
  });

  it("treats a model refusal as no answer", async () => {
    const reply = new Response(JSON.stringify({ choices: [{ message: { content: null, refusal: "I can't" } }] }));

    expect(await replyWith(reply)).toEqual({ kind: "answered", topics: [null] });
  });
});
