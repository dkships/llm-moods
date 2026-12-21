import { memo } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import Surface from "@/components/Surface";
import { getVibeStatus, formatComplaintLabel, getModelAccent } from "@/lib/vibes";
import type { ModelWithVibes } from "@/hooks/useVibesData";
import Sparkline from "./Sparkline";

interface ModelCardProps {
  m: ModelWithVibes;
  onHover?: (slug: string, id: string) => void;
}

const ModelCard = memo(({ m, onHover }: ModelCardProps) => {
  const vibe = getVibeStatus(m.latestScore);
  const brandColor = getModelAccent(m);

  const trendUp = m.trend.direction === "up" && !m.isLatestCarryForward && !m.isStale;
  const trendDown = m.trend.direction === "down" && !m.isLatestCarryForward && !m.isStale;
  const trendCaption = m.isStale
    ? "Score out of date"
    : m.isLatestCarryForward
    ? "No new posts"
    : trendUp
    ? `+${m.trend.pts} pts`
    : trendDown
    ? `-${m.trend.pts} pts`
    : "No change";
  const postsCaption = `${(m.totalPosts || 0).toLocaleString()} posts in 7 days`;

  return (
    <Link
      to={`/model/${m.slug}`}
      onMouseEnter={() => onHover?.(m.slug, m.id)}
      className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Surface size="bare" elevation="lift" className="h-full overflow-hidden">
        <div className="p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: brandColor }} aria-hidden="true" />
              <p className="truncate text-section text-foreground">{m.name}</p>
            </div>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-text-tertiary group-hover:text-foreground" aria-hidden="true" />
          </div>
          <p className="mt-1 text-mono-cap text-text-tertiary">{vibe.label}</p>

          <div className="mt-4 flex flex-wrap sm:mt-5 items-end justify-between gap-x-3 gap-y-2">
            <p className="flex items-baseline gap-2">
              <span
                className={`tabular-nums text-score ${m.isStale ? "opacity-60" : ""}`}
                style={{ color: vibe.color }}
              >
                {m.latestScore}
              </span>
              <span className="text-meta text-text-tertiary">/ 100</span>
            </p>
            <span className="pb-1 text-mono-cap text-text-secondary">{trendCaption}</span>
          </div>

          {m.sparkline.length > 1 && (
            <div className="mt-4 h-10" aria-hidden="true">
              <Sparkline data={m.sparkline} accent={brandColor} />
            </div>
          )}

          <p className="mt-3 text-mono-cap text-text-tertiary">
            {postsCaption}
            {m.scoreBasisStatus === "thin_sample" && (
              <span
                className="text-text-tertiary"
                title="This score rests on only a few posts"
              >
                {" "}· low sample
              </span>
            )}
          </p>

          {m.topComplaint && (
            <div className="mt-3 flex items-baseline gap-2 border-t border-border pt-3 sm:mt-4 sm:pt-4">
              <span className="shrink-0 text-mono-cap text-text-tertiary">Top complaint</span>
              <span className="min-w-0 break-words text-body font-medium text-foreground">
                {formatComplaintLabel(m.topComplaint)}
              </span>
            </div>
          )}
        </div>
      </Surface>
    </Link>
  );
});
ModelCard.displayName = "ModelCard";

export default ModelCard;
