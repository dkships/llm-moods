// What people like and dislike, in the words the site uses, and the rules for
// showing it. The keys must match supabase/functions/_shared/topics.ts, which
// assigns them.

export type TopicSentiment = "negative" | "positive";

export const COMPLAINT_TOPIC_LABELS = {
  refuses: "Refuses or blocks requests",
  bad_code: "Bad code, apps or sites",
  images_voice: "Images, video and voice",
  tone: "Annoying tone or writing",
  rival_better: "Another AI is better",
  acts_alone: "Acts without permission",
  weak_thinking: "Poor reasoning",
  got_worse: "Got worse lately",
  wrong_answers: "Wrong or made-up answers",
  ignores_request: "Doesn't do what you ask",
  privacy_company: "Privacy and company trust",
  limits_price: "Usage limits and price",
  forgets: "Forgets earlier context",
  slow_broken: "Slow or glitchy",
} as const;

export const PRAISE_TOPIC_LABELS = {
  builds: "Builds apps and games",
  daily_help: "Helps with life and work",
  clear_answers: "Clear, accurate answers",
  creative: "Creative writing and ideas",
  good_company: "Good to talk to",
  images_voice: "Images, video and voice",
  beats_rivals: "Better than other AIs",
  works_alone: "Reliable on long jobs",
  fast_value: "Fast or good value",
  got_better: "Got better lately",
} as const;

export type ComplaintTopic = keyof typeof COMPLAINT_TOPIC_LABELS;
export type PraiseTopic = keyof typeof PRAISE_TOPIC_LABELS;

// Labelled posts that name no topic. They count in a model's total and are
// shown as one plain line, never ranked beside the topics.
export const REMAINDER_TOPICS = ["no_reason", "not_about_model"] as const;
export const NO_REASON_LABEL = "No clear reason";

// Shown instead of shares while too many posts wait for a topic.
export const TOPICS_SORTING_NOTE = "Still sorting recent posts into topics.";
// Goes with any page that shows topics of more than one model.
export const TOPICS_MIX_NOTE =
  "Each model's posts come from a different mix of sites, so compare topics within a model.";

const LABELS: Record<TopicSentiment, ReadonlyMap<string, string>> = {
  negative: new Map(Object.entries(COMPLAINT_TOPIC_LABELS)),
  positive: new Map(Object.entries(PRAISE_TOPIC_LABELS)),
};

// The label of a topic that can be ranked or named on a post. null for the
// remainder, for a topic of the other sentiment and for any unknown key, so a
// raw key can never reach the page.
export function topicLabel(sentiment: string | null | undefined, topic: string | null | undefined): string | null {
  if ((sentiment !== "negative" && sentiment !== "positive") || !topic) {
    return null;
  }
  return LABELS[sentiment].get(topic) ?? null;
}

// One row of get_public_topic_breakdown. A null topic is the posts that have
// none yet, so the rows of a model and sentiment add up to total_posts.
export interface TopicRow {
  model_slug: string;
  sentiment: string;
  topic: string | null;
  posts: number;
  total_posts: number;
  untagged_posts: number;
}

export interface TopicShare {
  topic: string;
  label: string;
  posts: number;
  percent: number;
}

// empty: no posts. sorting: show TOPICS_SORTING_NOTE and no shares.
export type TopicList =
  | { state: "empty" | "sorting" }
  | { state: "ready"; totalPosts: number; topics: TopicShare[]; unclearPercent: number };

const MAX_UNTAGGED_SHARE = 0.1;
// Fewer posts than this are too few to name a top topic.
const MIN_TOP_TOPIC_POSTS = 20;

const percentOf = (posts: number, total: number) => Math.round((100 * posts) / total);

// One model's topics for one sentiment, biggest first. Shares are of every post
// with that sentiment, so the posts behind no listed topic are never hidden:
// they are unclearPercent, shown as NO_REASON_LABEL. That includes the few that
// still wait for a topic, a tenth of the posts at most.
export function topicList(rows: TopicRow[], modelSlug: string, sentiment: TopicSentiment): TopicList {
  const own = rows.filter((row) => row.model_slug === modelSlug && row.sentiment === sentiment);
  const total = own[0]?.total_posts ?? 0;
  if (total === 0) {
    return { state: "empty" };
  }
  if (own[0].untagged_posts / total > MAX_UNTAGGED_SHARE) {
    return { state: "sorting" };
  }

  const topics = own
    .flatMap(({ topic, posts }) => {
      const label = topicLabel(sentiment, topic);
      return topic && label ? [{ topic, label, posts, percent: percentOf(posts, total) }] : [];
    })
    .sort((a, b) => b.posts - a.posts);
  const named = topics.reduce((sum, { posts }) => sum + posts, 0);
  return { state: "ready", totalPosts: total, topics, unclearPercent: percentOf(total - named, total) };
}

// The label of the biggest topic, or of each one that rounds to the same share.
// Empty when there is no honest answer.
export function topTopics(list: TopicList): string[] {
  if (list.state !== "ready" || list.totalPosts < MIN_TOP_TOPIC_POSTS) {
    return [];
  }
  return list.topics.filter(({ percent }) => percent === list.topics[0].percent).map(({ label }) => label);
}
