/**
 * The rows of get_public_topic_breakdown(), arranged by model. The rules for a
 * share, the remainder and "still sorting" live in shared/topics.ts.
 */

import { topicList, topTopics, type TopicList, type TopicRow, type TopicSentiment } from "@/shared/topics";

export type ModelTopics = Record<TopicSentiment, TopicList>;
/** By model slug. A model without any posts is missing. */
export type TopicsByModel = Partial<Record<string, ModelTopics>>;

export function topicsByModel(rows: TopicRow[]): TopicsByModel {
  const slugs = [...new Set(rows.map(({ model_slug }) => model_slug))];
  return Object.fromEntries(slugs.map((slug) => [
    slug,
    { negative: topicList(rows, slug, "negative"), positive: topicList(rows, slug, "positive") },
  ]));
}

/**
 * The top topic in words, naming every topic that rounds to the same share:
 * "Refuses or blocks requests; usage limits and price". Semicolons, because
 * some labels hold a comma. null when there is nothing fair to name.
 */
export function leadTopicText(list: TopicList | undefined): string | null {
  const names = list ? topTopics(list) : [];
  return names.map((name, i) => (i === 0 ? name : name[0].toLowerCase() + name.slice(1))).join("; ") || null;
}
