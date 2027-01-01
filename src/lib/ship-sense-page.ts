/** What the Ship Sense page says about its own snapshot. Every number is derived, so a daily sync keeps the words true. */

import type { ShipSenseGeneration, ShipSenseModelRow, ShipSenseRunMeta } from "@/data/ship-sense";
import { formatDate } from "@/lib/format-date";
import { joinNames, rankRange, staircase, type RankedModel, type Rankings } from "@/lib/rankings";

const shortDate = (iso: string): string => formatDate(iso, "short");

/** "Dec 18 to 21, 2026", "Nov 28 to Dec 3, 2026", or one date when both are the same day. */
export function dateRangeText(from: string, to: string): string {
  if (from === to) {
    return shortDate(from);
  }
  const [fromDay, fromYear] = shortDate(from).split(", ");
  const [toDay, toYear] = shortDate(to).split(", ");
  if (fromYear !== toYear) {
    return `${shortDate(from)} to ${shortDate(to)}`;
  }
  const isSameMonth = from.slice(0, "2026-12".length) === to.slice(0, "2026-12".length);
  return `${fromDay} to ${isSameMonth ? toDay.split(" ")[1] : toDay}, ${toYear}`;
}

/** When the current board was scored: a run takes in later models on the same cases. */
export function scoredWhen({ scoringDates, runDate }: ShipSenseRunMeta): string {
  const last = scoringDates[scoringDates.length - 1];
  return last ? dateRangeText(scoringDates[0].date, last.date) : shortDate(runDate);
}

// A date with more models than this is counted, not listed.
const MAX_NAMED_MODELS = 3;

/**
 * "All 79 models are scored on the same 100 cases: 77 were scored on Dec 18,
 * 2026; Claude Opus 5.6 and Claude Sonnet 5.6 on Dec 21, 2026." Never
 * "answered": a new version can regrade answers a model gave weeks before.
 */
export function scoringDatesText({ scoringDates, modelCount, bankItems }: ShipSenseRunMeta): string {
  const cases = `scored on the same ${bankItems} cases`;
  if (scoringDates.length < 2) {
    return `All ${modelCount} models were ${cases}${scoringDates[0] ? ` on ${shortDate(scoringDates[0].date)}` : ""}.`;
  }
  const groups = scoringDates.map(({ date, labels }, index) => {
    const who = labels.length > MAX_NAMED_MODELS ? labels.length : joinNames(labels);
    const verb = labels.length === 1 ? " was scored" : " were scored";
    return `${who}${index === 0 ? verb : ""} on ${shortDate(date)}`;
  });
  return `All ${modelCount} models are ${cases}: ${groups.join("; ")}.`;
}

function asRanked(row: ShipSenseModelRow): RankedModel {
  const { label, provider, score, lo, hi, priceIn, priceOut } = row;
  const isPriced = priceIn !== null && priceOut !== null;
  return {
    model: label,
    vendor: provider,
    readings: { ship_sense: { score, lo, hi, effort: null, costPerTask: null, ranks: rankRange(row) } },
    price: isPriced ? { model: label, vendor: provider, priceIn, priceOut, contextTokens: null, releasedOn: null } : null,
  };
}

/**
 * Who scores highest, the cheapest model too close to it to call, and the best
 * budget model. Same rule and wording as Top models, over this page's own list.
 */
export function choosingText(lineup: ShipSenseModelRow[], run: ShipSenseRunMeta): string {
  const asOf = run.scoringDates[run.scoringDates.length - 1]?.date ?? run.runDate;
  const board: Rankings = {
    // The page prints the date next to this line, so age is never a reason to stay silent.
    today: asOf,
    models: lineup.map(asRanked),
    dates: { ship_sense: asOf },
    launchLines: [],
    notOpenLine: null,
  };
  return staircase(board, "ship_sense").sentence;
}

/** Stands under the answer. */
export const SHIP_SENSE_LIMITS_NOTE =
  "100 cases reliably show a gap of about 4 points. Smaller gaps are often unclear, and the test covers only one skill.";

/** "On the same cases, 24 of 53 new models clearly beat the one they replaced, and 2 did clearly worse. The other 27 gaps could be chance." */
export function successionText(generations: ShipSenseGeneration[]): string {
  const count = (verdict: ShipSenseGeneration["verdict"]) => generations.filter((g) => g.verdict === verdict).length;
  const better = count("decisive-up");
  const worse = count("decisive-down");
  const unclear = generations.length - better - worse;

  const worseText = worse > 0 ? `, and ${worse} did clearly worse` : "";
  const unclearText = unclear === 1 ? " The other gap could be chance." : ` The other ${unclear} gaps could be chance.`;
  return `On the same cases, ${better} of ${generations.length} new models clearly beat the one they replaced${worseText}.${unclear > 0 ? unclearText : ""}`;
}
