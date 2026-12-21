import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import ModelScores from "@/components/ModelScores";
import SectionHeader from "@/components/SectionHeader";
import useHead from "@/hooks/useHead";
// Teaser-only generated module — Index is in the entry chunk, and importing
// the full snapshot here would hoist the whole lineup into the entry bundle
// (a module shared with the lazy /benchmark chunk isn't split per-export).
import { SHIP_SENSE_TEASER, SHIP_SENSE_TEASER_RUN } from "@/data/ship-sense-teaser";

const Index = () => {
  useHead({
    title: "LLM Vibes — Is your AI having a bad day?",
    description: "A daily 0–100 score for how people feel about Claude, ChatGPT, Gemini, and Grok, based on public posts and reviews. Updated throughout the day.",
    url: "/",
  });

  return (
    <>
      {/* Hero */}
      <section className="hero-backdrop py-9 sm:py-12 lg:py-16">
        <div className="container flex flex-col items-center text-center">
          <h1 className="text-hero text-foreground">
            Is your AI having<br />
            a <span className="text-primary glow-text">bad day</span>?
          </h1>
          <p className="mt-4 max-w-xl text-balance text-body text-text-secondary">
            A daily 0–100 score for Claude, ChatGPT, Gemini, and Grok, based on what people post about them.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-1 sm:gap-4">
            <Button asChild size="lg" variant="outline" className="min-h-12 gap-2 px-4 sm:px-8 rounded-lg border-foreground bg-foreground text-meta text-background hover:bg-foreground/90 hover:text-background">
              <Link to="/dashboard">
                Check the vibes
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost" className="min-h-12 rounded-lg px-3 sm:px-8 text-meta text-text-secondary hover:text-foreground">
              <Link to="/compare">Compare models</Link>
            </Button>
          </div>
          <p className="mt-5 text-balance text-mono-cap text-text-tertiary">
            Independent and open&nbsp;source
          </p>
        </div>
      </section>

      {/* Live Vibes Preview */}
      <section className="border-y border-border bg-card/20">
        <div className="container py-7 sm:py-10">
          <ModelScores header={(updated) => (
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-section text-foreground">Latest scores</h2>
              <span className="text-meta text-text-tertiary">
                {updated ?? "Updated throughout the day"}
              </span>
            </div>
          )} />
        </div>
      </section>

      {/* How it works */}
      <section>
            <div className="container py-14 sm:py-20">
              <SectionHeader title="How it works" className="mb-6 sm:mb-8" />
              <ol className="grid grid-cols-1 gap-6 sm:gap-8 md:grid-cols-3">
                {[
                  {
                    title: "Collect",
                    body: "New posts from Reddit, Hacker News, Bluesky, and X, plus App Store reviews, one to three times a day.",
                  },
                  {
                    title: "Classify",
                    body: "GPT-6.2 Sol drops off-topic posts and marks the rest positive, neutral, or negative. Negative posts also get one of 12 complaint types.",
                  },
                  {
                    title: "Score",
                    body: "Each model gets a daily score from 0 to 100. Higher means happier users. Each source keeps its usual weight, so a busy day on one site doesn't tilt the result.",
                  },
                ].map((step, i) => (
                  <li key={step.title} className="border-t border-border pt-6 text-left">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-mono-cap text-text-tertiary">0{i + 1}</span>
                      <p className="text-section text-foreground">{step.title}</p>
                    </div>
                    <p className="mt-2.5 text-body text-text-secondary">
                      {step.body}
                    </p>
                  </li>
                ))}
              </ol>
              <p className="mt-8 text-meta text-text-tertiary">
                <Link
                  to="/research/how-llm-vibes-classifies-sentiment"
                  className="inline-flex min-h-11 items-center gap-1 rounded-md text-text-secondary underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  How scoring works
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </p>
            </div>
      </section>

      {/* Ship Sense benchmark teaser — vibes track how models feel; the
          benchmark measures how they judge. Same border-y strip treatment as
          the live preview, same numbered-list grammar as "How it works". */}
      <section className="border-t border-border bg-card/20">
        <div className="container py-10 sm:py-12">
          <div className="mb-5 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <h2 className="text-section text-foreground">Ship Sense benchmark</h2>
            <span className="text-mono-cap text-text-tertiary">
              {SHIP_SENSE_TEASER_RUN.version} · {SHIP_SENSE_TEASER_RUN.currentCount} current models
            </span>
          </div>
          <p className="max-w-2xl text-body text-text-secondary">
            Ship Sense tests product judgment on {SHIP_SENSE_TEASER_RUN.bankItems} cases
            drawn from real product decisions. It scores what a model refuses to
            build, what it won't claim from thin evidence, and whether it holds a
            call under pressure.
          </p>
          <ol className="mt-6 grid grid-cols-1 gap-6 sm:gap-8 md:grid-cols-3">
            {SHIP_SENSE_TEASER.map((m, i) => (
              <li key={m.label} className="border-t border-border pt-5">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="flex min-w-0 items-baseline gap-3">
                    <span className="text-mono-cap text-text-tertiary">0{i + 1}</span>
                    <p className="text-section text-foreground">{m.label}</p>
                  </div>
                  <span className="text-meta font-semibold text-foreground">
                    {m.score.toFixed(1)}
                  </span>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-meta text-text-tertiary">
            <Link
              to="/benchmark"
              className="inline-flex min-h-11 items-center gap-1 rounded-md text-text-secondary underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Full leaderboard
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </p>
        </div>
      </section>
    </>
  );
};

export default Index;
