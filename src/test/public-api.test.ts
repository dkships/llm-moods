import { afterEach, describe, expect, it, vi } from "vitest";
import { callRpc, callRpcIfPresent, getEdgeFunction, PublicApiError } from "@/lib/public-api";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("public API helper", () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  afterEach(() => fetchMock.mockReset());

  it("sends a header-free GET with encoded arguments and skips nulls", async () => {
    fetchMock.mockResolvedValue(json([{ id: "1" }]));
    const rows = await callRpc("get_public_recent_chatter", {
      page_cursor: "2026-12-20T10:00:00+00:00",
      page_size: 25,
    });
    expect(rows).toEqual([{ id: "1" }]);
    // One argument means no init object: nothing that could trigger a preflight.
    expect(fetchMock.mock.calls[0]).toHaveLength(1);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname).toBe("/rest/v1/rpc/get_public_recent_chatter");
    expect(url.searchParams.get("page_cursor")).toBe("2026-12-20T10:00:00+00:00");

    fetchMock.mockResolvedValue(json([]));
    await callRpc("get_public_recent_chatter", { page_cursor: null, page_size: 25 });
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.has("page_cursor")).toBe(false);
  });

  it("falls back to header auth when the gateway rejects the query key", async () => {
    fetchMock.mockResolvedValueOnce(json({ message: "No API key found" }, 401)).mockResolvedValueOnce(json([1]));
    await expect(callRpc("get_landing_vibes")).resolves.toEqual([1]);
    expect(fetchMock.mock.calls[1][1].method).toBe("POST");
    expect(fetchMock.mock.calls[1][1].headers.apikey).toBeTruthy();
  });

  it("rejects with the PostgREST message and code", async () => {
    fetchMock.mockResolvedValue(json({ message: "no such function", code: "PGRST202" }, 404));
    await expect(callRpc("get_landing_vibes")).rejects.toMatchObject({
      message: "no such function",
      code: "PGRST202",
      status: 404,
    });
  });

  it("reads a function the database does not have yet as null, and still reports real failures", async () => {
    fetchMock.mockResolvedValue(json({ message: "no such function", code: "PGRST202" }, 404));
    await expect(callRpcIfPresent("get_public_topic_breakdown", { p_days: 7 })).resolves.toBeNull();

    fetchMock.mockResolvedValue(json([{ topic: "refuses" }]));
    await expect(callRpcIfPresent("get_public_topic_breakdown", { p_days: 7 })).resolves.toEqual([{ topic: "refuses" }]);

    fetchMock.mockResolvedValue(json({ message: "statement timeout", code: "57014" }, 500));
    await expect(callRpcIfPresent("get_public_topic_breakdown", { p_days: 7 })).rejects.toMatchObject({ code: "57014" });
  });

  it("rejects on a non-JSON gateway error and on a network failure", async () => {
    fetchMock.mockResolvedValue(new Response("<html>bad gateway</html>", { status: 502 }));
    await expect(getEdgeFunction("fetch-vendor-status", { vendor: "google" })).rejects.toBeInstanceOf(PublicApiError);
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(callRpc("get_landing_vibes")).rejects.toThrow("Failed to fetch");
  });
});
