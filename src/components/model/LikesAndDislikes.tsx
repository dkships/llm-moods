import { useState } from "react";
import ShowAllButton from "@/components/model/ShowAllButton";
import TopicList, { TopicRowsSkeleton } from "@/components/TopicList";
import { useTopicBreakdown } from "@/hooks/useVibesData";
import type { TopicList as Topics } from "@/shared/topics";

const TOP_TOPICS = 5;
const SECTION_CLASS = "border-t border-border pt-5";
const PAIR_CLASS = "grid gap-x-10 gap-y-8 md:grid-cols-2 xl:gap-x-16";
// Holds the button's line while topics load, so the page below stays put.
const FOOT_CLASS = "mt-1 flex min-h-11 flex-wrap items-center gap-x-5";

const LIKES = "What people like";
const DISLIKES = "What people don't like";

const topicCount = (list: Topics): number => (list.state === "ready" ? list.topics.length : 0);

const LoadingTopics = () => (
  <div className={SECTION_CLASS}>
    <p className="sr-only" role="status">Loading what people like and don't</p>
    <div className={PAIR_CLASS}>
      {[LIKES, DISLIKES].map((title) => (
        <section key={title}>
          <h2 className="text-section text-foreground">{title}</h2>
          <TopicRowsSkeleton limit={TOP_TOPICS} />
        </section>
      ))}
    </div>
    <div className={FOOT_CLASS} />
  </div>
);

/** One model's praise and complaints, side by side. Nothing at all while the database has no topics. */
const LikesAndDislikes = ({ slug, name }: { slug: string; name: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  const { data: topics, isLoading, isLoadingError } = useTopicBreakdown(28);

  if (isLoading) {
    return <LoadingTopics />;
  }
  if (isLoadingError) {
    return (
      <p className={`${SECTION_CLASS} text-body text-text-secondary`} role="status">
        Couldn't load what people like and don't. Refresh the page to try again.
      </p>
    );
  }

  const own = topics?.[slug];
  if (!own) {
    return null;
  }

  const limit = isOpen ? Infinity : TOP_TOPICS;
  const hasMore = Math.max(topicCount(own.positive), topicCount(own.negative)) > TOP_TOPICS;
  const hasShares = own.positive.state === "ready" || own.negative.state === "ready";
  return (
    <div className={SECTION_CLASS}>
      <div className={PAIR_CLASS}>
        <TopicList title={LIKES} list={own.positive} limit={limit} headingLevel="h2" />
        <TopicList title={DISLIKES} list={own.negative} limit={limit} headingLevel="h2" />
      </div>
      {hasShares && (
        <div className={FOOT_CLASS}>
          {hasMore && (
            <ShowAllButton isOpen={isOpen} onToggle={() => setIsOpen(!isOpen)} openLabel="Show all topics" closeLabel="Show top topics" />
          )}
          <p className="text-meta text-text-tertiary">
            Shares of {name}'s positive and negative posts from the last 28 days.
          </p>
        </div>
      )}
    </div>
  );
};

export default LikesAndDislikes;
