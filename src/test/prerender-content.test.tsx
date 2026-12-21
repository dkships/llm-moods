import { describe, expect, it } from "vitest";
import { RESEARCH_POSTS } from "@/data/research-posts";
import { renderPageContent } from "../../scripts/prerender-content";
import sitemap from "../../public/sitemap.xml?raw";

// Fewer characters than this means a body rendered to a stub.
const MIN_ARTICLE_LENGTH = 5000;

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

const page = (path: string, description = "About this page") => ({ path, title: "Title — LLM Vibes", description });

describe("static page content", () => {
  it.each(RESEARCH_POSTS.map((post) => [post.slug, post] as const))("ships the full text of %s", async (slug, post) => {
    const doc = parse(await renderPageContent(page(`/research/${slug}`)));
    expect(Array.from(doc.querySelectorAll("h1"), (h) => h.textContent)).toEqual([post.title]);
    expect(doc.body.textContent).toContain(post.summary);
    expect(doc.querySelector("time").getAttribute("datetime")).toBe(post.publishedAt);
    expect(doc.body.textContent.length).toBeGreaterThan(MIN_ARTICLE_LENGTH);
  });

  it("gives other routes a heading, a description and links, escaped", async () => {
    const doc = parse(await renderPageContent(page("/dashboard", "Scores <script>x</script> & more")));
    expect(doc.querySelector("h1").textContent).toBe("Title");
    expect(doc.querySelector("script")).toBeNull();
    expect(doc.body.textContent).toContain("Scores <script>x</script> & more");
    expect(doc.querySelector('a[href="/research"]')).not.toBeNull();
  });

  it("links every post from the research index", async () => {
    const doc = parse(await renderPageContent(page("/research")));
    for (const post of RESEARCH_POSTS) {
      expect(doc.querySelector(`a[href="/research/${post.slug}"]`)).not.toBeNull();
    }
  });
});

describe("sitemap", () => {
  const lastmod = (path: string) =>
    sitemap.match(new RegExp(`<loc>https://llmvibes\\.ai${path}</loc>\\s*<lastmod>([^<]+)`))?.[1];
  const changedOn = (post: (typeof RESEARCH_POSTS)[number]) => post.updatedAt ?? post.publishedAt;

  it("dates each post by its last change", () => {
    for (const post of RESEARCH_POSTS) {
      expect([post.slug, lastmod(`/research/${post.slug}`)]).toEqual([post.slug, changedOn(post)]);
    }
    expect(lastmod("/research")).toBe(RESEARCH_POSTS.map(changedOn).sort().pop());
  });
});
