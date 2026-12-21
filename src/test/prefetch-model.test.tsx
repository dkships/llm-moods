import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useModelPosts, usePrefetchModelDetail, useVibesHistory } from "@/hooks/useVibesData";

const rpc = vi.fn();
vi.stubGlobal("fetch", rpc);

const PREFETCHED_QUERIES = 4;

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => usePrefetchModelDetail(), { wrapper });
  return { wrapper, hover: () => result.current("claude", "claude-id") };
}

describe("model hover prefetch", () => {
  beforeEach(() => rpc.mockReset());
  afterEach(cleanup);

  it("warms the exact queries the model page reads", async () => {
    rpc.mockImplementation(async () => new Response("[]"));
    const { wrapper, hover } = setup();
    hover();
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(PREFETCHED_QUERIES));

    const { result } = renderHook(() => useVibesHistory("claude-id", "daily", "30d"), { wrapper });
    expect(result.current.isSuccess).toBe(true);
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
