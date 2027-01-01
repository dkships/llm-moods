import { Shimmer } from "@/components/Skeletons";
import { NO_REASON_LABEL, TOPICS_SORTING_NOTE, type TopicList as Topics } from "@/shared/topics";

const DEFAULT_LIMIT = 5;
// The share that fills a bar. Fixed, so the bars of two lists on one page have
// one scale, and low, because a single topic rarely passes a third of the posts.
const FULL_BAR_PERCENT = 40;

// The list adapts to its own width, not the window's: a half-page column gets
// label, percent and bar on one line, a quarter-page one puts the bar below.
const LIST_CLASS = "mt-2 [container-type:inline-size]";
const ROW_CLASS =
  "grid min-h-12 grid-cols-[minmax(0,1fr)_auto] content-center items-baseline gap-x-3 gap-y-1.5 [@container(min-width:21rem)]:min-h-8 [@container(min-width:21rem)]:grid-cols-[12.5rem_2.25rem_minmax(0,1fr)] [@container(min-width:21rem)]:items-center [@container(min-width:30rem)]:grid-cols-[13rem_2.25rem_minmax(0,1fr)] [@container(min-width:30rem)]:gap-x-4";
const BAR_CLASS = "col-span-2 h-1 [@container(min-width:21rem)]:col-span-1 [@container(min-width:21rem)]:h-1.5";

interface TopicRowsProps {
  list: Topics;
  limit?: number;
}

/** The topics without a heading, for a page that draws its own. */
export const TopicRows = ({ list, limit = DEFAULT_LIMIT }: TopicRowsProps) => {
  if (list.state !== "ready") {
    return (
      <p className="mt-2 text-body text-text-secondary">
        {list.state === "sorting" ? TOPICS_SORTING_NOTE : "No posts yet."}
      </p>
    );
  }

  const fullBar = Math.max(FULL_BAR_PERCENT, list.topics[0]?.percent ?? 0);
  return (
    <>
      <ol className={LIST_CLASS}>
        {list.topics.slice(0, limit).map(({ topic, label, percent }) => (
          <li key={topic} className={ROW_CLASS}>
            <span className="text-body leading-snug text-foreground">{label}</span>
            <span className="text-right text-label tabular-nums text-foreground">{percent === 0 ? "<1" : percent}%</span>
            <span className={BAR_CLASS} aria-hidden="true">
              <span className="block h-full rounded-r bg-usual" style={{ width: `${(percent / fullBar) * 100}%` }} />
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-meta text-text-tertiary">
        {NO_REASON_LABEL}: {list.unclearPercent}%. From {list.totalPosts.toLocaleString("en-US")} posts.
      </p>
    </>
  );
};

/** Same boxes as TopicRows, so nothing below it moves when the topics arrive. */
export const TopicRowsSkeleton = ({ limit = DEFAULT_LIMIT }: { limit?: number }) => (
  <div aria-hidden="true">
    <div className={LIST_CLASS}>
      {Array.from({ length: limit }, (_, i) => (
        <div key={i} className={ROW_CLASS}>
          <Shimmer className="h-[21px] w-36 max-w-full" />
          <Shimmer className="h-[18px] w-8" />
          <Shimmer className={BAR_CLASS} />
        </div>
      ))}
    </div>
    <Shimmer className="mt-2 h-5 w-52 max-w-full" />
  </div>
);

interface TopicListProps extends TopicRowsProps {
  title: string;
  headingLevel?: "h2" | "h3";
}

/** One model's most common topics, each as a share of all its posts with that sentiment. */
const TopicList = ({ title, headingLevel: Heading = "h3", ...rows }: TopicListProps) => (
  <section>
    <Heading className="text-section text-foreground">{title}</Heading>
    <TopicRows {...rows} />
  </section>
);

export default TopicList;
