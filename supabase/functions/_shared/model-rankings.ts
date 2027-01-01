// Public benchmark boards for the Top models page: where each one lives, how
// its file is read, and the one public name every source's rows are filed under.
//
// Runs in three places, so it uses web standards only (no Deno, no Node):
//   sync-model-rankings (edge function)  -> ranking_boards table, once a day
//   scripts/sync-rankings-snapshot.ts    -> src/data/rankings-snapshot.ts
//   the front end                        -> types and canonicalModel()
//
// A parser throws when a file stops looking like the one it was written for.
// The caller then keeps the last good copy, so a source that changes its format
// freezes its own column and never publishes a wrong number.

export type RankingBoard = "epoch" | "arena_web" | "arena_agent" | "arena_chat" | "livebench";
export type RankingSource = RankingBoard | "prices";

export interface BoardReading {
  model: string;
  /** Public vendor name, or "" when a source names neither a vendor nor a brand we know. */
  vendor: string;
  score: number;
  /** 95% interval; null when the source publishes none. */
  lo: number | null;
  hi: number | null;
  /** The setting behind this reading ("Max"); null when the source does not say. */
  effort: string | null;
  access: "open" | "limited";
  /** Arena's median US dollars per agent task; null on every other board. */
  costPerTask: number | null;
}

export interface ModelPrice {
  model: string;
  vendor: string;
  /** US dollars per million tokens. */
  priceIn: number;
  priceOut: number;
  contextTokens: number | null;
  releasedOn: string | null;
}

/** One row of get_public_ranking_boards(), and of the committed snapshot. */
export type RankingRow = { as_of: string; fetched_at: string } & (
  | { board: RankingBoard; readings: BoardReading[] }
  | { board: "prices"; readings: ModelPrice[] }
);

export const RANKING_SOURCES: RankingSource[] = [
  "epoch", "arena_web", "arena_agent", "arena_chat", "livebench", "prices",
];

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

interface Brand {
  label: string;
  vendor: string;
  /** Between the brand and its version: "GPT-6.3", "Hy4". A space by default. */
  head?: "-" | "";
  /** Between the words after the version: "GLM-5.3-Flash". A space by default. */
  joiner?: "-";
  /** The maker drops the number on a line's first release: "Muse Wonder" is 1.0. */
  bareName?: "is 1.0";
  /** Some sources append the parameter count to a name that doesn't carry it. */
  paramCount?: "drop";
}

// Brand lines, not models: a new version or tier needs no entry here. An
// unknown brand still works, with its own spelling and the vendor the source gives.
const BRANDS: Record<string, Brand> = {
  claude: { label: "Claude", vendor: "Anthropic" },
  gpt: { label: "GPT", vendor: "OpenAI", head: "-" },
  chatgpt: { label: "ChatGPT", vendor: "OpenAI", head: "-" },
  gemini: { label: "Gemini", vendor: "Google" },
  gemma: { label: "Gemma", vendor: "Google" },
  grok: { label: "Grok", vendor: "xAI" },
  muse: { label: "Muse", vendor: "Meta", bareName: "is 1.0" },
  llama: { label: "Llama", vendor: "Meta" },
  kimi: { label: "Kimi", vendor: "Moonshot AI" },
  deepseek: { label: "DeepSeek", vendor: "DeepSeek" },
  qwen: { label: "Qwen", vendor: "Alibaba" },
  glm: { label: "GLM", vendor: "Z.ai", head: "-", joiner: "-" },
  mistral: { label: "Mistral", vendor: "Mistral" },
  ministral: { label: "Ministral", vendor: "Mistral" },
  magistral: { label: "Magistral", vendor: "Mistral" },
  devstral: { label: "Devstral", vendor: "Mistral" },
  codestral: { label: "Codestral", vendor: "Mistral" },
  minimax: { label: "MiniMax", vendor: "MiniMax" },
  mimo: { label: "MiMo", vendor: "Xiaomi", head: "-", joiner: "-" },
  inkling: { label: "Inkling", vendor: "Thinking Machines" },
  hy: { label: "Hy", vendor: "Tencent", head: "" },
  seed: { label: "Seed", vendor: "ByteDance" },
  ernie: { label: "ERNIE", vendor: "Baidu" },
  nemotron: { label: "Nemotron", vendor: "Nvidia", paramCount: "drop" },
  nova: { label: "Nova", vendor: "Amazon" },
  ergo: { label: "Ergo", vendor: "Amazon", bareName: "is 1.0" },
  beam: { label: "Beam", vendor: "Reflection", paramCount: "drop" },
  mai: { label: "MAI", vendor: "Microsoft", head: "-", joiner: "-" },
};

// How the sources spell a maker -> its public name.
const MAKERS: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  "google deepmind": "Google",
  xai: "xAI",
  meta: "Meta",
  "meta ai": "Meta",
  moonshot: "Moonshot AI",
  "moonshot ai": "Moonshot AI",
  moonshotai: "Moonshot AI",
  deepseek: "DeepSeek",
  alibaba: "Alibaba",
  zai: "Z.ai",
  "z.ai (zhipu ai)": "Z.ai",
  mistral: "Mistral",
  "mistral ai": "Mistral",
  minimax: "MiniMax",
  xiaomi: "Xiaomi",
  "xiaomi corp": "Xiaomi",
  thinky: "Thinking Machines",
  tencent: "Tencent",
  bytedance: "ByteDance",
  baidu: "Baidu",
  nvidia: "Nvidia",
  amazon: "Amazon",
  microsoft: "Microsoft",
  "microsoft-ai": "Microsoft",
  stepfun: "StepFun",
};

// ByteDance's Seed line is sold as Doubao in China and listed as Dola abroad.
const SEED_LINE_NAMES = ["doubao", "dola"];

const EFFORT_LABELS: Record<string, string> = {
  minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "xHigh", max: "Max",
};

const ACRONYMS = new Set(["vl", "oss", "qat", "nvfp4", "int4", "fp8", "bf16"]);

// Tiers whose own name has a hyphen; every other hyphen after a brand is a separator.
const HYPHENATED_TIERS: [RegExp, string][] = [
  [/\bFlash Lite\b/, "Flash-Lite"],
  [/\bMulti Agent\b/, "Multi-Agent"],
];

const MONTH_STAMP = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,4}$/i;
const NUMERIC_STAMP = /^[\d-]+$/;
const RELEASE_STAGE = /^(preview|beta|latest)$/i;

// "1214" or "20261214" at the end of a name is a build date, not a version.
const BUILD_DATE = /^(?:20\d{2})?(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/;
// "IT", instruction-tuned: some sources add it to an open model's name.
const TUNING_WORD = /^it$/i;
const FIRST_WORD_TO_DROP = 2;

const SLUG = /^[a-z0-9.]+(?:-[a-z0-9.]+)+$/;
const SLUG_EFFORT = /^(.+)-(minimal|low|medium|high|xhigh|max)(?:-effort)?$/;
// Alibaba and OpenAI each sell a model called Max.
const MAX_IS_A_MODEL = /^qwen.*-max$|-codex-max$/;

export interface CanonicalModel {
  model: string;
  /** Whatever the name carried in brackets, minus dates: "Max", "High, 32K". */
  effort: string | null;
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function styleWord(word: string): string {
  const lower = word.toLowerCase();
  // OpenAI writes its o-series small: o3.
  if (/^o\d/.test(lower)) {
    return lower;
  }
  // V4.1, K3.1, M4, A3B.
  if (ACRONYMS.has(lower) || /^[a-z]\d/.test(lower)) {
    return word.toUpperCase();
  }
  // Parameter counts: 35B.
  if (/^\d+(\.\d+)?b$/.test(lower)) {
    return word.toUpperCase();
  }
  return word === lower ? capitalize(word) : word;
}

// "(High, 20260813)" -> "High"; "(Oct 29)" and "(Preview)" -> null.
function bracketEffort(parts: string[]): string | null {
  const settings = parts
    .filter((part) => !NUMERIC_STAMP.test(part) && !MONTH_STAMP.test(part) && !RELEASE_STAGE.test(part))
    .map((part) => EFFORT_LABELS[part.toLowerCase()] ?? part);
  return settings.length > 0 ? settings.join(", ") : null;
}

// Slugs write 4.0 as "4-0" and 5.6 as "5-6", and may end in an effort level:
// "gpt-6.1-sol-max", "claude-opus-5-5-high-effort".
function readSlug(slug: string): { name: string; effort: string | null } {
  const dotted = slug.replace(/(\d)-(\d)(?=-|$)/g, (_, major, minor) => (minor === "0" ? major : `${major}.${minor}`));
  const withEffort = MAX_IS_A_MODEL.test(dotted) ? null : dotted.match(SLUG_EFFORT);
  return withEffort
    ? { name: withEffort[1], effort: EFFORT_LABELS[withEffort[2]] }
    : { name: dotted, effort: null };
}

// "NVIDIA Nemotron 3" -> "Nemotron 3", "Qwen3.8 Max" -> "Qwen 3.8 Max".
function splitWords(name: string): string[] {
  const words = name.replace(/[-\s]20\d{2}-\d{2}-\d{2}$/, "").split(/[-_\s]+/).filter(Boolean);
  const first = words[0]?.toLowerCase() ?? "";
  const isMaker = first in MAKERS || SEED_LINE_NAMES.includes(first);

  if (isMaker && words.length > 1 && brandKey(words[1])) {
    words.shift();
  }

  const glued = words[0]?.match(/^([a-z]+)(\d.*)$/i);
  if (glued && BRANDS[glued[1].toLowerCase()]) {
    words.splice(0, 1, glued[1], glued[2]);
  }
  return words;
}

function brandKey(word: string): string | null {
  const key = word.toLowerCase().match(/^[a-z]+/)?.[0] ?? "";
  return key in BRANDS && /^[a-z]+[\d.]*$/i.test(word) ? key : null;
}

// Drops what marks a build rather than a model: dates, "IT" and "Preview"/"Beta 1".
function dropBuildWords(words: string[]): string[] {
  const kept = words.filter(
    (word, index) => index < FIRST_WORD_TO_DROP || !(BUILD_DATE.test(word) || TUNING_WORD.test(word)),
  );
  while (kept.length > 1) {
    const last = kept[kept.length - 1];
    const beforeLast = kept[kept.length - 2];
    if (RELEASE_STAGE.test(last)) {
      kept.pop();
    } else if (/^\d$/.test(last) && /^beta$/i.test(beforeLast)) {
      kept.splice(-2);
    } else {
      break;
    }
  }
  return kept;
}

/**
 * One public name per model, whatever the source calls it, with the effort
 * setting split off:
 *   "Claude Opus 5.6 (Max)"               -> Claude Opus 5.6, Max
 *   "gemini-4-neon"                       -> Gemini 4 Neon
 *   "Qwen4-Max (xHigh)"                   -> Qwen 4 Max, xHigh
 *   "DeepSeek-V4.1-Flash-20261214 (Max)"  -> DeepSeek V4.1 Flash, Max
 * Builds of one model (dated snapshots, previews) share a name on purpose.
 */
export function canonicalModel(raw: string): CanonicalModel {
  const inBrackets = [...raw.matchAll(/\(([^)]*)\)/g)]
    .flatMap((match) => match[1].split(","))
    .map((part) => part.trim())
    .filter(Boolean);
  const bare = raw.replace(/\([^)]*\)/g, " ").trim();
  const slug = SLUG.test(bare) ? readSlug(bare) : null;
  const effort = bracketEffort(inBrackets) ?? slug?.effort ?? null;

  const words = dropBuildWords(splitWords(slug?.name ?? bare));
  const key = words.length > 0 ? brandKey(words[0]) : null;
  if (!key) {
    return { model: words.map(styleWord).join(" "), effort };
  }

  const brand = BRANDS[key];
  let rest = words.slice(1);
  if (brand.paramCount === "drop") {
    rest = rest.join(" ").replace(/ \d+B A\d+B\b/i, "").split(" ").filter(Boolean);
  }
  if (brand.bareName === "is 1.0" && rest.length <= 1 && !/\d/.test(rest.join(""))) {
    rest.push("1.0");
  }

  let tail = rest.map(styleWord).join(brand.joiner ?? " ");
  for (const [spaced, hyphenated] of HYPHENATED_TIERS) {
    tail = tail.replace(spaced, hyphenated);
  }
  return { model: tail ? `${brand.label}${brand.head ?? " "}${tail}` : brand.label, effort };
}

// A maker we have no spelling for: "arcee-ai" -> "Arcee AI".
function plainMaker(maker: string): string {
  return maker.split("-").map((word) => (word === "ai" ? "AI" : capitalize(word))).join(" ");
}

// The source's own credit first; "Mistral AI,Nvidia" is led by the first name.
function vendorOf(model: string, maker = ""): string {
  const lead = maker.split(",")[0].trim();
  const brand = BRANDS[brandKey(model.split(/[-\s]/)[0]) ?? ""];
  return MAKERS[lead.toLowerCase()] ?? brand?.vendor ?? plainMaker(lead);
}

// ---------------------------------------------------------------------------
// Shared checks
// ---------------------------------------------------------------------------

// Enough for every current model on every board; the tail is years old.
const MAX_READINGS = 200;

// Well under each source's size on 2027-01-01 (292, 180, 82, 437, 37 and about
// 150), so a truncated or emptied file is refused even on a first run. LiveBench
// is the tightest: its smallest 2.0 release had 32 models.
const MIN_ROWS: Record<RankingSource, number> = {
  epoch: 230, arena_web: 80, arena_agent: 40, arena_chat: 350, livebench: 25, prices: 50,
};

// A source adds models far more often than it removes them.
const MIN_SHARE_OF_STORED = 0.8;

const MUST_HAVE: Record<string, RegExp> = { Claude: /^Claude /, GPT: /^GPT-/, Gemini: /^Gemini / };

function requireRows(source: RankingSource, count: number): void {
  if (count < MIN_ROWS[source]) {
    throw new Error(`${source}: only ${count} rows, expected at least ${MIN_ROWS[source]}`);
  }
}

/**
 * Refuses a file that lost over a fifth of the models we hold: it was more
 * likely cut short than pruned. If a source really shrank, set that row's
 * readings to '[]' in ranking_boards and run the sync once.
 */
export function refuseShrunk(source: RankingSource, readings: unknown[], stored: { readings: unknown[] } | null): void {
  const held = stored?.readings.length ?? 0;
  if (readings.length < held * MIN_SHARE_OF_STORED) {
    throw new Error(`${source}: only ${readings.length} models, the stored copy has ${held}`);
  }
}

function requireFamilies(source: RankingSource, rows: { model: string }[]): void {
  for (const [family, pattern] of Object.entries(MUST_HAVE)) {
    if (!rows.some((row) => pattern.test(row.model))) {
      throw new Error(`${source}: no row for any ${family} model`);
    }
  }
}

function toNumber(value: unknown, what: string): number {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isFinite(parsed)) {
    throw new Error(`${what} is not a number: ${JSON.stringify(value) ?? "missing"}`);
  }
  return parsed;
}

function round(value: number, digits: number): number {
  return Number(value.toFixed(digits));
}

function checkInterval(low: number, score: number, high: number, what: string): void {
  if (low > score || high < score) {
    throw new Error(`${what}: score ${score} is outside its own interval ${low} to ${high}`);
  }
}

function isBetter(candidate: BoardReading, current: BoardReading): boolean {
  if (candidate.access !== current.access) {
    return candidate.access === "open";
  }
  return candidate.score > current.score;
}

// Best reading per model at any setting, best first.
function bestReadings(source: RankingBoard, readings: BoardReading[]): BoardReading[] {
  const best = new Map<string, BoardReading>();
  for (const reading of readings) {
    const current = best.get(reading.model);
    if (!current || isBetter(reading, current)) {
      best.set(reading.model, reading);
    }
  }

  const ranked = [...best.values()].sort((a, b) => b.score - a.score);
  requireFamilies(source, ranked);
  return ranked.slice(0, MAX_READINGS);
}

function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${what} is not JSON`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Quoted cells, doubled quotes and commas inside quotes ("Mistral AI,Nvidia").
function csvCells(line: string): string[] {
  // Every cell then starts with a comma, an empty first one included.
  const cells = `,${line}`.matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g);
  return [...cells].map(([, quoted, plain]) => quoted?.replace(/""/g, '"') ?? plain);
}

function parseCsv(source: RankingSource, text: string, columns: string[]): Record<string, string>[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() !== "");
  const header = csvCells(lines[0] ?? "");
  for (const column of columns) {
    if (!header.includes(column)) {
      throw new Error(`${source}: column "${column}" is missing`);
    }
  }

  return lines.slice(1).map((line, index) => {
    const cells = csvCells(line);
    if (cells.length !== header.length) {
      throw new Error(`${source}: line ${index + 2} has ${cells.length} cells, expected ${header.length}`);
    }
    return Object.fromEntries(header.map((name, cell) => [name, cells[cell]]));
  });
}

// ---------------------------------------------------------------------------
// Epoch Capabilities Index
// ---------------------------------------------------------------------------

// Epoch publishes 90% intervals; every other board publishes 95%.
const Z95_OVER_Z90 = 1.96 / 1.645;
// Every access value in the file on 2027-01-01. A new one stops the board: read
// as open, a model nobody can use could be named the leader.
const EPOCH_ACCESS: Record<string, BoardReading["access"]> = {
  "API access": "open",
  "Open weights (unrestricted)": "open",
  "Open weights (restricted use)": "open",
  "Open weights (non-commercial)": "open",
  "Hosted access (no API)": "open",
  Unknown: "open",
  "Limited access": "limited",
  Unreleased: "limited",
};
const EPOCH_COLUMNS = ["Display name", "eci", "eci_ci_low", "eci_ci_high", "Organization", "Model accessibility"];

export function parseEpoch(csv: string): BoardReading[] {
  const rows = parseCsv("epoch", csv, EPOCH_COLUMNS).filter((row) => row.eci !== "");
  requireRows("epoch", rows.length);

  const readings = rows.map((row): BoardReading => {
    const name = row["Display name"];
    const { model } = canonicalModel(name);
    const score = toNumber(row.eci, `epoch: score of ${name}`);
    const access = EPOCH_ACCESS[row["Model accessibility"]];
    if (!access) {
      throw new Error(`epoch: unknown access "${row["Model accessibility"]}" of ${name}`);
    }
    const reading: BoardReading = {
      model,
      vendor: vendorOf(model, row.Organization),
      score: round(score, 2),
      lo: null,
      hi: null,
      effort: null,
      access,
      costPerTask: null,
    };
    // The two models that anchor the scale have no interval.
    if (row.eci_ci_low === "" && row.eci_ci_high === "") {
      return reading;
    }

    const low = toNumber(row.eci_ci_low, `epoch: low end of ${name}`);
    const high = toNumber(row.eci_ci_high, `epoch: high end of ${name}`);
    checkInterval(low, score, high, `epoch: ${name}`);
    return {
      ...reading,
      lo: round(score - (score - low) * Z95_OVER_Z90, 2),
      hi: round(score + (high - score) * Z95_OVER_Z90, 2),
    };
  });
  return bestReadings("epoch", readings);
}

// ---------------------------------------------------------------------------
// Arena (Hugging Face dataset)
// ---------------------------------------------------------------------------

type ArenaBoard = "arena_web" | "arena_agent" | "arena_chat";

interface ArenaFormat {
  config: string;
  score: string;
  low: string;
  high: string;
  digits: number;
}

const VOTE_COLUMNS = { score: "rating", low: "rating_lower", high: "rating_upper", digits: 1 };

const ARENA: Record<ArenaBoard, ArenaFormat> = {
  arena_web: { config: "webdev", ...VOTE_COLUMNS },
  arena_chat: { config: "text_style_control", ...VOTE_COLUMNS },
  arena_agent: { config: "agent", score: "score", low: "score_ci_lower", high: "score_ci_upper", digits: 4 },
};

const COST_COLUMN = "cost_per_task_p50";
const COST_DIGITS = 2;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Only the agent board has costs, and a few of its rows come without one.
function costOf(board: ArenaBoard, row: Record<string, unknown>): number | null {
  if (board !== "arena_agent") {
    return null;
  }
  if (!(COST_COLUMN in row)) {
    throw new Error(`${board}: column "${COST_COLUMN}" is missing`);
  }
  const cost = row[COST_COLUMN];
  return cost === null ? null : round(toNumber(cost, `${board}: ${COST_COLUMN} of ${row.model_name}`), COST_DIGITS);
}

export function parseArena(board: ArenaBoard, rows: Record<string, unknown>[]): { asOf: string; readings: BoardReading[] } {
  const format = ARENA[board];
  const overall = rows.filter((row) => row.category === "overall");
  requireRows(board, overall.length);

  let asOf = "";
  const readings = overall.map((row): BoardReading => {
    const name = row.model_name;
    const publishedOn = row.leaderboard_publish_date;
    if (typeof name !== "string" || typeof publishedOn !== "string" || !ISO_DATE.test(publishedOn)) {
      throw new Error(`${board}: a row has no model_name or leaderboard_publish_date`);
    }
    asOf = publishedOn > asOf ? publishedOn : asOf;

    const { model, effort } = canonicalModel(name);
    const score = toNumber(row[format.score], `${board}: ${format.score} of ${name}`);
    const low = toNumber(row[format.low], `${board}: ${format.low} of ${name}`);
    const high = toNumber(row[format.high], `${board}: ${format.high} of ${name}`);
    checkInterval(low, score, high, `${board}: ${name}`);
    return {
      model,
      vendor: vendorOf(model, typeof row.organization === "string" ? row.organization : ""),
      score: round(score, format.digits),
      lo: round(low, format.digits),
      hi: round(high, format.digits),
      effort,
      access: "open",
      costPerTask: costOf(board, row),
    };
  });
  return { asOf, readings: bestReadings(board, readings) };
}

// ---------------------------------------------------------------------------
// LiveBench 2.0
// ---------------------------------------------------------------------------

// The suite we show: fixing bugs that real merged pull requests fixed.
const LIVEBENCH_SUITE = "coding";
const LIVEBENCH_TOP_SCORE = 100;

/** Newest release id in the site's bundle: [..., "20261106", "20261216"] -> "20261216". */
export function newestRelease(bundle: string, today: string): string | null {
  const latestAllowed = today.replace(/-/g, "");
  const ids = [...bundle.matchAll(/\[(?:["']20\d{6}["'],?)+\]/g)]
    .flatMap((list) => list[0].match(/20\d{6}/g) ?? [])
    .filter((id) => id <= latestAllowed)
    .sort();
  return ids.pop() ?? null;
}

/**
 * The setting each model ran at, by table id, from the site's bundle:
 * "gemini-4-neon":{displayName:"Gemini 4 Neon",...,effort:"xhigh",...}
 */
export function effortSettings(bundle: string): Map<string, string> {
  const entries = bundle.matchAll(/"([^"]+)":\{displayName:"[^}]*?\beffort:"([^"]+)"/g);
  return new Map([...entries].map(([, id, effort]) => [id, EFFORT_LABELS[effort] ?? effort]));
}

export function parseLiveBench(csv: string, efforts: Map<string, string>): BoardReading[] {
  const rows = parseCsv("livebench", csv, ["model", LIVEBENCH_SUITE]);
  requireRows("livebench", rows.length);

  const readings: BoardReading[] = [];
  for (const row of rows) {
    const cell = row[LIVEBENCH_SUITE];
    if (cell === "" || cell.toLowerCase() === "n/a") {
      continue;
    }

    const score = toNumber(cell, `livebench: coding score of ${row.model}`);
    if (score < 0 || score > LIVEBENCH_TOP_SCORE) {
      throw new Error(`livebench: coding score of ${row.model} is ${score}`);
    }
    const { model, effort } = canonicalModel(row.model);
    readings.push({
      model,
      vendor: vendorOf(model),
      score: round(score, 2),
      lo: null,
      hi: null,
      effort: efforts.get(row.model) ?? effort,
      access: "open",
      costPerTask: null,
    });
  }
  return bestReadings("livebench", readings);
}

// ---------------------------------------------------------------------------
// Prices (models.dev)
// ---------------------------------------------------------------------------

// models.dev lists 330 sellers. Only the maker's own section is the list price;
// resellers mark prices up or down.
const PRICE_SECTIONS: Record<string, "required" | "optional"> = {
  anthropic: "required",
  openai: "required",
  google: "required",
  xai: "required",
  meta: "optional",
  moonshotai: "optional",
  deepseek: "optional",
  alibaba: "optional",
  zai: "optional",
  mistral: "optional",
  minimax: "optional",
  xiaomi: "optional",
};

// A "latest" id is a pointer to some other model on the list.
const POINTER_ID = /-latest$/;

interface PricedModel extends ModelPrice {
  status: "current" | "deprecated";
}

function readPrice(entry: unknown, maker: string): PricedModel | null {
  if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.name !== "string") {
    throw new Error(`prices: an entry under ${maker} has no id or name`);
  }
  const output = isRecord(entry.modalities) ? entry.modalities.output : null;
  const writesText = Array.isArray(output) && output.length === 1 && output[0] === "text";
  if (!isRecord(entry.cost) || !writesText || POINTER_ID.test(entry.id)) {
    return null;
  }

  const priceIn = toNumber(entry.cost.input, `prices: input price of ${entry.name}`);
  const priceOut = toNumber(entry.cost.output, `prices: output price of ${entry.name}`);
  const { model } = canonicalModel(entry.name);
  // Free and embedding models have a zero; some makers also resell other labs' models.
  if (priceIn <= 0 || priceOut <= 0 || vendorOf(model) !== MAKERS[maker]) {
    return null;
  }

  const context = isRecord(entry.limit) ? entry.limit.context : null;
  const releasedOn = entry.release_date;
  return {
    model,
    vendor: MAKERS[maker],
    priceIn,
    priceOut,
    contextTokens: typeof context === "number" && context > 0 ? context : null,
    releasedOn: typeof releasedOn === "string" && ISO_DATE.test(releasedOn) ? releasedOn : null,
    status: entry.status === "deprecated" ? "deprecated" : "current",
  };
}

function isFresherPrice(candidate: PricedModel, current: PricedModel): boolean {
  if (candidate.status !== current.status) {
    return candidate.status === "current";
  }
  return (candidate.releasedOn ?? "") > (current.releasedOn ?? "");
}

export function parsePrices(json: string): ModelPrice[] {
  const sellers = parseJson(json, "prices: api.json");
  const best = new Map<string, PricedModel>();

  for (const [maker, need] of Object.entries(PRICE_SECTIONS)) {
    const section = isRecord(sellers) ? sellers[maker] : null;
    const models = isRecord(section) && isRecord(section.models) ? Object.values(section.models) : [];
    const priced = models.map((entry) => readPrice(entry, maker)).filter((price) => price !== null);
    if (need === "required" && priced.length === 0) {
      throw new Error(`prices: no priced models under ${maker}`);
    }
    for (const price of priced) {
      const current = best.get(price.model);
      if (!current || isFresherPrice(price, current)) {
        best.set(price.model, price);
      }
    }
  }

  const prices = [...best.values()]
    .sort((a, b) => (b.releasedOn ?? "").localeCompare(a.releasedOn ?? "") || a.model.localeCompare(b.model))
    .map(({ status: _status, ...price }): ModelPrice => price);
  requireRows("prices", prices.length);
  requireFamilies("prices", prices);
  return prices;
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

export interface SourceFile {
  text: string;
  /** ISO date of the Last-Modified header, when the host sends one. */
  modifiedOn: string | null;
}
export type FetchFile = (url: string) => Promise<SourceFile>;

export interface SourceContext {
  /** ISO date, UTC. */
  today: string;
  /** LiveBench release id of the last good run, used when discovery fails. */
  lastVersion: string | null;
}

export interface SourceResult {
  readings: BoardReading[] | ModelPrice[];
  asOf: string;
  /**
   * "published": the source dates its own data. "seen": it doesn't, so asOf is
   * only right when the readings changed (see asOfFor).
   */
  dating: "published" | "seen";
  version: string | null;
  /** Good data, but something needs a look. */
  warning: string | null;
}

const EPOCH_URL = "https://epoch.ai/data/eci_scores.csv";
const ARENA_URL = "https://datasets-server.huggingface.co/filter";
const ARENA_PAGE_ROWS = 100;
const ARENA_MAX_ROWS = 2_000;
const LIVEBENCH_URL = "https://livebench.ai";
const LIVEBENCH_LAST_KNOWN_RELEASE = "20261216";
const PRICES_URL = "https://models.dev/api.json";

const FETCH_TIMEOUT_MS = 30_000;
const FETCH_ATTEMPTS = 3;
const FETCH_RETRY_MS = 5_000;
// The platform ends a run at 400 s, and a run that is cut off records nothing.
// No file is asked for after this; the last one can take 100 s (3 tries).
const SOURCE_BUDGET_MS = 240_000;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;

/**
 * GET with a time limit on the whole response. Retries a busy or failing host:
 * the Arena dataset server answers 500 while it loads an index it had dropped.
 */
export async function fetchSourceFile(url: string): Promise<SourceFile> {
  let failure = "";
  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt++) {
    if (attempt > 1) {
      await new Promise((resolve) => setTimeout(resolve, FETCH_RETRY_MS));
    }
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "model-rankings-sync/1.0" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (response.ok) {
        const modified = Date.parse(response.headers.get("last-modified") ?? "");
        return {
          text: await response.text(),
          modifiedOn: Number.isNaN(modified) ? null : new Date(modified).toISOString().slice(0, 10),
        };
      }
      failure = `HTTP ${response.status}`;
      if (response.status < HTTP_SERVER_ERROR && response.status !== HTTP_TOO_MANY_REQUESTS) {
        break;
      }
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
  }
  throw new Error(`GET ${url.split("?")[0]} failed: ${failure}`);
}

async function loadEpoch(fetchFile: FetchFile, context: SourceContext): Promise<SourceResult> {
  const file = await fetchFile(EPOCH_URL);
  return { readings: parseEpoch(file.text), asOf: context.today, dating: "seen", version: null, warning: null };
}

async function loadArena(board: ArenaBoard, fetchFile: FetchFile): Promise<SourceResult> {
  const rows: Record<string, unknown>[] = [];
  let total = 1;

  while (rows.length < total) {
    const query = new URLSearchParams({
      dataset: "lmarena-ai/leaderboard-dataset",
      config: ARENA[board].config,
      split: "latest",
      where: `"category"='overall'`,
      offset: String(rows.length),
      length: String(ARENA_PAGE_ROWS),
    });
    const page = parseJson((await fetchFile(`${ARENA_URL}?${query}`)).text, `${board}: page`);
    if (!isRecord(page) || !Array.isArray(page.rows) || page.partial === true) {
      throw new Error(`${board}: the dataset server sent no complete rows`);
    }
    total = toNumber(page.num_rows_total, `${board}: num_rows_total`);
    if (total > ARENA_MAX_ROWS || (page.rows.length === 0 && rows.length < total)) {
      throw new Error(`${board}: got ${rows.length} of ${total} rows`);
    }
    rows.push(...page.rows.map((entry) => entry.row));
  }

  const { asOf, readings } = parseArena(board, rows);
  return { readings, asOf, dating: "published", version: null, warning: null };
}

// The release id and the effort settings appear only inside the site's JavaScript.
async function findRelease(
  fetchFile: FetchFile,
  today: string,
): Promise<{ release: string; efforts: Map<string, string> }> {
  const page = await fetchFile(`${LIVEBENCH_URL}/`);
  const script = page.text.match(/<script[^>]+src="([^"]*main[^"]*\.js)"/)?.[1];
  if (!script) {
    throw new Error("no main script on the page");
  }
  const bundle = await fetchFile(new URL(script, `${LIVEBENCH_URL}/`).href);
  const release = newestRelease(bundle.text, today);
  if (!release) {
    throw new Error("no release list in the script");
  }
  return { release, efforts: effortSettings(bundle.text) };
}

async function loadLiveBench(fetchFile: FetchFile, context: SourceContext): Promise<SourceResult> {
  let release = context.lastVersion ?? LIVEBENCH_LAST_KNOWN_RELEASE;
  let efforts = new Map<string, string>();
  let warning: string | null = null;
  try {
    ({ release, efforts } = await findRelease(fetchFile, context.today));
  } catch (error) {
    warning = `livebench: release not found (${error instanceof Error ? error.message : error}), used ${release}`;
  }

  if (!warning && efforts.size === 0) {
    warning = "livebench: no effort settings in the site's script";
  }

  const table = await fetchFile(`${LIVEBENCH_URL}/data/${release}/table.csv`);
  const releasedOn = release.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  return {
    readings: parseLiveBench(table.text, efforts),
    // Models are added inside a release, so the file is newer than the id. Every
    // site deploy also touches the file's date, hence "seen".
    asOf: table.modifiedOn ?? releasedOn,
    dating: "seen",
    version: release,
    warning,
  };
}

async function loadPrices(fetchFile: FetchFile, context: SourceContext): Promise<SourceResult> {
  const file = await fetchFile(PRICES_URL);
  const prices = parsePrices(file.text);

  // A renamed section takes a maker's prices away without failing anything.
  const missing = Object.keys(PRICE_SECTIONS).filter((maker) => !prices.some((price) => price.vendor === MAKERS[maker]));
  const warning = missing.length > 0 ? `prices: no priced models under ${missing.join(", ")}` : null;
  return { readings: prices, asOf: context.today, dating: "seen", version: null, warning };
}

function loadFrom(source: RankingSource, fetchFile: FetchFile, context: SourceContext): Promise<SourceResult> {
  switch (source) {
    case "epoch":
      return loadEpoch(fetchFile, context);
    case "livebench":
      return loadLiveBench(fetchFile, context);
    case "prices":
      return loadPrices(fetchFile, context);
    default:
      return loadArena(source, fetchFile);
  }
}

/** Fetches and parses one source. Rejects when the host is too slow to finish in time. */
export function loadSource(source: RankingSource, fetchFile: FetchFile, context: SourceContext): Promise<SourceResult> {
  const lastStart = Date.now() + SOURCE_BUDGET_MS;
  const fetchInTime: FetchFile = async (url) => {
    if (Date.now() > lastStart) {
      throw new Error(`${source}: still loading after ${SOURCE_BUDGET_MS / 1000} s`);
    }
    return fetchFile(url);
  };
  return loadFrom(source, fetchInTime, context);
}

// Key order differs between our objects and what Postgres returns from jsonb.
function fingerprint(readings: unknown[]): string {
  return JSON.stringify(readings.map((reading) => Object.entries(reading as object).sort(([a], [b]) => a.localeCompare(b))));
}

/** A source without a date of its own keeps the day its current data first appeared. */
export function asOfFor(result: SourceResult, stored: { as_of: string | null; readings: unknown[] } | null): string {
  if (result.dating === "published" || !stored?.as_of) {
    return result.asOf;
  }
  return fingerprint(result.readings) === fingerprint(stored.readings) ? stored.as_of : result.asOf;
}
