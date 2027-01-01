// The table's own words. Every claim about who leads comes from src/lib/rankings.ts.

import { PRICE_CREDIT, RANKING_BOARDS } from "@/data/rankings";
import { SHIP_SENSE_LINEUP, SHIP_SENSE_RUN } from "@/data/ship-sense-snapshot";
import {
  answerFor,
  answerNames,
  answerTaskCost,
  answerVerdict,
  formatScore,
  formatPrice,
  formatTaskCost,
  jobLabel,
  shipSenseDisclosure,
  type JobAnswer,
  type JobKey,
  type JobReading,
  type RankedModel,
  type Rankings,
  type SortKey,
} from "@/lib/rankings";
import { PEAK_PRICE_NOTE } from "./staircase-copy";

// Arena's own site shows the same agent scores in points, which would look like
// a different result to someone who checks.
const AGENT_SCALE_NOTE =
  "Zero is about average. Arena's own page shows the same order on another scale, in points.";

const TOKENS_PER_MILLION = 1_000_000;
const TOKENS_PER_THOUSAND = 1000;

/** The line under a job's name: its leader, or why there isn't one. */
export function headAnswer(rankings: Rankings, job: JobKey): string {
  const answer = answerFor(rankings, job);
  switch (answer.state) {
    case "clear":
      return answerNames(answer);
    case "no_margin":
      return "No margin given";
    default:
      return answerVerdict(answer);
  }
}

function answerSentence(answer: JobAnswer): string {
  const cost = answerTaskCost(answer);
  switch (answer.state) {
    case "clear":
      return `${answerNames(answer)} has a clear lead over ${answer.runnerUp!.model}${cost ? `, and its median task costs ${cost.replace(" a task", "")}` : ""}.`;
    case "close":
      return `Too close to call: ${answerNames(answer)}${cost ? `, ${cost}` : ""}.`;
    case "stale":
      return `${answerVerdict(answer)}, too old to name a leader.`;
    case "no_margin":
      return "We don't name a leader here, because small gaps may mean nothing.";
    case "too_few":
      return `${answerVerdict(answer)}.`;
  }
}

/** The sentence above the rows, which is also read out when a job is picked. */
export function pickedAnswer(rankings: Rankings, key: SortKey): string {
  return key === "price" ? "Cheapest first, by output price." : answerSentence(answerFor(rankings, key));
}

/** What the picked column measures. */
export function pickedAbout(key: SortKey): string {
  if (key === "price") {
    return `${PRICE_CREDIT.description} The first number is for what you send, the second for what the model writes. ${PEAK_PRICE_NOTE}`;
  }
  if (key === "ship_sense") {
    return `${SHIP_SENSE_RUN.bankItems} cases drawn from real product decisions, scored out of 100. ${shipSenseDisclosure(SHIP_SENSE_LINEUP)}`;
  }
  const about = RANKING_BOARDS.find((board) => board.key === key)?.description ?? "";
  return key === "arena_agent" ? `${about} ${AGENT_SCALE_NOTE}` : about;
}

/** Beside the company's name on a narrow screen, where the other columns are hidden: "$20 out", or "$11 a task". */
export function rowPrice({ price, readings }: RankedModel, by: SortKey): string | null {
  const taskCost = by === "arena_agent" ? readings.arena_agent?.costPerTask ?? null : null;
  if (taskCost !== null) {
    return formatTaskCost(taskCost).replace("about ", "");
  }
  return price && by !== "price" ? `${formatPrice(price.priceOut)} out` : null;
}

/** Read out after a pick. */
export function pickedStatus(rankings: Rankings, key: SortKey): string {
  return `Ranked by ${jobLabel(key).toLowerCase()}. ${pickedAnswer(rankings, key)}`;
}

/** "170.8 to 182.8", or null when the source gives no margin. */
export function readingRange(job: JobKey, { lo, hi }: JobReading): string | null {
  return lo === null || hi === null ? null : `${formatScore(job, lo)} to ${formatScore(job, hi)}`;
}

/** "High, 32K" -> "High effort, 32K". */
export function effortText({ effort }: JobReading): string | null {
  return effort && effort.replace(/^[^,]+/, "$& effort");
}

/** An opened score in up to two lines: its range, then how it was tested and what a task cost. */
export function readingDetails(job: JobKey, reading: JobReading): string[] {
  const cost = reading.costPerTask === null ? null : formatTaskCost(reading.costPerTask);
  const test = [effortText(reading), cost].filter(Boolean).join(", ");
  return [readingRange(job, reading), test].filter((line): line is string => Boolean(line));
}

function contextText(tokens: number): string {
  // Rounded down: 1,048,576 and 1,050,000 are both sold as "1M".
  const millions = Math.floor((tokens / TOKENS_PER_MILLION) * 10) / 10;
  return millions >= 1 ? `${millions}M` : `${Math.round(tokens / TOKENS_PER_THOUSAND)}K`;
}

/**
 * "Reads up to 1M tokens." Empty when that isn't known. No release date: the
 * price list gives a preview's date for some models the boards scored later.
 */
export function modelFacts({ price }: RankedModel): string {
  return price?.contextTokens ? `Reads up to ${contextText(price.contextTokens)} tokens.` : "";
}
