import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRumors } from "@/hooks/useRumors";

const reply = (status = 200) => new Response("[]", { status, headers: { "Content-Type": "application/json" } });

function renderRumors() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useRumors(), { wrapper }).result;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.__earlyRumors = undefined;
});

describe("early rumors request", () => {
  it("uses the request the page already started, once", async () => {
    const fetchMock = vi.fn(async () => reply());
    vi.stubGlobal("fetch", fetchMock);
    window.__earlyRumors = Promise.resolve(reply());

    const result = renderRumors();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.__earlyRumors).toBeUndefined();
  });

  it.each([
    ["failed", () => Promise.resolve(reply(500))],
    ["was rejected", () => Promise.reject(new TypeError("offline"))],
    ["never started", () => undefined],
  ])("asks again when that request %s", async (_case, early) => {
    const fetchMock = vi.fn(async () => reply());
    vi.stubGlobal("fetch", fetchMock);
    window.__earlyRumors = early();

    const result = renderRumors();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
