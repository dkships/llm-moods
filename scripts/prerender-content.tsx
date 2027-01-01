/**
 * Static page content. scripts/prerender-routes.ts puts this markup inside
 * #root of each built HTML file, where it does two jobs:
 *
 *   1. Visitors see the page's real layout at first paint, while the
 *      JavaScript is still downloading. React then replaces it with the same
 *      layout, so the swap is invisible.
 *   2. Search and AI crawlers, link unfurlers and text browsers can read it.
 *      Pages that wait for data also get a description and links, hidden when
 *      JavaScript is on (#prerendered).
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import AppRoutes from "../src/AppRoutes";
import { preloadPage } from "../src/pages/registry";

const SITE_NAME = "LLM Vibes";

const MAIN_HEADING = /<main[\s>][\s\S]*<h1[\s>]/;

const MAIN_LINKS = [
  { href: "/", label: "Home" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/model/claude", label: "Claude" },
  { href: "/model/chatgpt", label: "ChatGPT" },
  { href: "/model/gemini", label: "Gemini" },
  { href: "/model/grok", label: "Grok" },
  { href: "/compare", label: "Compare" },
  { href: "/rankings", label: "Top models" },
  { href: "/benchmark", label: "Ship Sense benchmark" },
  { href: "/research", label: "Research" },
  { href: "/rumors", label: "Rumors" },
  { href: "/privacy", label: "Privacy" },
];

export interface PageSummary {
  path: string;
  title: string;
  description: string;
}

/** Text for readers without JavaScript on pages that otherwise wait for data. */
const Overview = ({ page, hasHeading }: { page: PageSummary; hasHeading: boolean }) => (
  <div id="prerendered" className="container space-y-4 pb-20 pt-10">
    {!hasHeading && <h1 className="text-page text-foreground">{page.title.replace(` — ${SITE_NAME}`, "")}</h1>}
    <p>{page.description}</p>
    <ul className="flex flex-wrap gap-x-6 gap-y-1">
      {MAIN_LINKS.map((link) => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}
    </ul>
  </div>
);

/**
 * The page as React first draws it, before any data arrives. No query runs
 * here, so scores and posts are their loading placeholders.
 */
async function renderShell(path: string): Promise<string> {
  await preloadPage(path);
  const client = new QueryClient();
  const markup = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  // A query's cache timer would keep the build running for 15 minutes.
  client.clear();
  return markup;
}

/** Markup for one route; React escapes every string it prints. */
export async function renderPageContent(page: PageSummary): Promise<string> {
  const shell = await renderShell(page.path);
  // A page that reads `window` or throws while rendering leaves only the
  // loading shell. Without this check it would ship blank and nobody would know.
  if (!MAIN_HEADING.test(shell)) {
    throw new Error(`${page.path} rendered no <h1> inside <main>`);
  }
  // An article is complete as it is.
  if (page.path.startsWith("/research/")) {
    return shell;
  }
  return shell + renderToStaticMarkup(<Overview page={page} hasHeading={shell.includes("<h1")} />);
}
