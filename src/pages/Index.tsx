import { Link } from "react-router-dom";
import ModelScores from "@/components/ModelScores";
import { controlPill } from "@/components/ControlPill";
import useHead from "@/hooks/useHead";
import { answerBadDay } from "@/lib/vibe-copy";
import { keepModelNamesWhole } from "@/lib/title-format";
import { RESEARCH_POSTS } from "@/data/research-posts";
// Teaser-only generated module — Index is in the entry chunk, and importing
// the full snapshot here would hoist the whole lineup into the entry bundle
// (a module shared with the lazy /benchmark chunk isn't split per-export).
import { SHIP_SENSE_TEASER, SHIP_SENSE_TEASER_RUN } from "@/data/ship-sense-teaser";

const LATEST_RESEARCH_COUNT = 3;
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
    body: "GPT-6.1 Sol drops off-topic posts and marks the rest positive, neutral or negative. Negative posts also get one of 12 complaint types.",
  },
  {
    title: "Score",
    body: "Each model gets a daily score from 0 to 100. Every source keeps its usual weight, so a busy day on one site doesn't tilt the result.",
  },
];

const TEXT_LINK_CLASS =
  "inline-flex min-h-11 items-center rounded-md text-body text-foreground underline decoration-track underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const SECTION_CLASS = "container grid gap-x-12 gap-y-6 py-12 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]";

const Index = () => {
  useHead({
    title: "LLM Vibes — Is your AI having a bad day?",
    description: "A daily 0–100 score for how people feel about Claude, ChatGPT, Gemini, and Grok, based on public posts and reviews. Updated throughout the day.",
    url: "/",
  });

  return (
    <>
      {/* The question, its answer from live scores, and the scores themselves. */}
      <section className="container pb-10 pt-10 sm:pb-14 sm:pt-16">
        <ModelScores
          header={({ models, updated }) => (
            <div className="mb-10 sm:mb-14">
              <h1 className="max-w-[11ch] text-hero text-foreground sm:max-w-none">Is your AI having a bad day?</h1>
              {/* Three lines on phones, two above, are held so the board stays put. */}
              <p className="mt-5 min-h-[4.35em] sm:min-h-[2.9em] max-w-[46ch] text-pretty text-lead text-text-secondary sm:mt-6">
                {answerBadDay(models) ?? "We read what people post about each model and score it from 0 to 100, every day."}
              </p>
              <p className="sr-only" role="status">{updated}</p>
            </div>
          )}
        />
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Link to="/dashboard" className={controlPill()}>See the complaints</Link>
          <Link to="/compare" className={controlPill()}>Compare two models</Link>
        </div>
      </section>

      <section className="border-t border-border" aria-labelledby="landing-research">
        <div className={SECTION_CLASS}>
          <div>
            <h2 id="landing-research" className="text-page text-foreground">Research</h2>
            <p className="mt-3 max-w-[42ch] text-body text-text-secondary">
              What the scores showed around launches, outages and quality drops.
            </p>
            <Link to="/research" className={`mt-2 ${TEXT_LINK_CLASS}`}>All research</Link>
          </div>
          <ul className="divide-y divide-border">
            {LATEST_RESEARCH.map((post) => (
              <li key={post.slug} className="py-5 first:pt-0 last:pb-0 lg:first:pt-2">
                <Link
                  to={`/research/${post.slug}`}
                  className="block max-w-[52ch] rounded-md text-section text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  {keepModelNamesWhole(post.title)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-border" aria-labelledby="landing-how">
        <div className={SECTION_CLASS}>
          <div>
            <h2 id="landing-how" className="text-page text-foreground">How the score works</h2>
            <Link to="/research/how-llm-vibes-classifies-sentiment" className={`mt-2 ${TEXT_LINK_CLASS}`}>
              Read the full method
            </Link>
          </div>
          <ol className="divide-y divide-border">
            {STEPS.map((step) => (
              <li key={step.title} className="grid gap-x-8 gap-y-1 py-5 first:pt-0 last:pb-0 sm:grid-cols-[6rem_minmax(0,1fr)] lg:first:pt-2">
                <h3 className="text-section text-foreground">{step.title}</h3>
                <p className="max-w-[60ch] text-body text-text-secondary">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Vibes track how models feel to use; Ship Sense tests how they judge. */}
      <section className="border-t border-border" aria-labelledby="landing-benchmark">
        <div className={SECTION_CLASS}>
          <div>
            <h2 id="landing-benchmark" className="text-page text-foreground">Ship Sense benchmark</h2>
            <p className="mt-3 max-w-[46ch] text-body text-text-secondary">
              Vibes show how people feel about a model. Ship Sense tests its judgment
              on {SHIP_SENSE_TEASER_RUN.bankItems} cases drawn from real product decisions: what it refuses to
              build, what it won't claim from thin evidence, and whether it holds a call under pressure.
            </p>
            <Link to="/benchmark" className={`mt-2 ${TEXT_LINK_CLASS}`}>
              See all {SHIP_SENSE_TEASER_RUN.currentCount} models
            </Link>
          </div>
          <ol className="divide-y divide-border">
            {SHIP_SENSE_TEASER.map((m, i) => (
              <li key={m.label} className="flex items-baseline gap-4 py-5 first:pt-0 last:pb-0 lg:first:pt-2">
                <span className="w-4 text-body tabular-nums text-text-tertiary">{i + 1}</span>
                <span className="min-w-0 flex-1 text-section text-foreground">{m.label}</span>
                <span className="text-section tabular-nums text-foreground">{m.score.toFixed(1)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
};

export default Index;
