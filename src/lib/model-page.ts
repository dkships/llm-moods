/** The rules and words of the model page that no other page needs. */

import type { ModelWithVibes, SourceBreakdownItem } from "@/hooks/useVibesData";
import type { VendorStatusEvent } from "@/hooks/useVendorStatus";
import { TRACKED_MODELS } from "@/data/tracked-models";
import type { ModelSlug, Vendor } from "@/data/vendor-events";
import { getPacificDateLabel } from "@/lib/pacific-day";
import { bestOfVendor, formatPricePair, joinNames, type Rankings } from "@/lib/rankings";
import { scoreDayText } from "@/lib/vibe-copy";
import { sourceLabel, toWholePercents } from "@/lib/vibes";

/** The page's fixed heading: it never changes under the reader once the score arrives. */
export const weekQuestion = (name: string): string => `Is ${name} having a bad week?`;

/** Under the score: "So far today, 34 posts", or the day it is from, with a warning when that is too long ago. */
export function scoreCaption(model: Pick<ModelWithVibes, "scoreDay" | "isScoreToday" | "eligiblePosts" | "isStale">): string {
  const day = scoreDayText(model) ?? "";
  return model.isStale && day ? `Out of date, from ${day}` : day;
}

/** "Where posts came from in the last 30 days: Hacker News 36%, Bluesky 21% and X 16%." null without posts. */
export function sourcesText(sources: SourceBreakdownItem[]): string | null {
  const ranked = [...sources].sort((a, b) => b.count - a.count);
  const percents = toWholePercents(ranked.map(({ count }) => count));
  const shares = ranked.flatMap(({ source }, i) =>
    // NFKC turns the double-struck letter some fonts lack into a plain "X".
    percents[i] > 0 ? [`${sourceLabel(source).normalize("NFKC")} ${percents[i]}%`] : []);
  return shares.length > 0 ? `Where posts came from in the last 30 days: ${joinNames(shares)}.` : null;
}

/** Which of the company's models scores highest on General ability, and what it costs. null without a price. */
export function topModelPrice(rankings: Rankings, slug: ModelSlug): string | null {
  const best = bestOfVendor(rankings, slug);
  if (!best?.price) {
    return null;
  }
  const { name } = TRACKED_MODELS.find((model) => model.slug === slug)!;
  return `${best.model} has the highest ${name} score on general ability. It costs ${formatPricePair(best.price)} per million tokens.`;
}

const COMPANY_NAMES: Record<Vendor, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  xai: "xAI",
};

export const companyName = (vendor: Vendor): string => COMPANY_NAMES[vendor];

export interface Incident {
  id: string;
  /** Pacific day of the last update, "2026-12-31"; empty when the feed's date is broken. */
  day: string;
  title: string;
  url: string | null;
}

// "[Grok (iOS)] Models outage": one report per affected product.
const PRODUCT_PREFIX = /^\[[^\]]*\]\s*/;

/** The feed as one row per incident. An incident on several products is sent once for each, with one id. */
export function listIncidents(events: VendorStatusEvent[]): Incident[] {
  const incidents = new Map<string, Incident>();
  for (const { id, title, updatedAt, url } of events) {
    const updated = new Date(updatedAt);
    const day = Number.isNaN(updated.getTime()) ? "" : getPacificDateLabel(updated);
    const name = title.replace(PRODUCT_PREFIX, "") || title;
    if (!incidents.has(id)) {
      incidents.set(id, { id, day, title: name, url });
    }
  }
  return [...incidents.values()].sort((a, b) => b.day.localeCompare(a.day));
}

/** "Anthropic reported 7 in the last 30 days." */
export function incidentCountText(vendor: Vendor, count: number): string {
  const report = `${companyName(vendor)} reported ${count || "none"} in the last 30 days.`;
  return vendor === "google" && count === 0
    ? `${report} Google only posts major incidents, so an empty list doesn't mean there were no problems.`
    : report;
}
