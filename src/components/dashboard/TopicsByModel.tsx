import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import ChipSwitch from "@/components/dashboard/ChipSwitch";
import { TopicRows, TopicRowsSkeleton } from "@/components/TopicList";
import { TRACKED_MODELS } from "@/data/tracked-models";
import { useTopicBreakdown } from "@/hooks/useVibesData";
import { TOPICS_MIX_NOTE, type TopicList, type TopicSentiment } from "@/shared/topics";

const TOPIC_DAYS = 28;
const SHOWN_TOPICS = 5;

const SIDES = [
  { value: "negative", label: "Complaints" },
  { value: "positive", label: "Praise" },
] as const satisfies readonly { value: TopicSentiment; label: string }[];

const TITLES: Record<TopicSentiment, string> = {
  negative: "What people complain about",
  positive: "What people like",
};

const NO_POSTS: TopicList = { state: "empty" };

interface ModelTopicsProps {
  name: string;
  /** undefined while loading. */
  list: TopicList | undefined;
  /** On phones each list opens from its heading. Wider screens always show it. */
  startsOpen: boolean;
}

const ModelTopics = ({ name, list, startsOpen }: ModelTopicsProps) => {
  const [isOpen, setIsOpen] = useState(startsOpen);
  const bodyId = useId();

  return (
    <li className="border-b border-border sm:border-0">
      <h3 className="text-section text-foreground">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={() => setIsOpen(!isOpen)}
          className="flex min-h-14 w-full items-center justify-between rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:hidden"
        >
          {name}
          <ChevronDown className={`h-5 w-5 text-text-tertiary transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        <span className="hidden sm:inline">{name}</span>
      </h3>
      <div id={bodyId} className={`pb-5 sm:block sm:pb-0 ${isOpen ? "" : "hidden"}`}>
        {list ? <TopicRows list={list} limit={SHOWN_TOPICS} /> : <TopicRowsSkeleton limit={SHOWN_TOPICS} />}
      </div>
    </li>
  );
};

/** What each model's negative, or positive, posts are about: one list per model. */
const TopicsByModel = () => {
  const [side, setSide] = useState<TopicSentiment>("negative");
  const { data: topics, isLoading } = useTopicBreakdown(TOPIC_DAYS);
  // The database has no topics yet.
  if (topics === null) {
    return null;
  }

  return (
    <section className="border-t border-border" aria-labelledby="dashboard-topics">
      <div className="container py-12 sm:py-16">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <h2 id="dashboard-topics" className="text-page text-foreground">{TITLES[side]}</h2>
          <ChipSwitch label="Topics to show" options={SIDES} value={side} onChange={setSide} />
        </div>
        <p className="mt-3 max-w-[70ch] text-pretty text-body text-text-secondary">
          The top five topics, as a share of each model's own {side} posts over the last {TOPIC_DAYS} days. {TOPICS_MIX_NOTE}
        </p>
        {isLoading || topics ? (
          <ul className="mt-6 sm:mt-8 sm:grid sm:grid-cols-2 sm:gap-x-10 sm:gap-y-10 lg:grid-cols-4 lg:gap-x-8 xl:gap-x-12">
            {TRACKED_MODELS.map(({ slug, name }, i) => (
              <ModelTopics
                key={slug}
                name={name}
                list={topics ? topics[slug]?.[side] ?? NO_POSTS : undefined}
                startsOpen={i === 0}
              />
            ))}
          </ul>
        ) : (
          <p className="mt-6 text-body text-foreground" role="status">Topics didn't load. Refresh the page to try again.</p>
        )}
      </div>
    </section>
  );
};

export default TopicsByModel;
