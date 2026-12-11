// Trusted authors: accounts whose posts are too terse for the usual intake
// checks. A vetted leaker writes "6.3-Astra today :)" and nothing else, which
// is under the minimum length and names a codename with no context word.
// The handles are scraper_config rows (key `trusted_handle`), so adding one
// needs no redeploy. Zero Deno imports; unit-tested in
// src/test/trusted-authors.test.ts.
import { matchModels, type KeywordEntry } from "./utils.ts";

export const TRUSTED_HANDLE_KEY = "trusted_handle";

/** Lowercased handles without the leading @. */
export function trustedAuthorSet(handles: string[]): ReadonlySet<string> {
  const normalized = handles
    .map((handle) => handle.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);
  return new Set(normalized);
}

/**
 * Model match for a trusted author's post. The author stands in for the
 * context words an ambiguous keyword normally needs, so a bare "Astra" counts.
 * A post that names no model keyword still matches nothing.
 */
export function matchTrustedPost(text: string, keywords: KeywordEntry[]): string[] {
  const withoutContext = keywords.map((keyword) => ({ ...keyword, context_words: null }));
  return matchModels(text, withoutContext);
}
