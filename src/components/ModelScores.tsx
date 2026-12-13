import type { ReactNode } from "react";
import { useModelsWithLatestVibes, usePrefetchModelDetail } from "@/hooks/useVibesData";
import { formatTimeAgo } from "@/lib/vibes";
import ModelCard from "./ModelCard";
import { CardSkeleton } from "./Skeletons";
import Surface from "./Surface";

const ModelScores = ({ header }: { header: (updated: string | null) => ReactNode }) => {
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
      {header(oldest ? `Updated ${formatTimeAgo(oldest)}` : null)}
      {isError ? (
        <Surface className="text-center" role="status">
          <p className="text-section text-foreground">Model scores are unavailable</p>
          <p className="mt-2 text-body text-text-tertiary">Refresh the page to try again.</p>
        </Surface>
      ) : (
        <div className="grid gap-4 min-[560px]:grid-cols-2 lg:grid-cols-4" aria-busy={isLoading}>
          {isLoading ? (
            <>
              <span role="status" className="sr-only">Loading model scores</span>
              {Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} />)}
            </>
          ) : models.map((model) => (
            <ModelCard key={model.id} m={model} onHover={prefetch} />
          ))}
        </div>
      )}
    </>
  );
};

export default ModelScores;
