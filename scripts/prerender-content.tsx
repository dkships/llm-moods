/**
 * Static page content for readers that don't run JavaScript: search and AI
 * crawlers, link unfurlers, text browsers. scripts/prerender-routes.ts puts
 * this markup inside #root of each built HTML file. Browsers with JavaScript
 * never show it (it is display:none until React's first render removes it).
 *
 * Research posts ship their full text, rendered from the same components the
 * app uses. Other routes ship a heading, a description and links.
 */

import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { RESEARCH_POSTS, type ResearchPost } from "../src/data/research-posts";
import { PROSE_CLASS_NAME } from "../src/lib/prose-styles";

const SITE_NAME = "LLM Vibes";

const MAIN_LINKS = [
  { href: "/", label: "Home" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/model/claude", label: "Claude" },
  { href: "/model/chatgpt", label: "ChatGPT" },
  { href: "/model/gemini", label: "Gemini" },
  { href: "/model/grok", label: "Grok" },
  { href: "/compare", label: "Compare" },
  { href: "/benchmark", label: "Benchmark" },
  { href: "/research", label: "Research" },
  { href: "/rumors", label: "Rumors" },
  { href: "/privacy", label: "Privacy" },
];

const ARTICLE_BODIES = import.meta.glob<{ default: ComponentType }>("../src/data/research/*.tsx");

export interface PageSummary {
  path: string;
  title: string;
  description: string;
}

const Article = ({ post, Body }: { post: ResearchPost; Body: ComponentType }) => (
  <article>
    <h1 className="text-page text-foreground">{post.title}</h1>
    <p>
      {post.author}, <time dateTime={post.publishedAt}>{post.publishedAt}</time>
      {post.updatedAt && post.updatedAt !== post.publishedAt && (
        <> (updated <time dateTime={post.updatedAt}>{post.updatedAt}</time>)</>
      )}
    </p>
    <p>{post.summary}</p>
    {post.dataset && <p><a href={post.dataset.path}>{post.dataset.label}</a></p>}
    <div className={PROSE_CLASS_NAME}><Body /></div>
  </article>
);

const PostList = () => (
  <ul>
    {[...RESEARCH_POSTS].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).map((post) => (
      <li key={post.slug}>
        <h2><a href={`/research/${post.slug}`}>{post.title}</a></h2>
        <time dateTime={post.publishedAt}>{post.publishedAt}</time>
        <p>{post.summary}</p>
      </li>
    ))}
  </ul>
);

const Overview = ({ page }: { page: PageSummary }) => (
  <>
    <h1 className="text-page text-foreground">{page.title.replace(` — ${SITE_NAME}`, "")}</h1>
    <p>{page.description}</p>
    {page.path === "/research" && <PostList />}
  </>
);

/** Markup for one route; React escapes every string it prints. */
export async function renderPageContent(page: PageSummary): Promise<string> {
  const post = RESEARCH_POSTS.find((p) => page.path === `/research/${p.slug}`);
  const Body = post && (await ARTICLE_BODIES[`../src/data/research/${post.slug}.tsx`]()).default;

  return renderToStaticMarkup(
    // Article bodies may use router links, which need a router around them.
    <MemoryRouter initialEntries={[page.path]}>
      <div id="prerendered" className="container space-y-4 pb-20 pt-10">
        <nav aria-label="Primary">
          <ul className="flex flex-wrap gap-x-6 gap-y-1">
            {MAIN_LINKS.map((link) => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}
          </ul>
        </nav>
        <main>{post ? <Article post={post} Body={Body} /> : <Overview page={page} />}</main>
      </div>
    </MemoryRouter>,
  );
}
