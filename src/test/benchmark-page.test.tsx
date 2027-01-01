import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { ShipSenseGeneration, ShipSenseModelRow, ShipSenseRunMeta } from "@/data/ship-sense";
import { SHIP_SENSE_GENERATIONS, SHIP_SENSE_LINEUP, SHIP_SENSE_RUN } from "@/data/ship-sense-snapshot";
import { shipSenseDisclosure } from "@/lib/rankings";
import { SHIP_SENSE_LIMITS_NOTE, choosingText, dateRangeText, scoredWhen, scoringDatesText, successionText } from "@/lib/ship-sense-page";
import Benchmark from "@/pages/Benchmark";

const run = (scoringDates: ShipSenseRunMeta["scoringDates"]): ShipSenseRunMeta =>
  ({ ...SHIP_SENSE_RUN, modelCount: 6, bankItems: 100, scoringDates });
const FIRST = { date: "2026-12-18", labels: ["A", "B", "C", "D"] };
const LATER = { date: "2026-12-21", labels: ["E", "F"] };

const row = (label: string, score: number, priceOut: number): ShipSenseModelRow =>
  ({ ...SHIP_SENSE_LINEUP[0], label, score, lo: score - 2, hi: score + 2, priceIn: 1, priceOut, rankLo: 1, rankHi: 3 });

afterEach(cleanup);

describe("Ship Sense dates", () => {
  it("writes a range without repeating what both ends share", () => {
    expect(dateRangeText("2026-12-18", "2026-12-21")).toBe("Dec 18 to 21, 2026");
    expect(dateRangeText("2026-11-28", "2026-12-03")).toBe("Nov 28 to Dec 3, 2026");
    expect(dateRangeText("2026-12-30", "2027-01-02")).toBe("Dec 30, 2026 to Jan 2, 2027");
    expect(dateRangeText("2026-12-18", "2026-12-18")).toBe("Dec 18, 2026");
  });

  it("counts a large group and names a small one", () => {
    expect(scoredWhen(run([FIRST, LATER]))).toBe("Dec 18 to 21, 2026");
    expect(scoringDatesText(run([FIRST, LATER])))
      .toBe("All 6 models are scored on the same 100 cases: 4 were scored on Dec 18, 2026; E and F on Dec 21, 2026.");
    expect(scoringDatesText(run([LATER, FIRST])))
      .toBe("All 6 models are scored on the same 100 cases: E and F were scored on Dec 21, 2026; 4 on Dec 18, 2026.");
    expect(scoringDatesText(run([FIRST]))).toBe("All 6 models were scored on the same 100 cases on Dec 18, 2026.");
  });
});

describe("Choosing a model", () => {
  // The page once called Gemini Helium too close to call above a table that gave it places 2 to 14.
  it("agrees with the rank ranges in the table under it", () => {
    const ruledOut = { ...row("Cheap", 94, 10), rankLo: 2 };
    expect(choosingText([row("Dear", 95, 40), row("Cheap", 91, 10)], SHIP_SENSE_RUN)).toContain("Cheap costs $10 and is too close to call.");
    expect(choosingText([row("Dear", 95, 40), ruledOut], SHIP_SENSE_RUN)).toContain("Nothing cheaper matches it.");
    expect(SHIP_SENSE_LIMITS_NOTE).not.toMatch(/can't .* tell apart/);
  });

  it("names the leader of the current lineup", () => {
    expect(choosingText(SHIP_SENSE_LINEUP, SHIP_SENSE_RUN)).toContain(`${SHIP_SENSE_LINEUP[0].label} scores highest`);
  });
});

describe("successionText", () => {
  const verdicts = (...list: ShipSenseGeneration["verdict"][]) =>
    list.map((verdict) => ({ ...SHIP_SENSE_GENERATIONS[0], verdict }));

  it("counts only the clear results as better or worse", () => {
    expect(successionText(verdicts("decisive-up", "decisive-down", "up", "suggestive-up")))
      .toBe("On the same cases, 1 of 4 new models clearly beat the one they replaced, and 1 did clearly worse. The other 2 gaps could be chance.");
    expect(successionText(verdicts("decisive-up", "down")))
      .toBe("On the same cases, 1 of 2 new models clearly beat the one they replaced. The other gap could be chance.");
  });
});

describe("Benchmark", () => {
  const renderPage = () => render(<MemoryRouter><Benchmark /></MemoryRouter>);

  it("answers the choice first, then says who made the test", () => {
    renderPage();
    const sections = screen.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent);
    expect(sections.slice(0, 3)).toEqual(["Choosing a model?", "Who made this test", "Current lineup"]);
    expect(screen.getByText(shipSenseDisclosure(SHIP_SENSE_LINEUP))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /top models/i })).toHaveAttribute("href", "/rankings");
  });

  it("keeps every old-against-new row in one closed disclosure", () => {
    const { container } = renderPage();
    const disclosures = container.querySelectorAll("details");
    expect(disclosures).toHaveLength(1);
    expect(disclosures[0].open).toBe(false);
    expect(within(disclosures[0]).getAllByRole("listitem", { hidden: true })).toHaveLength(SHIP_SENSE_GENERATIONS.length);
    expect(screen.getByText(`All ${SHIP_SENSE_GENERATIONS.length} comparisons`)).toBeInTheDocument();
  });

  it("writes no raw dates", () => {
    const { container } = renderPage();
    expect(container).toHaveTextContent(`scored ${scoredWhen(SHIP_SENSE_RUN)}.`);
    expect(container.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
