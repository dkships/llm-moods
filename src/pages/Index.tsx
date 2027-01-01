import { Link } from "react-router-dom";
import ModelScores from "@/components/ModelScores";
import { controlPill } from "@/components/ControlPill";
import { INLINE_LINK_CLASS, SPLIT_SECTION_CLASS, TEXT_LINK_CLASS } from "@/components/home/styles";
import TopModels from "@/components/home/TopModels";
import { HOME_META } from "@/data/page-meta";
import useHead from "@/hooks/useHead";
import { formatDate } from "@/lib/format-date";
import { keepModelNamesWhole } from "@/lib/title-format";
import { RESEARCH_POSTS } from "@/data/research-posts";

const METHOD_PATH = "/research/how-llm-vibes-classifies-sentiment";
const LATEST_RESEARCH_COUNT = 2;
const LATEST_RESEARCH = [...RESEARCH_POSTS]
  .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
  .slice(0, LATEST_RESEARCH_COUNT);

const STEPS = [
  {
    title: "Collect",
    body: "New posts come from Reddit, Hacker News, Bluesky and X, plus App Store reviews, one to three times a day.",
  },
  {
    title: "Read",
    body: "GPT-6.1 Sol drops off-topic posts and marks the rest positive, neutral or negative. Praise and complaints are also sorted by topic.",
  },
  {
    title: "Score",
    body: "Each model gets one score a day. Around 50 means praise and complaints are about even. Every source keeps its usual weight, so a busy day on one site doesn't tilt the result.",
  },
];

const Index = () => {
  useHead({
    ...HOME_META,
    url: "/",
  });

  return (
    <>
      {/* The question, what the scores are, and the scores that answer it. */}
      <section className="container pb-10 pt-10 sm:pb-14 sm:pt-16">
        <ModelScores
          header={({ updated }) => (
            <div className="mb-10 sm:mb-14">
              <h1 className="max-w-[11ch] text-hero text-foreground sm:max-w-none">Is your AI having a bad day?</h1>
              <p className="mt-5 max-w-[46ch] text-pretty text-lead text-text-secondary sm:mt-6">
                We score what people post about each model every day, from 0&nbsp;to&nbsp;100. Higher means happier.
              </p>
              {/* One line is held so the board stays put when the time arrives. */}
              <p className="mt-3 min-h-5 text-meta text-text-tertiary" role="status">{updated}</p>
            </div>
          )}
        />
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Link to="/dashboard" className={controlPill()}>See what people say</Link>
          <Link to="/compare" className={controlPill()}>Compare two models</Link>
        </div>
      </section>

      <section className="border-t border-border" aria-labelledby="landing-how">
        <div className="container py-10 sm:py-16">
          <h2 id="landing-how" className="text-page text-foreground">How the score works</h2>
          <ol className="mt-6 divide-y divide-border lg:mt-8 lg:grid lg:grid-cols-3 lg:gap-x-12 lg:divide-y-0">
            {STEPS.map((step) => (
              <li key={step.title} className="grid gap-x-8 gap-y-1 py-5 first:pt-0 last:pb-0 sm:grid-cols-[6rem_minmax(0,1fr)] lg:block lg:py-0">
                <h3 className="text-section text-foreground">{step.title}</h3>
                <p className="max-w-[60ch] text-pretty text-body text-text-secondary lg:mt-1">{step.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-[72ch] text-pretty text-body text-text-secondary lg:mt-8">
            An AI does the sorting, and it makes mistakes. When a second AI checked a sample, 94% of the positive, neutral
            and negative labels held up. Topics are less exact. Read the{" "}
            <Link to={`${METHOD_PATH}#known-limitations`} className={INLINE_LINK_CLASS}>known limitations</Link>.
          </p>
          <Link to={METHOD_PATH} className={`mt-2 ${TEXT_LINK_CLASS}`}>Read the full method</Link>
        </div>
      </section>

      <section className="border-t border-border" aria-labelledby="landing-research">
        <div className={SPLIT_SECTION_CLASS}>
          <h2 id="landing-research" className="text-page text-foreground">Research</h2>
          <div>
            <ul className="divide-y divide-border">
              {LATEST_RESEARCH.map((post) => (
                <li key={post.slug} className="py-5 first:pt-0 lg:first:pt-4">
                  <Link
                    to={`/research/${post.slug}`}
                    className="block max-w-[52ch] text-balance rounded-md text-section text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    {keepModelNamesWhole(post.title)}
                  </Link>
                  <p className="mt-1 text-meta text-text-tertiary">
                    <time dateTime={post.publishedAt}>{formatDate(post.publishedAt, "short")}</time>
                  </p>
                </li>
              ))}
            </ul>
            <Link to="/research" className={TEXT_LINK_CLASS}>All research</Link>
          </div>
        </div>
      </section>

      <TopModels />
    </>
  );
};

export default Index;
