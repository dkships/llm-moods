/**
 * The rules behind Top models: which models are shown, who leads each job, and
 * every sentence written from those answers. The table, the price chart, Home,
 * the model pages and Compare all read these functions, so a picture and the
 * words next to it can't disagree.
 *
 * No React and relative imports only, because scripts/ runs it under Node.
 * Nothing here reads the clock: the caller passes today's date.
 */

import { AUTHOR_NAME } from "../data/author";
import { RANKING_BOARDS, type BoardReading, type ModelPrice, type RankingBoard, type RankingRow } from "../data/rankings";
import type { ShipSenseGeneration, ShipSenseModelRow, ShipSenseRunMeta } from "../data/ship-sense";
import { TRACKED_MODELS } from "../data/tracked-models";
import type { ModelLaunch, ModelSlug } from "../data/vendor-events";
import { canonicalModel, RANKING_SOURCES } from "../../supabase/functions/_shared/model-rankings";
import { formatDate } from "./format-date";

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

/** One column of scores: a public board, or Ship Sense. */
export type JobKey = RankingBoard | "ship_sense";
export type SortKey = JobKey | "price";

export interface JobReading {
  score: number;
  /** 95% interval; null when the source gives none. Never scaled here. */
  lo: number | null;
  hi: number | null;
  effort: string | null;
  /** Median US dollars for one Arena agent task; null on every other board. */
  costPerTask: number | null;
  /** The places Ship Sense's paired tests can't rule out. Only that board has them. */
  ranks?: RankRange;
}

export interface RankRange {
  lo: number;
  hi: number;
}

export interface RankedModel {
  model: string;
  vendor: string;
  readings: Partial<Record<JobKey, JobReading>>;
  price: ModelPrice | null;
}

export interface Rankings {
  today: string;
  /** Every model the page lists, best at General ability first. */
  models: RankedModel[];
  /** The day each column's data is from. */
  dates: Partial<Record<SortKey, string>>;
  /** "GPT-7 came out on Jan 3. These boards haven't scored it yet." */
  launchLines: string[];
  /** "Not open to everyone: GPT-Ada and Grok 5.", and whether one outscores every listed model. */
  notOpenLine: string | null;
}

export interface ShipSenseInput {
  asOf: string;
  lineup: Pick<ShipSenseModelRow, "label" | "score" | "lo" | "hi" | "rankLo" | "rankHi">[];
  /** Old model and the one that took its place, in Ship Sense's own labels. */
  successions: [string, string][];
}

export interface RankingsInput {
  boards: RankingRow[];
  shipSense: ShipSenseInput;
  launches: ModelLaunch[];
  /** ISO date. */
  today: string;
}

/** A model with its place in one column; equal scores share a place. */
export interface PlacedModel {
  model: RankedModel;
  /** Null when the column has nothing for this model. */
  place: number | null;
}

/**
 * clear: one leader. close: two or more too close to call. The rest give no
 * answer. stale: the data is too old. no_margin: the source publishes no margin
 * of error. too_few: under two models have a score.
 */
export type AnswerState = "clear" | "close" | "stale" | "no_margin" | "too_few";

export interface JobAnswer {
  job: JobKey;
  state: AnswerState;
  asOf: string | null;
  /** The leader, then everyone too close to it to call. Empty when there is no answer. */
  level: RankedModel[];
  /** The best model that is clearly behind. */
  runnerUp: RankedModel | null;
  /** The lowest-priced of `level`; several when they cost the same. */
  cheapest: RankedModel[];
}

// ---------------------------------------------------------------------------
// Names and limits
// ---------------------------------------------------------------------------

/** Jobs that get an answer, in page order. */
export const BEST_FOR_JOBS: JobKey[] = ["epoch", "arena_web", "arena_agent", "arena_chat", "ship_sense"];
/** Table columns, in page order. */
export const COLUMN_ORDER: SortKey[] = [...BEST_FOR_JOBS, "livebench", "price"];

const BOARDS = RANKING_BOARDS.map(({ key }) => key);
const SOURCE_NAMES: Record<JobKey, string> = {
  epoch: "Epoch",
  arena_web: "Arena",
  arena_agent: "Arena",
  arena_chat: "Arena",
  livebench: "LiveBench",
  ship_sense: "Ship Sense",
};

// The four companies this site follows, by the name of their chatbot.
const VENDOR_OF: Record<ModelSlug, string> = {
  claude: "Anthropic",
  chatgpt: "OpenAI",
  gemini: "Google",
  grok: "xAI",
};
const TRACKED_VENDORS = Object.values(VENDOR_OF);

/**
 * Successors a version number can't show, because the line changed its name.
 * Ship Sense's own succession list covers most of these. An entry here is for
 * one it doesn't have, or doesn't have yet.
 */
const RENAMED_LINES: [string, string][] = [
  ["GPT-5.5", "GPT-6.3 Astra"],
  ["Gemini 4 Hydrogen", "Gemini Helium"],
];

const MIN_BOARDS = 2;
// A newer version on this many boards replaces the old one, even if the old one is on more.
const ENOUGH_BOARDS = 3;
const TOP_OF_BOARD = 25;
const FIRST_ROWS = 12;

const STALE_AFTER_DAYS = 45;
const LAUNCH_DAYS = 60;
const LIMITED_DAYS = 365;
const MAX_LIMITED = 3;

// 100 cases reliably show a gap of about this size. Only used for a Ship Sense
// board that comes without rank ranges.
const SHIP_SENSE_CLOSE_POINTS = 4;
// 97.1 - 93.1 is a hair off 4 in floating point.
const ROUNDING_SLACK = 1e-9;

const LOW_BUDGET = 5;
// More level models than this are counted, not named.
const MAX_NAMED_LEVEL = 2;
const MS_PER_DAY = 86_400_000;

// Lowest first. Anything else ("Thinking") can't be placed, so it is never compared.
const EFFORT_ORDER = ["Minimal", "Low", "Medium", "High", "xHigh", "Max"];

const SMALL_NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

export function jobLabel(key: SortKey): string {
  if (key === "ship_sense") {
    return "Product judgment";
  }
  return RANKING_BOARDS.find((board) => board.key === key)?.label ?? "Price";
}

// ---------------------------------------------------------------------------
// Plain-text helpers
// ---------------------------------------------------------------------------

function inWords(count: number): string {
  return SMALL_NUMBERS[count] ?? String(count);
}

/** ["A", "B", "C"] -> "A, B and C". */
export function joinNames(names: string[], joiner: "and" | "or" = "and"): string {
  if (names.length < 2) {
    return names.join("");
  }
  return `${names.slice(0, -1).join(", ")} ${joiner} ${names[names.length - 1]}`;
}

// "agent work, and chat and writing": the comma keeps a job with "and" in it whole.
function joinJobs(jobs: JobKey[]): string {
  const names = jobs.map((job) => jobLabel(job).toLowerCase());
  const last = names.pop() ?? "";
  if (names.length === 0) {
    return last;
  }
  const needsComma = [...names, last].some((name) => name.includes(" and "));
  return `${names.join(", ")}${needsComma ? "," : ""} and ${last}`;
}

function sentenceCase(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function namesOf(models: RankedModel[]): string[] {
  return models.map(({ model }) => model);
}

function isLowBudget({ price }: RankedModel): boolean {
  return price !== null && price.priceOut < LOW_BUDGET;
}

const SCORE_DIGITS: Record<JobKey, number> = {
  epoch: 1, arena_web: 0, arena_agent: 3, arena_chat: 0, livebench: 1, ship_sense: 1,
};

/** A score the way its column prints it, with a real minus sign. */
export function formatScore(job: JobKey, score: number): string {
  const digits = SCORE_DIGITS[job];
  const text = Math.abs(score).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const isZero = Number(score.toFixed(digits)) === 0;
  return score < 0 && !isZero ? `\u2212${text}` : text;
}

/** 20 -> "$20", 0.6 -> "$0.60", 0.075 -> "$0.075", 1.413 -> "$1.41". */
export function formatPrice(dollars: number): string {
  if (Number.isInteger(dollars)) {
    return `$${dollars}`;
  }
  const cents = dollars.toFixed(2);
  // Part of a cent only matters in a price under a dollar.
  return `$${Number(cents) === dollars || dollars > 1 ? cents : Number(dollars.toFixed(4))}`;
}

/** "$4 in and $20 out", per million tokens. */
export function formatPricePair({ priceIn, priceOut }: ModelPrice): string {
  return `${formatPrice(priceIn)} in and ${formatPrice(priceOut)} out`;
}

/** 11.09 -> "about $11 a task", 2.45 -> "about $2.50 a task". */
export function formatTaskCost(dollars: number): string {
  if (dollars >= 10) {
    return `about $${Math.round(dollars)} a task`;
  }
  const step = dollars >= 1 ? 10 : 100;
  const rounded = Math.round(dollars * step) / step;
  return rounded === 0 ? "under $0.01 a task" : `about ${formatPrice(rounded)} a task`;
}

// "Dec 31": only for dates recent enough not to need a year.
function monthAndDay(iso: string): string {
  return formatDate(iso, "short").split(",")[0];
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / MS_PER_DAY);
}

// ---------------------------------------------------------------------------
// Board rows: checking them, and picking the newer copy
// ---------------------------------------------------------------------------

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function isUsableRow(value: unknown): value is RankingRow {
  const row = value as RankingRow | null;
  if (!row || !RANKING_SOURCES.includes(row.board) || !ISO_DAY.test(row.as_of) || Number.isNaN(Date.parse(row.fetched_at))) {
    return false;
  }
  if (!Array.isArray(row.readings) || row.readings.length === 0) {
    return false;
  }
  return (row.readings as unknown[]).every((reading) => {
    const { model, vendor, score, lo, hi, effort, access, costPerTask, priceIn, priceOut } = (reading ?? {}) as Partial<BoardReading & ModelPrice>;
    if (typeof model !== "string" || typeof vendor !== "string") {
      return false;
    }
    if (row.board === "prices") {
      return [priceIn, priceOut].every((number) => Number.isFinite(number));
    }
    // Live rows are plain JSON, so a missing field can be absent instead of null.
    const areNumbersOrMissing = [lo, hi, costPerTask].every((value) => (value ?? null) === null || Number.isFinite(value));
    const isEffort = (effort ?? null) === null || typeof effort === "string";
    return Number.isFinite(score) && areNumbersOrMissing && isEffort && (access === "open" || access === "limited");
  });
}

function isOlder(row: RankingRow, than: RankingRow): boolean {
  if (row.as_of !== than.as_of) {
    return row.as_of < than.as_of;
  }
  return Date.parse(row.fetched_at) < Date.parse(than.fetched_at);
}

/** The newer copy of each board. Anything unusable in `incoming` is ignored. */
export function mergeBoards(current: RankingRow[], incoming: unknown): RankingRow[] {
  const usable = Array.isArray(incoming) ? incoming.filter(isUsableRow) : [];
  return RANKING_SOURCES.flatMap((board) => {
    const held = current.find((row) => row.board === board);
    const fresh = usable.find((row) => row.board === board);
    if (!fresh || (held && isOlder(fresh, held))) {
      return held ?? [];
    }
    return fresh;
  });
}

/** Boards whose data in `next` is from an earlier day than in `committed`. */
export function olderBoards(committed: RankingRow[], next: RankingRow[]): string[] {
  return next
    .filter((row) => committed.some((held) => held.board === row.board && row.as_of < held.as_of))
    .map((row) => row.board);
}

/** The day a set of rows was fetched. The first render uses it instead of the clock. */
export function fetchedDay(rows: RankingRow[]): string {
  return rows.map((row) => row.fetched_at.slice(0, 10)).sort().pop() ?? "";
}

/** A Ship Sense row's range of places, when its board has them. */
export function rankRange({ rankLo, rankHi }: Pick<ShipSenseModelRow, "rankLo" | "rankHi">): RankRange | undefined {
  return rankLo === undefined || rankHi === undefined ? undefined : { lo: rankLo, hi: rankHi };
}

/** What Top models needs from the Ship Sense snapshot. */
export function shipSenseInput(
  run: ShipSenseRunMeta,
  lineup: ShipSenseModelRow[],
  generations: ShipSenseGeneration[],
): ShipSenseInput {
  return {
    asOf: run.scoringDates[run.scoringDates.length - 1]?.date ?? run.runDate,
    lineup,
    successions: [
      ...Object.entries(run.replacedBy ?? {}),
      ...generations.map(({ prevLabel, currLabel }): [string, string] => [prevLabel, currLabel]),
    ],
  };
}

// ---------------------------------------------------------------------------
// Which models are shown
// ---------------------------------------------------------------------------

/** A model before the page rules are applied. */
interface Candidate extends RankedModel {
  boardCount: number;
  /** Best place on any one public board, counting only models anyone can use. */
  bestPlace: number;
  isLimited: boolean;
}

// The first number that isn't a parameter count: 6.3, K3.2 and V4.1, but not 35B.
const VERSION = /\d+(?:\.\d+)?(?![\d.]*B\b)/;

// "GPT-6.3 Astra" -> line "gpt astra", version 6.3. A line's first release may
// carry no number ("Inkling Small", then "Inkling 2 Small"). Versions compare
// as decimals: xAI released Grok 4.20 before 4.3.
function readVersion(model: string): { line: string; version: number } {
  const version = model.match(VERSION)?.[0];
  const line = (version ? model.replace(version, " ") : model).toLowerCase();
  return { line: line.split(/[\s-]+/).filter(Boolean).join(" "), version: version ? Number(version) : 1 };
}

function collectCandidates({ boards, shipSense, launches }: RankingsInput): Candidate[] {
  const byModel = new Map<string, Candidate>();
  const limitedOnBoard = new Set<string>();

  for (const row of boards) {
    if (row.board === "prices") {
      continue;
    }
    const open = row.readings.filter(({ access }) => access === "open").sort((a, b) => b.score - a.score);
    for (const reading of row.readings) {
      const { model, vendor, access, score, lo, hi, effort } = reading;
      const entry = byModel.get(model)
        ?? { model, vendor, readings: {}, price: null, boardCount: 0, bestPlace: Infinity, isLimited: false };
      byModel.set(model, entry);
      if (entry.readings[row.board]) {
        continue;
      }

      entry.vendor ||= vendor;
      entry.boardCount += 1;
      // Live rows are plain JSON, where a missing field is undefined, not null.
      entry.readings[row.board] = {
        score, lo: lo ?? null, hi: hi ?? null, effort: effort ?? null, costPerTask: reading.costPerTask ?? null,
      };
      if (access === "open") {
        entry.bestPlace = Math.min(entry.bestPlace, open.indexOf(reading) + 1);
      } else {
        limitedOnBoard.add(model);
      }
    }
  }

  for (const [index, row] of shipSense.lineup.entries()) {
    const { score, lo, hi } = row;
    const entry = byModel.get(canonicalModel(row.label).model);
    if (entry) {
      // Ship Sense counts as a board here, so its places match /benchmark.
      entry.bestPlace = Math.min(entry.bestPlace, index + 1);
      entry.readings.ship_sense = { score, lo, hi, effort: null, costPerTask: null, ranks: rankRange(row) };
    }
  }

  const prices = boards.find((row) => row.board === "prices")?.readings as ModelPrice[] | undefined;
  for (const price of prices ?? []) {
    const entry = byModel.get(price.model);
    if (entry) {
      entry.price = price;
    }
  }

  // Our own launch entry is checked by hand, so it settles who can use a model.
  const access = new Map(launches.map((launch) => [canonicalModel(launch.model).model, launch.access]));
  for (const entry of byModel.values()) {
    const known = access.get(entry.model);
    entry.isLimited = known ? known === "limited" : limitedOnBoard.has(entry.model);
  }
  return [...byModel.values()];
}

/**
 * Names that a newer model has taken over from. The newer one counts once it is
 * on enough boards to be listed itself: three, or as many as the old one.
 */
function findReplaced(candidates: Candidate[], shipSense: ShipSenseInput): Set<string> {
  const open = new Map(candidates.filter(({ isLimited }) => !isLimited).map((entry) => [entry.model, entry]));
  const byLine = new Map<string, Candidate[]>();
  for (const entry of open.values()) {
    const { line } = readVersion(entry.model);
    byLine.set(line, [...(byLine.get(line) ?? []), entry]);
  }

  const named = new Map<string, string[]>();
  for (const [from, to] of [...RENAMED_LINES, ...shipSense.successions]) {
    const old = canonicalModel(from).model;
    named.set(old, [...(named.get(old) ?? []), canonicalModel(to).model]);
  }

  const successorsOf = (model: string): string[] => {
    const { line, version } = readVersion(model);
    const newer = (byLine.get(line) ?? []).filter((entry) => readVersion(entry.model).version > version);
    return [...namesOf(newer), ...(named.get(model) ?? [])];
  };

  const isReplaced = (old: Candidate): boolean => {
    // Follow the chain: GPT-5.5 -> GPT-5.6 Sol -> GPT-6.2 Sol.
    const seen = new Set([old.model]);
    const queue = successorsOf(old.model);
    for (const name of queue) {
      if (seen.has(name)) {
        continue;
      }
      seen.add(name);
      const count = open.get(name)?.boardCount ?? 0;
      if (count >= ENOUGH_BOARDS || (count >= MIN_BOARDS && count >= old.boardCount)) {
        return true;
      }
      queue.push(...successorsOf(name));
    }
    return false;
  };

  return new Set(namesOf(candidates.filter(isReplaced)));
}

function isListed(entry: Candidate, hasPrices: boolean): boolean {
  // A followed company's old models fall off the price list long before the boards.
  const isStillSold = TRACKED_VENDORS.includes(entry.vendor) && (entry.price !== null || !hasPrices);
  const isRelevant = isStillSold || entry.bestPlace <= TOP_OF_BOARD;
  return !entry.isLimited && entry.boardCount >= MIN_BOARDS && isRelevant;
}

/** Joins the boards, prices and Ship Sense, and keeps the models worth listing. */
export function buildRankings(input: RankingsInput): Rankings {
  const candidates = collectCandidates(input);
  const replaced = findReplaced(candidates, input.shipSense);

  const hasPrices = candidates.some(({ price }) => price !== null);

  const models = candidates
    .filter((entry) => isListed(entry, hasPrices) && !replaced.has(entry.model))
    .map(({ model, vendor, readings, price }): RankedModel => ({ model, vendor, readings, price }))
    .sort(byColumn("epoch"));

  const dates: Rankings["dates"] = { ship_sense: input.shipSense.asOf };
  for (const row of input.boards) {
    dates[row.board === "prices" ? "price" : row.board] = row.as_of;
  }
  return {
    today: input.today,
    models,
    dates,
    launchLines: launchLines(candidates, replaced, input),
    notOpenLine: notOpenLine(candidates, models, input),
  };
}

// ---------------------------------------------------------------------------
// Lines under the table
// ---------------------------------------------------------------------------

function isWithin(iso: string, today: string, days: number): boolean {
  const age = daysBetween(iso, today);
  return age >= 0 && age <= days;
}

// New models that aren't in the table yet, and who has scored them so far.
function launchLines(candidates: Candidate[], replaced: Set<string>, { launches, shipSense, today }: RankingsInput): string[] {
  const shipSenseModels = new Set(shipSense.lineup.map(({ label }) => canonicalModel(label).model));
  const groups = new Map<string, { launchedOn: string; sources: string[]; models: string[] }>();

  for (const launch of launches) {
    const { model } = canonicalModel(launch.model);
    const entry = candidates.find((candidate) => candidate.model === model);
    const isNew = launch.access === "open" && isWithin(launch.launchedOn, today, LAUNCH_DAYS);
    if (!isNew || replaced.has(model) || (entry?.boardCount ?? 0) >= MIN_BOARDS) {
      continue;
    }

    const sources = BOARDS.filter((board) => entry?.readings[board]).map((board) => SOURCE_NAMES[board]);
    if (shipSenseModels.has(model)) {
      sources.push(SOURCE_NAMES.ship_sense);
    }
    // Models that came out together and stand in the same place share a line.
    const key = [launch.launchedOn, ...sources].join();
    const group = groups.get(key) ?? { launchedOn: launch.launchedOn, sources, models: [] };
    group.models.push(model);
    groups.set(key, group);
  }

  return [...groups.values()].map(({ launchedOn, sources, models }) => {
    const them = models.length === 1 ? "it" : "them";
    const status = sources.length === 0
      ? `These boards haven't scored ${them} yet.`
      : `Only ${joinNames(sources)} ${sources.length === 1 ? "has" : "have"} scored ${them} so far.`;
    return `${joinNames(models)} came out on ${monthAndDay(launchedOn)}. ${status}`;
  });
}

// Epoch tests some models the public can't use. Its rows carry no release date
// here, so one counts as recent when its score would put it near the top today.
function notOpenLine(candidates: Candidate[], listed: RankedModel[], { launches, today }: RankingsInput): string | null {
  const launchedOn = new Map(launches.map((launch) => [canonicalModel(launch.model).model, launch.launchedOn]));
  const openScores = candidates.filter((entry) => !entry.isLimited).map((entry) => entry.readings.epoch?.score ?? -Infinity);

  const onEpoch = candidates
    .filter((entry) => entry.isLimited && entry.readings.epoch)
    .filter(({ model, price, readings }) => {
      const released = launchedOn.get(model) ?? price?.releasedOn;
      if (released) {
        return isWithin(released, today, LIMITED_DAYS);
      }
      return openScores.filter((score) => score > readings.epoch!.score).length < TOP_OF_BOARD;
    })
    .sort(byColumn("epoch"))
    .slice(0, MAX_LIMITED);

  const launchedLimited = launches
    .filter(({ access, launchedOn: day }) => access === "limited" && isWithin(day, today, LIMITED_DAYS))
    .map((launch) => canonicalModel(launch.model).model);
  const names = [...new Set([...namesOf(onEpoch), ...launchedLimited])];
  return names.length > 0 ? `Not open to everyone: ${joinNames(names)}.${limitedLeadText(onEpoch, listed)}` : null;
}

// The page says which listed model scores highest, so a limited one above it is worth naming.
function limitedLeadText(limited: Candidate[], listed: RankedModel[]): string {
  const best = listed.find(({ readings }) => readings.epoch);
  const top = limited[0];
  if (!best || !top || top.readings.epoch!.score <= best.readings.epoch!.score) {
    return "";
  }

  const widest = widestMargin("epoch", listed.filter(({ readings }) => readings.epoch));
  const isClose = widest === null || isWithinMargin(top.readings.epoch!, best.readings.epoch!, widest);
  const score = formatScore("epoch", top.readings.epoch!.score);
  return ` ${top.model} scores higher on general ability (${score}) than any model here${isClose ? `, but its lead over ${best.model} is too close to call` : ""}.`;
}

// ---------------------------------------------------------------------------
// Sorting
// ---------------------------------------------------------------------------

// Best first; for price, cheapest output first and then cheapest input.
function sortValues(model: RankedModel, key: SortKey): number[] | null {
  if (key === "price") {
    return model.price && [model.price.priceOut, model.price.priceIn];
  }
  const reading = model.readings[key];
  return reading ? [-reading.score] : null;
}

// Models the column has nothing for go last, and names settle a draw.
function byColumn(key: SortKey): (a: RankedModel, b: RankedModel) => number {
  return (a, b) => {
    const [left, right] = [sortValues(a, key), sortValues(b, key)];
    if (!left || !right) {
      return Number(!left) - Number(!right) || a.model.localeCompare(b.model);
    }
    const difference = left.map((value, index) => value - right[index]).find((gap) => gap !== 0);
    return difference ?? a.model.localeCompare(b.model);
  };
}

/** Every listed model in one column's order, each with its real place. */
export function rankBy(rankings: Rankings, key: SortKey): PlacedModel[] {
  const sorted = [...rankings.models].sort(byColumn(key));
  const values = sorted.map((model) => sortValues(model, key)?.join() ?? null);
  return sorted.map((model, index) => ({
    model,
    place: values[index] === null ? null : values.indexOf(values[index]) + 1,
  }));
}

/** The short table: the first 12, then the best model of each followed company that isn't among them. */
export function firstView(rankings: Rankings, key: SortKey): PlacedModel[] {
  const placed = rankBy(rankings, key).filter(({ place }) => place !== null);
  const top = placed.slice(0, FIRST_ROWS);
  const missing = TRACKED_VENDORS
    .filter((vendor) => !top.some(({ model }) => model.vendor === vendor))
    .flatMap((vendor) => placed.find(({ model }) => model.vendor === vendor) ?? []);
  return [...top, ...missing.sort((a, b) => a.place! - b.place!)];
}

// ---------------------------------------------------------------------------
// The margin rule and the answers
// ---------------------------------------------------------------------------

function scoredModels(rankings: Rankings, job: JobKey): RankedModel[] {
  return rankings.models.filter(({ readings }) => readings[job]).sort(byColumn(job));
}

/**
 * True when `behind` is too close to `ahead` to call: the gap is no bigger than
 * both margins combined, each measured on the side that faces the other model.
 * A reading without a margin borrows the board's widest, so a missing margin
 * never makes a lead look clear.
 */
function isWithinMargin(ahead: JobReading, behind: JobReading, widest: number): boolean {
  const below = ahead.lo === null ? widest : ahead.score - ahead.lo;
  const above = behind.hi === null ? widest : behind.hi - behind.score;
  return ahead.score - behind.score <= Math.hypot(below, above) + ROUNDING_SLACK;
}

// Ship Sense runs every model on the same cases, so its paired tests separate
// closer scores than two margins can. A model is level with the leader while
// those tests can't rule it out as number 1.
function isLevelWithLeader(job: JobKey, leader: JobReading, reading: JobReading, widest: number): boolean {
  if (job !== "ship_sense") {
    return isWithinMargin(leader, reading, widest);
  }
  return reading.ranks
    ? reading.ranks.lo === 1
    : leader.score - reading.score <= SHIP_SENSE_CLOSE_POINTS + ROUNDING_SLACK;
}

/** unknown: the source doesn't settle this pair. */
type Gap = "clear" | "close" | "unknown";

// Any two models, the leader or not. On Ship Sense only rank ranges that don't
// touch say anything: where they overlap, the paired test may still pick one.
function gapBetween(job: JobKey, ahead: JobReading, behind: JobReading, widest: number): Gap {
  if (job !== "ship_sense") {
    return isWithinMargin(ahead, behind, widest) ? "close" : "clear";
  }
  return ahead.ranks && behind.ranks && behind.ranks.lo > ahead.ranks.hi ? "clear" : "unknown";
}

// Null when nothing on the board has a margin.
function widestMargin(job: JobKey, models: RankedModel[]): number | null {
  const margins = models.flatMap(({ readings }) => {
    const { score, lo, hi } = readings[job]!;
    return lo === null || hi === null ? [] : [score - lo, hi - score];
  });
  return margins.length > 0 ? Math.max(...margins) : null;
}

function isStale(rankings: Rankings, job: JobKey): boolean {
  const asOf = rankings.dates[job];
  return !asOf || daysBetween(asOf, rankings.today) > STALE_AFTER_DAYS;
}

function cheapestOf(models: RankedModel[]): RankedModel[] {
  const priced = models.filter(({ price }) => price).sort(byColumn("price"));
  const lowest = priced.length > 0 ? sortValues(priced[0], "price")!.join() : "";
  return priced.filter((model) => sortValues(model, "price")!.join() === lowest);
}

/** Who leads a job, and whether the lead is real. */
export function answerFor(rankings: Rankings, job: JobKey): JobAnswer {
  const scored = scoredModels(rankings, job);
  const widest = widestMargin(job, scored);
  const noAnswer = (state: AnswerState): JobAnswer =>
    ({ job, state, asOf: rankings.dates[job] ?? null, level: [], runnerUp: null, cheapest: [] });

  if (scored.length < 2) {
    return noAnswer("too_few");
  }
  if (isStale(rankings, job)) {
    return noAnswer("stale");
  }
  // LiveBench publishes no margin, so its column never names a best model.
  if (widest === null || !BEST_FOR_JOBS.includes(job)) {
    return noAnswer("no_margin");
  }

  const leader = scored[0].readings[job]!;
  const level = scored.filter(({ readings }) => isLevelWithLeader(job, leader, readings[job]!, widest));
  return {
    ...noAnswer(level.length === 1 ? "clear" : "close"),
    level,
    runnerUp: scored.find((model) => !level.includes(model)) ?? null,
    cheapest: cheapestOf(level),
  };
}

/** One shaded strip, in the column's own score units. */
export interface LevelBand {
  /** The lowest and highest score inside the strip. */
  low: number;
  high: number;
  /** Padding may reach this far and no further: halfway to the next model. Null when there is none. */
  lowLimit: number | null;
  highLimit: number | null;
}

/**
 * The strips that hold every model too close to the leader to call. Nearly
 * always one. A model with a wide margin can be level while a better-scoring,
 * tightly measured one is not; the strip then splits, so it never covers a
 * model that is clearly behind.
 */
export function levelBands(rankings: Rankings, job: JobKey): LevelBand[] {
  const { level } = answerFor(rankings, job);
  const bands: LevelBand[] = [];
  let current: LevelBand | null = null;
  let previous: number | null = null;

  for (const model of scoredModels(rankings, job)) {
    const { score } = model.readings[job]!;
    const halfway = previous === null ? null : (previous + score) / 2;
    previous = score;
    if (!level.includes(model)) {
      if (current) {
        current.lowLimit = halfway;
      }
      current = null;
      continue;
    }
    if (!current) {
      current = { low: score, high: score, lowLimit: null, highLimit: halfway };
      bands.push(current);
    }
    current.low = score;
  }
  return bands;
}

/** "GPT-6.3 Astra", "GPT-6.3 Astra or Claude Opus 5.6", "Claude Opus 5.6, level with six others". */
export function answerNames({ level }: JobAnswer): string {
  const names = namesOf(level);
  if (names.length <= 2) {
    return joinNames(names, "or");
  }
  return `${names[0]}, level with ${inWords(names.length - 1)} others`;
}

/** "A clear lead over GPT-6.3 Astra", "Too close to call", or why there is no answer. */
export function answerVerdict({ state, runnerUp, asOf, job }: JobAnswer): string {
  switch (state) {
    case "clear":
      return `A clear lead over ${runnerUp!.model}`;
    case "close":
      return "Too close to call";
    case "stale":
      return asOf ? `Last updated ${formatDate(asOf, "short")}` : "No date given";
    case "no_margin":
      return `${SOURCE_NAMES[job]} gives no margin of error`;
    case "too_few":
      return "Not enough scores yet";
  }
}

/** "$40" for a clear leader, "from $10" for the cheapest of several. Output tokens, per million. */
export function answerPrice({ state, cheapest }: JobAnswer): string | null {
  const price = cheapest[0]?.price;
  if (!price) {
    return null;
  }
  return `${state === "close" ? "from " : ""}${formatPrice(price.priceOut)}`;
}

/** "Claude Sonnet 5.6 and GPT-6.2 Sol, $2 in and $10 out". */
export function cheapestText({ cheapest }: JobAnswer): string | null {
  const price = cheapest[0]?.price;
  return price ? `${joinNames(namesOf(cheapest))}, ${formatPricePair(price)}` : null;
}

/** "about $11 a task": what the answer costs in practice, where the board measures it. */
export function answerTaskCost({ job, state, level }: JobAnswer): string | null {
  const costs = level.flatMap(({ readings }) => readings[job]?.costPerTask ?? []);
  if (costs.length === 0) {
    return null;
  }
  const text = formatTaskCost(Math.min(...costs));
  return state === "close" && text.startsWith("about") ? `from ${text}` : text;
}

// ---------------------------------------------------------------------------
// Sentences for the page
// ---------------------------------------------------------------------------

function groupByLeader(answers: JobAnswer[]): [string, JobKey[]][] {
  const jobsOf = new Map<string, JobKey[]>();
  for (const { level, job } of answers) {
    jobsOf.set(level[0].model, [...(jobsOf.get(level[0].model) ?? []), job]);
  }
  return [...jobsOf];
}

/** The line under the title: who leads what, and how many jobs nobody has won. */
export function leadSentence(rankings: Rankings): string {
  const answers = BEST_FOR_JOBS.map((job) => answerFor(rankings, job));
  const inState = (state: AnswerState) => answers.filter((answer) => answer.state === state);
  const [clear, close, stale] = [inState("clear"), inState("close"), inState("stale")];

  const sentences: string[] = [];
  if (clear.length > 0) {
    sentences.push(`${joinNames(groupByLeader(clear).map(([model, jobs]) => `${model} leads ${joinJobs(jobs)}`))}.`);
  }
  if (close.length === answers.length) {
    sentences.push(`All ${inWords(close.length)} jobs are too close to call.`);
  } else if (close.length > 2 && clear.length + close.length === answers.length) {
    sentences.push(`The other ${inWords(close.length)} jobs are too close to call.`);
  } else if (close.length > 0) {
    sentences.push(`${sentenceCase(joinJobs(close.map(({ job }) => job)))} ${close.length === 1 ? "is" : "are"} too close to call.`);
  }
  if (stale.length > 0) {
    sentences.push(`The scores for ${joinJobs(stale.map(({ job }) => job))} are too old to name a leader.`);
  }
  return sentences.join(" ") || "These boards haven't scored enough models yet.";
}

function effortRank(reading: JobReading | undefined): number {
  return EFFORT_ORDER.indexOf(reading?.effort?.split(",")[0] ?? "");
}

/**
 * Warns when a listed model's score comes from a weaker setting than the
 * leader's, though it has run at a stronger one on another board:
 * "Scored at Medium here, not at its highest setting: Claude Opus 5.6."
 * Boards keep only a model's best-scoring setting, so this doesn't claim that
 * no other setting was tried.
 */
export function effortLine(rankings: Rankings, job: JobKey, shown = firstView(rankings, job)): string | null {
  const leader = effortRank(scoredModels(rankings, job)[0]?.readings[job]);
  const bySetting = new Map<number, string[]>();

  for (const { model: { model, readings } } of shown) {
    const here = effortRank(readings[job]);
    const highest = Math.max(...Object.values(readings).map(effortRank));
    if (here >= 0 && here < leader && here < highest) {
      bySetting.set(here, [...(bySetting.get(here) ?? []), model]);
    }
  }

  const lines = [...bySetting]
    .sort(([a], [b]) => a - b)
    .map(([setting, names]) =>
      `Scored at ${EFFORT_ORDER[setting]} here, not at ${names.length === 1 ? "its" : "their"} highest setting: ${joinNames(names)}.`);
  return lines.length > 0 ? lines.join(" ") : null;
}

// ---------------------------------------------------------------------------
// Score against price
// ---------------------------------------------------------------------------

export interface Staircase {
  job: JobKey;
  /** Every model with a score and a price, cheapest first. */
  points: RankedModel[];
  /** The line: walking up in price, each model that beats everything cheaper. */
  steps: RankedModel[];
  /** The leader and everyone too close to it to call; empty when there is no answer. */
  level: RankedModel[];
  /** Models with a score that have no list price, so they aren't drawn. */
  unpriced: number;
  sentence: string;
}

/** The best score at each price, for the chart and the sentence above it. */
export function staircase(rankings: Rankings, job: JobKey): Staircase {
  const scored = scoredModels(rankings, job);
  const scoreOf = (model: RankedModel) => model.readings[job]!.score;
  const points = scored
    .filter(({ price }) => price)
    .sort((a, b) => a.price!.priceOut - b.price!.priceOut || scoreOf(b) - scoreOf(a));

  const steps: RankedModel[] = [];
  for (const model of points) {
    const last = steps[steps.length - 1];
    if (!last || scoreOf(model) > scoreOf(last)) {
      steps.push(model);
    }
  }

  const answer = answerFor(rankings, job);
  return {
    job,
    points,
    steps,
    level: answer.level,
    unpriced: scored.length - points.length,
    sentence: staircaseSentence(answer, scored),
  };
}

// The cheapest model that is level with the leader, by output price. Without a
// cheaper one, whoever else is level, so the lead never looks clear when it isn't.
function cheaperSentence(leader: RankedModel, { level }: JobAnswer, scored: RankedModel[]): { text: string; named: RankedModel[] } {
  const limit = leader.price?.priceOut ?? Infinity;
  const isCheaper = ({ price }: RankedModel) => price !== null && price.priceOut < limit;
  const rivals = level.filter(isCheaper);

  if (rivals.length > 0) {
    const lowest = Math.min(...rivals.map(({ price }) => price!.priceOut));
    const named = rivals.filter(({ price }) => price!.priceOut === lowest);
    const [cost, be] = named.length === 1 ? ["costs", "is"] : ["cost", "are"];
    return { text: `${joinNames(namesOf(named))} ${cost} ${formatPrice(lowest)} and ${be} too close to call.`, named };
  }
  const others = level.filter((entry) => entry !== leader);
  const unpriced = others.filter(({ price }) => price === null);
  if (leader.price !== null && unpriced.length > 0) {
    const [be, have] = unpriced.length === 1 ? ["is", "has"] : ["are", "have"];
    return { text: `${joinNames(namesOf(unpriced))} ${be} too close to call and ${have} no list price.`, named: unpriced };
  }

  const hasCheaper = leader.price !== null && scored.some(isCheaper);
  if (others.length === 0) {
    return { text: hasCheaper ? "Nothing cheaper matches it." : "", named: [] };
  }
  const who = others.length > MAX_NAMED_LEVEL
    ? `${sentenceCase(inWords(others.length))} others are`
    : `${joinNames(namesOf(others))} ${others.length === 1 ? "is" : "are"}`;
  return { text: `${who} too close to call${hasCheaper ? ", and nothing cheaper matches them" : ""}.`, named: others };
}

// "Under $5, the best score is GPT-6.1 Terra at $4.50, level with two others."
function budgetSentence(budget: RankedModel, { job }: JobAnswer, scored: RankedModel[]): string {
  const widest = widestMargin(job, scored);
  const level = widest === null ? [] : scored.filter((model) =>
    model !== budget && isLowBudget(model) && gapBetween(job, budget.readings[job]!, model.readings[job]!, widest) === "close");
  const others = level.length > 0 ? `, level with ${inWords(level.length)} ${level.length === 1 ? "other" : "others"}` : "";
  return `Under ${formatPrice(LOW_BUDGET)}, the best score is ${budget.model} at ${formatPrice(budget.price!.priceOut)}${others}.`;
}

function staircaseSentence(answer: JobAnswer, scored: RankedModel[]): string {
  if (answer.state === "too_few") {
    return scored.length === 0 ? "No model has a score here yet." : `Only ${scored[0].model} has a score here so far.`;
  }
  if (answer.state === "stale") {
    return answer.asOf
      ? `These scores are from ${formatDate(answer.asOf, "short")}, too old to name a leader.`
      : "These scores carry no date, so we don't name a leader.";
  }

  const leader = scored[0];
  const opening = leader.price
    ? `${leader.model} scores highest, at ${formatPrice(leader.price.priceOut)} per million output tokens.`
    : `${leader.model} scores highest and has no list price.`;
  const middle = answer.state === "no_margin"
    ? { text: `${SOURCE_NAMES[answer.job]} gives no margin of error, so small gaps may mean nothing.`, named: [] }
    : cheaperSentence(leader, answer, scored);

  const budget = scored.find(isLowBudget);
  const isNews = budget && budget !== leader && !middle.named.includes(budget);
  return [opening, middle.text, isNews && budgetSentence(budget, answer, scored)].filter(Boolean).join(" ");
}

// ---------------------------------------------------------------------------
// One followed company: model page and Compare
// ---------------------------------------------------------------------------

/** leads, close and trails are answers; unscored: none of its models are on the board; unknown: the board has no answer. */
export type StandingState = "leads" | "close" | "trails" | "unscored" | "unknown";

export interface VendorStanding {
  job: JobKey;
  state: StandingState;
  /** The company's best model in this column. */
  best: RankedModel | null;
  /** "Claude leads", "Too close to call", "Claude trails". */
  verdict: string;
  /** One line of evidence for the verdict. */
  detail: string;
}

function productName(slug: ModelSlug): string {
  return TRACKED_MODELS.find((model) => model.slug === slug)!.name;
}

/** The company's highest-scoring model in a column, General ability unless told otherwise. */
export function bestOfVendor(rankings: Rankings, slug: ModelSlug, job: JobKey = "epoch"): RankedModel | null {
  return scoredModels(rankings, job).find(({ vendor }) => vendor === VENDOR_OF[slug]) ?? null;
}

// Its best model beside the best of the others: "Gemini 4 Neon, Claude Opus 5.6 and five others".
function closeDetail(best: RankedModel, level: RankedModel[]): string {
  const rival = level.find(({ vendor }) => vendor !== best.vendor)!;
  const rest = level.length - 2;
  const names = [best.model, rival.model];
  return joinNames(rest > 0 ? [...names, `${inWords(rest)} ${rest === 1 ? "other" : "others"}`] : names);
}

function standingFor(rankings: Rankings, slug: ModelSlug, job: JobKey): VendorStanding {
  const name = productName(slug);
  const answer = answerFor(rankings, job);
  const { level } = answer;
  // A wider margin can put a lower scorer level with the leader.
  const best = level.find(({ vendor }) => vendor === VENDOR_OF[slug]) ?? bestOfVendor(rankings, slug, job);

  if (level.length === 0) {
    return { job, state: "unknown", best, verdict: "No answer", detail: `${answerVerdict(answer)}.` };
  }
  if (!best) {
    return { job, state: "unscored", best, verdict: "Not scored yet", detail: `No ${name} model has a score here.` };
  }
  if (level.every(({ vendor }) => vendor === best.vendor)) {
    return { job, state: "leads", best, verdict: `${name} leads`, detail: answerNames(answer) };
  }
  if (level.includes(best)) {
    return { job, state: "close", best, verdict: "Too close to call", detail: closeDetail(best, level) };
  }

  const ranked = rankBy(rankings, job).filter(({ place }) => place !== null);
  const place = ranked.find(({ model }) => model === best)!.place;
  const ahead = `${level[0].model} ${answer.state === "clear" ? "leads" : "scores highest"}`;
  return {
    job,
    state: "trails",
    best,
    verdict: `${name} trails`,
    detail: `${ahead}. ${best.model} is number ${place} of ${ranked.length}.`,
  };
}

/** Where one company leads, is too close to call, or trails: a row per job. */
export function vendorStandings(rankings: Rankings, slug: ModelSlug): VendorStanding[] {
  return BEST_FOR_JOBS.map((job) => standingFor(rankings, slug, job));
}

/** One Compare row: each company's best model in a column, which can differ from job to job. */
export interface PairRow {
  job: JobKey;
  first: RankedModel | null;
  second: RankedModel | null;
  /** "too close to call", "Claude clearly ahead"; null when the source doesn't settle it. */
  verdict: string | null;
}

function pairVerdict(rankings: Rankings, job: JobKey, slugs: [ModelSlug, ModelSlug], best: (RankedModel | null)[]): string | null {
  const [a, b] = best.map((model) => model?.readings[job]);
  const widest = widestMargin(job, scoredModels(rankings, job));
  if (!a || !b || widest === null || isStale(rankings, job)) {
    return null;
  }

  const isFirstAhead = a.score >= b.score;
  const gap = isFirstAhead ? gapBetween(job, a, b, widest) : gapBetween(job, b, a, widest);
  if (gap === "unknown") {
    return null;
  }
  return gap === "close" ? "too close to call" : `${productName(slugs[isFirstAhead ? 0 : 1])} clearly ahead`;
}

/** Two companies job by job: their best models against each other, by the same margin rule. */
export function comparePair(rankings: Rankings, firstSlug: ModelSlug, secondSlug: ModelSlug): PairRow[] {
  return BEST_FOR_JOBS.map((job) => {
    const [first, second] = [bestOfVendor(rankings, firstSlug, job), bestOfVendor(rankings, secondSlug, job)];
    return { job, first, second, verdict: pairVerdict(rankings, job, [firstSlug, secondSlug], [first, second]) };
  });
}

// ---------------------------------------------------------------------------
// Ship Sense disclosure
// ---------------------------------------------------------------------------

// From the Ship Sense README; the snapshot doesn't carry these.
const LED_SHIP_SENSE = ["Claude Fable 5.2", "Claude Opus 5.6"];
const DISPUTED_KEYS = "OpenAI's disputed 28.4% of them, Google's 8.0% and Anthropic's 1.4%";

/** Who made Ship Sense and why to read it with care. `lineup` must be best first. */
export function shipSenseDisclosure(lineup: { label: string }[], length: "full" | "short" = "full"): string {
  const maker = `${AUTHOR_NAME}, who runs this site, made Ship Sense.`;
  if (length === "short") {
    return `${maker} Claude agents drafted the cases and answer keys.`;
  }

  const places = LED_SHIP_SENSE.map((name) => lineup.findIndex(({ label }) => label === name) + 1);
  const isTopTwo = places.every((place) => place === 1 || place === 2);
  const standing = isTopTwo ? "have the top two scores" : `are number ${joinNames(places.map(String))}`;
  // Once either model leaves the lineup there is no current place to report.
  const conflict = places.includes(0)
    ? ""
    : `, and the two that led the work, ${joinNames(LED_SHIP_SENSE)}, ${standing}`;
  return `${maker} Claude agents drafted the cases and answer keys${conflict}. Three AI judges checked the answer keys. ${DISPUTED_KEYS}.`;
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

export interface TeaserJob {
  job: string;
  /** "Claude Fable 5.2"; empty when the job has no answer. */
  answer: string;
  verdict: string;
  /** "$40" or "from $10", per million output tokens; null without a list price. */
  price: string | null;
  /** "about $11 a task"; null where the board doesn't measure it. */
  taskCost: string | null;
  /** The date of this job's own data; empty when there is none. */
  asOf: string;
}

export interface RankingsTeaser {
  /** The newest data date among the five jobs. */
  asOf: string;
  modelCount: number;
  jobs: TeaserJob[];
}

/** The five Home rows. Written to src/data/rankings-teaser.ts, so Home never loads the boards. */
export function buildTeaser(rankings: Rankings): RankingsTeaser {
  const answers = BEST_FOR_JOBS.map((job) => answerFor(rankings, job));
  return {
    asOf: answers.map(({ asOf }) => asOf ?? "").sort().pop() ?? "",
    modelCount: rankings.models.length,
    jobs: answers.map((answer) => ({
      job: jobLabel(answer.job),
      answer: answerNames(answer),
      verdict: answerVerdict(answer),
      price: answerPrice(answer),
      taskCost: answerTaskCost(answer),
      asOf: answer.asOf ?? "",
    })),
  };
}
