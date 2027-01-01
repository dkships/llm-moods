export const VALID_SENTIMENTS = ["positive", "negative", "neutral"] as const;

export const PUBLIC_COMPLAINT_CATEGORIES = [
  "lazy_responses",
  "hallucinations",
  "refusals",
  "coding_quality",
  "speed",
  "general_drop",
  "pricing_value",
  "context_window",
  "api_reliability",
  "multimodal_quality",
  "reasoning",
  "other",
] as const;

export type NormalizedSentiment = (typeof VALID_SENTIMENTS)[number];
export type PublicComplaintCategory = (typeof PUBLIC_COMPLAINT_CATEGORIES)[number];

export const PUBLIC_COMPLAINT_LABELS: Record<PublicComplaintCategory, string> = {
  lazy_responses: "Lazy responses",
  hallucinations: "Hallucinations",
  refusals: "Refuses or blocks requests",
  coding_quality: "Coding quality",
  speed: "Speed",
  general_drop: "Got worse lately",
  pricing_value: "Pricing / value",
  context_window: "Context window",
  api_reliability: "API reliability",
  multimodal_quality: "Multimodal quality",
  reasoning: "Reasoning",
  other: "Other",
};

const PUBLIC_COMPLAINT_ALIASES: Record<string, PublicComplaintCategory> = {
  reliability: "api_reliability",
  // The classifier's word for a refusal by a safety filter. To a reader it is
  // the same complaint, so both count as one.
  censorship: "refusals",
};

const sentimentSet = new Set<string>(VALID_SENTIMENTS);
const complaintSet = new Set<string>(PUBLIC_COMPLAINT_CATEGORIES);

export function normalizeSentiment(sentiment: string | null | undefined): NormalizedSentiment | null {
  if (!sentiment || !sentimentSet.has(sentiment)) {
    return null;
  }

  return sentiment as NormalizedSentiment;
}

export function normalizePublicComplaintCategory(category: string | null | undefined): PublicComplaintCategory | null {
  if (!category) {
    return null;
  }

  const normalized = PUBLIC_COMPLAINT_ALIASES[category] ?? category;

  if (!complaintSet.has(normalized)) {
    return null;
  }

  return normalized as PublicComplaintCategory;
}

export function getPublicComplaintLabel(category: string | null | undefined): string {
  const normalized = normalizePublicComplaintCategory(category);

  if (!normalized) {
    return "Other";
  }

  return PUBLIC_COMPLAINT_LABELS[normalized];
}
