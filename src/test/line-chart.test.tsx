import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import VibesChart from "@/components/VibesChart";
import { computeEvenTicks, visibleXTicks, yTickStride } from "@/lib/chart-scale";
import { monotonePath } from "@/lib/monotone-path";
import type { DailyChartPoint } from "@/lib/use-chart-data";

const CHART = { width: 720, height: 256 };

const day = (label: string, score: number | null, extra: Partial<DailyChartPoint> = {}): DailyChartPoint => ({
  day: label,
  score,
  eligiblePosts: 20,
  ...extra,
});

const DATA = [
  day("Dec 1", 60),
  day("Dec 2", 55),
  day("Dec 3", null),
  day("Dec 4", 58),
  day("Dec 5", null),
  day("Dec 6", 50),
  day("Dec 7", 52),
  day("Today", 48, { isProvisional: true, eligiblePosts: 9 }),
];

const EVENTS = [
  { startLabel: "Dec 2", color: "red", title: "Opus launch", kind: "launch" as const, shortLabel: "Opus" },
  { startLabel: "Dec 6", endLabel: "Dec 7", color: "blue", title: "Slow responses", kind: "regression" as const },
];

const renderChart = (data = DATA) => {
  render(<VibesChart chartData={data} accent="orange" timeRange="30d" events={EVENTS} />);
  return screen.getByRole("group", { name: /^sentiment score chart/i });
};

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(CHART.width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(CHART.height);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("VibesChart drawing", () => {
  it("breaks the line at gaps, dots a lone day, and dashes today's tail", () => {
    const chart = renderChart();
    const [settled, tail] = Array.from(chart.querySelectorAll('path[fill="none"]'));
    // Two drawable runs: Dec 1-2 and Dec 6-7. Dec 4 stands alone.
    expect(settled.getAttribute("d")?.match(/M/g)).toHaveLength(2);
    expect(chart.querySelectorAll('circle[fill="orange"]')).toHaveLength(1);
    expect(tail.getAttribute("stroke-dasharray")).toBe("4 3");
  });

  it("draws launch labels, ranges and no NaN coordinates", () => {
    const chart = renderChart();
    expect(chart.querySelector("svg")?.textContent).toContain("Opus");
    expect(chart.querySelectorAll("rect")).toHaveLength(1);
    expect(chart.innerHTML).not.toContain("NaN");
  });

  it.each([
    ["no days", []],
    ["one day", [day("Now", 50)]],
    ["only gaps", [day("Dec 1", null), day("Dec 2", null)]],
  ])("survives %s", (_, data) => {
    const chart = renderChart(data);
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    expect(chart.innerHTML).not.toMatch(/NaN|Infinity/);
  });
});

describe("VibesChart interaction", () => {
  it("steps through days with the keyboard and closes on Escape", () => {
    const chart = renderChart();
    fireEvent.keyDown(chart, { key: "End" });
    expect(chart).toHaveTextContent("Score: 48");
    expect(chart).toHaveTextContent("9 posts scored so far");
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(chart).toHaveTextContent("Score: 52");
    expect(chart).toHaveTextContent("Slow responses");
    fireEvent.keyDown(chart, { key: "Escape" });
    expect(chart).not.toHaveTextContent("Score:");
  });

  // jsdom has no PointerEvent, so pointerType is attached by hand.
  const pointer = (target: Element, type: string, init: Record<string, unknown>) => {
    const event = new MouseEvent(type, { bubbles: true, ...init });
    Object.assign(event, { pointerType: init.pointerType });
    act(() => {
      target.dispatchEvent(event);
    });
  };

  it("keeps a tapped tooltip until the next tap outside", () => {
    const chart = renderChart();
    pointer(chart, "pointerdown", { clientX: 45, clientY: 100, pointerType: "touch" });
    pointer(chart, "pointerout", { clientX: 45, clientY: 100, pointerType: "touch", relatedTarget: document.body });
    expect(chart).toHaveTextContent("Score: 60");
    pointer(document.body, "pointerdown", { pointerType: "touch" });
    expect(chart).not.toHaveTextContent("Score:");
  });

  it("drops the tooltip when a mouse leaves", () => {
    const chart = renderChart();
    pointer(chart, "pointermove", { clientX: 45, clientY: 100, pointerType: "mouse" });
    expect(chart).toHaveTextContent("Score: 60");
    pointer(chart, "pointerout", { clientX: 0, clientY: 0, pointerType: "mouse", relatedTarget: document.body });
    expect(chart).not.toHaveTextContent("Score:");
  });
});

describe("chart geometry", () => {
  it("never overshoots a peak or a flat run", () => {
    // Endpoints and control points of every segment stay within the data.
    const points = [10, 90, 90, 20, 25].map((y, x) => ({ x: x * 10, y }));
    const ys = monotonePath(points).split(/[MLC]/).filter(Boolean)
      .flatMap((part) => part.split(",").map(Number).filter((_, i) => i % 2 === 1));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...ys)).toBeLessThanOrEqual(90);
  });

  it("steps ticks evenly and always labels the top", () => {
    expect(computeEvenTicks([0, 100])).toEqual([0, 25, 50, 75, 100]);
    expect(computeEvenTicks([0, 60])).toEqual([0, 15, 30, 45, 60]);
    expect(computeEvenTicks([0, 4])).toEqual([0, 1, 2, 3, 4]);
    expect(computeEvenTicks([5, 5])).toEqual([5]);
  });

  it("thins x labels but keeps the last one", () => {
    const days = Array.from({ length: 30 }, (_, i) => ({ text: `Dec ${i + 1}`, x: 42 + i * 10 }));
    const ticks = visibleXTicks(days, 350, 50);
    expect(ticks[ticks.length - 1].index).toBe(29);
    expect(ticks.length).toBeLessThan(6);
    expect(visibleXTicks([], 350, 50)).toEqual([]);
  });

  it("skips y labels that would touch on a short chart", () => {
    expect(yTickStride([30, 40, 50, 60], [25, 65], 200)).toBe(1);
    expect(yTickStride([30, 40, 50, 60], [25, 65], 40)).toBe(2);
  });
});
