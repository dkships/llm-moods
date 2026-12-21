import type { ReactNode } from "react";
import { useModelsWithLatestVibes, usePrefetchModelDetail, type ModelWithVibes } from "@/hooks/useVibesData";
import { formatTimeAgo } from "@/lib/vibes";
import ScoreBoard, { ScoreBoardSkeleton } from "./ScoreBoard";
import Surface from "./Surface";

interface ScoresContext {
  models: ModelWithVibes[];
  /** "Updated 1h ago", or null before the scores load. */
  updated: string | null;
}

const ModelScores = ({ header }: { header: (context: ScoresContext) => ReactNode }) => {
  const { data: models = [], isLoading, isError } = useModelsWithLatestVibes();
  const prefetch = usePrefetchModelDetail();

  // Use the oldest ingest so a healthy scraper cannot mask a stalled one.
  const oldest = models.reduce<string | null>((time, model) => {
    if (!model.lastUpdated) {
      return time;
    }
    return !time || Date.parse(model.lastUpdated) < Date.parse(time) ? model.lastUpdated : time;
  }, null);

  return (
    <>
      {header({ models, updated: oldest ? `Updated ${formatTimeAgo(oldest)}` : null })}
      {isError ? (
        <Surface role="status">
          <p className="text-section text-foreground">Couldn't load model scores</p>
          <p className="mt-2 text-body text-text-secondary">Refresh the page to try again.</p>
        </Surface>
      ) : isLoading ? (
        <ScoreBoardSkeleton />
      ) : (
        <ScoreBoard models={models} onHover={prefetch} />
      )}
    </>
  );
};

export default ModelScores;
