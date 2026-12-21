import { memo } from "react";
import { Link } from "react-router-dom";
import ScoreScale, { ScaleHeader } from "@/components/ScoreScale";
import Surface from "@/components/Surface";
import type { ModelWithVibes } from "@/hooks/useVibesData";
import { formatComplaintLabel, getModelAccent, getVibeStatus } from "@/lib/vibes";
import { trendText } from "@/lib/vibe-copy";

/** One model's score on the shared scale, for side-by-side comparison. */
const ModelCard = memo(({ m }: { m: ModelWithVibes }) => {
  const vibe = getVibeStatus(m.latestScore);

  return (
    <Link
      to={`/model/${m.slug}`}
      className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Surface elevation="lift" className="h-full">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: getModelAccent(m) }} aria-hidden="true" />
              <span className="truncate text-section text-foreground underline-offset-4 group-hover:underline">{m.name}</span>
            </p>
            <p className="mt-0.5 text-meta text-text-tertiary">{vibe.label}</p>
          </div>
          <p className={`text-score ${m.isStale ? "opacity-60" : ""}`} style={{ color: vibe.color }}>
            {m.latestScore}
            <span className="sr-only"> out of 100</span>
          </p>
        </div>
        <ScaleHeader className="mt-5" />
        <ScoreScale score={m.latestScore} history={m.sparkline} muted={m.isStale} className="h-8" />
        <p className="mt-4 flex flex-wrap justify-between gap-x-4 text-meta text-text-secondary">
          <span>{trendText(m)}</span>
          {m.topComplaint && (
            <span>
              <span className="text-text-tertiary">Top complaint: </span>
              {formatComplaintLabel(m.topComplaint)}
            </span>
          )}
        </p>
      </Surface>
    </Link>
  );
});
ModelCard.displayName = "ModelCard";

export default ModelCard;
