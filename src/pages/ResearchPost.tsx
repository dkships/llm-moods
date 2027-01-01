import { useLocation, useParams, Link } from "react-router-dom";
import { ArrowLeft, Download } from "lucide-react";
import { createElement, Suspense, useEffect, useMemo } from "react";
import useHead from "@/hooks/useHead";
import Tag from "@/components/Tag";
import { controlPill } from "@/components/ControlPill";
import { Shimmer } from "@/components/Skeletons";
import { getResearchPost } from "@/data/research-posts";
import { getResearchBody } from "@/data/research-bodies";
import { PROSE_CLASS_NAME } from "@/lib/prose-styles";
import NotFound from "@/pages/NotFound";
import { AUTHOR_NAME, AUTHOR_SAMEAS } from "@/components/research/AuthorBio";
import ShareLinks from "@/components/research/ShareLinks";
import { formatDate } from "@/lib/format-date";
import { keepModelNamesWhole } from "@/lib/title-format";

// Articles load late, so the browser looks for a link's #heading too early.
// Inside the Suspense boundary, this runs once the text is there.
const ScrollToHeading = () => {
  const { hash } = useLocation();
  useEffect(() => {
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  return null;
};

const ResearchPostPage = () => {
  const { slug } = useParams<{ slug: string }>();
  const post = slug ? getResearchPost(slug) : undefined;
  const Body = slug ? getResearchBody(slug) : undefined;

  const jsonLd = useMemo(() => {
    if (!post) return undefined;
    const url = `https://llmvibes.ai/research/${post.slug}`;
    const article: Record<string, unknown> = {
      "@type": "Article",
      headline: post.title,
      description: post.summary,
      ...(post.ogImage ? { image: `https://llmvibes.ai${post.ogImage}` } : {}),
      datePublished: post.publishedAt,
      dateModified: post.updatedAt ?? post.publishedAt,
      url,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      author: {
        "@type": "Person",
        name: post.author,
        ...(post.author === AUTHOR_NAME ? { sameAs: AUTHOR_SAMEAS } : {}),
      },
      publisher: {
        "@type": "Organization",
        name: "LLM Vibes",
        url: "https://llmvibes.ai",
      },
      keywords: post.tags.join(", "),
    };

    const breadcrumb: Record<string, unknown> = {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: "https://llmvibes.ai/" },
        { "@type": "ListItem", position: 2, name: "Research", item: "https://llmvibes.ai/research" },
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
        license: (post.dataset.license ?? "MIT") === "MIT" ? "https://opensource.org/licenses/MIT" : post.dataset.license,
        creator: { "@type": "Organization", name: "LLM Vibes", url: "https://llmvibes.ai" },
        distribution: [
          {
            "@type": "DataDownload",
            encodingFormat: "text/csv",
            contentUrl: `https://llmvibes.ai${post.dataset.path}`,
          },
        ],
      });
    }

    return { "@context": "https://schema.org", "@graph": graph };
  }, [post]);

  const article = useMemo(
    () =>
      post
        ? {
            publishedTime: post.publishedAt,
            modifiedTime: post.updatedAt ?? post.publishedAt,
            author: post.author,
          }
        : undefined,
    [post],
  );

  useHead({
    // This effect runs AFTER the nested <NotFound/>'s (child effects fire
    // first), so the bad-slug case must carry the 404 head state itself.
    title: post ? `${post.title} — LLM Vibes` : "Page not found — LLM Vibes",
    description: post?.metaDescription ?? post?.summary,
    url: post ? `/research/${post.slug}` : undefined,
    ogImage: post?.ogImage,
    ogType: post ? "article" : undefined,
    article,
    jsonLd,
    noindex: !post || !Body,
  });

  if (!post || !Body) {
    return <NotFound />;
  }

  return (
          <article className="container pb-20 pt-10 sm:pt-14">
            <div className="mx-auto max-w-3xl">
              <Link
                to="/research"
                className="mb-6 inline-flex min-h-11 items-center gap-1.5 rounded-md text-meta text-text-tertiary transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Research
              </Link>

              <header className="mb-10 border-b border-border pb-10">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-text-tertiary">
                  <span>
                    {post.author}, <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
                  </span>
                  {post.updatedAt && post.updatedAt !== post.publishedAt && (
                    <Tag shape="pill">Updated <time dateTime={post.updatedAt}>{formatDate(post.updatedAt)}</time></Tag>
                  )}
                </div>
                {/* text-page at every width: text-section (18px) rendered smaller
                    than the article's own H2s (prose-h2:text-2xl), so the title read
                    as a subheading below sm. Headlines can still run ~6-7 lines at
                    320px, but a wrapping H1 beats one that's outranked by its H2s. */}
                <h1 className="mt-4 text-page text-foreground">
                  {keepModelNamesWhole(post.title)}
                </h1>
                <p className="mt-5 text-body text-text-secondary">{post.summary}</p>
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  {post.tags.map((tag) => (
                    <Tag key={tag} shape="pill">{tag}</Tag>
                  ))}
                </div>
                {post.dataset && (
                  <a
                    href={post.dataset.path}
                    download
                    className={controlPill("mt-5")}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="sr-only">Download </span>
                    {post.dataset.label}
                  </a>
                )}
              </header>

              <div className={PROSE_CLASS_NAME}>
                <Suspense
                  fallback={
                    <div className="space-y-3" role="status" aria-live="polite">
                      <span className="sr-only">Loading article</span>
                      <Shimmer className="h-5 w-full" />
                      <Shimmer className="h-5 w-11/12" />
                      <Shimmer className="h-5 w-4/5" />
                    </div>
                  }
                >
                  {/* A lazy component from the registry, created once at module level. */}
                  {createElement(Body)}
                  <ScrollToHeading />
                </Suspense>
              </div>

              <footer className="mt-12 border-t border-border pt-6">
                <ShareLinks url={`https://llmvibes.ai/research/${post.slug}`} title={post.title} />

                <p className="mt-4 break-words text-meta text-text-tertiary">
                  Cite this article: {post.author}, &ldquo;{post.title.replace(/\.$/, "")},&rdquo; LLM Vibes,{" "}
                  {formatDate(post.publishedAt)}. llmvibes.ai/research/{post.slug}
                </p>
              </footer>
            </div>
          </article>
  );
};

export default ResearchPostPage;
