import { getPublicComplaintLabel } from "@/shared/public-taxonomy";
import { BAD_VIBES_MAX, MIXED_VIBES_MAX } from "@/lib/vibe-scale";

// Single source of truth for sentiment colors: score numbers, the marker on
// the 0-100 scale and the research charts. Everything else (labels, trend
// captions, sparklines) uses the neutral text colors.
const SENTIMENT_HSL = {
  good: "hsl(142 72% 50%)",
  mixed: "hsl(38 92% 50%)",
  bad: "hsl(0 70% 55%)",
} as const;

const SOURCE_LABELS: Record<string, string> = {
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

// Unknown sources show their raw name.
export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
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
