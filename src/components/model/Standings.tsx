import { Link } from "react-router-dom";
import { SHIP_SENSE_LINEUP } from "@/data/ship-sense-snapshot";
import type { ModelSlug } from "@/data/vendor-events";
import { useRankings } from "@/hooks/useRankings";
import { topModelPrice } from "@/lib/model-page";
import { jobLabel, shipSenseDisclosure, vendorStandings, type StandingState } from "@/lib/rankings";

const LINK_CLASS =
  "rounded-sm underline decoration-track underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

// A clear answer stands out; "Too close to call" stays quiet. Never in the
// red, amber or green that mean sentiment.
const VERDICT_CLASS: Record<StandingState, string> = {
  leads: "font-medium text-foreground",
  trails: "font-medium text-foreground",
  close: "text-text-secondary",
  unscored: "text-text-secondary",
  unknown: "text-text-secondary",
};

/** Where one company's models stand on public tests: one row per job. */
const Standings = ({ slug, name }: { slug: ModelSlug; name: string }) => {
  const rankings = useRankings();
  const price = topModelPrice(rankings, slug);

  return (
    <section>
      <h2 className="text-section text-foreground">Where {name} leads and trails</h2>
      <p className="mt-1 text-meta text-text-tertiary">
        {name}'s best model for each job, on public tests and our own Ship Sense. Too close to call means the published
        ranges can't separate them.
      </p>
      <ul className="mt-2 divide-y divide-border border-b border-border">
        {vendorStandings(rankings, slug).map(({ job, state, verdict, detail }) => (
          <li key={job} className="py-3">
            <div className="flex items-baseline justify-between gap-x-4">
              <h3 className="text-body font-medium text-foreground">{jobLabel(job)}</h3>
              <p className={`shrink-0 text-body ${VERDICT_CLASS[state]}`}>{verdict}</p>
            </div>
            <p className="text-meta text-text-tertiary">{detail}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-body text-text-secondary">
        {price && `${price} `}
        <Link to="/rankings" className={`text-foreground ${LINK_CLASS}`}>See top models</Link>
      </p>
      <p className="mt-3 text-meta text-text-tertiary">
        General ability is from <a href="https://epoch.ai/eci" target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>Epoch</a>,
        which gives a range for each model, not for the gap between two, so some models we call too close may really be behind.
        Web apps, agent work, and chat are from <a href="https://arena.ai/leaderboard" target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>Arena</a>.
        Product judgment is <Link to="/benchmark" className={LINK_CLASS}>Ship Sense</Link>. {shipSenseDisclosure(SHIP_SENSE_LINEUP, "short")}
      </p>
    </section>
  );
};

export default Standings;
