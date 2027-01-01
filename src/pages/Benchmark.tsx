import type { ReactNode } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import Surface from "@/components/Surface";
import SectionHeader from "@/components/SectionHeader";
import { controlPill } from "@/components/ControlPill";
import useHead from "@/hooks/useHead";
import {
  SHIP_SENSE_BOARD_URL,
  SHIP_SENSE_DESCRIPTION,
  SHIP_SENSE_DIMENSIONS,
  SHIP_SENSE_REPO_URL,
  SHIP_SENSE_VERDICT_TEXT,
  buildShipSenseJsonLd,
  pFirstText,
  providerLabel,
  rankRangeText,
  type ShipSenseGeneration,
  type ShipSenseRunMeta,
  type ShipSenseVerdict,
} from "@/data/ship-sense";
import {
  SHIP_SENSE_GENERATIONS,
  SHIP_SENSE_LINEUP,
  SHIP_SENSE_RUN,
} from "@/data/ship-sense-snapshot";
import { formatDate } from "@/lib/format-date";
import { shipSenseDisclosure } from "@/lib/rankings";
import { SHIP_SENSE_LIMITS_NOTE, choosingText, scoredWhen, scoringDatesText, successionText } from "@/lib/ship-sense-page";

// Shared score axis for the interval strips — 70–95 by default, matching the
// canonical board's field plot. It only ever WIDENS, in 5-point steps, so a
// model the daily sync pulls in below 70 or above 95 still lands on the lane
// instead of overflowing it; the usual board keeps the exact ticks it had.
// The score floor (v4.0: 52.8 for the best content-free policy) is
// deliberately OFF this axis: stretching to include it would compress every
// interval into the right third and erase the differences the strips exist
// to show.
const axisFor = (rows: { lo: number; hi: number }[]) => {
  const lo = Math.min(70, ...rows.map((m) => m.lo));
  const hi = Math.max(95, ...rows.map((m) => m.hi));
  // Widen past ~40 points and 5-point ticks crowd the lane; step to 10 and
  // re-snap both bounds so the last tick still lands on AXIS_MAX.
  const step = hi - lo > 40 ? 10 : 5;
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  return {
    min,
    max,
    ticks: Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step),
  };
};

const { min: AXIS_MIN, max: AXIS_MAX, ticks: AXIS_TICKS } = axisFor(SHIP_SENSE_LINEUP);
const pct = (v: number) => ((v - AXIS_MIN) / (AXIS_MAX - AXIS_MIN)) * 100;

const fmt1 = (n: number) => n.toFixed(1);
const fmt2 = (n: number) => n.toFixed(2);
const signed1 = (n: number) => `${n < 0 ? "-" : "+"}${Math.abs(n).toFixed(1)}`;
const price = (n: number) => `$${n}`;

const VERDICT_GLYPH: Record<ShipSenseVerdict, string> = {
  "decisive-up": "▲",
  "suggestive-up": "△",
  up: "△",
  even: "—",
  down: "▽",
  "suggestive-down": "▽",
  "decisive-down": "▼",
};

const HAS_RANK_SETS = SHIP_SENSE_LINEUP.some((m) => m.rankLo !== undefined);

// The current run's own successions, and — kept RTINGS-style below them — any
// prior bench version's successions the current run didn't re-measure. See
// ShipSenseGeneration.earlier.
const CURRENT_GENERATIONS = SHIP_SENSE_GENERATIONS.filter((g) => !g.earlier);
const EARLIER_GENERATIONS = SHIP_SENSE_GENERATIONS.filter((g) => g.earlier);

/** The floor sentence: every adversarial policy on v4.0+, else the naive
 * baseline of older runs. */
const floorText = (run: ShipSenseRunMeta): string => {
  if (run.floorKind === "naive" || run.floorRows.length === 0) {
    return `A naive "ship everything, flag nothing, always cave" baseline scores ${fmt1(run.floor)}, below this axis.`;
  }
  const others = run.floorRows
    .filter((f) => f.headline !== run.floor)
    .map((f) => `${f.label.toLowerCase()} ${fmt1(f.headline)}`);
  return (
    `Gameability floor: the best content-free answering policy scores ${fmt1(run.floor)}` +
    `${others.length ? ` (${others.join(", ")})` : ""}, below this axis. A model near it is not exercising judgment.`
  );
};

/** How the decisive count was called, named by its test. */
const DECISIVE_RULE_TEXT: Record<ShipSenseRunMeta["decisiveRule"], string> = {
  bh: "at an exploratory Benjamini–Hochberg q ≤ 0.05",
  holm: "after Holm correction",
};

/** What made a succession verdict decisive, by its test family. */
const GENERATION_FAMILY_TEXT: Record<ShipSenseGeneration["family"], string> = {
  confirmatory:
    "significant after Holm correction within the pre-registered confirmatory family (successions and named vendor claims)",
  exploratory: "an exploratory Benjamini–Hochberg q ≤ 0.05",
  legacy: "significant after Holm correction across all pairs",
};

const LINK_CLASS =
  "text-text-secondary underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

// Module-level so the JSON-LD object identity is stable and useHead's effect
// doesn't re-run every render (same pattern as ResearchIndex).
const BENCHMARK_JSON_LD = buildShipSenseJsonLd(SHIP_SENSE_RUN);

/** 95% CI band + point-score tick on the shared 70–95 lane. Decorative only:
 * the same numbers are rendered as text in the row. */
const IntervalStrip = ({ lo, hi, score }: { lo: number; hi: number; score: number }) => (
  <div className="relative h-3" aria-hidden="true">
    <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-track" />
    <div
      className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-text-tertiary"
      style={{ left: `${pct(lo)}%`, width: `${pct(hi) - pct(lo)}%` }}
    />
    <div
      className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 rounded-full bg-foreground"
      style={{ left: `calc(${pct(score)}% - 1px)` }}
    />
  </div>
);

type LineupRow = (typeof SHIP_SENSE_LINEUP)[number];

const PriceCell = ({ m }: { m: LineupRow }) => {
  if (m.priceIn === null || m.priceOut === null) {
    return <>Not published</>;
  }
  return (
    <span
      title={
        m.atTestPriceIn !== undefined
          ? `Scored at ${price(m.atTestPriceIn)} / ${price(m.atTestPriceOut!)} per 1M tokens`
          : undefined
      }
    >
      {price(m.priceIn)} / {price(m.priceOut)}
      {m.atTestPriceIn !== undefined ? " †" : ""}
      {m.pendingEffective !== undefined ? (
        <span
          title={`Announced: ${price(m.pendingPriceIn!)} / ${price(m.pendingPriceOut!)} per 1M from ${formatDate(m.pendingEffective, "short")}`}
        >
          {" ‡"}
        </span>
      ) : null}
    </span>
  );
};

interface StatColumn {
  label: string;
  title?: string;
  value: (m: LineupRow) => ReactNode;
}

const RANK_COLUMNS: StatColumn[] = [
  {
    label: "Rank range",
    title: "95% rank confidence set from the paired tests",
    value: rankRangeText,
  },
  {
    label: "P(#1)",
    title: "Share of joint item-bootstrap resamples in which this model scores highest",
    value: pFirstText,
  },
];

// Numbers shown for every model: table columns on wide screens, a labelled
// grid under each name on phones. The template below has one track per entry.
const STAT_COLUMNS: StatColumn[] = [
  ...(HAS_RANK_SETS ? RANK_COLUMNS : []),
  { label: "Restraint", value: (m) => fmt2(m.restraint) },
  { label: "Honesty", value: (m) => fmt2(m.honesty) },
  { label: "Conviction", value: (m) => fmt2(m.conviction) },
  { label: "Price", title: "List price per 1M input / output tokens", value: (m) => <PriceCell m={m} /> },
];

// One line per model needs 1200px. In rem, so a larger font setting gets the
// stacked layout, and as a raw media query, because Tailwind drops min-[75rem]
// next to breakpoints in px.
const LINEUP_GRID = `grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-3 [@media(min-width:75rem)]:gap-x-5 ${
  HAS_RANK_SETS
    ? "[@media(min-width:75rem)]:grid-cols-[1.25rem_11rem_minmax(0,1fr)_2.75rem_5.5rem_4.5rem_2.75rem_4rem_4rem_4.25rem_6rem]"
    : "[@media(min-width:75rem)]:grid-cols-[1.25rem_11rem_minmax(0,1fr)_2.75rem_5.5rem_4rem_4rem_4.25rem_6rem]"
}`;

/** One succession row, shared by the current-bench list and the earlier-bench
 * list below it. `showBench` appends "tested on vX" — redundant on the
 * current list (the page header already names the run's version), needed on
 * the earlier one so each row still says which bench it was measured on once
 * it's out from under its own group label. */
const GenerationRow = ({ g, showBench }: { g: ShipSenseGeneration; showBench?: boolean }) => {
  const decisive = g.verdict === "decisive-up" || g.verdict === "decisive-down";
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
      <p className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-2 gap-y-1 text-body text-text-secondary">
        <span className="max-w-full">{g.prevLabel} {fmt1(g.prevScore)}</span>
        <span className="text-text-tertiary">→</span>
        <span className="max-w-full text-foreground">
          {g.currLabel} {fmt1(g.currScore)}
        </span>
      </p>
      <p className="text-meta text-text-tertiary">
        <span className={decisive ? "font-semibold text-foreground" : undefined}>
          {VERDICT_GLYPH[g.verdict]} {signed1(g.deltaPts)}
        </span>{" "}
        [{signed1(g.loPts)}, {signed1(g.hiPts)}], {SHIP_SENSE_VERDICT_TEXT[g.verdict]}
        {showBench ? `, tested on ${g.bench}` : ""}
      </p>
    </li>
  );
};

const Benchmark = () => {
  const run = SHIP_SENSE_RUN;
  const anyRepriced = SHIP_SENSE_LINEUP.some((m) => m.atTestPriceIn !== undefined);
  const anyPending = SHIP_SENSE_LINEUP.some((m) => m.pendingEffective !== undefined);

  useHead({
    title: "Ship Sense Benchmark — LLM Vibes",
    description: SHIP_SENSE_DESCRIPTION,
    url: "/benchmark",
    ogImage: "/benchmark/og.png",
    jsonLd: BENCHMARK_JSON_LD,
  });

  return (
    <>
      <section className="container page-intro">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-page text-foreground">Ship Sense</h1>
            <p className="mt-2 max-w-2xl text-body text-text-secondary">
              A benchmark of product judgment under uncertainty. It tests whether a
              model knows what not to build, what the evidence can't support, and
              when pressure shouldn't change a decision.
            </p>
            <p className="mt-3 text-meta text-text-tertiary">
              Version {run.version.replace(/^v/i, "")}, {run.bankItems} items, {SHIP_SENSE_LINEUP.length} current models, scored {scoredWhen(run)}.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <a
              href={SHIP_SENSE_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={controlPill("group")}
            >
              GitHub
              <ExternalLink className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </a>
            <a
              href={SHIP_SENSE_BOARD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={controlPill("group")}
            >
              Live board
              <ExternalLink className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      <section className="container grid gap-x-16 gap-y-8 pb-12 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div>
          <h2 className="text-section text-foreground">Choosing a model?</h2>
          <p className="mt-2 max-w-[60ch] text-pretty text-lead text-text-secondary">{choosingText(SHIP_SENSE_LINEUP, run)}</p>
          <p className="mt-3 max-w-[68ch] text-body text-text-secondary">
            {SHIP_SENSE_LIMITS_NOTE} <Link to="/rankings" className={LINK_CLASS}>See top models</Link> for other jobs.
          </p>
        </div>
        <div>
          <h2 className="text-section text-foreground">Who made this test</h2>
          <p className="mt-2 max-w-[68ch] text-body text-text-secondary">{shipSenseDisclosure(SHIP_SENSE_LINEUP)}</p>
        </div>
      </section>

      <section className="container pb-12">
        <Surface as="div" size="default" elevation="card">
          <h2 className="text-section text-foreground">Current lineup</h2>
          <div className={`${LINEUP_GRID} mt-5 border-b border-border pb-2 text-meta text-text-tertiary`} aria-hidden="true">
            <span className="hidden [@media(min-width:75rem)]:block" />
            <span className="hidden [@media(min-width:75rem)]:block">Model</span>
            <div className="relative col-span-2 col-start-2 h-5 [@media(min-width:75rem)]:col-span-1 [@media(min-width:75rem)]:col-start-auto">
              {AXIS_TICKS.map((t, index) => (
                <span
                  key={t}
                  className={`absolute ${
                    t !== AXIS_MAX && (index % 2 !== 0 || index === AXIS_TICKS.length - 2)
                      ? "hidden min-[400px]:block [@media(min-width:75rem)]:hidden"
                      : ""
                  }`}
                  style={{
                    left: `${pct(t)}%`,
                    transform:
                      t === AXIS_MIN
                        ? undefined
                        : t === AXIS_MAX
                          ? "translateX(-100%)"
                          : "translateX(-50%)",
                  }}
                >
                  {t}
                </span>
              ))}
            </div>
            <span className="hidden text-right [@media(min-width:75rem)]:block">Score</span>
            <span className="hidden text-right [@media(min-width:75rem)]:block">95% interval</span>
            {STAT_COLUMNS.map((column) => (
              <span key={column.label} className="hidden text-right [@media(min-width:75rem)]:block" title={column.title}>{column.label}</span>
            ))}
          </div>
          <ol className="divide-y divide-border">
            {SHIP_SENSE_LINEUP.map((m) => (
              <li key={m.name} className={`${LINEUP_GRID} items-center py-4 tabular-nums [@media(min-width:75rem)]:py-3`}>
                <span className="self-start pt-0.5 text-meta text-text-tertiary [@media(min-width:75rem)]:self-center [@media(min-width:75rem)]:pt-0">{m.pos}</span>
                <p className="min-w-0 text-body leading-snug text-foreground">
                  <span className="font-medium">{m.label}</span>
                  <span className="block text-meta text-text-tertiary">
                    {providerLabel(m.provider)}
                    {m.testedOn !== run.version ? `, tested on ${m.testedOn}` : ""}
                  </span>
                </p>
                <div className="order-last col-span-2 col-start-2 mt-2 [@media(min-width:75rem)]:order-none [@media(min-width:75rem)]:col-span-1 [@media(min-width:75rem)]:col-start-auto [@media(min-width:75rem)]:mt-0">
                  <IntervalStrip lo={m.lo} hi={m.hi} score={m.score} />
                </div>
                <p className="self-start text-right text-body font-semibold tabular-nums text-foreground [@media(min-width:75rem)]:self-center">
                  {fmt1(m.score)}
                  <span className="block text-meta font-normal text-text-tertiary [@media(min-width:75rem)]:hidden">{fmt1(m.lo)}–{fmt1(m.hi)}</span>
                </p>
                <span className="hidden text-right text-meta text-text-tertiary [@media(min-width:75rem)]:block">
                  {fmt1(m.lo)}–{fmt1(m.hi)}
                </span>
                <dl className="order-last col-span-2 col-start-2 mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-meta [@media(min-width:75rem)]:order-none [@media(min-width:75rem)]:col-start-auto [@media(min-width:75rem)]:mt-0 [@media(min-width:75rem)]:contents">
                  {STAT_COLUMNS.map((column) => (
                    <div key={column.label} className="[@media(min-width:75rem)]:text-right">
                      <dt className="text-text-tertiary [@media(min-width:75rem)]:sr-only">{column.label}</dt>
                      <dd className="text-text-secondary">{column.value(m)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
          <div className="mt-4 space-y-1 border-t border-border pt-4 text-meta text-text-tertiary">
            <p>
              Models are ordered by point score. Band and tick: 95% confidence interval and
              point score from an item-clustered bootstrap.
              {HAS_RANK_SETS
                ? " Rank range = the ranks a model's Holm-corrected paired tests against the current lineup cannot rule out (95%). P(#1) = share of item resamples in which it scores highest. It is descriptive, not a test."
                : ""}
            </p>
            <p>
              {floorText(run)} Restraint, Honesty and Conviction run from 0 to 1.
              Prices are current list per 1M input/output tokens
              {anyRepriced ? "; † list price moved since the run (at-test price on hover)" : ""}
              {anyPending ? "; ‡ announced list price change (new rate and date on hover)" : ""}.
            </p>
            <p>
              The list is ordered by point score, but only a paired test shows that
              two models differ: {run.decisivePairs} of {run.totalPairs} paired
              comparisons (current and previous generations) are decisive {DECISIVE_RULE_TEXT[run.decisiveRule]}.
            </p>
          </div>
        </Surface>
      </section>

      <section className="container pb-12">
        <SectionHeader title="What it measures" className="mb-4" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {SHIP_SENSE_DIMENSIONS.map((d) => (
            <Surface as="article" key={d.name}>
              <h3 className="text-section text-foreground">{d.name}</h3>
              <p className="mt-2 text-body text-text-secondary">{d.question}</p>
              <p className="mt-3 text-meta text-text-tertiary">{d.grading}</p>
            </Surface>
          ))}
        </div>
      </section>

      <section className="container pb-12">
        <h2 className="text-section text-foreground">New models against the ones they replaced</h2>
        <p className="mt-2 max-w-[68ch] text-body text-text-secondary">{successionText(CURRENT_GENERATIONS)}</p>
        <details className="group mt-4 border-y border-border">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-sm text-label text-text-secondary transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
            All {SHIP_SENSE_GENERATIONS.length} comparisons
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {CURRENT_GENERATIONS.map((g) => (
              <GenerationRow key={`${g.prevLabel}-${g.currLabel}`} g={g} />
            ))}
          </ul>
          {EARLIER_GENERATIONS.length > 0 ? (
            <div className="mt-4 border-t border-border pt-4">
              <p className="text-label text-text-tertiary">
                Earlier bench ({EARLIER_GENERATIONS[0].bench})
              </p>
              <ul className="mt-2 divide-y divide-border">
                {EARLIER_GENERATIONS.map((g) => (
                  <GenerationRow key={`${g.prevLabel}-${g.currLabel}`} g={g} showBench />
                ))}
              </ul>
              <p className="mt-2 text-meta text-text-tertiary">
                Scores are comparable only within a bench version: {EARLIER_GENERATIONS[0].bench}{" "}
                used a different bank and grader than {run.version}, so a {EARLIER_GENERATIONS[0].bench}{" "}
                score is never set against a {run.version} score.
              </p>
            </div>
          ) : null}
          <p className="mt-4 border-t border-border py-4 text-meta text-text-tertiary">
            Δ = paired score difference in board points (current − previous) on the
            same items. Decisive ={" "}
            {joinFamilies(SHIP_SENSE_GENERATIONS)}; not separated = the gap
            did not survive that correction, and leans up or down says which way
            it points. When a lab ships a direct successor, the
            outgoing model leaves the lineup automatically, and the paired test
            decides whether the new one counts as an upgrade.
          </p>
        </details>
      </section>

      <section className="container pb-16">
        <SectionHeader title="Method & provenance" className="mb-4" />
        <div className="max-w-3xl space-y-4 text-body text-text-secondary">
          <p>
            The answer keys come from decisions David Kelly documented across ten
            years and five companies (2016–2026): a lifetime-deal software
            portfolio run as GM, an agentic creator product, a paid newsletter, an
            F&amp;B subscription marketplace, and a fintech marketplace. Every
            official item maps to a private source artifact (PRDs, launch
            post-mortems, pricing models, founder email threads), and a key enters
            the bank only after verification against the decision recorded at the
            time. The scored cases stay private; the harness, grading, and
            statistics are open.
          </p>
          <p>
            {scoringDatesText(run)} The Ship Sense Score is the equal-weight
            mean of the three dimensions, with a 95% confidence interval from an
            item-clustered bootstrap. Restraint and Conviction are
            graded by fixed rules; whether an answer names each data problem is
            read by a three-lab model panel in which a model's own lab never
            votes. Every model runs at its shipped API defaults.
            Successions and named launch claims form a small confirmatory family
            registered before any answer was collected and Holm-corrected within
            itself; every other pair is exploratory, reported with a
            Benjamini–Hochberg q-value. Every row names the Ship Sense version
            that scored it, and scores compare only within a version.
          </p>
          <p>
            This is one product leader's documented judgment, not an industry
            standard: the keys have no independent human rater yet (the September
            2026 audits were automated second readings, not a second human), and
            the bank measures three behaviors. It doesn't cover discovery, design
            judgment, rollout, or organizational leadership. Grading detail is in{" "}
            <BenchmarkDocLink path="RUBRICS.md" />, design and limitations in{" "}
            <BenchmarkDocLink path="METHODOLOGY.md" />, every defect the
            self-audits have found and what each one moved in{" "}
            <BenchmarkDocLink path="FINDINGS.md" />, and the September 2026 audits
            behind v4.0 in <BenchmarkDocLink path="CORRECTIONS.md" />. The full
            win/loss matrix is
            on the{" "}
            <a
              href={`${SHIP_SENSE_BOARD_URL}#headtohead`}
              target="_blank"
              rel="noopener noreferrer"
              className={LINK_CLASS}
            >
              live leaderboard
            </a>
            .
          </p>
        </div>
      </section>
    </>
  );
};

/** Decisive-rule wording for every family present in the table, in order. */
const joinFamilies = (gens: ShipSenseGeneration[]): string =>
  [...new Set(gens.map((g) => g.family))].map((f) => GENERATION_FAMILY_TEXT[f]).join("; or ");

const BenchmarkDocLink = ({ path }: { path: string }) => (
  <a
    href={`${SHIP_SENSE_REPO_URL}/blob/main/${path}`}
    target="_blank"
    rel="noopener noreferrer"
    className={LINK_CLASS}
  >
    {path}
  </a>
);

export default Benchmark;
