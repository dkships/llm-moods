import {
  PUBLIC_COMPLAINT_LABELS,
  getPublicComplaintLabel,
} from "@/shared/public-taxonomy";
import { BAD_VIBES_MAX, MIXED_VIBES_MAX } from "@/lib/vibe-scale";

// Single source of truth for sentiment colors. Per the UX polish rules,
// sentiment hue may appear in exactly three places site-wide: the score
// number text, the 6px top accent bar on a ModelCard, and the single chart
// line stroke on VibesChart. Anywhere else (vibe label, trend caption,
// sparkline, complaint percent, etc.) routes through the neutral
// `text-foreground` / `text-text-secondary` / `text-text-tertiary` scale.
const SENTIMENT_HSL = {
  good: "hsl(142 72% 50%)",
  mixed: "hsl(38 92% 50%)",
  bad: "hsl(0 70% 55%)",
} as const;

export const COMPLAINT_LABELS = PUBLIC_COMPLAINT_LABELS;

export const SOURCE_LABELS: Record<string, string> = {
  reddit: "Reddit",
  hackernews: "Hacker News",
  bluesky: "Bluesky",
  mastodon: "Mastodon",
  lobsters: "Lobsters",
  lemmy: "Lemmy",
  devto: "Dev.to",
  stackoverflow: "Stack Overflow",
  medium: "Medium",
  discourse: "Discourse",
  github: "GitHub",
  twitter: "𝕏",
  appstore: "App Store",
  openrouter: "OpenRouter",
  threads: "Threads",
};

export function getVibeStatus(score: number) {
  if (score <= BAD_VIBES_MAX) return { label: "Bad vibes", color: SENTIMENT_HSL.bad };
  if (score <= MIXED_VIBES_MAX) return { label: "Mixed signals", color: SENTIMENT_HSL.mixed };
  return { label: "Good vibes", color: SENTIMENT_HSL.good };
}

// Applies alpha to one of the SENTIMENT_HSL colors, e.g. "hsl(142 72% 50%)"
// + 0.25 -> "hsl(142 72% 50% / 0.25)". Plain string concatenation like
// `${color}40` (treating the hsl() string as a hex color) produces invalid
// CSS and silently no-ops — this is the safe way to build a translucent
// variant for glow/shadow layers.
export function sentimentAlpha(color: string, alpha: number): string {
  return color.replace(/\)\s*$/, ` / ${alpha})`);
}

// Neutral grey for a model with no brand color on file (or not loaded yet).
const FALLBACK_MODEL_ACCENT = "#888";

export function getModelAccent(model: { accent_color?: string | null } | null | undefined): string {
  return model?.accent_color || FALLBACK_MODEL_ACCENT;
}

const WHOLE_PERCENT = 100;

// Turns counts into integer percents that sum to exactly 100 using the
// largest-remainder method. Plain Math.round can overshoot: counts [7, 1]
// are 87.5% / 12.5%, which round to 88 + 13 = 101; this gives [88, 12].
// Ties go to the earlier entry. All-zero input yields all zeros.
export function toWholePercents(counts: number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total <= 0) {
    return counts.map(() => 0);
  }

  const exact = counts.map((count) => (count / total) * WHOLE_PERCENT);
  const percents = exact.map((value) => Math.floor(value));
  let leftover = WHOLE_PERCENT - percents.reduce((sum, value) => sum + value, 0);

  const byRemainder = exact
    .map((value, i) => ({ i, remainder: value - percents[i] }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { i } of byRemainder) {
    if (leftover <= 0) {
      break;
    }
    percents[i] += 1;
    leftover -= 1;
  }
  return percents;
}

// Sample-size warning threshold for asymmetric "Limited sample" notes on
// the model detail page and chart tooltips. Mirrors DEFAULT_MIN_POSTS=5 in
// vibes-scoring.ts: below this floor the smoothing weights tip heavily
// toward the previous day, so the surfaced score is mostly inertia.
export const LIMITED_SAMPLE_THRESHOLD = 5;

export function formatTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  // Malformed timestamps render "NaNm ago" and future ones go negative —
  // both have shown up in scraped posted_at values.
  if (Number.isNaN(diff)) return "";
  if (diff < 0) return "just now";
  const mins = Math.floor(diff / 60000);
  // Sub-minute reads as "0m ago", which looks like a formatting bug.
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatSourceDisplay(source: string): { emoji: string; label: string } {
  if (source === "reddit") return { emoji: "🟠", label: "Reddit" };
  if (source === "hackernews") return { emoji: "🟡", label: "Hacker News" };
  if (source === "mastodon") return { emoji: "🟣", label: "Mastodon" };
  if (source === "lobsters") return { emoji: "🦞", label: "Lobsters" };
  if (source === "bluesky") return { emoji: "🔵", label: "Bluesky" };
  if (source === "lemmy") return { emoji: "🟢", label: "Lemmy" };
  if (source === "devto") return { emoji: "📝", label: "Dev.to" };
  if (source === "stackoverflow") return { emoji: "📚", label: "Stack Overflow" };
  if (source === "medium") return { emoji: "✍️", label: "Medium" };
  if (source === "discourse") return { emoji: "💬", label: "Discourse" };
  if (source === "github") return { emoji: "🐙", label: "GitHub" };
  if (source === "twitter") return { emoji: "⚪", label: "𝕏" };
  if (source === "appstore") return { emoji: "🍎", label: "App Store" };
  if (source === "openrouter") return { emoji: "🔀", label: "OpenRouter" };
  if (source === "threads") return { emoji: "🧵", label: "Threads" };
  return { emoji: "⚪", label: source };
}

export function formatComplaintLabel(category: string | null | undefined): string {
  if (!category) return "Unknown";
  return getPublicComplaintLabel(category);
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
};
const MAX_CODE_POINT = 0x10ffff;

/**
 * Decode common HTML entities found in scraped content. One pass, so text that
 * was escaped twice ("&amp;lt;") is only unescaped once, and by code point, so
 * emoji ("&#128512;") survive.
 */
export function decodeHTMLEntities(text: string): string {
  if (!text || !text.includes("&")) return text;
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (entity, hex, decimal, name) => {
    if (name) {
      return NAMED_ENTITIES[name] ?? entity;
    }
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code <= MAX_CODE_POINT ? String.fromCodePoint(code) : entity;
  });
}
