import { memo } from "react";
import { ArrowUpRight } from "lucide-react";
import Tag from "@/components/Tag";
import { formatTimeAgo, formatSourceDisplay, decodeHTMLEntities } from "@/lib/vibes";
import { getSafeExternalUrl } from "@/lib/safe-url";

/** Wrapper for a run of posts: one ruled list, not a stack of cards. */
export const POST_LIST_CLASS = "divide-y divide-border border-y border-border";

const ROW_CLASS = {
  wide: "block py-4 md:grid md:grid-cols-[9.5rem_minmax(0,1fr)_1rem] md:gap-x-8 md:py-5",
  stacked: "block py-4",
} as const;

const META_CLASS = {
  wide: "md:block",
  stacked: "",
} as const;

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
    models?: { name?: string | null } | null;
  };
  /** Extra meta segment to insert before the timestamp (e.g. product surface). */
  extraMeta?: string | null;
  /** Hide the model attribution (e.g. on a single-model page where it's implicit). */
  hideModel?: boolean;
  /** "wide" puts the source in its own column; "stacked" suits half-width lists. */
  layout?: keyof typeof ROW_CLASS;
}

const ChatterPost = memo(({ post, extraMeta, hideModel = false, layout = "wide" }: ChatterPostProps) => {
  const src = formatSourceDisplay(post.source);
  const sourceUrl = getSafeExternalUrl(post.source_url);

  const model = hideModel ? null : post.models?.name;
  const metaClass = META_CLASS[layout];
  const when = post.posted_at ? formatTimeAgo(post.posted_at) : null;

  const content = (
    <>
      <p className={`flex flex-wrap gap-x-3 text-meta text-text-tertiary ${metaClass}`}>
        <span className={`font-medium text-text-secondary ${metaClass}`}>{model ?? src.label}</span>
        {model && <span className={metaClass}>{src.label}</span>}
        {extraMeta && <span className={metaClass}>{extraMeta}</span>}
        {when && <span className={metaClass}>{when}</span>}
      </p>
      {/* Cap the measure: full-width rows ran ~180-character lines on desktop. */}
      <p className={`mt-1.5 line-clamp-3 max-w-[75ch] [overflow-wrap:anywhere] text-body text-foreground ${layout === "wide" ? "md:mt-0 md:line-clamp-2" : ""}`}>
        {decodeHTMLEntities(post.translated_content || post.content || post.title || "")}
        {post.original_language && (
          <Tag className="ml-1.5">
            Translated from {post.original_language.toUpperCase()}
          </Tag>
        )}
      </p>
      {sourceUrl && layout === "wide" && (
        <ArrowUpRight className="hidden h-4 w-4 justify-self-end text-text-tertiary transition-colors group-hover:text-foreground md:block" aria-hidden="true" />
      )}
    </>
  );

  if (sourceUrl) {
    return (
      <a
        href={sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={`${ROW_CLASS[layout]} group transition-colors hover:bg-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
      >
        {content}
      </a>
    );
  }

  return <div className={ROW_CLASS[layout]}>{content}</div>;
});
ChatterPost.displayName = "ChatterPost";

export default ChatterPost;
