/**
 * Today's rankings from the live boards. Top models always needs this; Home
 * loads it only once its rankings come near, to keep the boards out of the
 * first download.
 */

import { RANKINGS_SNAPSHOT } from "@/data/rankings-snapshot";
import type { RankingRow } from "@/data/rankings";
import { SHIP_SENSE_GENERATIONS, SHIP_SENSE_LINEUP, SHIP_SENSE_RUN } from "@/data/ship-sense-snapshot";
import { getModelLaunches } from "@/data/vendor-events";
import { getPacificDateLabel } from "@/lib/pacific-day";
import { callRpc } from "@/lib/public-api";
import { buildRankings, buildTeaser, mergeBoards, shipSenseInput, type Rankings, type RankingsTeaser } from "@/lib/rankings";

const SHIP_SENSE = shipSenseInput(SHIP_SENSE_RUN, SHIP_SENSE_LINEUP, SHIP_SENSE_GENERATIONS);
const LAUNCHES = getModelLaunches();

// The generated types learn this function when its migration is applied. Its
// rows are checked in mergeBoards, so the cast hides nothing.
const callRankingBoards = callRpc as unknown as (fn: "get_public_ranking_boards") => Promise<unknown>;

/** The held boards, with each one replaced where the site has a newer copy. */
export async function fetchBoards(held: RankingRow[]): Promise<RankingRow[]> {
  return mergeBoards(held, await callRankingBoards("get_public_ranking_boards"));
}

export function rankingsOn(today: string, boards: RankingRow[]): Rankings {
  return buildRankings({ boards, shipSense: SHIP_SENSE, launches: LAUNCHES, today });
}

/** The Home rows by the same rules as the page, as of now. */
export async function loadLiveTeaser(): Promise<RankingsTeaser> {
  const boards = await fetchBoards(RANKINGS_SNAPSHOT);
  return buildTeaser(rankingsOn(getPacificDateLabel(new Date()), boards));
}
