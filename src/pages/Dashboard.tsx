import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import TopicsByModel from "@/components/dashboard/TopicsByModel";
import ModelScores from "@/components/ModelScores";
import PageHeader from "@/components/PageHeader";
import PostFeed from "@/components/PostFeed";
import { DASHBOARD_META } from "@/data/page-meta";
import useHead from "@/hooks/useHead";
import { useRecentChatter } from "@/hooks/useVibesData";

// Start fetching posts shortly before they scroll into view.
const POSTS_ROOT_MARGIN = "200px";

const Dashboard = () => {
  useHead({
    ...DASHBOARD_META,
    url: "/dashboard",
  });

  const postsRef = useRef<HTMLElement>(null);
  const [isNearPosts, setIsNearPosts] = useState(false);
  useEffect(() => {
    const el = postsRef.current;
    if (!el) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsNearPosts(true);
          observer.disconnect();
        }
      },
      { rootMargin: POSTS_ROOT_MARGIN },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const chatter = useRecentChatter(isNearPosts);
  const posts = useMemo(() => chatter.data?.pages.flat() ?? [], [chatter.data]);
  const postsHeading = <h2 className="text-page text-foreground">Recent posts</h2>;

  return (
    <>
      <section className="container pb-10 sm:pb-14">
        <ModelScores header={({ updated }) => (
          <PageHeader
            className="page-intro"
            title="What people say about each AI"
            description="How people feel about the models they use, scored from 0 to 100. Higher means happier."
            aside={(
              <p className="text-meta text-text-tertiary" role="status">
                {/* Holds the line on phones, where it sits under the title. */}
                {updated ?? <span className="invisible">Updated just now</span>}
              </p>
            )}
          />
        )} />
        <Link
          to="/research/how-llm-vibes-classifies-sentiment"
          className="mt-2 inline-flex min-h-11 items-center rounded-md text-meta text-text-secondary underline decoration-track underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          How the score works
        </Link>
      </section>

      <TopicsByModel />

      <section className="border-t border-border" ref={postsRef}>
        <div className="container py-12 sm:py-16">
          {/* Not the query's error flag: a failed "Show more" keeps the posts it had. */}
          {chatter.isLoadingError ? (
            <>
              {postsHeading}
              <p className="mt-5 text-body text-foreground" role="status">
                Recent posts didn't load. Refresh the page to try again.
              </p>
            </>
          ) : (
            <PostFeed
              header={postsHeading}
              posts={posts}
              isLoading={!isNearPosts || chatter.isLoading || chatter.isFetchingNextPage}
              showModel="show"
              hasMore={chatter.hasNextPage}
              onLoadMore={chatter.fetchNextPage}
              loadMoreState={chatter.isFetchNextPageError ? "failed" : "ok"}
            />
          )}
        </div>
      </section>
    </>
  );
};

export default Dashboard;
