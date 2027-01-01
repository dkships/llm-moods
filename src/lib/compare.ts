/** The rules and words of the Compare page that no other page needs. */

import { TRACKED_MODELS } from "@/data/tracked-models";
import type { ModelSlug } from "@/data/vendor-events";
import { leadTopicText } from "@/lib/topic-shares";
import { weekPhrase } from "@/lib/vibe-copy";
import type { WeekShift } from "@/lib/week-shift";
import type { TopicList } from "@/shared/topics";

export type Side = "a" | "b";
export type Pair = Record<Side, ModelSlug>;

/** Fixed, so the static page can show real names before any score arrives. */
export const DEFAULT_PAIR: Pair = { a: "claude", b: "chatgpt" };

function asSlug(value: string | null): ModelSlug | null {
  return TRACKED_MODELS.find(({ slug }) => slug === value)?.slug ?? null;
}

function defaultRival(slug: ModelSlug): ModelSlug {
  return slug === DEFAULT_PAIR.a ? DEFAULT_PAIR.b : DEFAULT_PAIR.a;
}

/** The pair a link names: "?a=gemini&b=grok". A side that is missing or unknown gets a default. */
export function readPair(params: URLSearchParams): Pair {
  const a = asSlug(params.get("a"));
  const b = asSlug(params.get("b"));
  if (a) {
    return { a, b: b && b !== a ? b : defaultRival(a) };
  }
  return b ? { a: defaultRival(b), b } : DEFAULT_PAIR;
}

/** One side picks a model. Picking the other side's model swaps the two. */
export function pickModel(pair: Pair, side: Side, slug: ModelSlug): Pair {
  const other = side === "a" ? "b" : "a";
  return { ...pair, [side]: slug, [other]: pair[other] === slug ? pair[side] : pair[other] };
}

interface SideWeek {
  name: string;
  week: WeekShift | null;
}

/**
 * Both weeks in one line, each against that model's own four weeks before:
 * "Over the past 7 days, Claude averaged 52, down from 58 in the four weeks
 * before. ChatGPT averaged 60, about the same."
 */
export function pairWeekText(sides: [SideWeek, SideWeek]): string {
  if (sides.every(({ week }) => !week)) {
    return `${sides[0].name} and ${sides[1].name} have too few daily scores to compare.`;
  }

  const firstKnown = sides.find(({ week }) => week);
  const sentences = sides.map(({ name, week }) => {
    if (!week) {
      return `${name} has too few daily scores to compare.`;
    }
    const average = `${name} averaged ${weekPhrase(week)}`;
    if (name !== firstKnown?.name) {
      return `${average}.`;
    }
    return `Over the past 7 days, ${average}${week.direction === "steady" ? " as" : ""} in the four weeks before.`;
  });
  return sentences.join(" ");
}

/** A model's top topic in words, or why it has none. */
export function topicCellText(list: TopicList | undefined): string {
  if (list?.state === "sorting") {
    return "Still sorting recent posts";
  }
  return leadTopicText(list) ?? "Too few posts";
}

/** Model prices get read as what an app costs. */
export const API_PRICE_NOTE =
  "API prices are what developers pay per token, a small piece of text. They are not what the ChatGPT or Claude app costs.";

/** Why two rows that readers may look for are missing. */
export const COMPARE_LIMITS_NOTE =
  "This table leaves out topic percentages and incident counts, because neither compares fairly. Each model's posts come from a different mix of sites, and each company decides which incidents it reports.";
