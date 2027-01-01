import { memo } from "react";
import Tag from "@/components/Tag";
import type { PostVerdict } from "@/components/dashboard/merge-posts";
import type { PostSentiment } from "@/hooks/useVibesData";
import { getSafeExternalUrl } from "@/lib/safe-url";
import { decodeHTMLEntities, formatTimeAgo, sourceLabel } from "@/lib/vibes";

// From `md` the label and source get their own column. items-start keeps the
// text from stretching to that column's height, which drew a slice of a third
// line under the clamp.
const ROW_CLASS = "block py-4 md:grid md:grid-cols-[17rem_minmax(0,1fr)] md:items-start md:gap-x-8";

const SENTIMENTS: Record<PostSentiment, { word: string; color: string }> = {
  positive: { word: "Positive", color: "text-primary" },
  negative: { word: "Negative", color: "text-destructive-text" },
  neutral: { word: "Neutral", color: "" },
};

interface ChatterPostProps {
  post: {
    id: string;
    source: string;
    source_url?: string | null;
    title?: string | null;
    content?: string | null;
    translated_content?: string | null;
    original_language?: string | null;
    posted_at?: string | null;
  };
  verdicts: PostVerdict[];
  /** Models to name beside the source. */
  models: string[];
}

/** One post: "Negative, refuses or blocks requests", where it is from, then its text. */
const ChatterPost = memo(({ post, verdicts, models }: ChatterPostProps) => {
  const sourceUrl = getSafeExternalUrl(post.source_url);
  const source = sourceLabel(post.source);
  const from = [source, post.posted_at ? formatTimeAgo(post.posted_at) : ""].filter(Boolean).join(", ");

  const content = (
    <>
      <div className="text-meta text-text-tertiary">
        {verdicts.map(({ sentiment, detail }) => (
          <p key={sentiment} className="text-label text-text-secondary">
            <span className={SENTIMENTS[sentiment].color}>{SENTIMENTS[sentiment].word}</span>{detail}
          </p>
        ))}
        <p className="flex flex-wrap gap-x-3">
          {models.length > 0 && <span className="font-medium text-text-secondary">{models.join(", ")}</span>}
          <span>{from}</span>
        </p>
      </div>
      {/* Cap the measure: full-width rows ran ~180-character lines on desktop. */}
      <p className="mt-1.5 line-clamp-3 max-w-[75ch] [overflow-wrap:anywhere] text-body text-foreground md:mt-0 md:line-clamp-2">
        {decodeHTMLEntities(post.translated_content || post.content || post.title || "")}
        {post.original_language && (
          <Tag className="ml-1.5">Translated from {post.original_language.toUpperCase()}</Tag>
        )}
      </p>
    </>
  );

  if (!sourceUrl) {
    return <div className={ROW_CLASS}>{content}</div>;
  }
  return (
    <a
      href={sourceUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`${ROW_CLASS} transition-colors hover:bg-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
    >
      {content}
    </a>
  );
});
ChatterPost.displayName = "ChatterPost";

export default ChatterPost;
