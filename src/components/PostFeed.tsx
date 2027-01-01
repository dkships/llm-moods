import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ChatterPost from "@/components/ChatterPost";
import ChipSwitch from "@/components/dashboard/ChipSwitch";
import { mergePosts, type FeedPost } from "@/components/dashboard/merge-posts";
import { ChatterSkeleton } from "@/components/Skeletons";
import { OUTLINE_BUTTON_CLASS } from "@/lib/button-class";

const DEFAULT_PAGE_SIZE = 10;
// One ruled list, not a stack of cards.
const LIST_CLASS = "divide-y divide-border border-y border-border";
const NO_MODELS: string[] = [];

const FILTERS = [
  { value: "all", label: "All" },
  { value: "positive", label: "Positive" },
  { value: "negative", label: "Negative" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

const EMPTY_TEXT: Record<Filter, string> = {
  all: "No posts in the last 7 days.",
  positive: "None of the latest posts are positive.",
  negative: "None of the latest posts are negative.",
};

interface PostFeedProps {
  posts: FeedPost[];
  /** True for the first load and for each later batch. */
  isLoading: boolean;
  showModel: "show" | "hide";
  /** Posts shown at first, and added by each "Show more posts". */
  pageSize?: number;
  onLoadMore?: () => void;
  hasMore?: boolean;
  /** failed: the last batch didn't arrive. */
  loadMoreState?: "ok" | "failed";
  /** Heading that shares a line with the filter. */
  header?: ReactNode;
}

/** A list of posts that can be narrowed to the positive or the negative ones. */
const PostFeed = ({
  posts,
  isLoading,
  showModel,
  pageSize = DEFAULT_PAGE_SIZE,
  onLoadMore,
  hasMore = false,
  loadMoreState = "ok",
  header,
}: PostFeedProps) => {
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(pageSize);
  const askedAt = useRef<number | null>(null);

  const rows = useMemo(
    () => mergePosts(filter === "all" ? posts : posts.filter(({ sentiment }) => sentiment === filter)),
    [posts, filter],
  );
  const shown = rows.slice(0, limit);
  const isFirstLoad = isLoading && posts.length === 0;
  // An older database sends no labels, and then there is nothing to filter by.
  const canFilter = isFirstLoad || posts.some(({ sentiment }) => sentiment);

  // A filter can leave fewer rows than the page holds, so fetch on until it is
  // full. Asking once per batch keeps a failed request from repeating forever.
  const needsMore = hasMore && !isLoading && rows.length < limit;
  useEffect(() => {
    if (!needsMore || askedAt.current === posts.length) {
      return;
    }
    askedAt.current = posts.length;
    onLoadMore?.();
  }, [needsMore, limit, posts.length, onLoadMore]);

  const pickFilter = (next: Filter) => {
    setFilter(next);
    setLimit(pageSize);
  };

  const showMore = () => {
    if (isLoading) {
      return;
    }
    askedAt.current = null;
    setLimit(limit + pageSize);
  };

  return (
    <div>
      {(header || canFilter) && (
        <div className="mb-5 flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
          {header}
          {canFilter && <ChipSwitch label="Posts to show" options={FILTERS} value={filter} onChange={pickFilter} />}
        </div>
      )}

      <p className="sr-only" role="status">
        {isLoading ? "Loading posts" : shown.length > 0 && `${shown.length} ${shown.length === 1 ? "post" : "posts"} shown`}
      </p>

      {isLoading && shown.length === 0 ? (
        <div className={LIST_CLASS}>
          {Array.from({ length: pageSize }, (_, i) => <ChatterSkeleton key={i} />)}
        </div>
      ) : shown.length === 0 ? (
        <p className="border-y border-border py-8 text-body text-text-secondary">{EMPTY_TEXT[filter]}</p>
      ) : (
        <div className={LIST_CLASS}>
          {shown.map(({ post, verdicts, models }) => (
            <ChatterPost key={post.id} post={post} verdicts={verdicts} models={showModel === "show" ? models : NO_MODELS} />
          ))}
        </div>
      )}

      {!isFirstLoad && (rows.length > limit || hasMore) && (
        // Not `disabled`, which would throw keyboard users back to the top of the page.
        <button type="button" onClick={showMore} aria-disabled={isLoading} className={`mt-6 aria-disabled:opacity-60 ${OUTLINE_BUTTON_CLASS}`}>
          {isLoading ? "Loading…" : "Show more posts"}
        </button>
      )}
      {loadMoreState === "failed" && !isLoading && (
        <p className="mt-3 text-body text-text-secondary" role="status">Couldn't load more posts. Try again.</p>
      )}
    </div>
  );
};

export default PostFeed;
