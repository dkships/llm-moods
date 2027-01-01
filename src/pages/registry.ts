import { matchPath } from "react-router-dom";
import { getResearchPage } from "@/data/research-bodies";
import { lazyPage, type LazyPage } from "@/lib/lazy-page";

/** Every lazily loaded public page, by route pattern. Home is in the entry chunk. */
export const PAGES = {
  "/dashboard": lazyPage(() => import("./Dashboard")),
  "/model/:slug": lazyPage(() => import("./ModelDetail")),
  "/compare": lazyPage(() => import("./Compare")),
  "/rankings": lazyPage(() => import("./Rankings")),
  "/benchmark": lazyPage(() => import("./Benchmark")),
  "/research": lazyPage(() => import("./ResearchIndex")),
  "/research/:slug": lazyPage(() => import("./ResearchPost")),
  "/rumors": lazyPage(() => import("./Rumors")),
  "/privacy": lazyPage(() => import("./Privacy")),
} satisfies Record<string, LazyPage>;

/** Load the code one URL needs. Resolves at once for home and unknown paths. */
export async function preloadPage(pathname: string): Promise<void> {
  for (const [pattern, page] of Object.entries(PAGES)) {
    const match = matchPath(pattern, pathname);
    if (!match) {
      continue;
    }
    const slug = (match.params as { slug?: string }).slug;
    const body = pattern === "/research/:slug" && slug ? getResearchPage(slug) : undefined;
    await Promise.all([page.preload(), body?.preload()]);
    return;
  }
}

/** Warm every page's code so later clicks open without a wait. */
export function preloadAllPages(): void {
  for (const page of Object.values(PAGES)) {
    page.preload().catch(() => {}); // the click itself retries
  }
}
