import { describe, expect, it } from "vitest";
import type { BoardReading, ModelPrice, RankingBoard, RankingRow } from "@/data/rankings";
import { RANKINGS_SNAPSHOT } from "@/data/rankings-snapshot";
import { RANKINGS_TEASER } from "@/data/rankings-teaser";
import { SHIP_SENSE_GENERATIONS, SHIP_SENSE_LINEUP, SHIP_SENSE_RUN } from "@/data/ship-sense-snapshot";
import { getModelLaunches, type ModelLaunch } from "@/data/vendor-events";
import {
  answerFor,
  answerNames,
  answerPrice,
  answerTaskCost,
  answerVerdict,
  BEST_FOR_JOBS,
  bestOfVendor,
  buildRankings,
  buildTeaser,
  cheapestText,
  COLUMN_ORDER,
  comparePair,
  effortLine,
  fetchedDay,
  firstView,
  formatPrice,
  formatScore,
  formatTaskCost,
  leadSentence,
  levelBands,
  mergeBoards,
  olderBoards,
  rankBy,
  shipSenseDisclosure,
  shipSenseInput,
  staircase,
  vendorStandings,
  type JobKey,
  type Rankings,
  type ShipSenseInput,
} from "@/lib/rankings";

const TODAY = "2027-01-01";

// ---------- Small made-up boards ----------

type Score = [model: string, score: number, margin: number | null, more?: Partial<BoardReading>];

const VENDORS: [RegExp, string][] = [
  [/^Claude/, "Anthropic"], [/^GPT/, "OpenAI"], [/^Gemini/, "Google"], [/^Grok/, "xAI"], [/^Kimi/, "Moonshot AI"],
];

function reading([model, score, margin, more]: Score): BoardReading {
  return {
    model,
    vendor: VENDORS.find(([pattern]) => pattern.test(model))?.[1] ?? "Newcomer",
    score,
    lo: margin === null ? null : score - margin,
    hi: margin === null ? null : score + margin,
    effort: null,
    access: "open",
    costPerTask: null,
    ...more,
  };
}

function board(key: RankingBoard, scores: Score[], asOf = TODAY): RankingRow {
  return { board: key, as_of: asOf, fetched_at: `${asOf}T09:40:00Z`, readings: scores.map(reading) };
}

function prices(list: Record<string, [priceIn: number, priceOut: number]>): RankingRow {
  const readings = Object.entries(list).map(([model, [priceIn, priceOut]]): ModelPrice =>
    ({ model, vendor: "", priceIn, priceOut, contextTokens: null, releasedOn: null }));
  return { board: "prices", as_of: TODAY, fetched_at: `${TODAY}T09:40:00Z`, readings };
}

// LiveBench with the same models, so that each of them is on two boards.
function alsoOnLiveBench(scores: Score[]): RankingRow {
  return board("livebench", scores.map(([model]): Score => [model, 50, null]));
}

const NO_SHIP_SENSE: ShipSenseInput = { asOf: TODAY, lineup: [], successions: [] };

function build(boards: RankingRow[], more: { shipSense?: Partial<ShipSenseInput>; launches?: ModelLaunch[]; today?: string } = {}): Rankings {
  return buildRankings({
    boards,
    shipSense: { ...NO_SHIP_SENSE, ...more.shipSense },
    launches: more.launches ?? [],
    today: more.today ?? TODAY,
  });
}

function general(scores: Score[], priceList: Parameters<typeof prices>[0] = {}): Rankings {
  return build([board("epoch", scores), alsoOnLiveBench(scores), prices(priceList)]);
}

function launch(model: string, launchedOn: string, access: ModelLaunch["access"] = "open"): ModelLaunch {
  return { model, vendor: "xai", modelSlug: "grok", launchedOn, access };
}

const names = (rankings: Rankings) => rankings.models.map(({ model }) => model);
const levelNames = (rankings: Rankings, job: JobKey) => answerFor(rankings, job).level.map(({ model }) => model);

// ---------- Real numbers from 2027-01-01, a few models per board ----------

const CURRENT = build(
  [
    board("epoch", [
      ["Claude Opus 5.6", 176.46, null, { lo: 170.81, hi: 182.77 }],
      ["GPT-6.3 Astra", 174.5, null, { lo: 169.91, hi: 179.67 }],
      ["Claude Sonnet 5.6", 169.65, null, { lo: 165.6, hi: 174.26 }],
      ["GPT-6.1 Terra", 167.61, null, { lo: 164.21, hi: 171.47 }],
      ["Grok 4.7", 156.37, null, { lo: 154.08, hi: 158.88 }],
    ]),
    board("arena_web", [
      ["GPT-6.3 Astra", 1932.9, null, { lo: 1915, hi: 1950.8, effort: "Max" }],
      ["Claude Opus 5.6", 1913.8, null, { lo: 1893.5, hi: 1934.1, effort: "Max" }],
      ["Claude Fable 5.2", 1815.7, null, { lo: 1804.4, hi: 1827, effort: "xHigh" }],
      ["Claude Sonnet 5.6", 1700, 10, { effort: "Max" }],
    ]),
    board("arena_agent", [
      ["Claude Fable 5.2", 0.3416, null, { lo: 0.3165, hi: 0.3667, effort: "Max", costPerTask: 11.09 }],
      ["GPT-6.3 Astra", 0.2954, null, { lo: 0.2698, hi: 0.3211, effort: "Max", costPerTask: 3.94 }],
      ["Grok 4.7", -0.008, 0.01, { costPerTask: 0.4 }],
    ]),
    board("arena_chat", [
      ["GPT-6.3 Astra", 1550.8, null, { lo: 1541, hi: 1560.6, effort: "Max" }],
      ["Claude Opus 5.6", 1494.6, null, { lo: 1484.8, hi: 1504.4, effort: "Medium" }],
      ["Claude Sonnet 5.6", 1493.4, null, { lo: 1483.7, hi: 1503.2, effort: "Medium" }],
    ]),
    board("livebench", [["GPT-6.3 Astra", 88.6, null], ["Claude Opus 5.6", 88.5, null], ["GPT-6.1 Terra", 80, null]]),
    prices({
      "Claude Opus 5.6": [4, 20],
      "GPT-6.3 Astra": [8, 40],
      "Claude Fable 5.2": [8, 40],
      "Claude Sonnet 5.6": [2, 10],
      "GPT-6.1 Terra": [0.5, 4.5],
    }),
  ],
  {
    shipSense: {
      lineup: [
        { label: "Claude Opus 5.6", score: 97.1, lo: 95.5, hi: 98.5, rankLo: 1, rankHi: 3 },
        { label: "Claude Fable 5.2", score: 96.8, lo: 95, hi: 98, rankLo: 1, rankHi: 3 },
        { label: "Claude Sonnet 5.6", score: 95.3, lo: 93, hi: 97, rankLo: 1, rankHi: 4 },
        { label: "GPT-6.3 Astra", score: 94.1, lo: 91, hi: 95, rankLo: 2, rankHi: 4 },
        { label: "Grok 4.7", score: 80, lo: 77, hi: 83, rankLo: 5, rankHi: 5 },
      ],
    },
  },
);

describe("who leads a job", () => {
  it("calls a lead clear only when the gap beats both margins together", () => {
    const agent = answerFor(CURRENT, "arena_agent");
    expect(agent.state).toBe("clear");
    expect(answerNames(agent)).toBe("Claude Fable 5.2");
    expect(answerVerdict(agent)).toBe("A clear lead over GPT-6.3 Astra");

    const web = answerFor(CURRENT, "arena_web");
    expect(web.state).toBe("close");
    expect(answerNames(web)).toBe("GPT-6.3 Astra or Claude Opus 5.6");
    expect(answerVerdict(web)).toBe("Too close to call");
    expect(web.runnerUp?.model).toBe("Claude Fable 5.2");
  });

  it("counts the others once more than two are level", () => {
    expect(levelNames(CURRENT, "epoch")).toEqual(["Claude Opus 5.6", "GPT-6.3 Astra", "Claude Sonnet 5.6"]);
    expect(answerNames(answerFor(CURRENT, "epoch"))).toBe("Claude Opus 5.6, level with two others");
  });

  // GPT-6.3 Astra is 3 points behind, but Ship Sense's own tests rule it out as number 1.
  it("uses Ship Sense's rank ranges: level until number 1 is ruled out", () => {
    expect(levelNames(CURRENT, "ship_sense")).toEqual(["Claude Opus 5.6", "Claude Fable 5.2", "Claude Sonnet 5.6"]);
  });

  it("falls back to 4 points on a Ship Sense board without rank ranges", () => {
    const scores: Score[] = [["Claude A", 10, 1], ["GPT-7", 9, 1], ["Gemini C", 8, 1]];
    const lineup = [["Claude A", 97.1], ["GPT-7", 93.1], ["Gemini C", 93]].map(([label, score]) =>
      ({ label: String(label), score: Number(score), lo: 90, hi: 99 }));
    expect(levelNames(build([board("epoch", scores), alsoOnLiveBench(scores)], { shipSense: { lineup } }), "ship_sense")).toEqual(["Claude A", "GPT-7"]);
  });

  it("names the cheapest level model with its price", () => {
    const answer = answerFor(CURRENT, "epoch");
    expect(answerPrice(answer)).toBe("from $10");
    expect(cheapestText(answer)).toBe("Claude Sonnet 5.6, $2 in and $10 out");
    expect(answerPrice(answerFor(CURRENT, "arena_chat"))).toBe("$40");
  });

  it("puts the cost of a task next to agent answers only", () => {
    expect(answerTaskCost(answerFor(CURRENT, "arena_agent"))).toBe("about $11 a task");
    expect(answerTaskCost(answerFor(CURRENT, "arena_web"))).toBeNull();
  });

  it("gives the low end when several agents are level", () => {
    const scores: Score[] = [["Claude A", 0.3, 0.1, { costPerTask: 11 }], ["GPT-7", 0.29, 0.1, { costPerTask: 2.45 }]];
    const answer = answerFor(build([board("arena_agent", scores), alsoOnLiveBench(scores)]), "arena_agent");
    expect(answerTaskCost(answer)).toBe("from about $2.50 a task");
  });

  it("never names a best model on a board without margins", () => {
    const answer = answerFor(CURRENT, "livebench");
    expect(answer).toMatchObject({ state: "no_margin", level: [], cheapest: [] });
    expect(answerVerdict(answer)).toBe("LiveBench gives no margin of error");
    expect(levelBands(CURRENT, "livebench")).toEqual([]);
  });
});

describe("words for the page", () => {
  it("says who leads what in one sentence", () => {
    expect(leadSentence(CURRENT)).toBe(
      "Claude Fable 5.2 leads agent work and GPT-6.3 Astra leads chat and writing. The other three jobs are too close to call.");
  });

  it("names the open jobs when there are one or two", () => {
    const scores: Score[] = [["Claude A", 10, 1], ["GPT-7", 1, 1]];
    const close: Score[] = [["Claude A", 10, 1], ["GPT-7", 10, 1]];
    const rankings = build([board("epoch", close), board("arena_web", scores), board("arena_agent", scores), board("arena_chat", scores)], {
      shipSense: { lineup: [{ label: "Claude A", score: 90, lo: 88, hi: 92 }, { label: "GPT-7", score: 80, lo: 78, hi: 82 }] },
    });
    expect(leadSentence(rankings)).toBe(
      "Claude A leads building web apps, agent work, chat and writing, and product judgment. General ability is too close to call.");
  });

  it("covers a page where nobody leads and one without scores", () => {
    const close: Score[] = [["Claude A", 10, 1], ["GPT-7", 10, 1]];
    const boards = (["epoch", "arena_web", "arena_agent", "arena_chat"] as const).map((key) => board(key, close));
    const lineup = [{ label: "Claude A", score: 90, lo: 88, hi: 92 }, { label: "GPT-7", score: 89, lo: 78, hi: 90 }];
    expect(leadSentence(build(boards, { shipSense: { lineup } }))).toBe("All five jobs are too close to call.");
    expect(leadSentence(build([]))).toBe("These boards haven't scored enough models yet.");
  });

  it("warns about a score from a weaker setting, and only when a stronger one ran elsewhere", () => {
    expect(effortLine(CURRENT, "arena_chat")).toBe(
      "Scored at Medium here, not at their highest setting: Claude Opus 5.6 and Claude Sonnet 5.6.");
    expect(effortLine(CURRENT, "arena_web")).toBe("Scored at xHigh here, not at its highest setting: Claude Fable 5.2.");
    expect(effortLine(CURRENT, "arena_agent")).toBeNull();
    expect(effortLine(CURRENT, "epoch")).toBeNull();
  });

  it("formats numbers the way people write them", () => {
    expect(formatScore("arena_agent", -0.008)).toBe("\u22120.008");
    expect(formatScore("arena_agent", -0.0001)).toBe("0.000");
    expect(formatScore("arena_web", 1932.9)).toBe("1,933");
    expect([20, 0.6, 7.5, 0.075, 1.25, 1.413].map(formatPrice)).toEqual(["$20", "$0.60", "$7.50", "$0.075", "$1.25", "$1.41"]);
    expect([11.09, 2.45, 3.94, 0.798, 0.001].map(formatTaskCost)).toEqual([
      "about $11 a task", "about $2.50 a task", "about $3.90 a task", "about $0.80 a task", "under $0.01 a task"]);
  });

  it("derives the Ship Sense disclosure from the lineup", () => {
    const lineup = ["Claude Opus 5.6", "Claude Fable 5.2", "GPT-6.3 Astra"].map((label) => ({ label }));
    expect(shipSenseDisclosure(lineup)).toBe(
      "David Kelly, who runs this site, made Ship Sense. Claude agents drafted the cases and answer keys, and the two that led the work, Claude Fable 5.2 and Claude Opus 5.6, have the top two scores. Three AI judges checked the answer keys. OpenAI's disputed 28.4% of them, Google's 8.0% and Anthropic's 1.4%.");
    expect(shipSenseDisclosure([{ label: "GPT-7" }, ...lineup])).toContain("Claude Fable 5.2 and Claude Opus 5.6, are number 3 and 2. Three AI judges");
    expect(shipSenseDisclosure([{ label: "GPT-7" }])).not.toContain("led the work");
    expect(shipSenseDisclosure(lineup, "short")).not.toContain("28.4%");
  });
});

describe("the shaded strip", () => {
  it("runs from the lowest level score to the leader and may not pass halfway to the next model", () => {
    const [band, ...rest] = levelBands(CURRENT, "arena_web");
    expect(rest).toEqual([]);
    expect(band).toEqual({ low: 1913.8, high: 1932.9, lowLimit: (1913.8 + 1815.7) / 2, highLimit: null });
  });

  it("splits instead of covering a model that is clearly behind", () => {
    // B is measured tightly and is clearly behind; C is lower but so uncertain that it isn't.
    const rankings = general([["Claude A", 100, 2], ["GPT-7", 96, 1], ["Gemini C", 94, 8]]);
    expect(levelNames(rankings, "epoch")).toEqual(["Claude A", "Gemini C"]);
    expect(levelBands(rankings, "epoch")).toEqual([
      { low: 100, high: 100, lowLimit: 98, highLimit: null },
      { low: 94, high: 94, lowLimit: null, highLimit: 95 },
    ]);
  });
});

describe("score against price", () => {
  it("steps up only where a model beats everything cheaper", () => {
    const stairs = staircase(CURRENT, "epoch");
    expect(stairs.steps.map(({ model }) => model)).toEqual(["GPT-6.1 Terra", "Claude Sonnet 5.6", "Claude Opus 5.6"]);
    expect(stairs.points).toHaveLength(4);
    expect(stairs.unpriced).toBe(1);
    expect(stairs.sentence).toBe(
      "Claude Opus 5.6 scores highest, at $20 per million output tokens. Claude Sonnet 5.6 costs $10 and is too close to call. Under $5, the best score is GPT-6.1 Terra at $4.50.");
  });

  it("says when nothing cheaper matches, and warns where there is no margin", () => {
    expect(staircase(CURRENT, "arena_agent").sentence).toBe(
      "Claude Fable 5.2 scores highest, at $40 per million output tokens.");
    expect(staircase(CURRENT, "arena_chat").sentence).toBe(
      "GPT-6.3 Astra scores highest, at $40 per million output tokens. Nothing cheaper matches it.");
    expect(staircase(CURRENT, "livebench").sentence).toBe(
      "GPT-6.3 Astra scores highest, at $40 per million output tokens. LiveBench gives no margin of error, so small gaps may mean nothing. Under $5, the best score is GPT-6.1 Terra at $4.50.");
  });

  // With both at $40 the sentence once said only "Nothing cheaper matches it."
  it("names a level model that isn't cheaper", () => {
    const scores: Score[] = [["Claude A", 100, 5], ["GPT-7", 99, 5], ["Gemini C", 50, 5]];
    const costs: Parameters<typeof prices>[0] = { "Claude A": [5, 40], "GPT-7": [5, 40], "Gemini C": [1, 6] };
    expect(staircase(general(scores, costs), "epoch").sentence).toBe(
      "Claude A scores highest, at $40 per million output tokens. GPT-7 is too close to call, and nothing cheaper matches them.");
    expect(staircase(general([...scores, ["Claude B", 99, 5], ["Grok 4.7", 98, 5]], { ...costs, "Claude B": [5, 40], "Grok 4.7": [5, 50] }), "epoch").sentence).toBe(
      "Claude A scores highest, at $40 per million output tokens. Three others are too close to call, and nothing cheaper matches them.");
  });

  it("counts the budget models level with the one it names", () => {
    const rankings = general(
      [["Claude A", 100, 1], ["GPT-7 Mini", 50, 3], ["Gemini C", 49, 3], ["Kimi K3", 48, 3], ["Grok 4.7", 40, 1]],
      { "Claude A": [5, 40], "GPT-7 Mini": [1, 4], "Gemini C": [1, 3], "Kimi K3": [1, 2], "Grok 4.7": [1, 1] },
    );
    expect(staircase(rankings, "epoch").sentence).toContain("Under $5, the best score is GPT-7 Mini at $4, level with two others.");
  });

  it("doesn't claim nothing cheaper matches when a level model has no price", () => {
    const rankings = general([["Claude A", 100, 5], ["GPT-7", 99, 5], ["Gemini C", 50, 5]], { "Claude A": [5, 40], "Gemini C": [1, 6] });
    expect(staircase(rankings, "epoch").sentence).toBe(
      "Claude A scores highest, at $40 per million output tokens. GPT-7 is too close to call and has no list price.");
  });

  it("doesn't repeat a model it has already named", () => {
    const rankings = general([["Claude A", 100, 5], ["GPT-7", 99, 5]], { "Claude A": [5, 25], "GPT-7": [1, 4] });
    expect(staircase(rankings, "epoch").sentence).toBe(
      "Claude A scores highest, at $25 per million output tokens. GPT-7 costs $4 and is too close to call.");
  });
});

describe("one company", () => {
  it("says where it leads, is too close to call, and trails", () => {
    const rows = vendorStandings(CURRENT, "chatgpt").map(({ job, state, verdict, detail }) => [job, state, verdict, detail]);
    expect(rows).toEqual([
      ["epoch", "close", "Too close to call", "GPT-6.3 Astra, Claude Opus 5.6 and one other"],
      ["arena_web", "close", "Too close to call", "GPT-6.3 Astra and Claude Opus 5.6"],
      ["arena_agent", "trails", "ChatGPT trails", "Claude Fable 5.2 leads. GPT-6.3 Astra is number 2 of 3."],
      ["arena_chat", "leads", "ChatGPT leads", "GPT-6.3 Astra"],
      ["ship_sense", "trails", "ChatGPT trails", "Claude Opus 5.6 scores highest. GPT-6.3 Astra is number 4 of 5."],
    ]);
  });

  it("is too close to call when any of its models is, not only its highest scorer", () => {
    const scores: Score[] = [["Claude A", 100, 1], ["Gemini B", 97, 0.1], ["Gemini C", 96, 10], ["GPT-7", 50, 1]];
    expect(vendorStandings(general(scores), "gemini")[0]).toMatchObject({
      state: "close", detail: "Gemini C and Claude A", best: { model: "Gemini C" },
    });
  });

  it("handles a company without a score, or without any model", () => {
    const grok = vendorStandings(CURRENT, "grok");
    expect(grok[0].detail).toBe("Claude Opus 5.6 scores highest. Grok 4.7 is number 5 of 5.");
    expect(grok[1]).toMatchObject({ state: "unscored", best: null, detail: "No Grok model has a score here." });
    expect(bestOfVendor(CURRENT, "gemini")).toBeNull();
    expect(comparePair(CURRENT, "gemini", "grok")[0]).toMatchObject({ job: "epoch", first: null, second: { model: "Grok 4.7" }, verdict: null });
  });

  it("leads when everyone at the top is its own", () => {
    const rankings = general([["Claude A", 100, 5], ["Claude B", 99, 5], ["GPT-7", 50, 5]]);
    expect(vendorStandings(rankings, "claude")[0]).toMatchObject({ state: "leads", detail: "Claude A or Claude B" });
  });

  it("compares two companies job by job, each with its best model there", () => {
    const rows = comparePair(CURRENT, "claude", "chatgpt").map(({ job, first, second, verdict }) => [job, first?.model, second?.model, verdict]);
    expect(rows).toEqual([
      ["epoch", "Claude Opus 5.6", "GPT-6.3 Astra", "too close to call"],
      ["arena_web", "Claude Opus 5.6", "GPT-6.3 Astra", "too close to call"],
      ["arena_agent", "Claude Fable 5.2", "GPT-6.3 Astra", "Claude clearly ahead"],
      ["arena_chat", "Claude Opus 5.6", "GPT-6.3 Astra", "ChatGPT clearly ahead"],
      // Their rank ranges overlap, which doesn't settle this pair either way.
      ["ship_sense", "Claude Opus 5.6", "GPT-6.3 Astra", null],
    ]);
  });

  it("gives the same verdict whichever company comes first", () => {
    const verdicts = (rows: ReturnType<typeof comparePair>) => rows.map(({ verdict }) => verdict);
    expect(verdicts(comparePair(CURRENT, "grok", "claude"))).toEqual(verdicts(comparePair(CURRENT, "claude", "grok")));
    expect(comparePair(CURRENT, "grok", "claude")[4]).toMatchObject({ job: "ship_sense", verdict: "Claude clearly ahead" });
  });
});

describe("which models are listed", () => {
  const onBoards = (model: string, count: number): RankingRow[] =>
    (["epoch", "arena_web", "arena_agent", "arena_chat", "livebench"] as const)
      .slice(0, count)
      .map((key) => board(key, [[model, 10, 1]]));

  // Puts several models on the boards, each on the first `count` of them.
  function withCounts(counts: Record<string, number>, more?: Parameters<typeof build>[1]): string[] {
    const rows = Object.entries(counts).flatMap(([model, count]) => onBoards(model, count));
    const merged = [...new Set(rows.map((row) => row.board))].map((key) => ({
      ...rows.find((row) => row.board === key)!,
      readings: rows.filter((row) => row.board === key).flatMap((row) => row.readings as BoardReading[]),
    })) as RankingRow[];
    return names(build(merged, more)).sort();
  }

  it("needs scores on two public boards", () => {
    expect(withCounts({ "Claude A": 1, "GPT-7": 2 })).toEqual(["GPT-7"]);
  });

  it("drops an old version once the new one is on three boards, or as many as the old", () => {
    expect(withCounts({ "Claude Opus 5.5": 5, "Claude Opus 5.6": 2 })).toEqual(["Claude Opus 5.5", "Claude Opus 5.6"]);
    expect(withCounts({ "Claude Opus 5.5": 5, "Claude Opus 5.6": 3 })).toEqual(["Claude Opus 5.6"]);
    expect(withCounts({ "Claude Opus 5.5": 2, "Claude Opus 5.6": 2 })).toEqual(["Claude Opus 5.6"]);
  });

  it("keeps other tiers, and reads parameter counts as part of the name", () => {
    expect(withCounts({ "GPT-6.3 Astra": 5, "GPT-6.1 Terra": 3, "Kimi K3.2 Flash": 3, "Kimi K3.1 Pro": 3 })).toHaveLength(4);
    expect(withCounts({ "Gemini 4 31B": 3, "Gemini 4 120B": 3 })).toHaveLength(2);
    expect(withCounts({ "Inkling Small": 3, "Inkling 2 Small": 3 })).toEqual(["Inkling 2 Small"]);
    // xAI's 4.20 came out before 4.3.
    expect(withCounts({ "Grok 4.20": 3, "Grok 4.7": 3 })).toEqual(["Grok 4.7"]);
  });

  it("follows successors whose line changed its name, through any number of steps", () => {
    expect(withCounts({ "GPT-5.5": 4, "GPT-6.3 Astra": 5 })).toEqual(["GPT-6.3 Astra"]);
    // The first successor has too few boards itself; the one after it counts.
    const successions: [string, string][] = [["Kimi K3", "Kimi K3.1 Pro"], ["Kimi K3.1 Pro", "Kimi Next"]];
    expect(withCounts({ "Kimi K3": 4, "Kimi K3.1 Pro": 1, "Kimi Next": 3 }, { shipSense: { successions } })).toEqual(["Kimi Next"]);
  });

  it("survives a succession that loops or points at itself", () => {
    const successions: [string, string][] = [["Claude A", "Claude B"], ["Claude B", "Claude A"], ["Mistral Large 4", "Mistral Large 4 (Oct 29)"]];
    expect(withCounts({ "Claude A": 2, "Mistral Large 4": 2 }, { shipSense: { successions } })).toEqual(["Claude A", "Mistral Large 4"]);
  });

  it("leaves out models people can't use, and doesn't let them replace one they can", () => {
    const boards = [
      board("epoch", [["GPT-Ada", 180, 1, { access: "limited" }], ["Claude A", 170, 1], ["Grok 4.7", 150, 1], ["Grok 5", 175, 1]]),
      board("arena_web", [["GPT-Ada", 180, 1], ["Claude A", 170, 1], ["Grok 4.7", 150, 1], ["Grok 5", 175, 1]]),
    ];
    const limited = build(boards, { launches: [launch("Grok 5", "2026-12-31", "limited")] });
    expect(names(limited)).toEqual(["Claude A", "Grok 4.7"]);
    expect(names(build(boards, { launches: [launch("Grok 5", "2026-12-31")] }))).toEqual(["Grok 5", "Claude A"]);
  });

  it("joins Ship Sense labels and prices by public name", () => {
    const scores: Score[] = [["MiMo-V2.6-Pro", 10, 1], ["Claude A", 9, 1]];
    const rankings = build([board("epoch", scores), alsoOnLiveBench(scores), prices({ "MiMo-V2.6-Pro": [1, 3] })], {
      shipSense: { lineup: [{ label: "MiMo V2.6 Pro", score: 88, lo: 85, hi: 90 }] },
    });
    expect(rankings.models[0].readings.ship_sense?.score).toBe(88);
    expect(rankings.models[0].price?.priceOut).toBe(3);
  });
});

describe("lines under the table", () => {
  const scored = (key: RankingBoard, ...models: string[]) => board(key, models.map((model): Score => [model, 10, 1]));
  const boards = [scored("epoch", "Claude A", "Grok 6"), scored("arena_web", "Claude A", "Grok 7"), scored("arena_chat", "Claude A")];

  it("says which boards have scored a new model so far", () => {
    const { launchLines } = build(boards, {
      launches: [launch("Grok 8", "2026-12-31"), launch("Grok 9 Mini", "2026-12-31"), launch("Grok 7", "2026-12-20"), launch("Claude A", "2026-12-20")],
    });
    expect(launchLines).toEqual([
      "Grok 8 and Grok 9 Mini came out on Dec 31. These boards haven't scored them yet.",
      "Grok 7 came out on Dec 20. Only Arena has scored it so far.",
    ]);
  });

  it("counts Ship Sense as one of the tests that scored it", () => {
    const lineup = [{ label: "Grok 6", score: 90, lo: 88, hi: 92 }];
    expect(build([boards[0]], { shipSense: { lineup }, launches: [launch("Grok 6", "2026-12-20")] }).launchLines).toEqual([
      "Grok 6 came out on Dec 20. Only Epoch and Ship Sense have scored it so far."]);
  });

  it("drops a launch after 60 days and ignores one still to come", () => {
    const launches = [launch("Grok 8", "2026-11-02"), launch("Grok 9", "2026-11-01"), launch("Grok 10", "2027-01-02")];
    expect(build(boards, { launches }).launchLines).toEqual(["Grok 8 came out on Nov 2. These boards haven't scored it yet."]);
  });

  it("lists models that aren't open to everyone once each, Epoch's best three first", () => {
    const limited = (model: string, score: number): Score => [model, score, 1, { access: "limited" }];
    const rankings = build([board("epoch", [limited("GPT-Ada", 90), limited("GPT-B", 80), limited("GPT-C", 70), limited("GPT-D", 60), ["Claude A", 50, 1]])], {
      launches: [launch("Grok 5", "2026-12-31", "limited"), launch("GPT-Ada", "2026-12-21", "limited"), launch("Grok 1", "2024-01-01", "limited")],
    });
    expect(rankings.notOpenLine).toBe("Not open to everyone: GPT-Ada, GPT-B, GPT-C and Grok 5.");
    expect(build(boards).notOpenLine).toBeNull();
  });

  // "Claude Opus 5.6 scores highest" was on the page while Epoch had GPT-Ada above it.
  it("says when a limited model scores above every listed one", () => {
    const withLimited = (score: number) => {
      const open: Score[] = [["Claude A", 100, 3], ["GPT-7", 90, 3]];
      return build([board("epoch", [["GPT-Ada", score, 3, { access: "limited" }], ...open]), alsoOnLiveBench(open)]).notOpenLine;
    };
    expect(withLimited(101.2)).toBe(
      "Not open to everyone: GPT-Ada. GPT-Ada scores higher on general ability (101.2) than any model here, but its lead over Claude A is too close to call.");
    expect(withLimited(120)).toBe("Not open to everyone: GPT-Ada. GPT-Ada scores higher on general ability (120.0) than any model here.");
    expect(withLimited(99)).toBe("Not open to everyone: GPT-Ada.");
  });

  it("leaves out a limited model that is old news", () => {
    const open = Array.from({ length: 30 }, (_, index): Score => [`Claude ${String.fromCharCode(65 + index)}x`, 100 - index, 1]);
    expect(build([board("epoch", [...open, ["Llama 2 34B", 9, 1, { access: "limited" }]])]).notOpenLine).toBeNull();
  });
});

describe("unusual data", () => {
  it("has no answer for one model", () => {
    const rankings = general([["Claude A", 10, 1]], { "Claude A": [1, 2] });
    expect(answerFor(rankings, "epoch").state).toBe("too_few");
    expect(staircase(rankings, "epoch").sentence).toBe("Only Claude A has a score here so far.");
    expect(firstView(rankings, "epoch")).toHaveLength(1);
  });

  it("has an empty page, not an error, without any readings", () => {
    const rankings = build([]);
    expect(rankings).toMatchObject({ models: [], launchLines: [], notOpenLine: null });
    for (const key of COLUMN_ORDER) {
      expect(rankBy(rankings, key)).toEqual([]);
      expect(firstView(rankings, key)).toEqual([]);
    }
    for (const job of BEST_FOR_JOBS) {
      expect(answerVerdict(answerFor(rankings, job))).toBe("Not enough scores yet");
      expect(levelBands(rankings, job)).toEqual([]);
      expect(staircase(rankings, job)).toMatchObject({ points: [], steps: [], sentence: "No model has a score here yet." });
      expect(effortLine(rankings, job)).toBeNull();
    }
    expect(vendorStandings(rankings, "claude").every(({ state }) => state === "unknown")).toBe(true);
    expect(buildTeaser(rankings).jobs).toHaveLength(BEST_FOR_JOBS.length);
  });

  it("gives equal scores the same place and the same answer", () => {
    const rankings = general([["GPT-7", 10, 1], ["Claude A", 10, 1], ["Gemini C", 5, 1]]);
    expect(rankBy(rankings, "epoch").map(({ model, place }) => [model.model, place])).toEqual([["Claude A", 1], ["GPT-7", 1], ["Gemini C", 3]]);
    expect(answerNames(answerFor(rankings, "epoch"))).toBe("Claude A or GPT-7");
  });

  it("treats two equal scores without margins as level, not as a win", () => {
    const rankings = general([["GPT-7", 10, null], ["Claude A", 10, null], ["Gemini C", 5, 1]]);
    expect(answerFor(rankings, "epoch").state).toBe("close");
  });

  it("borrows the board's widest margin when a model has none", () => {
    // Inside the widest margin: can't be called. Far outside it: clear.
    expect(answerFor(general([["Claude A", 100, null], ["GPT-7", 96, 1], ["Gemini C", 50, 5]]), "epoch").state).toBe("close");
    expect(answerFor(general([["Claude A", 100, 1], ["GPT-7", 96, null], ["Gemini C", 50, 5]]), "epoch").state).toBe("close");
    expect(answerFor(general([["Claude A", 100, 1], ["GPT-7", 80, null], ["Gemini C", 50, 5]]), "epoch").state).toBe("clear");
  });

  it("gives no answer when a whole board loses its margins", () => {
    expect(answerFor(general([["Claude A", 100, null], ["GPT-7", 50, null]]), "epoch").state).toBe("no_margin");
  });

  // Rows arrive from the database as plain JSON, so a field can be absent.
  it("doesn't turn an absent margin into a clear lead", () => {
    const rows = [["Claude A", 100, 5], ["GPT-7", 99, 5], ["Gemini C", 50, 5]] as Score[];
    const boards = JSON.parse(JSON.stringify([board("epoch", rows), alsoOnLiveBench(rows)])) as RankingRow[];
    for (const item of boards[0].readings.slice(0, 2) as Partial<BoardReading>[]) {
      delete item.lo;
      delete item.hi;
      delete item.costPerTask;
    }
    expect(levelNames(build(boards), "epoch")).toEqual(["Claude A", "GPT-7"]);
  });

  it("counts a board once, even if it lists a model twice", () => {
    const rankings = build([board("epoch", [["Claude A", 10, 1], ["Claude A", 9, 1]])]);
    expect(rankings.models).toEqual([]);
  });

  it("still answers without prices", () => {
    const rankings = general([["Claude A", 100, 5], ["GPT-7", 99, 5]]);
    const answer = answerFor(rankings, "epoch");
    expect(answer.state).toBe("close");
    expect([answerPrice(answer), cheapestText(answer)]).toEqual([null, null]);
    expect(staircase(rankings, "epoch")).toMatchObject({ points: [], unpriced: 2, sentence: "Claude A scores highest and has no list price. GPT-7 is too close to call." });
    expect(rankBy(rankings, "price").every(({ place }) => place === null)).toBe(true);
  });

  it("points to a priced model when the leader has no price", () => {
    const rankings = general([["Claude A", 100, 5], ["GPT-7", 99, 5]], { "GPT-7": [1, 6] });
    expect(staircase(rankings, "epoch").sentence).toBe(
      "Claude A scores highest and has no list price. GPT-7 costs $6 and is too close to call.");
  });

  it("shows the date of a board older than 45 days and names nobody", () => {
    const scores: Score[] = [["Claude A", 100, 1], ["GPT-7", 50, 1]];
    const boards = (asOf: string) => [board("epoch", scores, asOf), alsoOnLiveBench(scores)];
    expect(answerFor(build(boards("2026-11-17")), "epoch").state).toBe("clear");

    const stale = build(boards("2026-11-16"));
    const answer = answerFor(stale, "epoch");
    expect(answer).toMatchObject({ state: "stale", level: [], runnerUp: null });
    expect(answerVerdict(answer)).toBe("Last updated Nov 16, 2026");
    expect(levelBands(stale, "epoch")).toEqual([]);
    expect(staircase(stale, "epoch").sentence).toBe("These scores are from Nov 16, 2026, too old to name a leader.");
    expect(leadSentence(stale)).toBe("The scores for general ability are too old to name a leader.");
    expect(comparePair(stale, "claude", "chatgpt")[0].verdict).toBeNull();
    expect(vendorStandings(stale, "claude")[0]).toMatchObject({ state: "unknown", detail: "Last updated Nov 16, 2026." });
  });

  it("lists a new company only while it is in the top 25 of some board", () => {
    const field = Array.from({ length: 30 }, (_, index): Score => [`Claude ${String.fromCharCode(65 + index)}x`, 1000 - index, 1]);
    const at = (score: number): Score[] => [...field, ["Newcomer One", score, 1]];
    expect(names(build([board("epoch", at(976.5)), alsoOnLiveBench(field), board("arena_web", at(1))]))).toContain("Newcomer One");
    expect(names(build([board("epoch", at(975.5)), alsoOnLiveBench(field), board("arena_web", at(1))]))).not.toContain("Newcomer One");
  });

  it("keeps a model Ship Sense ranks, and drops an old unpriced one from a followed company", () => {
    const filler = Array.from({ length: 30 }, (_, i): Score => [`Kimi K${40 + i} Tier${i}`, 100 - i, 1]);
    const scores: Score[] = [...filler, ["Newcomer", 20, 1], ["GPT-7 Old", 10, 1], ["GPT-8 Mini", 9, 1]];
    const boards = [board("epoch", scores), alsoOnLiveBench(scores.map(([model, score, margin]) => [model, score, margin])), prices({ "GPT-8 Mini": [1, 2] })];
    const listed = build(boards, { shipSense: { lineup: [{ label: "Newcomer", score: 92, lo: 90, hi: 94 }] } }).models.map(({ model }) => model);
    expect(listed).toEqual(expect.arrayContaining(["Newcomer", "GPT-8 Mini"]));
    expect(listed).not.toContain("GPT-7 Old");
  });

  it("shows 12 of 60 models, plus each followed company's best with its real place", () => {
    const scores = Array.from({ length: 60 }, (_, index): Score => {
      const brand = index < 20 ? "Claude" : index < 40 ? "GPT" : index < 59 ? "Gemini" : "Grok";
      return [`${brand} L${String.fromCharCode(97 + Math.floor(index / 26))}${String.fromCharCode(97 + (index % 26))}`, 1000 - index * 10, 3];
    });
    const rankings = general(scores);
    expect(rankings.models).toHaveLength(60);

    const shown = firstView(rankings, "epoch");
    expect(shown.map(({ place }) => place)).toEqual([...Array.from({ length: 12 }, (_, index) => index + 1), 21, 41, 60]);
    expect(shown.slice(12).map(({ model }) => model.vendor)).toEqual(["OpenAI", "Google", "xAI"]);
    expect(staircase(rankings, "epoch").unpriced).toBe(60);
  });
});

describe("newer copies of the boards", () => {
  const held = [board("epoch", [["Claude A", 1, 1]], "2026-12-20"), board("arena_web", [["Claude A", 1, 1]], "2026-12-20")];

  it("takes a newer board and keeps the held one over an older or equally dated but earlier fetch", () => {
    const newer = board("epoch", [["GPT-7", 2, 1]], "2026-12-21");
    const older = board("arena_web", [["GPT-7", 2, 1]], "2026-12-19");
    expect(mergeBoards(held, [newer, older])).toEqual([newer, held[1]]);

    const earlierFetch = { ...newer, as_of: "2026-12-20", fetched_at: "2026-12-20T01:00:00+00:00" };
    expect(mergeBoards(held, [earlierFetch])).toEqual(held);
  });

  it.each([
    ["nothing", null],
    ["text", "error"],
    ["an unknown board", [{ ...held[0], board: "other", as_of: TODAY }]],
    ["no readings", [{ ...held[0], as_of: TODAY, readings: [] }]],
    ["a score that isn't a number", [{ ...held[0], as_of: TODAY, readings: [{ model: "Claude A", score: "12" }] }]],
    ["no date", [{ ...held[0], as_of: null }]],
    ["no access field", [{ ...held[0], as_of: TODAY, readings: [{ ...reading(["Claude A", 1, 1]), access: undefined }] }]],
    ["no company", [{ ...held[0], as_of: TODAY, readings: [{ ...reading(["Claude A", 1, 1]), vendor: undefined }] }]],
    ["an effort that isn't text", [{ ...held[0], as_of: TODAY, readings: [{ ...reading(["Claude A", 1, 1]), effort: 3 }] }]],
    ["a task cost that isn't a number", [{ ...held[0], as_of: TODAY, readings: [{ ...reading(["Claude A", 1, 1]), costPerTask: "1" }] }]],
    ["a margin that isn't a number", [{ ...held[0], as_of: TODAY, readings: [{ ...reading(["Claude A", 1, 1]), lo: "low" }] }]],
  ])("ignores %s", (_case, incoming) => {
    expect(mergeBoards(held, incoming)).toEqual(held);
  });

  it("names the boards that would go back in time", () => {
    const next = [board("epoch", [["Claude A", 1, 1]], "2026-12-19"), board("arena_web", [["Claude A", 1, 1]], "2026-12-20")];
    expect(olderBoards(held, next)).toEqual(["epoch"]);
    expect(olderBoards(held, held)).toEqual([]);
  });
});

// The data changes without anyone looking, so these check that the page agrees
// with itself and never pin a name or a count.
describe("the committed snapshot", () => {
  const rankings = buildRankings({
    boards: RANKINGS_SNAPSHOT,
    shipSense: shipSenseInput(SHIP_SENSE_RUN, SHIP_SENSE_LINEUP, SHIP_SENSE_GENERATIONS),
    launches: getModelLaunches(),
    today: fetchedDay(RANKINGS_SNAPSHOT),
  });
  const jobs: JobKey[] = [...BEST_FOR_JOBS, "livebench"];

  it("lists each model once, however it is spelled", () => {
    const plain = names(rankings).map((name) => name.toLowerCase().replace(/[\s-]/g, ""));
    expect(new Set(plain).size).toBe(plain.length);
    expect(plain.length).toBeGreaterThan(12);
  });

  it.each(jobs)("%s: words, strip and places agree", (job) => {
    const { level, state } = answerFor(rankings, job);
    const ranked = rankBy(rankings, job).filter(({ place }) => place !== null);
    const bands = levelBands(rankings, job);
    for (const { model } of ranked) {
      const { score } = model.readings[job]!;
      const isInside = bands.some(({ low, high }) => score >= low && score <= high);
      expect(isInside, model.model).toBe(level.includes(model));
    }
    if (state === "clear" || state === "close") {
      expect(ranked[0].model).toBe(level[0]);
    }
  });

  it.each(jobs)("%s: each step costs more and scores higher than the last", (job) => {
    const { steps } = staircase(rankings, job);
    for (const [index, model] of steps.slice(1).entries()) {
      expect(model.price!.priceOut).toBeGreaterThan(steps[index].price!.priceOut);
      expect(model.readings[job]!.score).toBeGreaterThan(steps[index].readings[job]!.score);
    }
  });

  // The $0.35 model that beat the one named here was once missing from the page.
  it("names the best score under $5 among every current Ship Sense model with a price", () => {
    const priced = new Map((RANKINGS_SNAPSHOT.find((row) => row.board === "prices")!.readings as ModelPrice[]).map((price) => [price.model, price.priceOut]));
    const cheap = SHIP_SENSE_LINEUP.filter(({ label }) => (priced.get(label) ?? Infinity) < 5).sort((a, b) => b.score - a.score);
    const named = staircase(rankings, "ship_sense").points.filter(({ price }) => (price?.priceOut ?? Infinity) < 5);
    expect(named.map(({ model }) => model)).toContain(cheap[0].label);
  });

  it("writes whole sentences everywhere", () => {
    const slugs = ["claude", "chatgpt", "gemini", "grok"] as const;
    const text = [
      leadSentence(rankings),
      ...rankings.launchLines,
      rankings.notOpenLine ?? "",
      ...jobs.flatMap((job) => [staircase(rankings, job).sentence, effortLine(rankings, job) ?? "", answerVerdict(answerFor(rankings, job))]),
      ...slugs.flatMap((slug) => vendorStandings(rankings, slug).flatMap(({ verdict, detail }) => [verdict, detail])),
      ...slugs.flatMap((first) => slugs.filter((slug) => slug !== first).map((second) => comparePair(rankings, first, second).map(({ verdict }) => verdict ?? ""))).flat(),
    ];
    for (const line of text) {
      expect(line).not.toMatch(/undefined|null|NaN|Infinity|\s{2}| \.|\btie\b/);
    }
  });

  it("gives Home five short rows in a small file", () => {
    expect(RANKINGS_TEASER.jobs.map(({ job }) => job)).toEqual(buildTeaser(rankings).jobs.map(({ job }) => job));
    expect(JSON.stringify(RANKINGS_TEASER).length).toBeLessThan(2_000);
    // Home drops a row once its own data is old, so each row needs its date.
    expect(RANKINGS_TEASER.jobs.map(({ asOf }) => asOf)).toEqual(buildTeaser(rankings).jobs.map(({ asOf }) => asOf));
    expect(RANKINGS_TEASER.jobs.every(({ asOf }) => /^\d{4}-\d{2}-\d{2}$/.test(asOf))).toBe(true);
  });
});
