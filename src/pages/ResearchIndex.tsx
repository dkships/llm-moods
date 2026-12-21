import { Link } from "react-router-dom";
import { Rss } from "lucide-react";
import Surface from "@/components/Surface";
import PageHeader from "@/components/PageHeader";
import SectionHeader from "@/components/SectionHeader";
import useHead from "@/hooks/useHead";
import { controlPill } from "@/components/ControlPill";
import { RESEARCH_POSTS } from "@/data/research-posts";
import { RESEARCH_SPARKLINES } from "@/data/research-sparklines";
import ResearchSparkline from "@/components/research/ResearchSparkline";
import NotFound from "@/pages/NotFound";
import type { ResearchPost } from "@/data/research-posts";
import { keepModelNamesWhole } from "@/lib/title-format";

const formatDate = (iso: string, month: "long" | "short" = "long") =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month,
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

// Static data → module-level so the JSON-LD object identity is stable and
// useHead's effect doesn't re-run every render.
const SORTED_POSTS = [...RESEARCH_POSTS].sort((a, b) =>
  new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
);

// Mirrored in the /research RouteMeta in scripts/prerender-routes.ts — both
// sides are required (prerender for crawlers, this for post-hydration).
const RESEARCH_INDEX_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "LLM Vibes Research",
  itemListElement: SORTED_POSTS.map((post, i) => ({
    "@type": "ListItem",
    position: i + 1,
    url: `https://llmvibes.ai/research/${post.slug}`,
    name: post.title,
  })),
};

const CARD_LINK_CLASS =
  "block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

// Older posts read as a table of contents: one row each, date in its own
// column, no charts. The newest post above carries the page's one visual.
const ArchiveRow = ({ post }: { post: ResearchPost }) => (
  <li>
    <Link
      to={`/research/${post.slug}`}
      className="block py-5 transition-colors hover:bg-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:grid md:grid-cols-[9rem_minmax(0,1fr)] md:gap-x-6"
    >
      <p className="text-meta text-text-tertiary md:pt-0.5">
        <time dateTime={post.publishedAt}>{formatDate(post.publishedAt, "short")}</time>
      </p>
      <div className="mt-1.5 max-w-3xl md:mt-0">
        <h3 className="text-section text-foreground">{keepModelNamesWhole(post.title)}</h3>
        <p className="mt-1.5 line-clamp-2 text-body text-text-secondary">{post.summary}</p>
      </div>
    </Link>
  </li>
);

const FeaturedPost = ({ post }: { post: ResearchPost }) => {
  const sparkline = RESEARCH_SPARKLINES[post.slug];
  return (
    <Link to={`/research/${post.slug}`} className={`${CARD_LINK_CLASS} group`}>
      <Surface
        as="article"
        size="bare"
        elevation="lift"
        className={`h-full overflow-hidden ${sparkline ? "md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]" : ""}`}
      >
        <div className="flex flex-col p-4 sm:p-6 md:p-8">
          <p className="text-mono-cap text-text-tertiary">
            <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
          </p>
          <h2 className="mt-3 text-page text-foreground underline-offset-4 group-hover:underline">{keepModelNamesWhole(post.title)}</h2>
          <p className="mt-4 text-body text-text-secondary">{post.summary}</p>
          
        </div>
        {sparkline && (
          <div className="border-t border-border bg-background/40 p-4 sm:p-6 md:flex md:flex-col md:justify-center md:border-l md:border-t-0 md:p-8">
            <ResearchSparkline data={sparkline} />
          </div>
        )}
      </Surface>
    </Link>
  );
};

const ResearchIndex = () => {
  const posts = SORTED_POSTS;

  useHead({
    title: "Research — LLM Vibes",
    description:
      "Articles on AI model launches and regressions, built on LLM Vibes' daily sentiment data.",
    url: "/research",
    jsonLd: RESEARCH_INDEX_JSON_LD,
    noindex: posts.length === 0,
  });

  if (posts.length === 0) {
    return <NotFound />;
  }

  return (
    <>
          <section className="container page-intro">
            <PageHeader
              title="Research"
              description="Model launches and regressions, measured with LLM Vibes' daily sentiment data."
              aside={(
                <a
                  href="/research/feed.xml"
                  className={controlPill("group shrink-0")}
                  aria-label="Subscribe to the LLM Vibes Research RSS feed"
                >
                  <Rss className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  RSS
                </a>
              )}
            />
          </section>

          <section className="container pb-12">
            <FeaturedPost post={posts[0]} />

            {posts.length > 1 && (
              <section className="mt-12" aria-label="Earlier articles">
                <SectionHeader title="Earlier articles" />
                <ul className="divide-y divide-border border-y border-border">
                  {posts.slice(1).map((post) => (
                    <ArchiveRow key={post.slug} post={post} />
                  ))}
                </ul>
              </section>
            )}
          </section>
    </>
  );
};

export default ResearchIndex;
