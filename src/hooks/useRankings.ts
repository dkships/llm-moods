import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { RANKINGS_SNAPSHOT } from "@/data/rankings-snapshot";
import type { RankingRow } from "@/data/rankings";
import { SHIP_SENSE_GENERATIONS, SHIP_SENSE_LINEUP, SHIP_SENSE_RUN } from "@/data/ship-sense-snapshot";
import { getModelLaunches } from "@/data/vendor-events";
import { getPacificDateLabel } from "@/lib/pacific-day";
import { callRpc } from "@/lib/public-api";
import { buildRankings, fetchedDay, mergeBoards, shipSenseInput, type Rankings } from "@/lib/rankings";

const QUERY_KEY = ["public-ranking-boards"];
// The boards are fetched once a day, so an hour-old copy is as good as new.
const QUERY_STALE_TIME = 60 * 60_000;

// The generated types learn this function when its migration is applied. Its
// rows are checked in mergeBoards, so the cast hides nothing.
const callRankingBoards = callRpc as unknown as (fn: "get_public_ranking_boards") => Promise<unknown>;

const SNAPSHOT_DAY = fetchedDay(RANKINGS_SNAPSHOT);
const SHIP_SENSE = shipSenseInput(SHIP_SENSE_RUN, SHIP_SENSE_LINEUP, SHIP_SENSE_GENERATIONS);
const LAUNCHES = getModelLaunches();

/**
 * Everything Top models shows, always ready: the committed snapshot first, then
 * the live boards where they are newer. A failed request keeps the snapshot.
 * The first render uses the snapshot's own day, because the static page can't
 * read the clock; today's date follows once mounted.
 */
export function useRankings(): Rankings {
  const [today, setToday] = useState(SNAPSHOT_DAY);
  useEffect(() => {
    const timer = setTimeout(() => setToday(getPacificDateLabel(new Date())));
    return () => clearTimeout(timer);
  }, []);

  const { data: boards } = useQuery<RankingRow[]>({
    queryKey: QUERY_KEY,
    initialData: RANKINGS_SNAPSHOT,
    // Age zero: the snapshot is shown at once and still refreshed on mount.
    initialDataUpdatedAt: 0,
    staleTime: QUERY_STALE_TIME,
    queryFn: async ({ client }) => {
      const held = client.getQueryData<RankingRow[]>(QUERY_KEY) ?? RANKINGS_SNAPSHOT;
      return mergeBoards(held, await callRankingBoards("get_public_ranking_boards"));
    },
  });

  return useMemo(
    () => buildRankings({ boards, shipSense: SHIP_SENSE, launches: LAUNCHES, today }),
    [boards, today],
  );
}
