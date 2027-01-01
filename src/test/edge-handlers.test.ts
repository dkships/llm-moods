import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase, type FakeQuery, type FakeResult } from "./helpers/fake-supabase";

// Runs whole edge functions: Deno.serve is captured, supabase-js is faked and
// fetch is stubbed.
const SERVICE_ROLE_KEY = "service-role-key";
const ENV: Record<string, string> = {
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY,
  ANTHROPIC_API_KEY: "ak",
  OPENAI_API_KEY: "ok",
  APIFY_API_TOKEN: "apify",
  CLASSIFIER_MODEL: "gpt-6.2-sol",
};

let client: ReturnType<typeof fakeSupabase>;
let handler: (req: Request) => Promise<Response>;

vi.mock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => client }));

function setClient(respond: (query: FakeQuery) => FakeResult | undefined) {
  client = fakeSupabase((q) => (q.table === "try_claim_service_lock" ? { data: true } : respond(q)));
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function serviceRequest(body: unknown = {}, query = ""): Request {
  return new Request(`https://project.supabase.co/functions/v1/x${query}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}`, apikey: SERVICE_ROLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("Deno", {
    env: { get: (name: string) => ENV[name] },
    serve: (h: typeof handler) => {
      handler = h;
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fetch-vendor-status severity", () => {
  async function severityOf(title: string): Promise<string> {
    const entry = `<entry><id>1</id><title>${title}</title><updated>${new Date().toISOString()}</updated><summary>Resolved</summary></entry>`;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`<feed>${entry}</feed>`)));
    await import("../../supabase/functions/fetch-vendor-status/index");
    const res = await handler(new Request("https://x.co/f?vendor=openai"));
    return (await res.json()).events[0].severity;
  }

  // Stored in production as "major" on 2026-10-19.
  it("does not read 'Download' as an outage", async () => {
    expect(await severityOf("File Download errors")).toBe("unknown");
  });

  it.each(["API is down", "Major outage", "Multiple outages", "ChatGPT unavailable", "Unexpected downtime"])(
    "still rates '%s' major",
    async (title) => {
      expect(await severityOf(title)).toBe("major");
    },
  );
});

describe("aggregate-rumors", () => {
  const candidate = {
    id: "p1", source: "twitter", source_url: "https://x.com/legit_api/status/1", title: "Grok 9.1 is in testing",
    content: "Grok 9.1 is in testing", posted_at: new Date().toISOString(), score: 10, author_handle: "legit_api",
    author_verified: true, author_followers: 50000, quoted_status_id: null,
  };
  const claim = {
    is_rumor: true, target_family: "grok", version_label: "Grok 9.1", codename: null, is_unreleased: true,
    claim_type: "in_testing", claim_summary: "Grok 9.1 is in testing.", claim_mode: "observed_signal",
    evidence_kind: "artifact", confidence: 0.9, claim_confidence: 0.9, eta_text: null, signals: null,
  };

  function stubExtraction(stopReason: string) {
    vi.stubGlobal("fetch", vi.fn(async (url: unknown) => {
      if (!String(url).includes("/v1/messages")) {
        return json({ data: [] });
      }
      return json({
        stop_reason: stopReason,
        content: [{ type: "tool_use", name: "record_rumors", input: { posts: [{ index: 0, claims: [claim] }] } }],
      });
    }));
  }

  function respondWith(rumorWrite: FakeResult) {
    setClient((q) => {
      if (q.table === "get_rumor_candidates") {
        return { data: [candidate] };
      }
      return q.table === "model_rumors" && q.action === "upsert" ? rumorWrite : { data: [] };
    });
  }

  const checkedWrites = () => client.queries.filter((q) => q.table === "scraped_posts" && q.action === "update");

  it("marks a post checked only after its rumor is stored", async () => {
    stubExtraction("tool_use");
    respondWith({});
    await import("../../supabase/functions/aggregate-rumors/index");

    const summary = await (await handler(serviceRequest())).json();

    expect(summary).toMatchObject({ clusters_upserted: 1, checked_posts: 1 });
    const order = client.queries.filter((q) => q.action === "upsert" || q.action === "update").map((q) => q.table);
    expect(order.indexOf("model_rumors")).toBeLessThan(order.indexOf("scraped_posts"));
  });

  it("leaves the post for the next run when storing its rumor fails", async () => {
    stubExtraction("tool_use");
    respondWith({ error: { message: "timeout" } });
    await import("../../supabase/functions/aggregate-rumors/index");

    const summary = await (await handler(serviceRequest())).json();

    expect(summary).toMatchObject({ clusters_upserted: 0, checked_posts: 0 });
    expect(checkedWrites()).toHaveLength(0);
  });

  // A call cut off at max_tokens can lack the last posts' claims, which would
  // read as "no rumor here" for good.
  it("retries a batch whose tool call was cut off", async () => {
    stubExtraction("max_tokens");
    respondWith({});
    await import("../../supabase/functions/aggregate-rumors/index");

    const summary = await (await handler(serviceRequest())).json();

    expect(summary).toMatchObject({ failed_candidates: 1, checked_posts: 0 });
    expect(checkedWrites()).toHaveLength(0);
  });

  it("holds its lock past the 400 s function budget", async () => {
    stubExtraction("tool_use");
    respondWith({});
    await import("../../supabase/functions/aggregate-rumors/index");
    await handler(serviceRequest());

    const lock = client.queries.find((q) => q.table === "try_claim_service_lock");
    expect((lock?.values as { p_ttl_seconds: number }).p_ttl_seconds).toBeGreaterThan(400);
  });
});

describe("reaggregate-vibes diff report", () => {
  it("pairs each new score with the stored one it replaces", async () => {
    const now = new Date();
    let stored = { model_id: "m", period_start: "", score: 41, total_posts: 9, eligible_posts: 9, score_basis_status: "measured" };
    setClient((q) => {
      if (q.table === "models") {
        return { data: [{ id: "m", name: "Claude", slug: "claude" }] };
      }
      if (q.table === "scraped_posts") {
        return {
          data: Array.from({ length: 6 }, () => ({
            model_id: "m", sentiment: "positive", complaint_category: null, confidence: 1, score: 1, content_type: "full_content",
            source: "reddit", posted_at: now.toISOString(), created_at: now.toISOString(), classification_status: "classified",
          })),
        };
      }
      if (q.table !== "vibes_scores") {
        return undefined;
      }
      if (q.action === "upsert") {
        stored = { ...stored, score: (q.values as { score: number }[])[0].score };
        return undefined;
      }
      // Only the diff read is unscoped by model; seed reads get no rows.
      return q.filters.some(([, column]) => column === "model_id") ? { data: [] } : { data: [stored] };
    });
    const { getPacificDayWindow } = await import("../../supabase/functions/_shared/vibes-scoring");
    // PostgREST spells timestamps "+00:00"; the scorer writes ".000Z".
    stored.period_start = getPacificDayWindow(now).periodStart.replace(".000Z", "+00:00");
    await import("../../supabase/functions/reaggregate-vibes/index");

    const res = await (await handler(serviceRequest({ days_back: 0, diff_report: true }))).json();

    expect(res.diff_report).toHaveLength(1);
    expect(res.diff_report[0].old_score).toBe(41);
    expect(res.diff_report[0].new_score).toBeGreaterThan(41);
  });
});

describe("reclassify-posts", () => {
  const irrelevant = {
    relevant: false, sentiment: null, complaint_category: null, praise_category: null, confidence: 0.9,
    language: null, english_translation: null,
  };
  const negative = { ...irrelevant, relevant: true, sentiment: "negative", complaint_category: "coding_quality" };

  it("updates the status with the label, keeps subreddit context and records the spend", async () => {
    setClient((q) => {
      if (q.table === "models") {
        return { data: [{ id: "m", slug: "claude" }] };
      }
      if (q.table === "scraped_posts" && q.action === "select") {
        return {
          count: 2,
          data: [
            { id: "a", model_id: "m", title: "it deleted my repo", content: "", source_url: "https://www.reddit.com/r/ClaudeAI/1", classification_attempts: 1 },
            { id: "b", model_id: "m", title: "spam about claude", content: "", source_url: "https://x.com/a/status/2", classification_attempts: 1 },
          ],
        };
      }
      return undefined;
    });
    const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) => json({
      service_tier: "default",
      choices: [{ message: { content: JSON.stringify({ results: [negative, irrelevant] }) } }],
      usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
    }));
    vi.stubGlobal("fetch", fetchMock);
    await import("../../supabase/functions/reclassify-posts/index");

    await handler(serviceRequest({}, "?mode=recent_targeted"));

    const updates = client.queries.filter((q) => q.table === "scraped_posts" && q.action === "update").map((q) => q.values);
    expect(updates).toMatchObject([
      { classification_status: "classified", sentiment: "negative" },
      { classification_status: "irrelevant", sentiment: null },
    ]);
    expect(String(fetchMock.mock.calls[0][1]?.body)).toContain("(posted in r/ClaudeAI)");
    expect(client.queries.some((q) => q.table === "record_classifier_usage")).toBe(true);
  });

  it("resets a large dead-letter set in chunks that fit a request URL", async () => {
    const failed = Array.from({ length: 450 }, (_, i) => ({ id: `id-${i}`, last_classification_error: "HTTP 520" }));
    setClient((q) => (q.table === "scraped_posts" && q.action === "select" ? { data: failed, count: 450 } : undefined));
    await import("../../supabase/functions/reclassify-posts/index");

    const res = await (await handler(serviceRequest({}, "?mode=reset_failed&limit=2000"))).json();

    const chunks = client.queries
      .filter((q) => q.action === "update")
      .map((q) => (q.filters.find(([method]) => method === "in")?.[2] as string[]).length);
    expect(chunks.reduce((sum, n) => sum + n, 0)).toBe(450);
    expect(Math.max(...chunks)).toBeLessThanOrEqual(200);
    expect(res.reset).toBe(450);

    // Messages the classifier really stores for a timeout, a Cloudflare error
    // and a dropped connection.
    const filter = String(client.queries[0].filters.find(([method]) => method === "or")?.[1]);
    const patterns = [...filter.matchAll(/ilike\.%([^%]+)%/g)].map((m) => m[1].toLowerCase());
    for (const stored of ["Signal timed out.", "HTTP 520 | <!DOCTYPE html>", "error sending request for url"]) {
      expect(patterns.some((p) => stored.toLowerCase().includes(p))).toBe(true);
    }
  });
});

describe("scrape-reddit-apify cost ledger", () => {
  const CONFIG = [
    { key: "start_url", value: "https://www.reddit.com/r/ClaudeAI/new/" },
    { key: "actor_id", value: "harshmaur/reddit-scraper-pro" },
  ];

  it("keeps a started run in the ledger and aborts it when polling fails", async () => {
    vi.useFakeTimers();
    setClient((q) => {
      if (q.table === "scraper_config") {
        return { data: CONFIG };
      }
      return q.table === "scraper_runs" && q.action === "insert" ? { data: { id: "run-row" } } : { data: [] };
    });
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      const target = String(url);
      if (target.includes("/abort")) {
        return json({ data: {} });
      }
      if (init?.method === "POST") {
        return json({ data: { id: "apify-run", defaultDatasetId: "ds" } });
      }
      throw new TypeError("connection reset");
    });
    vi.stubGlobal("fetch", fetchMock);
    const { handleScrapeRedditApify } = await import("../../supabase/functions/scrape-reddit-apify/index");

    const pending = handleScrapeRedditApify(serviceRequest());
    await vi.advanceTimersByTimeAsync(200_000);
    await pending;

    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/actor-runs/apify-run/abort"))).toBe(true);
    const runUpdates = client.queries.filter((q) => q.table === "scraper_runs" && q.action === "update");
    const finalUpdate = runUpdates[runUpdates.length - 1];
    const usage = (finalUpdate?.values as { metadata: { apify_usage: { ledger_usd: number } } }).metadata.apify_usage;
    expect(usage.ledger_usd).toBeGreaterThan(0);
  });
});

describe("scrape-hackernews comment cap", () => {
  const MODELS = ["claude", "chatgpt", "gemini", "grok"].map((slug) => ({ id: slug, slug }));
  const KEYWORDS = MODELS.map(({ id }) => ({ keyword: id, tier: "high", context_words: null, model_id: id }));
  const HITS_PER_TERM = 50;

  // Every search term returns a full page of usable comments that name it.
  function commentPage(term: string) {
    const hits = Array.from({ length: HITS_PER_TERM }, (_, i) => ({
      objectID: `${term}-${i}`,
      created_at: new Date().toISOString(),
      comment_text: `I used ${term} all week and it kept losing track of my project, number ${i}`,
    }));
    return json({ hits });
  }

  async function runScraper() {
    vi.useFakeTimers();
    setClient((q) => {
      const rows: Record<string, FakeResult> = {
        models: { data: MODELS },
        model_keywords: { data: KEYWORDS },
      };
      return rows[q.table] ?? (q.action === "select" ? { data: [] } : { data: { id: "row" } });
    });
    const fetchMock = vi.fn(async (url: unknown) => {
      const params = new URL(String(url)).searchParams;
      return params.get("tags") === "comment" ? commentPage(params.get("query")!) : json({ hits: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { handleScrapeHackerNews } = await import("../../supabase/functions/scrape-hackernews/index");
    const pending = handleScrapeHackerNews(serviceRequest());
    await vi.runAllTimersAsync();
    await pending;
    return fetchMock.mock.calls.map(([url]) => new URL(String(url)).searchParams).filter((p) => p.get("tags") === "comment");
  }

  // 2026-12-31: Claude and ChatGPT filled the cap in 17 of 24 runs, so Gemini
  // and Grok comments were never searched.
  it("searches the quieter models before the busy ones can fill the cap", async () => {
    const searched = (await runScraper()).map((params) => params.get("query"));
    expect(searched.slice(0, 2)).toEqual(["Grok", "Gemini"]);
  });

  it("searches exact words, since fuzzy matching turns Grok into grow", async () => {
    const searches = await runScraper();
    expect(searches.every((params) => params.get("typoTolerance") === "false")).toBe(true);
  });

  it("bounds the known-URL read by date, so it fits in one PostgREST page", async () => {
    await runScraper();
    const knownUrls = client.queries.find((q) => q.table === "scraped_posts" && q.action === "select"
      && q.filters.some(([method, column]) => method === "eq" && column === "source"));
    expect(knownUrls?.filters.some(([method, column]) => method === "gte" && column === "posted_at")).toBe(true);
  });
});

describe("scrapers when an upstream stops answering", () => {
  const FUNCTION_BUDGET_MS = 400_000;

  // Behaves like a real fetch that never gets an answer: only its own abort
  // signal can end it.
  function hang(init?: RequestInit): Promise<Response> {
    return new Promise((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    });
  }

  // Runs the handler for a whole function budget and says whether it finished.
  async function finishesInBudget(run: () => Promise<unknown>): Promise<boolean> {
    let isDone = false;
    const pending = run().then(() => {
      isDone = true;
    });
    await vi.advanceTimersByTimeAsync(FUNCTION_BUDGET_MS);
    if (isDone) {
      await pending;
    }
    return isDone;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    // The built-in uses real time, which fake timers can't advance.
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("Signal timed out.", "TimeoutError")), ms);
      return controller.signal;
    });
    setClient((q) => (q.action === "insert" ? { data: { id: "run-row" } } : { data: [] }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const APIFY_SCRAPERS: [string, () => Promise<(req: Request) => Promise<Response>>][] = [
    ["scrape-reddit-apify", async () => (await import("../../supabase/functions/scrape-reddit-apify/index")).handleScrapeRedditApify],
    ["scrape-twitter", async () => (await import("../../supabase/functions/scrape-twitter/index")).handleScrapeTwitter],
    ["scrape-threads", async () => (await import("../../supabase/functions/scrape-threads/index")).handleScrapeThreads],
  ];

  it.each(APIFY_SCRAPERS)("%s aborts its paid run when status checks hang", async (_name, load) => {
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).includes("/abort")) {
        return json({ data: {} });
      }
      return init?.method === "POST" ? json({ data: { id: "apify-run", defaultDatasetId: "ds" } }) : hang(init);
    });
    vi.stubGlobal("fetch", fetchMock);
    const handle = await load();

    expect(await finishesInBudget(() => handle(serviceRequest()))).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/actor-runs/apify-run/abort"))).toBe(true);
  });

  it.each(APIFY_SCRAPERS)("%s gives up when Apify never starts the run", async (_name, load) => {
    vi.stubGlobal("fetch", vi.fn((_url: unknown, init?: RequestInit) => hang(init)));
    const handle = await load();
    expect(await finishesInBudget(() => handle(serviceRequest()))).toBe(true);
  });

  it("scrape-hackernews finishes when the search API hangs", async () => {
    vi.stubGlobal("fetch", vi.fn((_url: unknown, init?: RequestInit) => hang(init)));
    const { handleScrapeHackerNews } = await import("../../supabase/functions/scrape-hackernews/index");
    expect(await finishesInBudget(() => handleScrapeHackerNews(serviceRequest()))).toBe(true);
  });

  // A "title_only" post counts for 0.6, which is meant for a headline with no
  // body. A tweet's text is the whole post.
  it("scrape-twitter stores a tweet as a full post", async () => {
    setClient((q) => {
      if (q.table === "models") {
        return { data: [{ id: "claude-id", slug: "claude" }] };
      }
      if (q.table === "model_keywords") {
        return { data: [{ keyword: "claude", tier: "high", context_words: null, model_id: "claude-id" }] };
      }
      return q.action === "insert" ? { data: { id: "run-row" } } : { data: [] };
    });
    const tweet = {
      id: "1",
      url: "https://x.com/someone/status/1",
      text: "Claude rewrote my whole test suite this morning and every single test still passes",
      createdAt: new Date().toISOString(),
      author: { userName: "someone" },
    };
    vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).includes("/datasets/")) {
        return json([tweet]);
      }
      const status = init?.method === "POST" ? "READY" : "SUCCEEDED";
      return json({ data: { id: "apify-run", defaultDatasetId: "ds", status } });
    }));
    const { handleScrapeTwitter } = await import("../../supabase/functions/scrape-twitter/index");
    expect(await finishesInBudget(() => handleScrapeTwitter(serviceRequest()))).toBe(true);

    const stored = client.queries
      .filter((q) => q.table === "scraped_posts" && q.action !== "select")
      .flatMap((q) => q.values as Record<string, unknown>[] | Record<string, unknown>);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ content: tweet.text, content_type: "full_content" });
  });

  // CLAUDE.md: comment ingestion stays off, even if the config read comes back empty.
  it("scrape-reddit-apify leaves comments off without a config row", async () => {
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => hang(init));
    vi.stubGlobal("fetch", fetchMock);
    const { handleScrapeRedditApify } = await import("../../supabase/functions/scrape-reddit-apify/index");
    await finishesInBudget(() => handleScrapeRedditApify(serviceRequest()));
    const inputs = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(String(init?.body)));
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((input) => input.crawlCommentsPerPost === false)).toBe(true);
  });
});
