import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RANKING_BOARDS } from "@/data/rankings";
import { RANKINGS_SNAPSHOT } from "@/data/rankings-snapshot";
import snapshotText from "@/data/rankings-snapshot.ts?raw";
import { SHIP_SENSE_LINEUP } from "@/data/ship-sense-snapshot";
import {
  asOfFor,
  canonicalModel,
  effortSettings,
  fetchSourceFile,
  loadSource,
  newestRelease,
  parseArena,
  parseEpoch,
  parseLiveBench,
  parsePrices,
  RANKING_SOURCES,
  refuseShrunk,
  type SourceResult,
} from "../../supabase/functions/_shared/model-rankings";
import { fakeSupabase, type FakeQuery, type FakeResult } from "./helpers/fake-supabase";

// Rows below are copied from the sources on 2027-01-01. Filler rows only bring
// a file up to the size the parsers insist on.
const range = (count: number) => Array.from({ length: count }, (_, index) => index);

const EPOCH_HEADER =
  "Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,Country (of organization),Model accessibility,Accessibility group,model_versions";
const EPOCH_ROWS = [
  "GPT-Ada,GPT-Ada,177.67,172.86,182.86,2026-12-21,OpenAI,United States of America,Limited access,Other,",
  "Claude Opus 5.6,Claude Opus 5.6,176.46,171.72,181.76,2026-12-21,Anthropic,United States of America,API access,Closed weights,",
  "GPT-6.3 Astra,GPT-6.3 Astra,174.5,170.65,178.84,2026-12-11,OpenAI,United States of America,API access,Closed weights,",
  "Gemini Helium,Gemini Helium,167.0,163.98,170.43,2026-12-18,Google DeepMind,United States of America,Unknown,Other,",
  'Mistral 5 Flash Preview,Mistral 5 Flash Preview,160.05,157.7,162.75,2026-12-17,"Mistral AI,Nvidia",France,Open weights (restricted use),Open weights,',
  "GPT-5,GPT-5,150.0,,,2025-08-07,OpenAI,United States of America,API access,Closed weights,",
];
const EPOCH_FILLER = range(240).map((n) => `Old ${n},Old ${n},100,99,101,2023-01-01,,,Unreleased,Other,`);

function epochCsv(rows = EPOCH_ROWS, header = EPOCH_HEADER): string {
  return [header, ...rows, ...EPOCH_FILLER].join("\n");
}

function webRow(name: string, organization: string, rating: number, margin: number): Record<string, unknown> {
  return {
    model_name: name, organization, license: "Proprietary", rating, rating_lower: rating - margin,
    rating_upper: rating + margin, vote_count: 2279, category: "overall", leaderboard_publish_date: "2026-12-29",
  };
}
const WEB_ROWS = [
  webRow("GPT-6.3 Astra (Max)", "openai", 1932.9242, 17.889),
  webRow("Claude Opus 5.6 (High)", "anthropic", 1862.2113, 12.1),
  webRow("Claude Opus 5.6 (Max)", "anthropic", 1913.7769, 16.2),
  webRow("Gemini 4 Neon (xHigh)", "google", 1759.8506, 9.4),
  ...range(200).map((n) => webRow(`Old ${n}`, "lmsys", 1000 - n, 5)),
];

const LIVEBENCH_HEADER = "model,long_agentic,reasoning,coding,browser,data_analysis,research,design";
const LIVEBENCH_ROWS = [
  "claude-opus-5.6,80.0,92.1,88.5,97.4,84.9,93.4,83.8",
  "gemini-4-neon,82.6,89.6,79.0,95.6,85.3,94.5,81.7",
  "gpt-6.3-astra,74.4,90.1,88.6,96.6,82.9,86.8,84.8",
  "mistral-large-4-0,24.7,85.2,56.0,17.4,76.6,80.3,80.1",
  "ergo-1.0,43.9,87.7,65.6,,79.1,n/a,72.9",
  ...range(20).map((n) => `old-${n},1,1,1,1,1,1,1`),
];
const LIVEBENCH_TABLE = [LIVEBENCH_HEADER, ...LIVEBENCH_ROWS].join("\n");
const LIVEBENCH_BUNDLE = [
  'gn={"claude-opus-5.6":{displayName:"Claude Opus 5.6",organization:"Anthropic",effort:"max",reasoner:!0,notes:["x"]},',
  '"gemini-4-neon":{displayName:"Gemini 4 Neon",organization:"Google",url:"https://x.co/a",effort:"xhigh",reasoner:!0},',
  '"ergo-1.0":{displayName:"Ergo 1.0",organization:"Amazon"},',
  '"gpt-6.3-astra":{displayName:"GPT-6.3 Astra",organization:"OpenAI",effort:"max"}};x=["20261106","20261230"]',
].join("");

interface PriceEntry {
  id: string;
  name: string;
  release_date?: string;
  cost?: { input: number; output: number };
  limit?: { context: number };
  modalities?: { output: string[] };
  status?: string;
}
function priced(id: string, name: string, input: number, output: number, more: Partial<PriceEntry> = {}): PriceEntry {
  return {
    id, name, release_date: "2026-12-21", cost: { input, output }, limit: { context: 1_000_000 },
    modalities: { output: ["text"] }, ...more,
  };
}
function priceList(change: Record<string, PriceEntry[]> = {}): string {
  const sections: Record<string, PriceEntry[]> = {
    anthropic: [priced("claude-opus-5-6", "Claude Opus 5.6", 4, 20)],
    openai: [
      priced("gpt-6.3-astra", "GPT-6.3 Astra", 8, 40),
      priced("text-embedding-3-large", "text-embedding-3-large", 0.13, 0),
      ...range(60).map((n) => priced(`gpt-1.${n}`, `GPT-1.${n}`, 1, 2)),
    ],
    google: [
      priced("gemini-4-neon", "Gemini 4 Neon", 3, 15),
      priced("gemini-flash-latest", "Gemini Flash Latest", 1.5, 7.5),
      priced("gemini-3-pro-image", "Nano Banana Pro", 2, 12, { modalities: { output: ["text", "image"] } }),
    ],
    xai: [priced("grok-4.7", "Grok 4.7", 2, 6, { limit: { context: 500_000 }, release_date: "2026-09-21" })],
    meta: [priced("muse-wonder-1.0", "Muse Wonder", 4, 20)],
    deepseek: [
      priced("deepseek-v4-flash", "DeepSeek V4.1 Flash", 9, 9, { status: "deprecated", release_date: "2026-12-30" }),
      priced("deepseek-flash", "DeepSeek V4.1 Flash 1214", 0.15, 0.6, { release_date: "2026-12-14" }),
    ],
    // A reseller's markup on another lab's model.
    alibaba: [priced("qwen4-max", "Qwen4 Max", 1.413, 4.24), priced("kimi-k3.1-pro", "Kimi K3.1 Pro", 1.837, 9.611)],
    "some-reseller": [priced("claude-opus-5-6", "Claude Opus 5.6", 99, 99)],
    ...change,
  };
  return JSON.stringify(Object.fromEntries(
    Object.entries(sections).map(([key, models]) => [key, { id: key, models: Object.fromEntries(models.map((m) => [m.id, m])) }]),
  ));
}

// priceList() leaves these optional sections out.
const EVERY_MAKER: Record<string, PriceEntry[]> = {
  moonshotai: [priced("kimi-k3.1-pro", "Kimi K3.1 Pro", 0.6, 3)],
  zai: [priced("glm-5.4", "GLM-5.4", 0.6, 2.2)],
  mistral: [priced("mistral-5-flash", "Mistral 5 Flash", 0.3, 0.9)],
  minimax: [priced("minimax-m4", "MiniMax-M4", 0.3, 1.2)],
  xiaomi: [priced("mimo-v2.6-pro", "MiMo-V2.6-Pro", 0.3, 1.2)],
};

describe("canonicalModel", () => {
  it.each([
    // Arena
    ["Claude Opus 5.6 (Max)", "Claude Opus 5.6", "Max"],
    ["Gemini 4 Neon (xHigh)", "Gemini 4 Neon", "xHigh"],
    ["Mistral 5 Flash (max)", "Mistral 5 Flash", "Max"],
    ["GPT-5.6 Sol (xHigh, Codex Harness)", "GPT-5.6 Sol", "xHigh, Codex Harness"],
    ["Claude Opus 4.5 (High, 32K, 20251101)", "Claude Opus 4.5", "High, 32K"],
    ["DeepSeek-V4.1-Flash-20261214 (Max)", "DeepSeek V4.1 Flash", "Max"],
    ["DeepSeek-V4-Pro Preview (High)", "DeepSeek V4 Pro", "High"],
    ["Qwen4-Max (xHigh)", "Qwen 4 Max", "xHigh"],
    ["Qwen3.8-Max (0902)", "Qwen 3.8 Max", null],
    ["MiniMax-M4", "MiniMax M4", null],
    ["Muse Wonder (Max)", "Muse Wonder 1.0", "Max"],
    ["Muse Spark Open (Max)", "Muse Spark Open", "Max"],
    ["Grok 4.20 Beta 1", "Grok 4.20", null],
    ["Grok 4.20 Multi-Agent Beta (0309)", "Grok 4.20 Multi-Agent", null],
    ["Beam 1.0 501B A23B", "Beam 1.0", null],
    ["Gemma 3 27B IT", "Gemma 3 27B", null],
    ["GPT-4o (2024-08-06)", "GPT-4o", null],
    ["o3 (2025-04-16)", "o3", null],
    // Epoch
    ["GPT-Ada", "GPT-Ada", null],
    ["Gemini Helium", "Gemini Helium", null],
    ["Mistral 5 Flash Preview", "Mistral 5 Flash", null],
    ["Tencent Hy4", "Hy4", null],
    ["Amazon Ergo", "Ergo 1.0", null],
    ["Qwen 3.6 Max (Preview)", "Qwen 3.6 Max", null],
    ["MiMo-V2.6 Pro", "MiMo-V2.6-Pro", null],
    ["Doubao Seed 2.0 Pro", "Seed 2.0 Pro", null],
    ["Gemma 4 31B IT", "Gemma 4 31B", null],
    ["Gemma 4 31B IT QAT", "Gemma 4 31B QAT", null],
    // models.dev
    ["Claude Opus 4.5 (latest)", "Claude Opus 4.5", null],
    ["DeepSeek V4.1 Flash 1214", "DeepSeek V4.1 Flash", null],
    ["Gemini 3.5 Flash Lite", "Gemini 3.5 Flash-Lite", null],
    ["GPT-5.4 mini", "GPT-5.4 Mini", null],
    ["Qwen4 35B-A3B", "Qwen 4 35B A3B", null],
    // LiveBench slugs
    ["claude-opus-5.6", "Claude Opus 5.6", null],
    ["gpt-6.3-astra", "GPT-6.3 Astra", null],
    ["kimi-k3.2-flash", "Kimi K3.2 Flash", null],
    ["muse-wonder-1.0", "Muse Wonder 1.0", null],
    ["glm-5.3-flash", "GLM-5.3-Flash", null],
    ["mistral-large-4-0", "Mistral Large 4", null],
    ["deepseek-v4.1-flash-1214", "DeepSeek V4.1 Flash", null],
    ["qwen4-max", "Qwen 4 Max", null],
    ["qwen4-35b-a3b", "Qwen 4 35B A3B", null],
    ["gemma-4-31b-it", "Gemma 4 31B", null],
    ["gpt-6.1-sol-max", "GPT-6.1 Sol", "Max"],
    ["claude-opus-5-5-xhigh-effort", "Claude Opus 5.5", "xHigh"],
    ["claude-opus-5-5-max-effort", "Claude Opus 5.5", "Max"],
    ["claude-opus-5-5-high-effort", "Claude Opus 5.5", "High"],
    ["muse-wonder-1.0-max", "Muse Wonder 1.0", "Max"],
    ["gemini-helium-xhigh", "Gemini Helium", "xHigh"],
    ["gemini-helium-high-effort", "Gemini Helium", "High"],
    ["inkling-xhigh", "Inkling", "xHigh"],
    // Max is part of these two names.
    ["qwen3.8-max", "Qwen 3.8 Max", null],
    ["gpt-5.1-codex-max", "GPT-5.1 Codex Max", null],
  ])("files %s under %s", (raw, model, effort) => {
    expect(canonicalModel(raw)).toEqual({ model, effort });
  });

  it.each([
    ["claude-opus-6", "Claude Opus 6"],
    ["claude-haiku-6-1", "Claude Haiku 6.1"],
    ["gpt-7-vega-high", "GPT-7 Vega"],
    ["Gemini 5 Xenon (Ultra)", "Gemini 5 Xenon"],
    ["Muse Comet", "Muse Comet 1.0"],
    ["NewLab-Model-2 (Max)", "NewLab Model 2"],
  ])("handles a release it has never seen: %s", (raw, model) => {
    expect(canonicalModel(raw).model).toBe(model);
  });

  it("gives a canonical name back unchanged", () => {
    for (const row of RANKINGS_SNAPSHOT) {
      for (const { model } of row.readings) {
        expect(canonicalModel(model).model).toBe(model);
      }
    }
  });

  // The page joins Ship Sense by name, and the daily Ship Sense sync runs these
  // tests before it pushes. So a label nobody has seen yet only has to join;
  // exact spelling is checked on the labels of 2027-01-01.
  it("gives every Ship Sense model a name of its own", () => {
    const names = SHIP_SENSE_LINEUP.map(({ label }) => canonicalModel(label).model);
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each([
    "Claude Opus 5.6", "Claude Fable 5.2", "Claude Sonnet 5.6", "Claude Haiku 5.5", "GPT-6.3 Astra", "GPT-6.2 Sol",
    "GPT-6.1 Terra", "GPT-6 Luna", "Gemini 4 Neon", "Gemini 4 Carbon", "Gemini Helium", "Gemini 3.5 Flash-Lite",
    "Grok 4.7", "Muse Wonder 1.0", "Muse Ember 1.1", "Muse Spark 1.3", "Qwen 4 Max", "GLM-5.4", "Kimi K3.1 Pro",
    "MiniMax M4", "Beam 1.0", "Inkling", "DeepSeek V4 Pro",
  ])("spells %s the way Ship Sense does", (label) => {
    expect(canonicalModel(label).model).toBe(label);
  });
});

describe("parseEpoch", () => {
  const find = (model: string, csv = epochCsv()) => parseEpoch(csv).find((reading) => reading.model === model);

  it("widens the 90% interval to 95%", () => {
    expect(find("Claude Opus 5.6")).toEqual({
      model: "Claude Opus 5.6", vendor: "Anthropic", score: 176.46, lo: 170.81, hi: 182.77, effort: null, access: "open", costPerTask: null,
    });
  });

  it("marks limited access, and counts unknown access as open", () => {
    expect(find("GPT-Ada")?.access).toBe("limited");
    expect(find("Gemini Helium")).toMatchObject({ access: "open", vendor: "Google" });
  });

  it("reads quoted cells and the scale's anchor, which has no interval", () => {
    expect(find("Mistral 5 Flash")?.vendor).toBe("Mistral");
    expect(find("GPT-5")).toMatchObject({ score: 150, lo: null, hi: null });
  });

  it.each([
    ["a missing column", epochCsv(EPOCH_ROWS, EPOCH_HEADER.replace("eci_ci_low", "low")), /column "eci_ci_low" is missing/],
    ["too few rows", [EPOCH_HEADER, ...EPOCH_ROWS].join("\n"), /only 6 rows/],
    ["no Gemini model", epochCsv(EPOCH_ROWS.filter((row) => !row.startsWith("Gemini"))), /no row for any Gemini model/],
    ["a score that is text", epochCsv([...EPOCH_ROWS, EPOCH_ROWS[1].replace("176.46", "n/a")]), /is not a number/],
    ["a score outside its interval", epochCsv([...EPOCH_ROWS, EPOCH_ROWS[1].replace("176.46", "190")]), /outside its own interval/],
    ["an error page", "<!doctype html><html></html>", /is missing/],
    // Counted as open, GPT-Ada would lead the page although nobody can buy it.
    ["a reworded access value", epochCsv().replace("Limited access", "Restricted access"), /access "Restricted access" of GPT-Ada/],
  ])("refuses %s", (_, csv, message) => {
    expect(() => parseEpoch(csv)).toThrow(message);
  });
});

describe("parseArena", () => {
  it("keeps each model's best setting and the board's own date", () => {
    const { asOf, readings } = parseArena("arena_web", WEB_ROWS);

    expect(asOf).toBe("2026-12-29");
    expect(readings[0].model).toBe("GPT-6.3 Astra");
    expect(readings.filter((reading) => reading.model === "Claude Opus 5.6")).toEqual([
      { model: "Claude Opus 5.6", vendor: "Anthropic", score: 1913.8, lo: 1897.6, hi: 1930, effort: "Max", access: "open", costPerTask: null },
    ]);
  });

  const AGENT_ROWS = WEB_ROWS.slice(0, 41).map(({ rating: _r, rating_lower: _l, rating_upper: _u, ...row }, index) => {
    const score = 0.3416 - index / 1000;
    return { ...row, score, score_ci_lower: score - 0.02, score_ci_upper: 0.4, cost_per_task_p50: 11.0897 - index / 10 };
  });

  it("reads the agent board's own columns, with the cost of the setting that scored best", () => {
    const { readings } = parseArena("arena_agent", AGENT_ROWS);

    expect(readings[0]).toMatchObject({ score: 0.3416, lo: 0.3216, hi: 0.4, costPerTask: 11.09 });
    expect(readings.find((reading) => reading.model === "Claude Opus 5.6")).toMatchObject({ effort: "High", costPerTask: 10.99 });
  });

  it("accepts an agent row without a cost, but not a board without the column", () => {
    const [first, ...others] = AGENT_ROWS;
    expect(parseArena("arena_agent", [{ ...first, cost_per_task_p50: null }, ...others]).readings[0].costPerTask).toBeNull();

    const withoutColumn = AGENT_ROWS.map(({ cost_per_task_p50: _cost, ...row }) => row);
    expect(() => parseArena("arena_agent", withoutColumn)).toThrow(/cost_per_task_p50/);
  });

  it.each([
    ["a renamed score column", WEB_ROWS.map(({ rating, ...row }) => ({ ...row, elo: rating })), /rating of GPT-6.3 Astra \(Max\) is not a number/],
    ["a missing date", WEB_ROWS.map((row) => ({ ...row, leaderboard_publish_date: null })), /leaderboard_publish_date/],
    ["no overall rows", WEB_ROWS.map((row) => ({ ...row, category: "coding" })), /only 0 rows/],
  ])("refuses %s", (_, rows, message) => {
    expect(() => parseArena("arena_web", rows)).toThrow(message);
  });
});

describe("parseLiveBench", () => {
  const parse = (csv = LIVEBENCH_TABLE) => parseLiveBench(csv, effortSettings(LIVEBENCH_BUNDLE));

  it("reads the coding suite and the setting from the site's script", () => {
    expect(parse()[0]).toEqual({
      model: "GPT-6.3 Astra", vendor: "OpenAI", score: 88.6, lo: null, hi: null, effort: "Max", access: "open", costPerTask: null,
    });
    expect(parse().find((reading) => reading.model === "Gemini 4 Neon")).toMatchObject({ score: 79, effort: "xHigh" });
  });

  it("leaves the setting empty when the script names none", () => {
    expect(parse().find((reading) => reading.model === "Ergo 1.0")?.effort).toBeNull();
    expect(parseLiveBench(LIVEBENCH_TABLE, effortSettings("redesigned")).every((reading) => reading.effort === null)).toBe(true);
  });

  it("leaves out a model without a coding score", () => {
    for (const blank of ["", "n/a"]) {
      const csv = LIVEBENCH_TABLE.replace("ergo-1.0,43.9,87.7,65.6", `ergo-1.0,43.9,87.7,${blank}`);
      expect(parse(csv).map((reading) => reading.model)).not.toContain("Ergo 1.0");
    }
  });

  it.each([
    ["a renamed coding column", LIVEBENCH_TABLE.replace("coding", "code"), /"coding" is missing/],
    ["a score above 100", LIVEBENCH_TABLE.replace("88.6", "886"), /coding score of gpt-6.3-astra is 886/],
    // The table is alphabetical, so half a file loses GPT, Grok and everyone after.
    ["a table cut short", LIVEBENCH_TABLE.split("\n").slice(0, 17).join("\n"), /only 16 rows/],
  ])("refuses %s", (_, csv, message) => {
    expect(() => parse(csv)).toThrow(message);
  });
});

describe("newestRelease", () => {
  const BUNDLE = 'on="claude-opus-4-5-20251101",Yt=["20261014","20261025","20261106","20261216"],Jt=["2024-06-24"]';

  it("reads the release list and skips ids inside model names", () => {
    expect(newestRelease(BUNDLE, "2027-01-01")).toBe("20261216");
  });

  it("ignores a release dated in the future, and finds nothing in an unknown bundle", () => {
    expect(newestRelease(BUNDLE, "2026-12-01")).toBe("20261106");
    expect(newestRelease("var a=1", "2027-01-01")).toBeNull();
  });
});

describe("parsePrices", () => {
  const find = (model: string) => parsePrices(priceList()).find((price) => price.model === model);

  it("takes the maker's own price", () => {
    expect(find("Claude Opus 5.6")).toEqual({
      model: "Claude Opus 5.6", vendor: "Anthropic", priceIn: 4, priceOut: 20, contextTokens: 1_000_000, releasedOn: "2026-12-21",
    });
    expect(find("Qwen 4 Max")?.vendor).toBe("Alibaba");
    expect(find("Kimi K3.1 Pro")).toBeUndefined();
  });

  it("uses the same names as the boards", () => {
    expect(find("Muse Wonder 1.0")?.priceIn).toBe(4);
  });

  it("prefers the current build over a deprecated one", () => {
    expect(find("DeepSeek V4.1 Flash")?.priceIn).toBe(0.15);
  });

  it("skips pointers, image models and embeddings", () => {
    const models = parsePrices(priceList()).map((price) => price.model);
    expect(models.filter((model) => /Flash$|Banana|Embedding/i.test(model))).toEqual(["DeepSeek V4.1 Flash"]);
  });

  it("refuses a list without one of the tracked vendors", () => {
    expect(() => parsePrices(priceList({ xai: [] }))).toThrow(/no priced models under xai/);
  });
});

describe("loadSource", () => {
  const context = { today: "2027-01-01", lastVersion: null };
  const file = (text: string, modifiedOn: string | null = null) => ({ text, modifiedOn });

  function liveBenchSite(page: string) {
    return vi.fn(async (url: string) => {
      if (url.endsWith(".js")) {
        return file(LIVEBENCH_BUNDLE);
      }
      return url.endsWith("table.csv") ? file(LIVEBENCH_TABLE, "2026-12-31") : file(page);
    });
  }

  it("finds LiveBench's release id in the site's script", async () => {
    const fetchFile = liveBenchSite('<script defer="defer" src="./static/js/main.588c6e20.js"></script>');
    const result = await loadSource("livebench", fetchFile, context);

    expect(fetchFile).toHaveBeenCalledWith("https://livebench.ai/static/js/main.588c6e20.js");
    expect(fetchFile).toHaveBeenCalledWith("https://livebench.ai/data/20261230/table.csv");
    expect(result).toMatchObject({ version: "20261230", asOf: "2026-12-31", warning: null });
    expect(result.readings[0]).toMatchObject({ model: "GPT-6.3 Astra", effort: "Max" });
  });

  it("falls back to the last good release, and says so", async () => {
    const fetchFile = liveBenchSite("<p>redesigned</p>");
    const result = await loadSource("livebench", fetchFile, { ...context, lastVersion: "20261228" });

    expect(fetchFile).toHaveBeenCalledWith("https://livebench.ai/data/20261228/table.csv");
    expect(result.warning).toMatch(/release not found .* used 20261228/);
    expect((await loadSource("livebench", fetchFile, context)).version).toBe("20261216");
  });

  it("warns when the settings vanish from LiveBench's script but the release doesn't", async () => {
    const fetchFile = vi.fn(async (url: string) => {
      if (url.endsWith(".js")) {
        return file(LIVEBENCH_BUNDLE.replace(/effort:/g, "level:"));
      }
      return url.endsWith("table.csv") ? file(LIVEBENCH_TABLE) : file('<script src="./static/js/main.588c6e20.js"></script>');
    });
    const result = await loadSource("livebench", fetchFile, context);

    expect(result.version).toBe("20261230");
    expect(result.warning).toBe("livebench: no effort settings in the site's script");
  });

  function arenaServer(rows: Record<string, unknown>[], total = rows.length) {
    return async (url: string) => {
      const offset = Number(new URL(url).searchParams.get("offset"));
      return file(JSON.stringify({ rows: rows.slice(offset, offset + 100).map((row) => ({ row })), num_rows_total: total, partial: false }));
    };
  }

  it("reads every page of an Arena board", async () => {
    const result = await loadSource("arena_web", arenaServer(WEB_ROWS), context);
    expect(result.readings.map((reading) => reading.model)).toContain("Old 190");
    expect(result.asOf).toBe("2026-12-29");
  });

  it("refuses an Arena board that stops short", async () => {
    await expect(loadSource("arena_web", arenaServer(WEB_ROWS, 437), context)).rejects.toThrow("got 204 of 437 rows");
  });

  // The platform ends a run at 400 s, and a run that is cut off records nothing.
  it("gives up on a slow host while there is time to record it", async () => {
    vi.useFakeTimers();
    try {
      const pages = arenaServer(range(500).map((n) => webRow(`Old ${n}`, "lmsys", 1000 - n, 5)));
      const slowServer = vi.fn(async (url: string) => {
        vi.setSystemTime(Date.now() + 90_000);
        return pages(url);
      });
      await expect(loadSource("arena_chat", slowServer, context)).rejects.toThrow("arena_chat: still loading after 240 s");
      expect(slowServer).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("names a maker whose prices disappeared", async () => {
    const prices = (json: string) => loadSource("prices", async () => file(json), context);

    expect((await prices(priceList(EVERY_MAKER))).warning).toBeNull();
    expect((await prices(priceList({ ...EVERY_MAKER, zai: [], meta: [] }))).warning).toBe("prices: no priced models under meta, zai");
  });
});

describe("refuseShrunk", () => {
  const stored = { readings: range(50) };

  it("refuses a file that lost more than a fifth of its models", () => {
    expect(() => refuseShrunk("livebench", range(39), stored)).toThrow("livebench: only 39 models, the stored copy has 50");
    expect(() => refuseShrunk("livebench", range(40), stored)).not.toThrow();
    expect(() => refuseShrunk("livebench", range(1), null)).not.toThrow();
  });
});

describe("asOfFor", () => {
  const readings = parsePrices(priceList());
  const result: SourceResult = { readings, asOf: "2027-01-02", dating: "seen", version: null, warning: null };
  // Postgres returns jsonb keys in its own order.
  const fromDatabase = readings.map((price) => Object.fromEntries(Object.entries(price).reverse()));

  it("keeps the first day a source's data appeared", () => {
    expect(asOfFor(result, { as_of: "2026-12-20", readings: fromDatabase })).toBe("2026-12-20");
    expect(asOfFor(result, { as_of: "2026-12-20", readings: fromDatabase.slice(1) })).toBe("2027-01-02");
    expect(asOfFor(result, null)).toBe("2027-01-02");
  });

  it("trusts a source that dates its own data", () => {
    expect(asOfFor({ ...result, dating: "published" }, { as_of: "2026-12-20", readings: fromDatabase })).toBe("2027-01-02");
  });
});

describe("fetchSourceFile", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function fetchWith(...responses: (() => Response)[]) {
    const fetchMock = vi.fn(async () => responses[Math.min(fetchMock.mock.calls.length, responses.length) - 1]());
    vi.stubGlobal("fetch", fetchMock);
    const outcome = fetchSourceFile("https://x.co/f?key=1").catch((error: Error) => error.message);
    await vi.runAllTimersAsync();
    return { outcome: await outcome, calls: fetchMock.mock.calls as unknown as [string, RequestInit][] };
  }

  it("retries a busy host, always with a time limit", async () => {
    const { outcome, calls } = await fetchWith(
      () => new Response("loading", { status: 500 }),
      () => new Response("ok", { headers: { "last-modified": "Wed, 30 Dec 2026 04:28:48 GMT" } }),
    );
    expect(outcome).toEqual({ text: "ok", modifiedOn: "2026-12-30" });
    expect(calls).toHaveLength(2);
    expect(calls.every(([, init]) => init.signal instanceof AbortSignal)).toBe(true);
  });

  it("gives up at once on a missing file", async () => {
    const { outcome, calls } = await fetchWith(() => new Response("", { status: 404 }));
    expect(outcome).toBe("GET https://x.co/f failed: HTTP 404");
    expect(calls).toHaveLength(1);
  });
});

describe("sync-model-rankings", () => {
  const SERVICE_ROLE_KEY = "service-role-key";
  let client: ReturnType<typeof fakeSupabase>;
  let handler: (req: Request) => Promise<Response>;

  beforeEach(() => {
    vi.resetModules();
    vi.doMock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => client }));
    vi.stubGlobal("Deno", {
      env: { get: (name: string) => ({ SUPABASE_URL: "https://p.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY })[name] },
      serve: (h: typeof handler) => {
        handler = h;
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("https://esm.sh/@supabase/supabase-js@2.45.4");
  });

  // Every source answers except the ones listed as down.
  function stubSources(down: string[] = []) {
    vi.stubGlobal("fetch", vi.fn(async (input: string) => {
      const url = new URL(input);
      if (down.includes(url.host)) {
        return new Response("gone", { status: 404 });
      }
      if (url.host === "epoch.ai") {
        return new Response(epochCsv());
      }
      if (url.host === "models.dev") {
        return new Response(priceList());
      }
      if (url.host === "livebench.ai") {
        return new Response(url.pathname.endsWith("table.csv") ? LIVEBENCH_TABLE : "<html></html>");
      }
      const offset = Number(url.searchParams.get("offset"));
      const older = range(200).map((n) => webRow(`Older ${n}`, "lmsys", 700 - n, 5));
      const rows = [...WEB_ROWS, ...older].map((row) => ({
        ...row, score: row.rating, score_ci_lower: row.rating_lower, score_ci_upper: row.rating_upper, cost_per_task_p50: 1,
      }));
      return new Response(JSON.stringify({ rows: rows.slice(offset, offset + 100).map((row) => ({ row })), num_rows_total: rows.length }));
    }));
  }

  async function run(body: unknown, headers: Record<string, string> = { Authorization: `Bearer ${SERVICE_ROLE_KEY}` }) {
    await import("../../supabase/functions/sync-model-rankings/index");
    return handler(new Request("https://p.supabase.co/functions/v1/sync-model-rankings", {
      method: "POST", headers, body: JSON.stringify(body),
    }));
  }

  function setClient(respond: (query: FakeQuery) => FakeResult | undefined = () => ({ data: [] })) {
    client = fakeSupabase(respond);
  }
  const writes = (table: string) =>
    client.queries.filter((query) => query.table === table && query.action !== "select").map((query) => query.values as Record<string, unknown>);

  it("refuses a caller without the scheduler token", async () => {
    setClient();
    stubSources();
    const response = await run({ scheduler: "pg_cron", pipeline: "sync-model-rankings" }, { Authorization: "Bearer anon" });

    expect(response.status).toBe(403);
    expect(client.queries).toHaveLength(0);
  });

  it("stores all six sources", async () => {
    setClient();
    stubSources();
    const summary = await (await run({})).json();

    expect(summary).toMatchObject({ status: "success", dry_run: false });
    expect(summary.codeVersion).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
    expect(writes("ranking_boards").map((row) => row.board).sort()).toEqual([...RANKING_SOURCES].sort());
  });

  it("keeps a failed source's readings and logs the reason", async () => {
    const stored = [{ board: "epoch", as_of: "2026-12-20", readings: [{ model: "Claude Opus 5.6" }], source_version: null }];
    setClient((query) => (query.action === "select" ? { data: stored } : undefined));
    stubSources(["epoch.ai"]);
    const summary = await (await run({})).json();

    const message = "GET https://epoch.ai/data/eci_scores.csv failed: HTTP 404";
    expect(summary.status).toBe("partial");
    expect(summary.sources[0]).toMatchObject({ board: "epoch", status: "failed", as_of: "2026-12-20", models: 1, error: message });
    expect(writes("ranking_boards").find((row) => row.board === "epoch")).toEqual({ board: "epoch", last_error: message });
    expect(writes("ranking_boards")).toHaveLength(RANKING_SOURCES.length);
    expect(writes("error_log")).toContainEqual({
      function_name: "sync-model-rankings", error_message: message, context: "source failed: epoch",
    });
  });

  it("keeps the stored readings when a source shrinks", async () => {
    const stored = [{ board: "livebench", as_of: "2026-12-20", readings: range(60), source_version: "20261216" }];
    setClient((query) => (query.action === "select" ? { data: stored } : undefined));
    stubSources();
    const summary = await (await run({})).json();

    const message = "livebench: only 25 models, the stored copy has 60";
    expect(summary.sources.find((report: { board: string }) => report.board === "livebench")).toMatchObject({
      status: "failed", as_of: "2026-12-20", models: 60, error: message,
    });
    expect(writes("ranking_boards").find((row) => row.board === "livebench")).toEqual({ board: "livebench", last_error: message });
  });

  it("writes nothing on a dry run", async () => {
    setClient();
    stubSources(["models.dev"]);
    const summary = await (await run({ dry_run: true })).json();

    expect(summary).toMatchObject({ status: "partial", dry_run: true });
    expect(client.queries.every((query) => query.action === "select")).toBe(true);
  });
});

describe("the committed snapshot", () => {
  it("holds every source, best first", () => {
    expect(RANKINGS_SNAPSHOT.map((row) => row.board)).toEqual(RANKING_SOURCES);
    for (const row of RANKINGS_SNAPSHOT) {
      if (row.board === "prices") {
        continue;
      }
      const scores = row.readings.map((reading) => reading.score);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
    }
  });

  it("names a cost per task on the agent board only", () => {
    for (const row of RANKINGS_SNAPSHOT) {
      if (row.board !== "prices") {
        expect(row.readings.some((reading) => reading.costPerTask !== null)).toBe(row.board === "arena_agent");
      }
    }
  });

  // models.dev is MIT licensed: its notice has to travel with the prices.
  it("carries the models.dev licence notice", () => {
    const [header] = snapshotText.split("import type");
    const text = header.replace(/\n\/\/ ?/g, " ");
    expect(text).toContain("Copyright (c) 2025 models.dev");
    expect(text).toContain("The above copyright notice and this permission notice shall be included in all copies");
    expect(text).toContain("WITHOUT WARRANTY OF ANY KIND");
  });

  it("has a catalog entry for every board", () => {
    expect(RANKING_BOARDS.map((board) => board.key)).toEqual(RANKING_SOURCES.filter((source) => source !== "prices"));
  });
});
