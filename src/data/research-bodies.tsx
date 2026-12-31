import type { ComponentType } from "react";
import { lazyPage, type LazyPage } from "@/lib/lazy-page";

/**
 * Slug -> body component lookup. Kept separate from `research-posts.ts`
 * so the metadata file stays JSX-free and the build-time RSS generator
 * can import it under plain Node without esbuild.
 *
 * Bodies are lazy, not static imports: splitting per slug stops every
 * article body from shipping in one ~200 KB chunk on every article URL.
 *
 * The keys are static, so `getResearchBody(slug)` still returns undefined for
 * an unknown slug and ResearchPost's `!post || !Body` 404 check is unaffected.
 *
 * To add a new article: drop a `src/data/research/<slug>.tsx` exporting
 * a default component, register the metadata in `RESEARCH_POSTS`, and
 * register the body component here.
 */
export const RESEARCH_BODIES: Record<string, LazyPage> = {
  "claude-april-2026": lazyPage(() => import("./research/claude-april-2026")),
  "how-llm-vibes-classifies-sentiment": lazyPage(
    () => import("./research/how-llm-vibes-classifies-sentiment"),
  ),
  "cross-model-deltas-march-april-2026": lazyPage(
    () => import("./research/cross-model-deltas-march-april-2026"),
  ),
  "surface-segmentation-march-may-2026": lazyPage(
    () => import("./research/surface-segmentation-march-may-2026"),
  ),
  "fable-5-lifecycle-june-july-2026": lazyPage(
    () => import("./research/fable-5-lifecycle-june-july-2026"),
  ),
  "grok-45-launch-july-2026": lazyPage(() => import("./research/grok-45-launch-july-2026")),
  "opus-5-5-vs-opus-5-launch-sentiment-2026": lazyPage(
    () => import("./research/opus-5-5-vs-opus-5-launch-sentiment-2026"),
  ),
  "ai-launch-claims-vs-complaints-2026": lazyPage(
    () => import("./research/ai-launch-claims-vs-complaints-2026"),
  ),
  "claude-codex-refusals-december-2026": lazyPage(
    () => import("./research/claude-codex-refusals-december-2026"),
  ),
  "google-gemini-4-comeback-2026": lazyPage(() => import("./research/google-gemini-4-comeback-2026")),
  "gpt-6-2-astra-launch-claims-vs-reception-2026": lazyPage(
    () => import("./research/gpt-6-2-astra-launch-claims-vs-reception-2026"),
  ),
};

export function getResearchPage(slug: string): LazyPage | undefined {
  return RESEARCH_BODIES[slug];
}

export function getResearchBody(slug: string): ComponentType | undefined {
  return getResearchPage(slug)?.Page;
}
