import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { RANKINGS_SNAPSHOT } from "@/data/rankings-snapshot";
import type { RankingRow } from "@/data/rankings";
import { fetchBoards, rankingsOn } from "@/lib/live-rankings";
import { getPacificDateLabel } from "@/lib/pacific-day";
import { fetchedDay, type Rankings } from "@/lib/rankings";

const QUERY_KEY = ["public-ranking-boards"];
// The boards are fetched once a day, so an hour-old copy is as good as new.
const QUERY_STALE_TIME = 60 * 60_000;

const SNAPSHOT_DAY = fetchedDay(RANKINGS_SNAPSHOT);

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
    queryFn: ({ client }) => fetchBoards(client.getQueryData<RankingRow[]>(QUERY_KEY) ?? RANKINGS_SNAPSHOT),
  });

  return useMemo(() => rankingsOn(today, boards), [boards, today]);
}
