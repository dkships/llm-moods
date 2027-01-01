import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RANKING_SOURCES, type RankingSource } from "../../supabase/functions/_shared/model-rankings";
import { fakeSupabase, type FakeQuery, type FakeResult } from "./helpers/fake-supabase";

const SERVICE_ROLE_KEY = "service-role-key";
const SUPABASE_JS = "https://esm.sh/@supabase/supabase-js@2.45.4";
const HOUR_MS = 3_600_000;
const SCRAPERS = [
  "scrape-reddit-apify", "scrape-hackernews", "scrape-bluesky", "scrape-twitter", "scrape-appstore", "scrape-openrouter",
];

const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR_MS).toISOString();
const filtersOf = (query: FakeQuery, method: string) => query.filters.filter(([name]) => name === method).map(([, ...args]) => args);

describe("pipeline-watchdog", () => {
  let client: ReturnType<typeof fakeSupabase>;
  let handler: (req: Request) => Promise<Response>;

  beforeEach(() => {
    vi.resetModules();
    vi.doMock(SUPABASE_JS, () => ({ createClient: () => client }));
    vi.stubGlobal("Deno", {
      env: { get: (name: string) => ({ SUPABASE_URL: "https://p.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY })[name] },
      serve: (h: typeof handler) => {
        handler = h;
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock(SUPABASE_JS);
  });

  interface State {
    boards?: FakeResult;
    unlabelled?: FakeResult;
  }
  // Last good fetch in hours ago; null is a row that never had one.
  const boardRows = (ages: Partial<Record<RankingSource, number | null>> = {}) =>
    RANKING_SOURCES.map((board) => {
      const age = ages[board] === undefined ? 20 : ages[board];
      return { board, fetched_at: age === null ? null : hoursAgo(age) };
    });

  const isTopicQuery = (query: FakeQuery) =>
    query.table === "scraped_posts" && filtersOf(query, "is").some(([column]) => column === "topic");

  // Everything the older checks read is healthy.
  async function run({ boards = { data: boardRows() }, unlabelled = { count: 0 } }: State = {}) {
    client = fakeSupabase((query) => {
      if (query.table === "ranking_boards") {
        return boards;
      }
      if (query.table === "scraper_runs") {
        return { data: SCRAPERS.map((source) => ({ source, started_at: hoursAgo(1), status: "success", posts_found: 100 })) };
      }
      if (query.table === "vibes_scores") {
        return { data: [{ score_computed_at: hoursAgo(0.5) }] };
      }
      return isTopicQuery(query) ? unlabelled : { count: 0 };
    });

    await import("../../supabase/functions/pipeline-watchdog/index");
    const response = await handler(new Request("https://p.supabase.co/functions/v1/pipeline-watchdog", {
      method: "POST", headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}` }, body: "{}",
    }));
    const { alerts } = (await response.json()) as { alerts: { message: string }[] };
    return alerts.map((alert) => alert.message);
  }

  it("stays quiet while everything is fresh", async () => {
    expect(await run({ unlabelled: { count: 300 } })).toEqual([]);
  });

  it("names the boards that are missing or older than 50 hours", async () => {
    // 48 hours is one missed day.
    const boards = boardRows({ epoch: 51, arena_web: 48, livebench: null }).filter(({ board }) => board !== "prices");

    expect(await run({ boards: { data: boards } })).toEqual([
      "Ranking boards not refreshed in 50 h: epoch (51 h), livebench (never), prices (never)",
    ]);
  });

  it("speaks up when posts stay without a topic", async () => {
    expect(await run({ unlabelled: { count: 301 } })).toEqual([
      "Topic labels are behind: 301 posts older than 24 h have none",
    ]);

    const query = client.queries.find(isTopicQuery)!;
    expect(filtersOf(query, "in")).toEqual([["sentiment", ["positive", "negative"]]]);
    // label-topics takes every such post, so a filter here would hide some.
    expect([...filtersOf(query, "neq"), ...filtersOf(query, "gte").filter(([column]) => column === "confidence")]).toEqual([]);
    const [[, newest]] = filtersOf(query, "lt") as [[string, string]];
    expect(Date.now() - Date.parse(newest)).toBeGreaterThanOrEqual(24 * HOUR_MS);
  });

  // Alerts are written at the end, so a check that throws would lose them all.
  it("turns a failed read into an alert and keeps the others", async () => {
    const missing = { error: { message: 'relation "ranking_boards" does not exist' } };
    expect(await run({ boards: missing, unlabelled: { count: 999 } })).toEqual([
      'ranking_boards read failed: relation "ranking_boards" does not exist',
      "Topic labels are behind: 999 posts older than 24 h have none",
    ]);
    expect(client.queries.filter((query) => query.table === "error_log" && query.action === "insert")).toHaveLength(2);
  });
});
