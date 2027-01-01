// Top models page: row types and the board catalog. JSX-free with relative
// imports only, because scripts/prerender-routes.ts reads it under plain Node.
// Live rows come from get_public_ranking_boards(); rankings-snapshot.ts holds
// the same rows for the static first paint.

import type {
  BoardReading,
  ModelPrice,
  RankingBoard,
  RankingRow,
} from "../../supabase/functions/_shared/model-rankings";

export type { BoardReading, ModelPrice, RankingBoard, RankingRow };

export interface RankingCredit {
  /** What the column measures, in the reader's words. */
  label: string;
  description: string;
  sourceName: string;
  sourceUrl: string;
  licenceName: string;
  licenceUrl: string;
}

export interface BoardInfo extends RankingCredit {
  key: RankingBoard;
}

const CC_BY = { licenceName: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/" };

/** In column order; the first one is the default sort. */
export const RANKING_BOARDS: BoardInfo[] = [
  {
    key: "epoch",
    label: "General ability",
    description: "Combines results from many public AI tests into one score. Epoch gives a range for each model, not for the gap between two, so some models we call too close may really be behind.",
    sourceName: "Epoch Capabilities Index",
    sourceUrl: "https://epoch.ai/eci",
    ...CC_BY,
  },
  {
    key: "arena_web",
    label: "Building web apps",
    description: "People compare two web apps built from the same request and vote for the better one.",
    sourceName: "Arena WebDev",
    sourceUrl: "https://arena.ai/leaderboard/code/webdev",
    ...CC_BY,
  },
  {
    key: "arena_agent",
    label: "Agent work",
    description: "Real multi-step tasks people gave an AI agent, scored on their feedback and on its errors.",
    sourceName: "Arena Agent",
    sourceUrl: "https://arena.ai/leaderboard/agent",
    ...CC_BY,
  },
  {
    key: "arena_chat",
    label: "Chat and writing",
    description: "People compare two answers to the same question and vote for the better one. Arena adjusts for length and formatting.",
    sourceName: "Arena Text",
    sourceUrl: "https://arena.ai/leaderboard/chat/text",
    ...CC_BY,
  },
  {
    key: "livebench",
    label: "Fixing code",
    description: "Bugs that real merged pull requests fixed, graded by hidden tests. Each model runs once, and LiveBench publishes no margin of error.",
    sourceName: "LiveBench 2.0",
    sourceUrl: "https://livebench.ai/",
    ...CC_BY,
  },
];

export const PRICE_CREDIT: RankingCredit = {
  label: "Price",
  description: "List price in US dollars per million tokens.",
  sourceName: "models.dev",
  sourceUrl: "https://models.dev/",
  licenceName: "MIT",
  licenceUrl: "https://github.com/anomalyco/models.dev/blob/dev/LICENSE",
};
