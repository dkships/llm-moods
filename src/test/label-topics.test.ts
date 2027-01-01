import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase, type FakeQuery, type FakeResult } from "./helpers/fake-supabase";

// Runs the whole edge function: Deno.serve is captured, supabase-js is faked
// and fetch is stubbed.
const SERVICE_ROLE_KEY = "service-role-key";
const ENV: Record<string, string> = {
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY,
  OPENAI_API_KEY: "ok",
  // Other providers on purpose: topics keep their own pinned model and key, and
  // never spill over.
  CLASSIFIER_MODEL: "claude-sonnet-5-6",
  ANTHROPIC_API_KEY: "ak",
  GEMINI_API_KEY: "gk",
};
const MODEL = { name: "Claude", slug: "claude" };

let client: ReturnType<typeof fakeSupabase>;
let handler: (req: Request) => Promise<Response>;

vi.mock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => client }));

interface Row {
  id: string;
  sentiment: string;
  topic_attempts: number | null;
}

const row = (id: string, sentiment: string, topic_attempts: number | null = null): Row => ({ id, sentiment, topic_attempts });

function useDatabase(rows: Row[], respond: (query: FakeQuery) => FakeResult | undefined = () => undefined) {
  client = fakeSupabase((query) => {
    const override = respond(query);
    if (override) {
      return override;
    }
    if (query.table === "try_claim_service_lock") {
      return { data: true };
    }
    if (query.table === "scraped_posts" && query.action === "select") {
      return { data: rows.map((r) => ({ ...r, model_id: "m", title: `post ${r.id}`, content: null, source_url: null, models: MODEL })) };
    }
    return undefined;
  });
}

// Answers every post of every request with topicFor(post text).
function useModel(topicFor: (text: string) => string | null) {
  const requests: string[][] = [];
  const fetchMock = vi.fn(async (_url: unknown, init: RequestInit) => {
    const posts = JSON.parse(String(init.body)).messages[1].content.split("\n").map((line: string) => JSON.parse(line));
    requests.push(posts.map((p: { text: string }) => p.text));
    const results = posts
      .map((p: { post: number; text: string }) => ({ post: p.post, topic: topicFor(p.text) }))
      .filter((r: { topic: string | null }) => r.topic !== null);
    return new Response(JSON.stringify({
      service_tier: "flex",
      choices: [{ message: { content: JSON.stringify({ results }) } }],
      usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 },
    }));
  });
  vi.stubGlobal("fetch", fetchMock);
  return requests;
}

// Fails the requests that `failFor` picks, by the posts they carry. The rest
// are answered "no_reason".
function failWhen(failFor: (texts: string[]) => boolean, fail: () => Response) {
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    const posts = JSON.parse(String(init.body)).messages[1].content.split("\n").map((line: string) => JSON.parse(line));
    if (failFor(posts.map((p: { text: string }) => p.text))) {
      return fail();
    }
    const results = posts.map((p: { post: number }) => ({ post: p.post, topic: "no_reason" }));
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ results }) } }] }));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const openAiError = (status: number, error: Record<string, unknown>) => () => new Response(JSON.stringify({ error }), { status });
const timeOut = (): Response => {
  throw new DOMException("timed out", "TimeoutError");
};

async function run(body: unknown = {}, key = SERVICE_ROLE_KEY) {
  await import("../../supabase/functions/label-topics/index");
  const res = await handler(new Request("https://project.supabase.co/functions/v1/label-topics", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
  return { status: res.status, body: await res.json() };
}

const queriesOn = (table: string, action: FakeQuery["action"]) =>
  client.queries.filter((q) => q.table === table && q.action === action);

// [values written, ids they were written to], one pair per update.
const postUpdates = () =>
  queriesOn("scraped_posts", "update").map((q) => [q.values, q.filters.find(([method]) => method === "in")?.[2]]);

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("Deno", {
    env: { get: (name: string) => ENV[name] },
    serve: (h: typeof handler) => {
      handler = h;
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("label-topics", () => {
  it("is closed to the public key, even with the scheduler's body", async () => {
    useDatabase([]);
    useModel(() => "tone");

    const { status } = await run({ scheduler: "pg_cron", pipeline: "label-topics" }, "anon-key");

    expect(status).toBe(403);
    expect(client.queries).toHaveLength(0);
  });

  it("steps aside while another run holds the lock", async () => {
    useDatabase([row("a", "negative")], (q) => (q.table === "try_claim_service_lock" ? { data: false } : undefined));
    const requests = useModel(() => "tone");

    const { body } = await run();

    expect(body).toMatchObject({ status: "skipped", codeVersion: expect.any(String) });
    expect(requests).toHaveLength(0);
    expect(queriesOn("release_service_lock", "rpc")).toHaveLength(0);
  });

  it("asks for unlabelled, recent posts, first tries and newest first", async () => {
    useDatabase([]);
    useModel(() => "tone");
    await run();

    const [select] = queriesOn("scraped_posts", "select");
    expect(select.filters).toEqual(expect.arrayContaining([
      ["is", "topic", null],
      ["eq", "classification_status", "classified"],
      ["in", "sentiment", ["positive", "negative"]],
      ["or", "topic_attempts.is.null,topic_attempts.lt.3"],
      ["limit", 200],
    ]));
    // get_public_topic_breakdown counts every post of a sentiment. One the queue
    // leaves out would count as "not sorted yet" for its whole 28 days.
    const filtered = select.filters.map(([, column]) => column);
    expect(filtered).not.toContain("confidence");
    expect(filtered).not.toContain("source");
    expect(select.filters.filter(([method]) => method === "order").map(([, column]) => column)).toEqual(["topic_attempts", "posted_at"]);

    const cutoff = select.filters.find(([method, column]) => method === "gte" && column === "posted_at")?.[2];
    expect((Date.now() - Date.parse(String(cutoff))) / 86_400_000).toBeCloseTo(30, 2);
  });

  it("spends and writes nothing on a dry run", async () => {
    useDatabase([row("a", "negative")]);
    const requests = useModel(() => "tone");

    const { body } = await run({ dry_run: true });

    expect(body).toMatchObject({ status: "success", dry_run: true, selected: 1 });
    expect(requests).toHaveLength(0);
    expect(postUpdates()).toHaveLength(0);
  });

  it("saves each topic, touches no other column, and records the spend", async () => {
    useDatabase([row("a", "negative"), row("b", "positive"), row("c", "negative"), row("d", "negative")]);
    useModel((text) => ({ "post a": "tone", "post b": "builds", "post c": "tone", "post d": "refuses" })[text] ?? null);

    const { body } = await run();

    expect(body).toMatchObject({ status: "success", selected: 4, labelled: 4, unanswered: 0, stopped: null });
    const version = body.topicVersion;
    expect(postUpdates()).toEqual(expect.arrayContaining([
      [{ topic: "tone", topic_version: version }, ["a", "c"]],
      [{ topic: "refuses", topic_version: version }, ["d"]],
      [{ topic: "builds", topic_version: version }, ["b"]],
    ]));
    expect(queriesOn("record_classifier_usage", "rpc").map((q) => q.values)).toEqual([
      expect.objectContaining({ p_model: "gpt-6.1-sol", p_service_tier: "flex", p_calls: 2, p_prompt_tokens: 200 }),
    ]);
    expect(queriesOn("release_service_lock", "rpc")).toHaveLength(1);
  });

  it("does not label a row whose sentiment changed meanwhile", async () => {
    useDatabase([row("a", "negative")]);
    useModel(() => "tone");
    await run();

    expect(queriesOn("scraped_posts", "update")[0].filters).toContainEqual(["eq", "sentiment", "negative"]);
  });

  it("leaves a row without a usable answer empty and counts the attempt", async () => {
    useDatabase([row("a", "negative"), row("b", "negative"), row("c", "negative", 1)]);
    const requests = useModel((text) => (text === "post a" ? "tone" : null));

    const { body } = await run();

    expect(body).toMatchObject({ labelled: 1, unanswered: 2 });
    expect(requests).toEqual(expect.arrayContaining([["post a", "post b"], ["post c"]]));
    expect(postUpdates()).toEqual(expect.arrayContaining([
      [{ topic_attempts: 1 }, ["b"]],
      [{ topic_attempts: 2 }, ["c"]],
    ]));
  });

  // An empty 200 from OpenAI used to read as "success" and use up every post's tries.
  it("reports a run without one usable answer, and charges no attempts", async () => {
    useDatabase([row("a", "negative"), row("b", "positive")]);
    useModel(() => null);

    const { body } = await run();

    expect(body).toMatchObject({ status: "partial", labelled: 0, unanswered: 0, stopped: "no usable topics" });
    expect(postUpdates()).toEqual([]);
    expect(client.queries.filter((query) => query.table === "error_log")).toHaveLength(1);
  });

  // How a new prompt is checked against hand labels before it goes live.
  it("previews another prompt on chosen posts and saves nothing", async () => {
    useDatabase([row("a", "negative"), row("b", "positive")]);
    useModel((text) => (text === "post a" ? "tone" : "builds"));

    const { body } = await run({ preview: { ids: ["a", "b"], prompts: { negative: "New rules" }, effort: "medium" } });

    expect(body).toMatchObject({ status: "success", topics: { a: "tone", b: "builds" } });
    expect(postUpdates()).toEqual([]);
    const sent = vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(sent.map(({ reasoning_effort }) => reasoning_effort)).toEqual(["medium", "medium"]);
    expect(sent.map(({ messages }) => messages[0].content === "New rules").sort()).toEqual([false, true]);
  });

  it("needs the same key for a preview", async () => {
    useDatabase([row("a", "negative")]);
    const requests = useModel(() => "tone");

    expect((await run({ preview: { ids: ["a"] } }, "anon")).status).toBe(403);
    expect(requests).toEqual([]);
  });

  it("counts an attempt when OpenAI refuses the posts, so they cannot loop forever", async () => {
    useDatabase([row("a", "negative")]);
    failWhen(() => true, openAiError(400, { code: "invalid_prompt", message: "Flagged" }));

    const { body } = await run();

    expect(body).toMatchObject({ labelled: 0, unanswered: 1, stopped: null });
    expect(postUpdates()).toEqual([[{ topic_attempts: 1 }, ["a"]]]);
  });

  // Charged to the rows, this gave up on fresh posts for good in three runs.
  it("stops and charges no attempts when the request itself is at fault", async () => {
    useDatabase(Array.from({ length: 200 }, (_, i) => row(String(i), "negative")));
    const fetchMock = failWhen(() => true, openAiError(400, { code: "unsupported_parameter", message: "No" }));

    const { body } = await run();

    expect(body).toMatchObject({ status: "partial", labelled: 0, unanswered: 0, stopped: expect.stringContaining("HTTP 400") });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(postUpdates()).toHaveLength(0);
  });

  describe("a batch that fails while the service works", () => {
    const attemptsOf = (ids: string[]) =>
      postUpdates().filter(([values, updated]) => "topic_attempts" in (values as object) && ids.some((id) => (updated as string[]).includes(id)));

    it("counts an attempt after a timeout, so the bad post is asked alone next time", async () => {
      useDatabase([row("bad", "negative"), row("b", "negative"), row("c", "positive")]);
      failWhen((texts) => texts.includes("post bad"), timeOut);

      const { body } = await run();

      expect(body).toMatchObject({ status: "partial", labelled: 1, unanswered: 2 });
      expect(attemptsOf(["bad"])).toEqual([[{ topic_attempts: 1 }, ["bad", "b"]]]);
    });

    it("counts no attempt when every batch timed out", async () => {
      useDatabase([row("a", "negative"), row("b", "positive")]);
      failWhen(() => true, timeOut);

      const { body } = await run();

      expect(body).toMatchObject({ status: "partial", unanswered: 0 });
      expect(postUpdates()).toHaveLength(0);
    });

    // The two sentiments send different instructions and a different list of
    // topics, so an answer to one says nothing about a 400 on the other.
    it("counts an attempt after an unexplained 400 only when the same question was answered", async () => {
      const unexplained = openAiError(400, { message: "Invalid value" });
      useDatabase([row("bad", "positive"), row("b", "negative")]);
      failWhen((texts) => texts.includes("post bad"), unexplained);
      await run();
      expect(attemptsOf(["bad"])).toEqual([]);

      useDatabase([row("bad", "positive", 1), ...Array.from({ length: 20 }, (_, i) => row(String(i), "positive"))]);
      failWhen((texts) => texts.includes("post bad"), unexplained);
      await run();
      expect(attemptsOf(["bad"])).toEqual([[{ topic_attempts: 2 }, ["bad"]]]);
    });
  });

  it("never spills over to another provider", async () => {
    useDatabase([row("a", "negative"), row("b", "positive")]);
    const fetchMock = failWhen(() => true, openAiError(503, { message: "Overloaded" }));

    await run();

    expect(fetchMock.mock.calls.every(([url]) => new URL(url).hostname === "api.openai.com")).toBe(true);
  });

  it("stops and charges no attempts when OpenAI is out of capacity", async () => {
    useDatabase(Array.from({ length: 200 }, (_, i) => row(String(i), "negative")));
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { code: "flex_unavailable" } }), { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);

    const { body } = await run();

    expect(body).toMatchObject({ status: "partial", labelled: 0, unanswered: 0, stopped: "no flex capacity" });
    // The four requests already under way, not all ten.
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(postUpdates()).toHaveLength(0);
  });

  it("stops paying once a save fails", async () => {
    useDatabase(
      Array.from({ length: 200 }, (_, i) => row(String(i), "negative")),
      (q) => (q.table === "scraped_posts" && q.action === "update" ? { error: { message: "read only" } } : undefined),
    );
    const requests = useModel(() => "tone");

    const { body } = await run();

    expect(body.stopped).toContain("read only");
    expect(requests.length).toBeLessThan(10);
    expect(queriesOn("record_classifier_usage", "rpc")).toHaveLength(1);
  });

  it("starts no batch after its time window", async () => {
    useDatabase(Array.from({ length: 200 }, (_, i) => row(String(i), "negative")));
    const requests = useModel(() => "tone");
    // Each look at the clock is a minute later than the one before.
    let clock = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => (clock += 60_000));

    const { body } = await run();
    vi.restoreAllMocks();

    expect(body).toMatchObject({ status: "partial", stopped: "out of time" });
    expect(requests.length).toBeLessThan(10);
  });
});
