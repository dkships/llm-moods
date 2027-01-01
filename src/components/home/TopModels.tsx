import { Fragment, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SPLIT_SECTION_CLASS, TEXT_LINK_CLASS } from "@/components/home/styles";
// Home is in the entry bundle, so it reads this small generated file and never
// src/lib/rankings, which would bring every board with it.
import { RANKINGS_TEASER } from "@/data/rankings-teaser";
import { formatDate } from "@/lib/format-date";
import type { RankingsTeaser } from "@/lib/rankings";

// The short form of shipSenseDisclosure() in src/lib/rankings.ts; a test
// compares the two.
export const SHIP_SENSE_NOTE =
  "David Kelly, who runs this site, made Ship Sense. Claude agents drafted the cases and answer keys.";

// The rankings page hides a board at the same age (STALE_AFTER_DAYS).
const MAX_AGE_MS = 45 * 24 * 60 * 60 * 1000;

// "GPT-6.3 Astra or Claude Opus 5.6" breaks beside a name, never inside one.
const BETWEEN_NAMES = /( or |, level with .+)/;

const Answer = ({ text }: { text: string }) => (
  <>
    {text.split(BETWEEN_NAMES).map((part, i) =>
      i % 2 === 0 ? <span key={i} className="whitespace-nowrap">{part}</span> : <Fragment key={i}>{part}</Fragment>,
    )}
  </>
);

// The boards change daily and a publish can be weeks old, so the rows are worked
// out again from the live ones, shortly before they scroll into view.
const LOAD_AHEAD = "600px";

function useLiveTeaser() {
  const section = useRef<HTMLElement>(null);
  const [teaser, setTeaser] = useState<RankingsTeaser>(RANKINGS_TEASER);

  useEffect(() => {
    if (!section.current) {
      return;
    }
    let isGone = false;
    const load = async () => {
      const { loadLiveTeaser } = await import("@/lib/live-rankings");
      const live = await loadLiveTeaser();
      if (!isGone) {
        setTeaser(live);
      }
    };
    const observer = new IntersectionObserver(([{ isIntersecting }]) => {
      if (isIntersecting) {
        observer.disconnect();
        // Without an answer, the published rows stay, each with its date.
        load().catch(() => undefined);
      }
    }, { rootMargin: LOAD_AHEAD });
    observer.observe(section.current);
    return () => {
      isGone = true;
      observer.disconnect();
    };
  }, []);

  return { section, teaser };
}

// The static page has every row. The reader's clock then drops the old ones, in
// case nobody has published a new copy of the scores for a while.
function useFreshJobs({ jobs }: RankingsTeaser) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()));
    return () => clearTimeout(timer);
  }, []);
  return jobs.filter(({ asOf }) => now === null || now - Date.parse(asOf) <= MAX_AGE_MS);
}

/** "from Dec 21, 2026 to Jan 1, 2027", or "from Jan 1, 2027" when all share a day. */
function datesText(days: string[]): string {
  const sorted = [...days].sort();
  const [oldest, newest] = [sorted[0], sorted[sorted.length - 1]].map((day) => formatDate(day, "short"));
  return oldest === newest ? `from ${oldest}` : `from ${oldest} to ${newest}`;
}

/** Who leads each job, and the lowest price among the leaders. */
const TopModels = () => {
  const { section, teaser } = useLiveTeaser();
  const jobs = useFreshJobs(teaser);
  if (jobs.length === 0) {
    return null;
  }

  return (
    <section ref={section} className="border-t border-border" aria-labelledby="landing-top-models">
      <div className={SPLIT_SECTION_CLASS}>
        <div>
          <h2 id="landing-top-models" className="text-page text-foreground">Top models</h2>
          <p className="mt-3 max-w-[42ch] text-pretty text-body text-text-secondary">
            Who leads each job in public tests and our own Ship Sense, and the lowest price among the models level with
            the leader.
          </p>
        </div>
        <div>
          <ul className="divide-y divide-border border-b border-border">
            {jobs.map(({ job, answer, verdict, price }) => (
              <li
                key={job}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 py-3 first:pt-0 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:py-4 lg:first:pt-3"
              >
                <h3 className="text-body text-text-secondary">{job}</h3>
                <p className="order-3 col-span-2 text-balance text-section text-foreground sm:order-none sm:col-span-1">
                  {/* With no answer, the verdict says why. */}
                  {answer ? <Answer text={answer} /> : verdict}
                </p>
                <p className="text-right text-section tabular-nums text-foreground">{price}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 max-w-[92ch] text-pretty text-meta text-text-tertiary">
            Prices are what developers pay per million output tokens, not what the ChatGPT or Claude app costs. Scores {datesText(jobs.map(({ asOf }) => asOf))}, by Epoch, Arena and,
            for product judgment, Ship Sense. {SHIP_SENSE_NOTE}
          </p>
          <Link to="/rankings" className={TEXT_LINK_CLASS}>See every score and price</Link>
        </div>
      </div>
    </section>
  );
};

export default TopModels;
