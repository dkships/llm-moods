import { lazy, Suspense, useEffect, useRef } from "react";
import { Routes, Route, useLocation, NavigationType, useNavigationType } from "react-router-dom";
import PublicLayout from "./components/PublicLayout";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import { PAGES } from "./pages/registry";

// Admin / generator pages are dev-only — production bundles physically exclude
// the lazy import below thanks to Vite tree-shaking on the `import.meta.env.DEV`
// flag. See AGENTS.md: public route inventory stays fixed to /, /dashboard,
// /model/:slug, /compare, /rankings, /benchmark, /research, /research/:slug,
// /rumors, /privacy, *.
const ScraperMonitor = import.meta.env.DEV
  ? lazy(() => import("./pages/ScraperMonitor"))
  : null;
const OgPreview = import.meta.env.DEV
  ? lazy(() => import("./pages/OgPreview"))
  : null;

const PageFallback = () => (
  <div className="min-h-svh bg-background">
    <div className="container pt-24" role="status" aria-live="polite">
      <div className="h-8 w-40 animate-pulse rounded bg-secondary/60" />
    </div>
  </div>
);

const ScrollToTop = () => {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const shownPath = useRef(pathname);

  useEffect(() => {
    // The first paint, or a new query on the same page (the Compare menus).
    if (shownPath.current === pathname) {
      return;
    }
    shownPath.current = pathname;

    // Back, Forward and reload keep the position the browser restores.
    if (navigationType !== NavigationType.Pop) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }

    // Scrolling alone leaves keyboard/screen-reader focus on whatever <Link>
    // was just clicked — now off-screen — so the next Tab resumes from the old
    // page's position. Move focus to <main> (tabIndex={-1} in PublicLayout) on
    // client navigations only; stealing focus on first paint would fight the
    // browser's own restoration and skip the skip-link.
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [pathname, navigationType]);

  return null;
};

/** The route tree without a router, so the build can render it too. */
const AppRoutes = () => {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Index />} />
          {Object.entries(PAGES).map(([path, { Page }]) => (
            <Route key={path} path={path} element={<Page />} />
          ))}
          <Route path="*" element={<NotFound />} />
        </Route>
        {ScraperMonitor && (
          <Route path="/admin/scrapers" element={<Suspense fallback={<PageFallback />}><ScraperMonitor /></Suspense>} />
        )}
        {OgPreview && (
          <Route path="/og/:slug" element={<Suspense fallback={<PageFallback />}><OgPreview /></Suspense>} />
        )}
      </Routes>
    </>
  );
};

export default AppRoutes;
