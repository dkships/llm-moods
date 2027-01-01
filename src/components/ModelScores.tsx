import type { ReactNode } from "react";
import { useModelsWithLatestVibes, usePrefetchModelDetail, useTopicBreakdown } from "@/hooks/useVibesData";
import { formatTimeAgo } from "@/lib/vibes";
import ScoreBoard, { ScoreBoardSkeleton } from "./ScoreBoard";
import Surface from "./Surface";

const TOP_COMPLAINT_DAYS = 7;

interface ScoresContext {
  /** "Updated 1h ago", or null before the scores load. */
  updated: string | null;
}

const ModelScores = ({ header }: { header: (context: ScoresContext) => ReactNode }) => {
  const { data: models = [], isLoading } = useModelsWithLatestVibes();
  const { data: topics } = useTopicBreakdown(TOP_COMPLAINT_DAYS);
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
      {header({ updated: oldest ? `Updated ${formatTimeAgo(oldest)}` : null })}
      {isLoading ? (
        <ScoreBoardSkeleton />
      ) : models.length === 0 ? (
        // Not the query's error flag: a failed refresh keeps the scores it had.
        <Surface role="status">
          <p className="text-section text-foreground">Couldn't load model scores</p>
          <p className="mt-2 text-body text-text-secondary">Refresh the page to try again.</p>
        </Surface>
      ) : (
        <ScoreBoard models={models} topics={topics} onHover={prefetch} />
      )}
    </>
  );
};

export default ModelScores;
