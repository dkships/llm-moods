import { ChevronDown } from "lucide-react";
import { useMemo } from "react";
import { SHIP_SENSE_LINEUP } from "@/data/ship-sense-snapshot";
import { COLUMN_ORDER, jobLabel, shipSenseDisclosure, staircase, type JobKey, type Rankings } from "@/lib/rankings";
import { PEAK_PRICE_NOTE, unpricedNote } from "./staircase-copy";
import StaircaseChart from "./StaircaseChart";

const JOBS = COLUMN_ORDER.filter((key): key is JobKey => key !== "price");

/** The white dots: one clear leader, several too close to call, or none. */
function levelKey(count: number): string | null {
  if (count === 0) {
    return null;
  }
  return count === 1 ? "Highest score" : "Highest score, or too close to call";
}

interface PriceSectionProps {
  rankings: Rankings;
  job: JobKey;
  /** Also re-ranks the table, which shows the same job. */
  onPick: (job: JobKey) => void;
}

// A native select, so a phone shows its own list. 16px on phones, because an
// iPhone zooms into a field with smaller text.
const JobSelect = ({ job, onPick }: Pick<PriceSectionProps, "job" | "onPick">) => (
  <span className="relative inline-flex items-center">
    <select
      id="chart-job"
      value={job}
      onChange={(event) => onPick(event.target.value as JobKey)}
      className="min-h-11 cursor-pointer appearance-none rounded-md border border-border bg-background pl-3 pr-9 text-[16px] text-foreground transition-colors [field-sizing:content] hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:text-body"
    >
      {JOBS.map((key) => <option key={key} value={key} className="bg-card">{jobLabel(key)}</option>)}
    </select>
    <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-text-secondary" aria-hidden="true" />
  </span>
);

const PriceSection = ({ rankings, job, onPick }: PriceSectionProps) => {
  const stair = useMemo(() => staircase(rankings, job), [rankings, job]);
  const topKey = levelKey(stair.level.length);

  return (
    <section className="border-t border-border" aria-labelledby="price-heading">
      <div className="container flex flex-col py-12 sm:py-16">
        <h2 id="price-heading" className="text-page text-foreground">Score against price</h2>
        <p className="mt-3 max-w-[58rem] text-pretty text-lead text-text-secondary">{stair.sentence}</p>

        <ul className="order-1 mt-4 flex flex-wrap gap-x-6 gap-y-1 text-meta text-text-secondary sm:order-none" aria-label="How to read the chart">
          {topKey && (
            <li className="inline-flex items-center gap-2">
              <span className="h-[13px] w-[13px] rounded-full bg-foreground" aria-hidden="true" />
              {topKey}
            </li>
          )}
          <li className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-usual" aria-hidden="true" />
            {topKey ? "Clearly lower" : "One model"}
          </li>
          <li className="inline-flex items-center gap-2">
            <svg width="26" height="14" className="stroke-foreground/65" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1 11H13V3H25" />
            </svg>
            Best score you can get at each price
          </li>
        </ul>

        <div className="mb-5 mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-text-tertiary">
          <label htmlFor="chart-job">Show scores for</label>
          <JobSelect job={job} onPick={onPick} />
          <span>Higher is better</span>
        </div>
        <StaircaseChart stair={stair} />

        <div className="order-1 mt-4 grid max-w-[72ch] gap-2 text-pretty text-meta text-text-tertiary">
          {job === "ship_sense" && <p className="text-text-secondary">{shipSenseDisclosure(SHIP_SENSE_LINEUP, "short")}</p>}
          <p>
            Output tokens are the small pieces of text a model writes. A model that thinks longer writes more of them, so
            the cost of a task can differ from the list price. Each price mark is about double the one before it. {unpricedNote(stair)}
          </p>
          <p>{PEAK_PRICE_NOTE}</p>
        </div>
      </div>
    </section>
  );
};

export default PriceSection;
