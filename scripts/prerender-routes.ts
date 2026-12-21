/**
 * Build-time per-route static HTML for social-share crawlers.
 *
 * LinkedIn (and most chat-app unfurlers) never execute JavaScript, so the
 * per-route OG tags set client-side by src/hooks/useHead.ts are invisible to
 * them — every shared URL used to render the homepage card. This plugin runs
 * after `vite build` and writes a transformed copy of dist/index.html for each
 * public route with the correct title / description / og:* / canonical /
 * JSON-LD baked in, plus readable page content inside #root (see
 * prerender-content.tsx). The SPA still boots normally: useHead finds the
 * prerendered tags (including the `page-json-ld` script id it manages) and
 * updates them in place, so nothing is duplicated.
 *
 * Each route is emitted in BOTH URL forms — `<route>/index.html` (directory
 * index) and `<route>.html` (flat) — so it works whichever form the static
 * host resolves for extensionless paths. canonical/og:url always use the
 * no-trailing-slash form to match sitemap.xml, the RSS feed, and ShareLinks.
 *
 * Registered in vite.config.ts as a plugin (closeBundle hook) rather than an
 * npm script so it runs under any `vite build` invocation, including Lovable's.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createServer, type Plugin, type ResolvedConfig } from "vite";
import { RESEARCH_POSTS } from "../src/data/research-posts";
import { AUTHOR_NAME, AUTHOR_SAMEAS } from "../src/data/author";
import { SHIP_SENSE_DESCRIPTION, buildShipSenseJsonLd } from "../src/data/ship-sense";
import { SHIP_SENSE_RUN } from "../src/data/ship-sense-snapshot";

// Matches prerender-content.tsx, which is TSX and outside this file's tsconfig.
type RenderContent = (page: { path: string; title: string; description: string }) => Promise<string>;

const BASE_URL = "https://llmvibes.ai";

// Mirrors the model map used by /model/:slug (slugs from VENDOR_BY_MODEL in
// src/data/vendor-events.ts; title/description mirror the useHead call in
// src/pages/ModelDetail.tsx).
const MODEL_NAMES: Record<string, string> = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  grok: "Grok",
};

interface RouteMeta {
  /** Route path without trailing slash, e.g. "/research/claude-april-2026" */
  path: string;
  title: string;
  description: string;
  ogImage: string;
  ogType: "website" | "article";
  article?: { publishedTime: string; modifiedTime: string; author: string };
  jsonLd?: Record<string, unknown>;
}

const escapeHtml = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Replace exactly one occurrence; throw otherwise. This is the drift guard:
 * if index.html's head is later edited in a way these patterns no longer
 * match, the build fails loudly instead of silently shipping wrong share tags.
 */
function replaceOnce(html: string, pattern: RegExp, replacement: (match: RegExpMatchArray) => string, label: string): string {
  const matches = [...html.matchAll(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g"))];
  if (matches.length !== 1) {
    throw new Error(
      `[prerender-routes] expected exactly 1 match for ${label} in dist/index.html, found ${matches.length}. ` +
        `If index.html's head changed, update scripts/prerender-routes.ts to match.`,
    );
  }
  return html.replace(matches[0][0], replacement(matches[0]));
}

const attrReplacer = (escaped: string) => (m: RegExpMatchArray) => `${m[1]}${escaped}${m[2]}`;

function buildArticleJsonLd(post: (typeof RESEARCH_POSTS)[number]): Record<string, unknown> {
  // Ported from the jsonLd builder in src/pages/ResearchPost.tsx — keep in sync.
  const url = `${BASE_URL}/research/${post.slug}`;
  const article: Record<string, unknown> = {
    "@type": "Article",
    headline: post.title,
    description: post.summary,
    ...(post.ogImage ? { image: `${BASE_URL}${post.ogImage}` } : {}),
    datePublished: post.publishedAt,
    dateModified: post.updatedAt ?? post.publishedAt,
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    author: {
      "@type": "Person",
      name: post.author,
      ...(post.author === AUTHOR_NAME ? { sameAs: AUTHOR_SAMEAS } : {}),
    },
    publisher: { "@type": "Organization", name: "LLM Vibes", url: BASE_URL },
    keywords: post.tags.join(", "),
  };

  const breadcrumb: Record<string, unknown> = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${BASE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Research", item: `${BASE_URL}/research` },
      { "@type": "ListItem", position: 3, name: post.title, item: url },
    ],
  };

  const graph: Record<string, unknown>[] = [article, breadcrumb];

  if (post.dataset) {
    graph.push({
      "@type": "Dataset",
      name: post.dataset.label,
      description: post.dataset.description,
      url,
      datePublished: post.dataset.publishedAt,
      license:
        post.dataset.license === "MIT" || post.dataset.license === undefined
          ? "https://opensource.org/licenses/MIT"
          : post.dataset.license,
      creator: { "@type": "Organization", name: "LLM Vibes", url: BASE_URL },
      distribution: [
        { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${BASE_URL}${post.dataset.path}` },
      ],
    });
  }

  return { "@context": "https://schema.org", "@graph": graph };
}

function buildModelJsonLd(slug: string, name: string): Record<string, unknown> {
  // Mirrors the BreadcrumbList in src/pages/ModelDetail.tsx's useHead call.
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${BASE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Dashboard", item: `${BASE_URL}/dashboard` },
      { "@type": "ListItem", position: 3, name, item: `${BASE_URL}/model/${slug}` },
    ],
  };
}

function buildRoutes(): RouteMeta[] {
  const defaultOgImage = `${BASE_URL}/og-image.png`;

  const articles: RouteMeta[] = RESEARCH_POSTS.map((post) => ({
    path: `/research/${post.slug}`,
    // Mirrors the useHead call in src/pages/ResearchPost.tsx.
    title: `${post.title} — LLM Vibes`,
    description: post.metaDescription ?? post.summary,
    ogImage: post.ogImage ? `${BASE_URL}${post.ogImage}` : defaultOgImage,
    ogType: "article",
    article: {
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt ?? post.publishedAt,
      author: post.author,
    },
    jsonLd: buildArticleJsonLd(post),
  }));

  const models: RouteMeta[] = Object.entries(MODEL_NAMES).map(([slug, name]) => ({
    path: `/model/${slug}`,
    // Mirrors the useHead call in src/pages/ModelDetail.tsx — the description
    // string must stay byte-identical there (no automated parity guard).
    title: `${name} sentiment score — LLM Vibes`,
    description: `How people feel about ${name}, scored 0–100 each day from Reddit, Hacker News, X, and Bluesky posts and App Store reviews. See the trend, top complaints, and official incidents.`,
    ogImage: defaultOgImage,
    ogType: "website",
    jsonLd: buildModelJsonLd(slug, name),
  }));

  const indexes: RouteMeta[] = [
    {
      path: "/dashboard",
      // Mirrors the useHead call in src/pages/Dashboard.tsx.
      title: "Dashboard — LLM Vibes",
      description: "The latest sentiment scores for Claude, ChatGPT, Gemini, and Grok, plus trending complaints and recent posts.",
      ogImage: defaultOgImage,
      ogType: "website",
    },
    {
      path: "/research",
      // Mirrors the useHead call in src/pages/ResearchIndex.tsx (incl. the ItemList JSON-LD).
      title: "Research — LLM Vibes",
      description: "Articles on AI model launches and regressions, built on LLM Vibes' daily sentiment data.",
      ogImage: defaultOgImage,
      ogType: "website",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: "LLM Vibes Research",
        itemListElement: [...RESEARCH_POSTS]
          .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
          .map((post, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: `${BASE_URL}/research/${post.slug}`,
            name: post.title,
          })),
      },
    },
    {
      path: "/compare",
      // Mirrors the useHead call in src/pages/Compare.tsx. Query params
      // (?a=/?b=) pick the pair client-side; this static shell always uses
      // the generic title/description since the pair isn't known at build time.
      title: "Compare AI models — LLM Vibes",
      description: "Compare Claude, ChatGPT, Gemini, and Grok two at a time: score, 30-day trend, top complaints, sentiment mix, and recent posts.",
      ogImage: defaultOgImage,
      ogType: "website",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${BASE_URL}/` },
          { "@type": "ListItem", position: 2, name: "Compare", item: `${BASE_URL}/compare` },
        ],
      },
    },
    {
      path: "/benchmark",
      // Mirrors the useHead call in src/pages/Benchmark.tsx; the JSON-LD comes
      // from the shared builder in src/data/ship-sense.ts so it can't drift.
      title: "Ship Sense Benchmark — LLM Vibes",
      description: SHIP_SENSE_DESCRIPTION,
      ogImage: `${BASE_URL}/benchmark/og.png`,
      ogType: "website",
      jsonLd: buildShipSenseJsonLd(SHIP_SENSE_RUN),
    },
    {
      path: "/rumors",
      // Mirrors the useHead call in src/pages/Rumors.tsx.
      title: "Rumors — LLM Vibes",
      description:
        "What people are saying about unreleased Claude, ChatGPT, Gemini, and Grok models, with sources. Launch dates are unconfirmed community estimates, not forecasts.",
      ogImage: defaultOgImage,
      ogType: "website",
    },
    {
      path: "/privacy",
      // Mirrors the useHead call in src/pages/Privacy.tsx.
      title: "Privacy & data practices — LLM Vibes",
      description:
        "What LLM Vibes collects, how long it keeps public posts, Lovable-hosted project analytics, and how to request removal of a quoted post.",
      ogImage: defaultOgImage,
      ogType: "website",
    },
  ];

  return [...articles, ...models, ...indexes];
}

function transformHtml(template: string, route: RouteMeta): string {
  const url = `${BASE_URL}${route.path}`;
  const title = escapeHtml(route.title);
  const description = escapeHtml(route.description);
  const ogImage = escapeHtml(route.ogImage);

  let html = template;
  html = replaceOnce(html, /<title>[^<]*<\/title>/, () => `<title>${title}</title>`, "<title>");
  html = replaceOnce(html, /(<meta\s+name="description"\s+content=")[^"]*(")/, attrReplacer(description), "meta description");
  html = replaceOnce(html, /(<meta\s+property="og:title"\s+content=")[^"]*(")/, attrReplacer(title), "og:title");
  html = replaceOnce(html, /(<meta\s+name="twitter:title"\s+content=")[^"]*(")/, attrReplacer(title), "twitter:title");
  html = replaceOnce(html, /(<meta\s+property="og:description"\s+content=")[^"]*(")/, attrReplacer(description), "og:description");
  html = replaceOnce(html, /(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, attrReplacer(description), "twitter:description");
  html = replaceOnce(html, /(<meta\s+property="og:image"\s+content=")[^"]*(")/, attrReplacer(ogImage), "og:image");
  html = replaceOnce(html, /(<meta\s+name="twitter:image"\s+content=")[^"]*(")/, attrReplacer(ogImage), "twitter:image");
  html = replaceOnce(html, /(<meta\s+property="og:url"\s+content=")[^"]*(")/, attrReplacer(url), "og:url");
  html = replaceOnce(html, /(<meta\s+property="og:type"\s+content=")[^"]*(")/, attrReplacer(route.ogType), "og:type");
  html = replaceOnce(html, /(<link\s+rel="canonical"\s+href=")[^"]*(")/, attrReplacer(url), "canonical");

  const injections: string[] = [
    // Older shared links use the literal .html path, from when Lovable's host
    // served these files only there (extensionless URLs get them too since at
    // least 2026-12-21). Normalize the path before React boots so the router
    // matches the clean route and the address bar shows it.
    `<script>(function(){var p=location.pathname;var c=p.replace(/\\/index\\.html$/,"").replace(/\\.html$/,"");if(c!==p)history.replaceState(null,"",(c||"/")+location.search+location.hash)})()</script>`,
  ];
  if (route.article) {
    injections.push(
      `<meta property="article:published_time" content="${escapeHtml(route.article.publishedTime)}">`,
      `<meta property="article:modified_time" content="${escapeHtml(route.article.modifiedTime)}">`,
      `<meta property="article:author" content="${escapeHtml(route.article.author)}">`,
    );
  }
  if (route.jsonLd) {
    // `page-json-ld` is the id useHead manages: on hydration setJsonLd finds
    // this script and replaces its content instead of appending a duplicate.
    const json = JSON.stringify(route.jsonLd).replace(/</g, "\\u003c");
    injections.push(`<script id="page-json-ld" type="application/ld+json">${json}</script>`);
  }
  if (injections.length > 0) {
    html = replaceOnce(html, /<\/head>/, () => `  ${injections.join("\n  ")}\n</head>`, "</head>");
  }

  return html;
}

// With JavaScript on, the static content is hidden before first paint and React
// drops it on its first render, so nothing flashes and nothing is doubled.
const HIDE_WITH_JS =
  `<script>document.documentElement.classList.add("js")</script>\n  <style>.js #prerendered{display:none}</style>`;

function withContent(html: string, content: string): string {
  const withStyle = replaceOnce(html, /<\/head>/, () => `  ${HIDE_WITH_JS}\n</head>`, "</head>");
  return replaceOnce(withStyle, /<div id="root"><\/div>/, () => `<div id="root">${content}</div>`, "#root");
}

const unescapeHtml = (text: string) => text.replace(/&quot;/g, '"').replace(/&amp;/g, "&");

function homeSummary(template: string) {
  const description = template.match(/<meta\s+name="description"\s+content="([^"]*)"/)?.[1] ?? "";
  const title = template.match(/<title>([^<]*)<\/title>/)?.[1] ?? "LLM Vibes";
  return { path: "/", title: unescapeHtml(title), description: unescapeHtml(description) };
}

// The content module is TSX with "@/" imports, so it loads through a private
// Vite server instead of plain Node. It ignores vite.config.ts, which would
// register this plugin again.
async function withContentRenderer(root: string, run: (render: RenderContent) => Promise<void>): Promise<void> {
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    esbuild: { jsx: "automatic" },
    resolve: { alias: { "@": join(root, "src") } },
    // Under the "node" condition the router resolves to a CommonJS build, whose
    // named imports fail. Bundle it without that condition to get the ESM one.
    ssr: {
      noExternal: ["react-router-dom", "react-router"],
      resolve: { conditions: ["module", "module-sync"] },
    },
  });
  try {
    const module = await server.ssrLoadModule("/scripts/prerender-content.tsx");
    await run(module.renderPageContent as RenderContent);
  } finally {
    await server.close();
  }
}

export function prerenderRoutes(): Plugin {
  let outDir = "dist";
  let root = process.cwd();

  return {
    name: "prerender-routes",
    apply: "build",
    configResolved(config: ResolvedConfig) {
      outDir = config.build.outDir;
      root = config.root;
    },
    async closeBundle() {
      const distDir = resolve(root, outDir);
      const templatePath = join(distDir, "index.html");
      const template = readFileSync(templatePath, "utf-8");
      const routes = buildRoutes();
      const pages = new Map<string, string>();

      // Both URL forms: directory index and flat .html.
      for (const route of routes) {
        const relative = route.path.replace(/^\//, "");
        const html = transformHtml(template, route);
        pages.set(join(relative, "index.html"), html);
        pages.set(`${relative}.html`, html);
      }

      // Content is an extra for crawlers, so a failure to render it must not
      // block a publish; the pages still ship with their head tags.
      try {
        await withContentRenderer(root, async (render) => {
          for (const route of routes) {
            const relative = route.path.replace(/^\//, "");
            const html = withContent(pages.get(`${relative}.html`)!, await render(route));
            pages.set(join(relative, "index.html"), html);
            pages.set(`${relative}.html`, html);
          }
          pages.set("index.html", withContent(template, await render(homeSummary(template))));
        });
      } catch (error) {
        // In CI there is no publish to protect, so let the break show.
        if (process.env.CI) {
          throw error;
        }
        this.warn(`static page content skipped: ${error instanceof Error ? error.stack : error}`);
      }

      for (const [file, html] of pages) {
        const target = join(distDir, file);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, html);
      }
      this.info(`emitted ${pages.size} static route files for ${routes.length} routes`);
    },
  };
}
