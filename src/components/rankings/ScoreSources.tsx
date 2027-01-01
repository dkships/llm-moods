import { Link } from "react-router-dom";
import { PRICE_CREDIT, RANKING_BOARDS, type RankingCredit } from "@/data/rankings";
import { SHIP_SENSE_LINEUP } from "@/data/ship-sense-snapshot";
import { formatDate } from "@/lib/format-date";
import { COLUMN_ORDER, jobLabel, shipSenseDisclosure, type Rankings, type SortKey } from "@/lib/rankings";
import { INLINE_LINK_CLASS } from "./link-class";

// Boards we only link to. Their terms limit reprinting, or don't say.
const OTHER_BOARDS = [
  { name: "Artificial Analysis", url: "https://artificialanalysis.ai/" },
  { name: "Terminal-Bench", url: "https://www.tbench.ai/" },
  { name: "ARC Prize", url: "https://arcprize.org/" },
  { name: "Vals", url: "https://www.vals.ai/" },
  { name: "Scale", url: "https://labs.scale.com/leaderboard" },
];

const ExternalLink = ({ href, children, className = "" }: { href: string; children: string; className?: string }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={`${INLINE_LINK_CLASS} ${className}`}>{children}</a>
);

function creditFor(key: SortKey): RankingCredit | undefined {
  return key === "price" ? PRICE_CREDIT : RANKING_BOARDS.find((board) => board.key === key);
}

const SourceRow = ({ column, date }: { column: SortKey; date: string | undefined }) => {
  const credit = creditFor(column);
  return (
    <li className="grid items-baseline gap-x-6 py-3.5 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto]">
      <h3 className="text-body text-text-secondary">{jobLabel(column)}</h3>
      <div>
        {credit ? (
          <p className="text-body">
            <ExternalLink href={credit.sourceUrl}>{credit.sourceName}</ExternalLink>
            <span className="ml-3 text-meta">
              <ExternalLink href={credit.licenceUrl} className="text-text-tertiary">{credit.licenceName}</ExternalLink>
            </span>
          </p>
        ) : (
          <>
            <p className="text-body"><Link to="/benchmark" className={INLINE_LINK_CLASS}>Ship Sense</Link></p>
            <p className="max-w-[52ch] text-pretty text-meta text-text-tertiary">{shipSenseDisclosure(SHIP_SENSE_LINEUP, "short")}</p>
          </>
        )}
      </div>
      {date && <p className="text-meta text-text-tertiary">Data from <time dateTime={date}>{formatDate(date, "short")}</time></p>}
    </li>
  );
};

/** Credits, as the licences ask: source, licence, data date, and what we changed. */
const ScoreSources = ({ dates }: Pick<Rankings, "dates">) => (
  <section className="border-t border-border" aria-labelledby="sources-heading">
    <div className="container grid gap-x-12 gap-y-6 py-12 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <div>
        <h2 id="sources-heading" className="text-page text-foreground">Where the scores come from</h2>
        <p className="mt-3 max-w-[44ch] text-pretty text-body text-text-secondary">
          Each column shows its source's own score. We don't blend them into one.
        </p>
      </div>
      <div>
        <ul className="divide-y divide-border border-y border-border">
          {COLUMN_ORDER.map((column) => <SourceRow key={column} column={column} date={dates[column]} />)}
        </ul>
        <div className="mt-4 grid max-w-[72ch] gap-2 text-pretty text-meta text-text-tertiary">
          <p>
            We changed some of this data: we widened Epoch's 90% ranges to 95% and kept each model's best-scoring setting.
            None of these groups endorses this site.
          </p>
          <p>
            Also worth checking, though we don't reprint their numbers:{" "}
            {OTHER_BOARDS.map(({ name, url }, index) => (
              <span key={name}>
                {index > 0 && (index === OTHER_BOARDS.length - 1 ? " and " : ", ")}
                <ExternalLink href={url}>{name}</ExternalLink>
              </span>
            ))}
            .
          </p>
        </div>
      </div>
    </div>
  </section>
);

export default ScoreSources;
