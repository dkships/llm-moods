/**
 * The rows of a post feed. A post that names several models is stored once per
 * model, each copy with its own label, so a plain list would show the same text
 * twice in a row. Here it becomes one row that says what it means for each.
 */

import type { PostSentiment, RecentChatterPost, VibePost } from "@/hooks/useVibesData";
import { topicLabel } from "@/shared/topics";

/** A model page's posts don't carry their model; the dashboard's do. */
export type FeedPost = VibePost & Partial<Pick<RecentChatterPost, "models">>;

export interface PostVerdict {
  sentiment: PostSentiment;
  /** What follows the word: ", refuses or blocks requests" or " about ChatGPT". */
  detail: string;
}

export interface FeedRow {
  post: FeedPost;
  verdicts: PostVerdict[];
  /** Models to name beside the source. Empty when the verdicts name them. */
  models: string[];
}

// Enough text to tell two posts apart when neither has a link.
const SAME_TEXT_LENGTH = 200;

function postKey(post: FeedPost): string {
  const text = post.translated_content || post.content || post.title || "";
  return post.source_url || `${post.source}::${text.slice(0, SAME_TEXT_LENGTH)}`;
}

const unique = <Item>(items: Item[]): Item[] => [...new Set(items)];

const modelNames = (copies: FeedPost[]): string[] =>
  unique(copies.flatMap(({ models }) => models?.name ?? []));

// "ChatGPT", "ChatGPT and Claude", "ChatGPT, Claude, and Grok".
function listNames(names: string[]): string {
  if (names.length < 3) {
    return names.join(" and ");
  }
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

// Topics are written as headings ("Bad code, apps or sites"); here one ends a phrase.
function topicDetail(copies: FeedPost[]): string {
  const labels = unique(copies.map(({ sentiment, topic }) => topicLabel(sentiment, topic)));
  const [label] = labels;
  return labels.length === 1 && label ? `, ${label[0].toLowerCase()}${label.slice(1)}` : "";
}

function toRow(copies: FeedPost[]): FeedRow {
  const [post] = copies;
  const sentiments = unique(copies.flatMap(({ sentiment }) => sentiment ?? []));
  if (sentiments.length < 2) {
    return {
      post,
      verdicts: sentiments.map((sentiment) => ({ sentiment, detail: topicDetail(copies) })),
      models: modelNames(copies),
    };
  }

  // "Negative about ChatGPT", then "Positive about Claude".
  return {
    post,
    verdicts: sentiments.map((sentiment) => {
      const named = modelNames(copies.filter((copy) => copy.sentiment === sentiment));
      return { sentiment, detail: ` about ${listNames(named)}` };
    }),
    models: [],
  };
}

export function mergePosts(posts: FeedPost[]): FeedRow[] {
  const groups = new Map<string, FeedPost[]>();
  for (const post of posts) {
    const key = postKey(post);
    groups.set(key, [...(groups.get(key) ?? []), post]);
  }
  return [...groups.values()].map(toRow);
}
