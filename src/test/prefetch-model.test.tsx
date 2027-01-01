import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useModelPosts, useModelsWithLatestVibes, usePrefetchModelDetail, useRecentChatter, useTopicBreakdown,
  useVersionSentiment, useVibesHistory,
} from "@/hooks/useVibesData";
import { CHART_HISTORY } from "@/lib/vibe-scale";

const rpc = vi.fn();
vi.stubGlobal("fetch", rpc);

const PREFETCHED_QUERIES = 5;
const HTTP_NOT_FOUND = 404;

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => usePrefetchModelDetail(), { wrapper });
  return { wrapper, hover: () => result.current("claude-id") };
}

// Answers each database function by name; one that isn't listed is missing.
function answerWith(rows: Record<string, unknown[]>) {
  rpc.mockImplementation(async (url: string) => {
    const name = new URL(url).pathname.split("/").pop() ?? "";
    return name in rows
      ? new Response(JSON.stringify(rows[name]))
      : new Response(JSON.stringify({ message: "not found", code: "PGRST202" }), { status: HTTP_NOT_FOUND });
  });
}

// Braces matter: Vitest runs a function returned from beforeEach after the test.
beforeEach(() => {
  rpc.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("model hover prefetch", () => {
  it("warms the exact queries the model page reads", async () => {
    rpc.mockImplementation(async () => new Response("[]"));
    const { wrapper, hover } = setup();
    hover();
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(PREFETCHED_QUERIES));

    const { result } = renderHook(
      () => [useVibesHistory("claude-id", "daily", CHART_HISTORY), useTopicBreakdown(28), useVersionSentiment("claude")],
      { wrapper },
    );
    expect(result.current.map(({ isSuccess }) => isSuccess)).toEqual([true, true, true]);
    expect(rpc).toHaveBeenCalledTimes(PREFETCHED_QUERIES);
  });

  it("does not cache a failed prefetch as an empty list", async () => {
    rpc.mockImplementation(async () => new Response("{}", { status: 500 }));
    const { wrapper, hover } = setup();
    hover();
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(PREFETCHED_QUERIES));

    const { result } = renderHook(() => useModelPosts("claude-id"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});

describe("useModelsWithLatestVibes", () => {
  const TODAY = "2027-01-01";
  const dayBefore = (daysBack: number) =>
    new Date(Date.parse(TODAY) - daysBack * 86_400_000).toISOString().slice(0, 10);

  const landing = (day: string, rest = {}) => ({
    model_id: "claude-id", model_name: "Claude", model_slug: "claude", accent_color: null, latest_score: 54,
    latest_score_eligible_posts: 34, score_period_start: `${day}T08:00:00+00:00`, score_basis_status: "measured",
    is_stale: false, ...rest,
  });
  const daily = (daysBack: number, score: number, basis = "measured") => ({
    model_id: "claude-id", period_start: `${dayBefore(daysBack)}T08:00:00+00:00`, score, score_basis_status: basis,
  });
  // 41 finished days, oldest first: 13 old ones at 90, 21 at 60, then a week at 50.
  const finishedDays = Array.from({ length: 41 }, (_, i) => 41 - i)
    .map((daysBack) => daily(daysBack, daysBack > 28 ? 90 : daysBack > 7 ? 60 : 50));

  async function loadClaude(spark: unknown[], landingRow: unknown) {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
    answerWith({ get_landing_vibes: [landingRow], get_public_vibes_sparkline: spark });
    const { wrapper } = setup();
    const { result } = renderHook(() => useModelsWithLatestVibes(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    return result.current.data![0];
  }

  it("asks for 42 days", async () => {
    await loadClaude(finishedDays, landing(TODAY));

    const asked = rpc.mock.calls.map(([url]) => new URL(url)).find((url) => url.pathname.endsWith("sparkline"));
    expect(asked?.searchParams.get("days_back")).toBe("42");
  });

  // The board once used the 28 days before the latest score and the model page
  // the four weeks before the past week, so "usual" was 55 on one and 58 on the other.
  it("takes usual from the four weeks before the past week, like the chart", async () => {
    const claude = await loadClaude([...finishedDays, daily(0, 54)], landing(TODAY));

    expect(claude.usualScore).toBe(68);
    expect(claude).toMatchObject({ isScoreToday: true, scoreDay: TODAY });
    // The 28 days before the week: 7 x 90 and 21 x 60.
    expect(claude.week).toEqual({ average: 50, before: 67.5, direction: "lower" });
  });

  it("doesn't count the latest score in its own usual when today is carried forward", async () => {
    const spark = [...finishedDays.slice(0, -1), daily(1, 10), daily(0, 10, "carried_forward")];

    const claude = await loadClaude(spark, landing(dayBefore(1), { latest_score: 10 }));

    expect(claude.usualScore).toBe(68);
    expect(claude.isScoreToday).toBe(false);
  });

  it("leaves carried-forward days out of the week", async () => {
    const copied = finishedDays.map((row, i) => (i >= 39 ? { ...row, score: 0, score_basis_status: "carried_forward" } : row));

    expect((await loadClaude(copied, landing(dayBefore(3)))).week).toMatchObject({ average: 50 });
  });

  it("makes no weekly statement without enough history", async () => {
    const claude = await loadClaude(finishedDays.slice(-10), landing(dayBefore(1)));

    expect(claude.week).toBeNull();
    // 9 earlier days are enough for a usual score, if not for a week.
    expect(claude.usualScore).toBe(53);
  });
});

describe("topics and versions", () => {
  const version = (label: string, releasedOn: string, posts: number, positive: number | null) => ({
    model_slug: "claude", version_label: label, released_on: releasedOn, posts, positive,
    negative: positive === null ? null : posts - positive, since: releasedOn,
  });

  async function loadVersions(rows: unknown[]) {
    answerWith({ get_public_version_sentiment: rows });
    const { wrapper } = setup();
    const { result } = renderHook(() => useVersionSentiment("claude"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    return result.current.data;
  }

  it("has nothing to show while the database functions are missing", async () => {
    answerWith({});
    const { wrapper } = setup();
    const topics = renderHook(() => useTopicBreakdown(7), { wrapper }).result;
    const versions = renderHook(() => useVersionSentiment("claude"), { wrapper }).result;

    await waitFor(() => expect(topics.current.isSuccess && versions.current.isSuccess).toBe(true));
    expect(topics.current.data).toBeNull();
    expect(versions.current.data).toEqual([]);
  });

  it("arranges topics by model", async () => {
    answerWith({
      get_public_topic_breakdown: [
        { model_slug: "claude", sentiment: "negative", topic: "refuses", posts: 30, total_posts: 40, untagged_posts: 0 },
      ],
    });
    const { wrapper } = setup();
    const { result } = renderHook(() => useTopicBreakdown(7), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.claude?.negative).toMatchObject({ state: "ready", unclearPercent: 25 });
    expect(new URL(rpc.mock.calls[0][0]).searchParams.get("p_days")).toBe("7");
  });

  it("lists the versions with a share, in the order they came", async () => {
    const versions = await loadVersions([
      { ...version("GPT-6.3 Astra", "2026-12-28", 415, 289), model_slug: "chatgpt" },
      version("Claude Opus 5.6", "2026-12-21", 272, 148),
      version("Claude Sonnet 5.5", "2026-11-20", 40, null),
      version("Claude Fable 5.2", "2026-11-09", 114, 64),
    ]);

    expect(versions).toEqual([
      { label: "Claude Opus 5.6", releasedOn: "2026-12-21", since: "2026-12-21", posts: 272, positivePct: 54 },
      { label: "Claude Fable 5.2", releasedOn: "2026-11-09", since: "2026-11-09", posts: 114, positivePct: 56 },
    ]);
  });

  it("always lists the newest release, without a share on few posts", async () => {
    const versions = await loadVersions([
      version("Claude Opus 5.6", "2026-12-21", 30, null),
      version("Claude Sonnet 5.6", "2026-12-21", 12, null),
      version("Claude Fable 5.2", "2026-11-09", 114, 64),
    ]);

    expect(versions?.map(({ label, positivePct }) => [label, positivePct])).toEqual([
      ["Claude Opus 5.6", null],
      ["Claude Sonnet 5.6", null],
      ["Claude Fable 5.2", 56],
    ]);
  });
});

describe("posts", () => {
  const post = { id: "1", model_id: "claude-id", model_name: "Claude", model_slug: "claude", source: "reddit" };

  async function loadPosts(row: Record<string, unknown>) {
    answerWith({ get_public_model_posts: [row], get_public_recent_chatter: [row] });
    const { wrapper } = setup();
    const model = renderHook(() => useModelPosts("claude-id"), { wrapper }).result;
    const chatter = renderHook(() => useRecentChatter(), { wrapper }).result;
    await waitFor(() => expect(model.current.isSuccess && chatter.current.isSuccess).toBe(true));
    return [model.current.data?.[0], chatter.current.data?.pages[0][0]];
  }

  it("carry their sentiment and topic", async () => {
    for (const loaded of await loadPosts({ ...post, sentiment: "negative", topic: "refuses" })) {
      expect(loaded).toMatchObject({ id: "1", sentiment: "negative", topic: "refuses" });
    }
  });

  it("have neither when the database does not send them yet", async () => {
    for (const loaded of await loadPosts(post)) {
      expect(loaded).toMatchObject({ id: "1", sentiment: null, topic: null });
    }
  });

  // One post about two models is stored twice with one time. A page can end between the copies.
  it("ask for the next page from just after the last post's time", async () => {
    const fullPage = Array.from({ length: 25 }, (_, n) => ({
      ...post, id: String(n), posted_at: "2027-01-01T16:06:01.143456+00:00",
    }));
    answerWith({ get_public_recent_chatter: fullPage });
    const { wrapper } = setup();
    const { result } = renderHook(() => useRecentChatter(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const next = await act(() => result.current.fetchNextPage());

    expect(next.data?.pageParams).toEqual([null, "2027-01-01T16:06:01.144Z"]);
  });
});
