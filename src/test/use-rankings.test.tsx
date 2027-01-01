import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RankingRow } from "@/data/rankings";
import { RANKINGS_SNAPSHOT } from "@/data/rankings-snapshot";
import { useRankings } from "@/hooks/useRankings";

const request = vi.fn();
vi.stubGlobal("fetch", request);

const LATER = "2099-01-01";
const EARLIER = "2020-01-01";

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

function snapshotDate(board: RankingRow["board"]): string {
  return RANKINGS_SNAPSHOT.find((row) => row.board === board)!.as_of;
}

// The snapshot with every board re-dated, as the database would return it.
function answerWith(asOf: (row: RankingRow) => string) {
  const rows = RANKINGS_SNAPSHOT.map((row) => ({ ...row, as_of: asOf(row), fetched_at: `${asOf(row)}T09:40:00+00:00` }));
  request.mockImplementation(async () => new Response(JSON.stringify(rows)));
}

async function settled(client: QueryClient) {
  await waitFor(() => expect(request).toHaveBeenCalled());
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

describe("useRankings", () => {
  beforeEach(() => request.mockReset());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("has the snapshot on the first render, then the newer live boards", async () => {
    answerWith((row) => (row.board === "epoch" ? LATER : row.as_of));
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useRankings(), { wrapper });

    expect(result.current.models.length).toBeGreaterThan(0);
    expect(result.current.dates.epoch).toBe(snapshotDate("epoch"));

    await waitFor(() => expect(result.current.dates.epoch).toBe(LATER));
    await settled(client);
    expect(String(request.mock.calls[0][0])).toContain("/rpc/get_public_ranking_boards");
  });

  it("never swaps a board for an older copy", async () => {
    answerWith((row) => (row.board === "arena_web" ? LATER : EARLIER));
    const { wrapper } = setup();
    const { result } = renderHook(() => useRankings(), { wrapper });

    await waitFor(() => expect(result.current.dates.arena_web).toBe(LATER));
    expect(result.current.dates.epoch).toBe(snapshotDate("epoch"));
    expect(result.current.dates.price).toBe(snapshotDate("prices"));
  });

  it.each([
    ["an error", () => new Response("{}", { status: 500 })],
    ["an empty list", () => new Response("[]")],
    ["an unexpected shape", () => new Response(JSON.stringify({ boards: null }))],
    ["a board with no readings", () => new Response(JSON.stringify([{ board: "epoch", as_of: LATER, fetched_at: LATER, readings: [] }]))],
  ])("keeps the snapshot after %s", async (_case, response) => {
    request.mockImplementation(async () => response());
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useRankings(), { wrapper });
    await settled(client);

    expect(result.current.dates.epoch).toBe(snapshotDate("epoch"));
    expect(result.current.models.length).toBeGreaterThan(0);
  });

  // The build renders the page once; every visitor's first render must match it.
  it("doesn't read the clock until it has mounted", async () => {
    answerWith((row) => row.as_of);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-06-01T12:00:00Z") });
    const { wrapper: Wrapper } = setup();
    const days: string[] = [];
    const Probe = () => {
      days.push(useRankings().today);
      return null;
    };
    renderToString(<Wrapper><Probe /></Wrapper>);
    expect(days).toEqual([RANKINGS_SNAPSHOT.map((row) => row.fetched_at.slice(0, 10)).sort().pop()]);

    const { client, wrapper } = setup();
    const { result } = renderHook(() => useRankings(), { wrapper });
    await waitFor(() => expect(result.current.today).toBe("2031-06-01"));
    await settled(client);
  });
});
