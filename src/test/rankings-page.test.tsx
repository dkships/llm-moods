import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { placeLabels } from "@/components/rankings/staircase-labels";
import { dotVerdict } from "@/components/rankings/staircase-copy";
import { planChart, spreadDots } from "@/components/rankings/staircase-layout";
import { PRICE_CREDIT, RANKING_BOARDS } from "@/data/rankings";
import { RANKINGS_SNAPSHOT } from "@/data/rankings-snapshot";
import { SHIP_SENSE_GENERATIONS, SHIP_SENSE_LINEUP, SHIP_SENSE_RUN } from "@/data/ship-sense-snapshot";
import {
  answerFor,
  buildRankings,
  COLUMN_ORDER,
  fetchedDay,
  firstView,
  formatPrice,
  formatScore,
  formatTaskCost,
  jobLabel,
  leadSentence,
  rankBy,
  shipSenseDisclosure,
  shipSenseInput,
  staircase,
  type JobKey,
} from "@/lib/rankings";
import Rankings from "@/pages/Rankings";
import { renderPageContent } from "../../scripts/prerender-content";

const callRpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/public-api", async (original) => ({ ...(await original<object>()), callRpc }));

// The committed snapshot changes daily, so the tests read it instead of naming models.
const rankings = buildRankings({
  boards: RANKINGS_SNAPSHOT,
  shipSense: shipSenseInput(SHIP_SENSE_RUN, SHIP_SENSE_LINEUP, SHIP_SENSE_GENERATIONS),
  launches: [],
  today: fetchedDay(RANKINGS_SNAPSHOT),
});
const JOBS = COLUMN_ORDER.filter((key): key is JobKey => key !== "price");

async function openPage(address = "/rankings") {
  window.history.replaceState(null, "", address);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[address]}><Rankings /></MemoryRouter>
    </QueryClientProvider>,
  );
  // Lets the address, today's date and the failed request settle.
  await act(() => new Promise((resolve) => { setTimeout(resolve, 20); }));
}

const head = (name: string) => screen.getByRole("columnheader", { name: new RegExp(`^${name}`) });
const pick = (name: string) => fireEvent.click(within(head(name)).getByRole("button"));
const scores = () => screen.getByRole("region", { name: "Scores by job" });
const namesShown = () => [...scores().querySelectorAll("[data-glide-row]")].map((row) => row.getAttribute("data-glide-row"));
const namesIn = (placed: { model: { model: string } }[]) => placed.map(({ model }) => model.model);

beforeEach(() => {
  callRpc.mockReset().mockRejectedValue(new Error("function does not exist"));
  Element.prototype.animate = vi.fn();
  window.scrollBy = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(cleanup);

describe("Top models", () => {
  it("is complete in the static page", async () => {
    const html = await renderPageContent({ path: "/rankings", title: "Top models", description: "About" });
    const doc = new DOMParser().parseFromString(html, "text/html");
    const rows = [...doc.querySelectorAll("[data-glide-row]")];

    expect(rows.map((row) => row.getAttribute("data-glide-row"))).toEqual(namesIn(firstView(rankings, "epoch")));
    expect(rows[0].textContent).toContain(formatScore("epoch", rankBy(rankings, "epoch")[0].model.readings.epoch!.score));
    expect(doc.body.textContent).toContain(leadSentence(rankings));
    expect(doc.querySelectorAll("[data-dot]")).toHaveLength(staircase(rankings, "epoch").points.length);
    // Names need real widths, so they wait for the browser.
    expect(doc.querySelector("svg text")).toBeNull();
  });

  it("keeps the snapshot when the database function is missing", async () => {
    await openPage();
    expect(callRpc).toHaveBeenCalledWith("get_public_ranking_boards");
    expect(namesShown()).toEqual(namesIn(firstView(rankings, "epoch")));
  });

  it("re-ranks by a picked job, says so, and keeps it in the address", async () => {
    await openPage();
    const label = jobLabel("arena_agent");
    pick(label);

    expect(head(label)).toHaveAttribute("aria-sort", "descending");
    expect(head(jobLabel("epoch"))).not.toHaveAttribute("aria-sort");
    expect(namesShown()).toEqual(namesIn(firstView(rankings, "arena_agent")));
    expect(window.location.search).toBe("?by=agents");
    expect(within(scores()).getByRole("status")).toHaveTextContent(`Ranked by ${label.toLowerCase()}.`);
    expect(screen.getByText(staircase(rankings, "arena_agent").sentence)).toBeInTheDocument();

    pick(jobLabel("epoch"));
    expect(window.location.search).toBe("");
  });

  // It used to paint General ability first and re-rank a moment later.
  it("opens on the job in the address, from the first render", async () => {
    const opening = openPage("/rankings?by=agents");
    expect(head(jobLabel("arena_agent"))).toHaveAttribute("aria-sort");
    await opening;
    expect(head(jobLabel("arena_agent"))).toHaveAttribute("aria-sort");
  });

  it("tells a screen reader which job is picked and which column a score is in", async () => {
    await openPage("/rankings?by=agents");
    const buttons = COLUMN_ORDER.map((key) => within(head(jobLabel(key))).getByRole("button"));
    expect(buttons.map((button) => button.getAttribute("aria-pressed"))).toEqual(COLUMN_ORDER.map((key) => String(key === "arena_agent")));

    const column = COLUMN_ORDER.indexOf("arena_agent") + 3;
    const [row] = scores().querySelectorAll("[data-glide-row]");
    expect(head(jobLabel("arena_agent"))).toHaveAttribute("aria-colindex", String(column));
    expect(row.querySelector(`[aria-colindex="${column}"]`)).toHaveTextContent(new RegExp(`^${jobLabel("arena_agent")}: `));
  });

  it("puts the output price under each name, or the cost of a task", async () => {
    await openPage();
    const { model } = rankBy(rankings, "epoch").find((placed) => placed.model.price)!;
    const row = () => scores().querySelector(`[data-glide-row="${model.model}"]`);
    expect(row()).toHaveTextContent(`${model.vendor}, ${formatPrice(model.price!.priceOut)} out`);

    pick(jobLabel("arena_agent"));
    const { model: agent } = rankBy(rankings, "arena_agent").find((placed) => placed.model.readings.arena_agent?.costPerTask)!;
    expect(scores().querySelector(`[data-glide-row="${agent.model}"]`)).toHaveTextContent(`${agent.vendor}, $`);
  });

  it("changes the job from the price chart", async () => {
    await openPage();
    const select = screen.getByLabelText("Show scores for") as HTMLSelectElement;
    expect([...select.options].map(({ textContent }) => textContent)).toEqual(JOBS.map(jobLabel));
    fireEvent.change(select, { target: { value: "arena_chat" } });

    expect(screen.getByText(staircase(rankings, "arena_chat").sentence, { selector: "p:not(.sr-only)" })).toBeInTheDocument();
    expect(head(jobLabel("arena_chat"))).toHaveAttribute("aria-sort");
    expect(window.location.search).toBe("?by=chat");
  });

  it("keeps its own share card and breadcrumb once it runs", async () => {
    document.head.insertAdjacentHTML("beforeend", '<meta property="og:image" content="seed">');
    await openPage();
    expect(document.querySelector('meta[property="og:image"]')).toHaveAttribute("content", expect.stringContaining("/rankings/og.png"));
    expect([...document.querySelectorAll('script[type="application/ld+json"]')].map(({ textContent }) => textContent).join())
      .toContain("BreadcrumbList");
  });

  it("ignores a job it doesn't know", async () => {
    await openPage("/rankings?by=nonsense");
    expect(head(jobLabel("epoch"))).toHaveAttribute("aria-sort");
  });

  it("keeps the chart on the last job while sorting by price", async () => {
    await openPage();
    pick(jobLabel("arena_chat"));
    pick(jobLabel("price"));
    expect(head(jobLabel("price"))).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByText(staircase(rankings, "arena_chat").sentence)).toBeInTheDocument();
  });

  it("shows every model and moves focus to the first new one, then back", async () => {
    await openPage();
    const short = namesShown();
    fireEvent.click(screen.getByRole("button", { name: `Show all ${rankings.models.length} models` }));

    expect(namesShown()).toEqual(namesIn(rankBy(rankings, "epoch")));
    const firstNew = namesShown().find((name) => !short.includes(name));
    expect(document.activeElement).toHaveTextContent(firstNew!);

    fireEvent.click(screen.getByRole("button", { name: "Show fewer models" }));
    expect(namesShown()).toEqual(short);
  });

  it("opens a row to its range, effort and cost for one agent task", async () => {
    await openPage("/rankings?by=agents");
    const { model } = rankBy(rankings, "arena_agent").find((placed) => placed.model.readings.arena_agent?.costPerTask)!;
    const reading = model.readings.arena_agent!;
    const button = within(scores()).getByRole("button", { name: new RegExp(`^${model.model}`) });
    expect(button).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const row = button.closest("tr")!;
    expect(row).toHaveTextContent(`${formatScore("arena_agent", reading.lo!)} to ${formatScore("arena_agent", reading.hi!)}`);
    expect(row).toHaveTextContent(formatTaskCost(reading.costPerTask!));
  });

  it("says who made Ship Sense beside its scores, with a link", async () => {
    await openPage("/rankings?by=judgment");
    expect(scores()).toHaveTextContent(shipSenseDisclosure(SHIP_SENSE_LINEUP));
    expect(within(scores()).getByRole("link")).toHaveAttribute("href", "/benchmark");
  });

  it("credits every source, its licence and our changes", async () => {
    await openPage();
    const section = screen.getByRole("region", { name: "Where the scores come from" });
    const links = within(section).getAllByRole("link").map((link) => link.getAttribute("href"));
    for (const { sourceUrl, licenceUrl } of [...RANKING_BOARDS, PRICE_CREDIT]) {
      expect(links).toEqual(expect.arrayContaining([sourceUrl, licenceUrl]));
    }
    expect(section).toHaveTextContent("we widened Epoch's 90% ranges to 95%");
    expect(within(section).getByRole("link", { name: "Artificial Analysis" })).toBeInTheDocument();
  });

  it("walks the chart with the arrow keys", async () => {
    await openPage();
    const chart = screen.getByRole("group", { name: /against price/ });
    const inTabOrder = () => within(chart).getAllByRole("button").filter((dot) => dot.tabIndex === 0);
    expect(inTabOrder()).toHaveLength(1);

    const [start] = inTabOrder();
    act(() => start.focus());
    fireEvent.keyDown(start, { key: "ArrowLeft" });
    expect(document.activeElement).not.toBe(start);
    expect(inTabOrder()).toEqual([document.activeElement]);
  });
});

describe("price chart", () => {
  const SIZES = [{ width: 250, height: 340 }, { width: 308, height: 340 }, { width: 1168, height: 410 }];
  // Close to Space Grotesk at 13px.
  const widthOf = (text: string) => text.length * 7;

  it.each(JOBS)("labels %s without covering a dot or another name", (job) => {
    const stair = staircase(rankings, job);
    const plan = planChart(stair, formatPrice)!;
    for (const size of SIZES) {
      const placed = spreadDots(plan.dots, size);
      const labels = placeLabels({ placed, steps: plan.steps, sentence: stair.sentence, size, widthOf });
      const boxes = labels.map(({ text, x, y }) => ({ left: x, right: x + widthOf(text), top: y - 10, bottom: y + 3 }));

      expect(labels.length).toBeGreaterThan(0);
      boxes.forEach((box, index) => {
        const isOnDot = placed.some(({ x, y }) => x > box.left && x < box.right && y > box.top && y < box.bottom);
        const isOnName = boxes.slice(index + 1).some((other) =>
          box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top);
        expect([labels[index].text, isOnDot, isOnName]).toEqual([labels[index].text, false, false]);
      });
    }
  });

  it.each(JOBS)("only calls a %s score too close when the table does", (job) => {
    const stair = staircase(rankings, job);
    const level = namesIn(answerFor(rankings, job).level.map((model) => ({ model })));
    for (const model of stair.points) {
      const isClose = dotVerdict(stair, model).includes("too close") || dotVerdict(stair, model).startsWith("Too close");
      expect([model.model, isClose]).toEqual([model.model, level.length > 1 && level.includes(model.model)]);
    }
  });
});
