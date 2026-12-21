import {
  normalizePraiseCategory as normalizeSharedPraiseCategory,
  normalizePublicComplaintCategory,
  normalizeSentiment as normalizeSharedSentiment,
} from "./public-taxonomy.ts";

export function normalizeSentiment(sentiment: string | null | undefined): string | null {
  return normalizeSharedSentiment(sentiment);
}

export function normalizeComplaintCategory(category: string | null | undefined): string | null {
  return normalizePublicComplaintCategory(category);
}

export function normalizePraiseCategory(category: string | null | undefined): string | null {
  return normalizeSharedPraiseCategory(category);
}
