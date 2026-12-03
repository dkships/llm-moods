/**
 * Body component for /research/google-gemini-4-comeback-2026.
 * Charts: one static ArticleSeriesChart (Polymarket odds for Google), one live
 * EmbeddedModelChart (Gemini score, pinned to the window) and three ShareBars
 * (pipeline tone per Gemini 4 launch, independent Hacker News tone, Hacker
 * News complaint themes).
 * Every number is a frozen snapshot matching the CSVs in
 * public/research/google-gemini-4-comeback-2026/.
 */

import ArticleSeriesChart from "@/components/research/ArticleSeriesChart";
import AuthorBio from "@/components/research/AuthorBio";
import EmbeddedModelChart from "@/components/research/EmbeddedModelChart";
import PullQuote from "@/components/research/PullQuote";
import ResearchTableFrame from "@/components/research/ResearchTableFrame";
import ShareBars from "@/components/research/ShareBars";
import StatCallout from "@/components/research/StatCallout";
import { getVibeStatus } from "@/lib/vibes";

const ExternalLink = ({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
    {children}
  </a>
);

// Tables sit outside the prose scope, so their links carry the article link
// treatment explicitly.
const INLINE_LINK =
  "text-primary underline decoration-primary/50 underline-offset-4 hover:decoration-primary";

const SEMI_URL = "https://newsletter.semianalysis.com/p/gemini-is-cooked-but-gcp-is-cooking";
const FUTURESEARCH_URL = "https://futuresearch.ai/blog/google-deepmind-reorg-forecast/";
const POLYMARKET_URL = "https://polymarket.com/event/which-company-has-best-ai-model-end-of-2026";
const EPOCH_URL = "https://epoch.ai/data/eci_scores.csv";
const ARENA_URL = "https://arena.ai/leaderboard/text";
const AA_URL = "https://artificialanalysis.ai/leaderboards/models";
const AA_NEON_URL = "https://artificialanalysis.ai/articles/gemini-4-neon-intelligence-gain";
const PICHAI_MEMO_URL =
  "https://blog.google/company-news/inside-google/message-ceo/next-chapter-ai-momentum/";
const BIG_TECH_URL = "https://www.bigtechnology.com/p/sundar-pichai-googles-frontier-imperative";
const Q3_URL = "https://blog.google/company-news/inside-google/message-ceo/alphabet-earnings-q3-2026/";
const RAMP_URL = "https://ramp.com/data/ai-index";
const KERNEL_URL = "https://kernel.dev/blog/why-is-gemini-4-carbon-taking-so-long/";
const DATA_DIR = "/research/google-gemini-4-comeback-2026";

// Polymarket "Which company has best AI model end of 2026?", Google's daily
// price as a percentage (UTC days, from the public price-history API, read
// December 3). The API returned no point for six days; they are left out.
const POLYMARKET_GOOGLE: Array<[string, number]> = [
  ["2026-06-05", 11.0], ["2026-06-06", 16.5], ["2026-06-07", 16.5], ["2026-06-08", 16.5], ["2026-06-09", 16.5],
  ["2026-06-10", 17.0], ["2026-06-11", 15.5], ["2026-06-12", 15.5], ["2026-06-13", 17.0], ["2026-06-14", 15.0],
  ["2026-06-15", 14.0], ["2026-06-16", 13.5], ["2026-06-17", 13.5], ["2026-06-18", 13.0], ["2026-06-19", 13.0],
  ["2026-06-20", 15.0], ["2026-06-21", 14.5], ["2026-06-22", 14.5], ["2026-06-23", 14.0], ["2026-06-24", 14.0],
  ["2026-06-25", 13.5], ["2026-06-26", 13.5], ["2026-06-27", 13.0], ["2026-06-28", 13.5], ["2026-06-29", 14.0],
  ["2026-06-30", 12.5], ["2026-07-01", 13.5], ["2026-07-02", 13.5], ["2026-07-03", 13.0], ["2026-07-04", 14.0],
  ["2026-07-05", 14.5], ["2026-07-06", 14.5], ["2026-07-07", 14.0], ["2026-07-08", 15.0], ["2026-07-09", 15.5],
  ["2026-07-10", 13.5], ["2026-07-11", 13.5], ["2026-07-12", 13.0], ["2026-07-13", 14.5], ["2026-07-14", 16.0],
  ["2026-07-15", 14.0], ["2026-07-16", 14.0], ["2026-07-17", 13.0], ["2026-07-18", 12.5], ["2026-07-19", 12.5],
  ["2026-07-20", 12.5], ["2026-07-21", 12.5], ["2026-07-22", 12.5], ["2026-07-23", 12.5], ["2026-07-24", 10.5],
  ["2026-07-25", 10.5], ["2026-07-26", 10.5], ["2026-07-27", 10.5], ["2026-07-28", 10.5], ["2026-07-29", 12.0],
  ["2026-07-30", 12.0], ["2026-07-31", 11.0], ["2026-08-01", 11.0], ["2026-08-02", 8.0], ["2026-08-03", 6.5],
  ["2026-08-04", 8.0], ["2026-08-05", 8.0], ["2026-08-06", 7.5], ["2026-08-07", 7.5], ["2026-08-08", 7.5],
  ["2026-08-09", 7.5], ["2026-08-10", 7.5], ["2026-08-11", 7.5], ["2026-08-12", 7.5], ["2026-08-13", 6.0],
  ["2026-08-14", 8.0], ["2026-08-15", 8.5], ["2026-08-16", 8.5], ["2026-08-17", 6.5], ["2026-08-18", 7.0],
  ["2026-08-19", 6.0], ["2026-08-20", 7.5], ["2026-08-21", 7.0], ["2026-08-22", 7.5], ["2026-08-23", 7.5],
  ["2026-08-24", 7.5], ["2026-08-25", 7.5], ["2026-08-26", 8.5], ["2026-08-27", 9.5], ["2026-08-28", 9.0],
  ["2026-08-29", 9.0], ["2026-08-30", 8.5], ["2026-08-31", 8.5], ["2026-09-01", 8.5], ["2026-09-02", 8.5],
  ["2026-09-03", 7.0], ["2026-09-04", 8.5], ["2026-09-05", 8.5], ["2026-09-06", 9.5], ["2026-09-07", 9.0],
  ["2026-09-08", 8.5], ["2026-09-09", 7.5], ["2026-09-10", 7.5], ["2026-09-11", 10.0], ["2026-09-12", 8.5],
  ["2026-09-13", 9.5], ["2026-09-14", 9.5], ["2026-09-15", 9.5], ["2026-09-16", 9.5], ["2026-09-17", 9.5],
  ["2026-09-18", 9.5], ["2026-09-19", 10.0], ["2026-09-20", 10.0], ["2026-09-21", 12.0], ["2026-09-22", 9.5],
  ["2026-09-23", 10.0], ["2026-09-24", 10.0], ["2026-09-25", 9.5], ["2026-09-26", 9.5], ["2026-09-27", 9.5],
  ["2026-09-28", 9.5], ["2026-09-29", 10.5], ["2026-09-30", 10.5], ["2026-10-01", 38.5], ["2026-10-02", 39.5],
  ["2026-10-03", 37.0], ["2026-10-04", 38.5], ["2026-10-05", 37.0], ["2026-10-06", 41.0], ["2026-10-07", 42.5],
  ["2026-10-08", 41.5], ["2026-10-09", 42.5], ["2026-10-10", 43.0], ["2026-10-11", 42.5], ["2026-10-12", 42.5],
  ["2026-10-13", 42.5], ["2026-10-14", 41.5], ["2026-10-15", 40.5], ["2026-10-16", 39.0], ["2026-10-17", 39.5],
  ["2026-10-18", 39.5], ["2026-10-19", 39.5], ["2026-10-20", 40.5], ["2026-10-21", 38.0], 
  ["2026-10-23", 45.0], ["2026-10-24", 40.5], ["2026-10-27", 35.5],
  ["2026-10-28", 34.5], ["2026-10-30", 56.0], ["2026-10-31", 57.5], ["2026-11-01", 56.5],
  ["2026-11-02", 54.0], ["2026-11-03", 55.5], ["2026-11-04", 56.5], ["2026-11-05", 59.5], ["2026-11-06", 60.5],
  ["2026-11-07", 63.5], ["2026-11-08", 64.5], ["2026-11-09", 65.0], ["2026-11-10", 58.5], ["2026-11-11", 71.5],
  ["2026-11-12", 69.5], ["2026-11-13", 75.0], ["2026-11-14", 75.5], ["2026-11-16", 76.5],
  ["2026-11-17", 76.5], ["2026-11-18", 78.5], ["2026-11-19", 78.5], ["2026-11-20", 82.5], ["2026-11-21", 85.5],
  ["2026-11-22", 87.0], ["2026-11-23", 86.5], ["2026-11-24", 83.0], ["2026-11-25", 79.5], ["2026-11-26", 78.5],
  ["2026-11-27", 75.5], ["2026-11-28", 79.0], ["2026-11-29", 78.5], ["2026-12-01", 82.0],
  ["2026-12-02", 87.0], ["2026-12-03", 88.5],
];

const POLYMARKET_SERIES = POLYMARKET_GOOGLE.map(([day, value]) => ({ day, value }));

const NOTE_COLOR = "hsl(0 60% 50%)";
const LAUNCH_COLOR = "hsl(200 70% 60%)";

const POLYMARKET_EVENTS = [
  { startDay: "2026-08-07", color: NOTE_COLOR, title: "SemiAnalysis article" },
  { startDay: "2026-09-30", color: LAUNCH_COLOR, title: "Argon announced" },
  { startDay: "2026-10-28", color: LAUNCH_COLOR, title: "Carbon announced" },
  { startDay: "2026-11-18", color: LAUNCH_COLOR, title: "Neon" },
];

// The year in order. Dates are the vendor's or the author's own.
const TIMELINE = [
  { date: "Feb 19", event: "Gemini 3.1 Pro preview. The last “Pro” model Google shipped." },
  { date: "Aug 5", event: "Google reorganizes DeepMind. Demis Hassabis steps back from daily work, Jeff Dean leaves." },
  { date: "Aug 7", event: "SemiAnalysis: “their odds of reaching SOTA again have dropped to zero.”" },
  { date: "Sep 30", event: "Gemini 4 Argon announced, for vetted cyber defenders only." },
  { date: "Oct 13", event: "Argon generally available, 236 days after 3.1 Pro." },
  { date: "Oct 28", event: "Gemini 4 Carbon announced, again for cyber defenders first." },
  { date: "Nov 10", event: "Carbon generally available." },
  { date: "Nov 12", event: "Gemini 4 Hydrogen, the fast tier." },
  { date: "Nov 18", event: "Gemini 4 Neon, the mid tier. Fourth Gemini 4 model in seven weeks." },
];

// Epoch Capabilities Index: best model overall vs Google's best on each date,
// from Epoch's CSV as downloaded December 3 (today's score estimates applied
// to each model's Epoch release date).
const EPOCH_GAP = [
  { date: "Feb 28", leader: "GPT-5.2 Pro", leaderScore: "157.3", google: "Gemini 3.1 Pro", googleScore: "156.1", gap: "1.2" },
  { date: "Apr 30", leader: "GPT-5.5 Pro", leaderScore: "162.7", google: "Gemini 3.1 Pro", googleScore: "156.1", gap: "6.6" },
  { date: "Aug 7", leader: "Claude Opus 5", leaderScore: "164.4", google: "Gemini 3.1 Pro", googleScore: "156.1", gap: "8.3" },
  { date: "Aug 31", leader: "Claude Opus 5", leaderScore: "164.4", google: "Gemini 3.7 Flash", googleScore: "158.2", gap: "6.2" },
  { date: "Sep 29", leader: "GPT-6 Astra", leaderScore: "168.9", google: "Gemini 3.8 Flash", googleScore: "158.6", gap: "10.3" },
  { date: "Oct 13", leader: "GPT-6 Astra", leaderScore: "168.9", google: "Gemini 4 Argon", googleScore: "166.3", gap: "2.6" },
  { date: "Nov 10", leader: "Claude Fable 5.2", leaderScore: "172.9", google: "Gemini 4 Carbon", googleScore: "168.9", gap: "4.0" },
  { date: "Nov 18", leader: "Claude Fable 5.2", leaderScore: "172.9", google: "Gemini 4 Neon", googleScore: "171.6", gap: "1.3" },
];

// Where Google's best model stands on five boards, as read December 3.
const SCOREBOARDS = [
  {
    board: "LMArena, text",
    href: ARENA_URL,
    measures: "Blind head-to-head votes from users",
    google: "1st, 2nd and 3rd (Carbon 1,527, Argon 1,520, Neon 1,512)",
    leader: "Gemini 4 Carbon",
  },
  {
    board: "Epoch Capabilities Index",
    href: EPOCH_URL,
    measures: "Dozens of benchmarks on one scale",
    google: "2nd (Neon 171.6)",
    leader: "Claude Fable 5.2, 172.9. The gap is inside both error bars",
  },
  {
    board: "Artificial Analysis Intelligence Index",
    href: AA_URL,
    measures: "A fixed suite of evaluations it runs itself",
    google: "Tied 2nd (Neon 62, level with GPT-6.2 Astra)",
    leader: "Claude Fable 5.2, 65",
  },
  {
    board: "Artificial Analysis Coding Agent Index",
    href: AA_NEON_URL,
    measures: "Coding agents, each model in its maker's own tool",
    google: "Neon in Antigravity, 59",
    leader: "Level: Fable 5.2 and Opus 5.5 in Claude Code, 58",
  },
  {
    board: "Ship Sense (my own)",
    href: "/benchmark",
    measures: "Product judgment on a small question set",
    google: "3rd (Neon 93.9)",
    leader: "Claude Fable 5.2, 96.6. Neon's rank range is 1 to 15",
  },
];

// Share of posts that took a side and were positive, by Pacific month, all
// sources except App Store reviews. LLM Vibes pipeline.
const MONTHLY_TONE = [
  { model: "Gemini", sep: "39%", oct: "49%", nov: "61%" },
  { model: "Claude", sep: "50%", oct: "63%", nov: "60%" },
  { model: "ChatGPT", sep: "52%", oct: "49%", nov: "48%" },
  { model: "Grok", sep: "34%", oct: "47%", nov: "38%" },
];

// Gemini only, by source.
const GEMINI_BY_SOURCE = [
  { source: "X", sep: "56%", oct: "65%", nov: "77%" },
  { source: "Bluesky", sep: "41%", oct: "50%", nov: "67%" },
  { source: "Hacker News", sep: "47%", oct: "59%", nov: "58%" },
  { source: "Reddit", sep: "27%", oct: "30%", nov: "36%" },
];

// Sentiment hues come from the shared scale; neutral stays recessive.
const POSITIVE_COLOR = getVibeStatus(100).color;
const NEGATIVE_COLOR = getVibeStatus(0).color;
const NEUTRAL_COLOR = "hsl(var(--muted-foreground))";

const TONE_LEGEND = [
  { key: "positive", label: "Positive", color: POSITIVE_COLOR },
  { key: "neutral", label: "Neutral", color: NEUTRAL_COLOR },
  { key: "negative", label: "Negative", color: NEGATIVE_COLOR },
];

// Relevant Gemini posts in the LLM Vibes pipeline that name the model, first
// four Pacific days from general availability. Accounts that mirror X posts
// onto Bluesky are removed.
const PIPELINE_TONE_ROWS = [
  { label: "Argon · Oct 13–16", detail: "97 posts", counts: { positive: 60, neutral: 5, negative: 32 } },
  { label: "Carbon · Nov 10–13", detail: "39 posts", counts: { positive: 23, neutral: 3, negative: 13 } },
  { label: "Hydrogen · Nov 12–15", detail: "57 posts", counts: { positive: 40, neutral: 5, negative: 12 } },
  { label: "Neon · Nov 18–21", detail: "45 posts", counts: { positive: 38, neutral: 3, negative: 4 } },
  { label: "Neon · days 5–14", detail: "168 posts", counts: { positive: 128, neutral: 7, negative: 33 } },
];

// Independent sample: every Hacker News story and comment naming a Gemini 4
// model in the same four-day windows, graded by Claude Sonnet 5.5 with no
// access to the pipeline's labels. Posts with no stance are excluded.
const HN_TONE_ROWS = [
  { label: "Argon · Oct 13–16", detail: "47 of 122 had a stance", counts: { positive: 17, neutral: 5, negative: 25 } },
  { label: "Carbon and Hydrogen · Nov 10–13", detail: "23 of 73", counts: { positive: 6, neutral: 3, negative: 14 } },
  { label: "Neon · Nov 18–21", detail: "48 of 123", counts: { positive: 22, neutral: 1, negative: 25 } },
];

// The 75 negative Hacker News posts across all four windows, by the grader's
// theme. Model quality = reasoning + coding + made-up answers.
const HN_COMPLAINT_LEGEND = [
  { key: "access", label: "Can't get it, or limits", color: "hsl(var(--warning))" },
  { key: "naming", label: "Names and lineup", color: "hsl(var(--muted-foreground) / 0.7)" },
  { key: "quality", label: "Quality of the work", color: NEGATIVE_COLOR },
  { key: "benchmarks", label: "Benchmarks vs real use", color: NEUTRAL_COLOR },
  { key: "other", label: "Speed, price, strategy & other", color: "hsl(var(--muted-foreground) / 0.4)" },
];

const HN_COMPLAINT_ROWS = [
  {
    label: "Gemini 4 · four launch windows",
    detail: "75 complaints",
    counts: { access: 21, naming: 16, quality: 7, benchmarks: 7, other: 24 },
  },
];

const GeminiComebackBody = () => (
  <>
    <p>
      On August 5, Google{" "}
      <ExternalLink href={PICHAI_MEMO_URL}>reorganized DeepMind</ExternalLink>. Demis Hassabis moved out of
      the job of running it day to day. Jeff Dean left after 27 years to start his own lab. Two days later
      SemiAnalysis, one of the most-read research firms covering AI chips and labs, published{" "}
      <ExternalLink href={SEMI_URL}>"Gemini is Cooked but GCP is Cooking."</ExternalLink> It said this:
    </p>
    <blockquote>
      <p>
        For all intents and purposes, we believe DeepMind is no longer a frontier lab. … Google will continue
        meandering on and releasing models, but their odds of reaching SOTA again have dropped to zero.
      </p>
    </blockquote>
    <p>
      SOTA is state of the art: the best model anyone has. Fifteen weeks later a researcher on the Gemini
      team posted this:
    </p>
    <PullQuote
      text="I want to thanks @SemiAnalysis_ for the motivation. In the Gemini RL scaling team, we printed & put that article on our desks to be reminded daily of what used to be true at the time. But the times they are changing :)"
      handle="@Ar_Douillard"
      platform="X"
      timestamp="2026-11-19 14:29 UTC"
      href="https://x.com/Ar_Douillard/status/2123423354367377492"
    />
    <p>
      By then SemiAnalysis's founder had already{" "}
      <ExternalLink href="https://x.com/dylan522p/status/2117092550842683671">said sorry</ExternalLink>:
      "Official apology to Google from me, they cooked with Carbon. It's spikier in terms of domains and
      capabilities, but it's really good in a few areas."
    </p>
    <p>
      It's easy to laugh at a forecast of zero. I wanted to know something harder. How wrong was it, and by
      which measure? Was it one newsletter, or a wider view? And did the people who use these models
      change their minds, or only the leaderboards?
    </p>
    <p>
      The short version: the main facts in that article were right, and a careful forecaster and a betting
      market read them the same way. Google is back at the frontier on every public board I checked, first
      on one and a close second on two more. The public mood followed over the next two months. Business
      spending has not followed yet.
    </p>

    <StatCallout
      stats={[
        {
          value: "7.5% → 88.5%",
          label:
            "Polymarket's price for Google having the top model at year end: the day the article ran, and December 3",
        },
        {
          value: "39% → 61%",
          label:
            "Posts about Gemini that took a side and were positive, September and November (App Store reviews excluded)",
        },
      ]}
    />

    <h2 id="the-case">The case against Google was built on true facts</h2>
    <p>
      I read the free part of the SemiAnalysis piece twice. The paid part I haven't seen. The main factual claims in the free part hold up.
    </p>
    <p>
      Google had not shipped a top-tier model since the Gemini 3.1 Pro preview on February 19. A Gemini 3.5
      Pro was expected over the summer and never arrived. In the meantime it shipped Flash models, the small
      fast tier: two by then, four by September. Senior people had left. And the gap to the leaders had widened from about one point in February to eight.
    </p>
    <p>
      You can see that gap in{" "}
      <ExternalLink href={EPOCH_URL}>Epoch AI's Capabilities Index</ExternalLink>, which puts dozens of
      benchmarks on one scale. I took the best model from any lab and the best model from Google on each date.
    </p>

    {/* Phones get a stacked list so each row is readable without a sideways swipe. */}
    <ul
      className="not-prose my-6 divide-y divide-border rounded-lg border border-border sm:hidden"
      aria-label="Epoch Capabilities Index: best model overall against Google's best, 2026"
    >
      {EPOCH_GAP.map((row) => (
        <li key={row.date} className="px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-body font-semibold text-foreground">{row.date}</span>
            <span className="text-mono-cap text-text-tertiary">Gap {row.gap}</span>
          </div>
          <p className="mt-1 text-meta text-text-secondary">
            Best overall: {row.leader} · {row.leaderScore}
          </p>
          <p className="mt-1 text-meta text-text-secondary">
            Google: {row.google} · {row.googleScore}
          </p>
        </li>
      ))}
    </ul>
    <div className="hidden sm:block">
    <ResearchTableFrame label="Epoch Capabilities Index: best model overall against Google's best, 2026">
      <table className="w-full">
        <caption className="sr-only">
          Epoch Capabilities Index score of the best model from any lab and the best Google model on eight dates in 2026, and the gap between them.
        </caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Best overall</th>
            <th scope="col">Google's best</th>
            <th scope="col">Gap</th>
          </tr>
        </thead>
        <tbody>
          {EPOCH_GAP.map((row) => (
            <tr key={row.date}>
              <td className="whitespace-nowrap">{row.date}</td>
              <td>
                {row.leader} · {row.leaderScore}
              </td>
              <td>
                {row.google} · {row.googleScore}
              </td>
              <td className="whitespace-nowrap">{row.gap}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ResearchTableFrame>
    </div>

    <p>
      On the day the article ran, Google was 8.3 points behind, and its best model was nearly six months
      old. A better Flash model narrowed that to 6.2 a week later. Then GPT-6 Astra arrived, and by late
      September the gap was 10.3. For scale, 10 points is about the distance between Gemini 3.1 Pro and
      Claude Sonnet 5.5.
    </p>
    <p>
      SemiAnalysis was not alone. Dan Schwarz at FutureSearch, who makes calibrated
      forecasts for a living, published{" "}
      <ExternalLink href={FUTURESEARCH_URL}>his own read</ExternalLink> the day of the reorganization. He
      thought the talent losses mattered less than people said. He also wrote that Google was "about 12
      months" behind the frontier, and put his median date for Gemini 4 reaching the public at June 15, 2027.
      A 2026 release sat outside his 80% range. He was the pessimist on timing, and said so: "Industry watchers
      cluster on a late-2026 launch of Gemini 4." Hassabis's own note to staff that day mentioned "great
      progress" on Gemini 4. So nobody doubted a Gemini 4 was coming. The doubt was whether it would be any
      good.
    </p>
    <p>
      The betting market agreed.{" "}
      <ExternalLink href={POLYMARKET_URL}>Polymarket's contract</ExternalLink> on which company would have
      the best model at the end of 2026 priced Google at 7.5% on August 7, and as low as 6% the week after.
      Anthropic was at 67%.
    </p>
    <p>
      Schwarz has since graded himself in public. Argon reached general availability on October 13, which he
      notes was "five months before the 10th percentile" of his forecast. I respect that a lot.
    </p>

    <h2 id="what-happened">Then four models in seven weeks</h2>

    <ul
      className="not-prose my-6 divide-y divide-border rounded-lg border border-border sm:hidden"
      aria-label="Google's 2026, from Gemini 3.1 Pro to Gemini 4 Neon"
    >
      {TIMELINE.map((row) => (
        <li key={row.date} className="px-4 py-3">
          <span className="text-mono-cap text-text-tertiary">{row.date}</span>
          <p className="mt-1 text-meta text-text-secondary">{row.event}</p>
        </li>
      ))}
    </ul>
    <div className="hidden sm:block">
    <ResearchTableFrame label="Google's 2026, from Gemini 3.1 Pro to Gemini 4 Neon">
      <table className="w-full">
        <caption className="sr-only">
          Nine dated events in 2026, from the Gemini 3.1 Pro preview in February to the Gemini 4 Neon launch
          in November.
        </caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">What happened</th>
          </tr>
        </thead>
        <tbody>
          {TIMELINE.map((row) => (
            <tr key={row.date}>
              <td className="whitespace-nowrap">{row.date}</td>
              <td>{row.event}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ResearchTableFrame>
    </div>

    <p>
      Here is the same period as the market saw it. This is Google's price in that Polymarket contract, every
      day since it opened in June.
    </p>

    <ArticleSeriesChart
      title="Polymarket · Google has the best AI model at the end of 2026"
      data={POLYMARKET_SERIES}
      valueSuffix="%"
      yDomain={[0, 100]}
      ariaLabel="Polymarket's daily price for Google having the best AI model at the end of 2026, June 5 to December 3: between 10 and 17 percent through July, 6 to 12 percent from early August to the end of September, a jump to 38.5 percent the day after Gemini 4 Argon was announced, 56 percent after Carbon was announced, and 88.5 percent on December 3."
      events={POLYMARKET_EVENTS}
    />
    <p className="mt-2 text-sm text-text-tertiary">
      <em>
        Dashed lines: the SemiAnalysis article (August 7), then the Argon, Carbon and Neon announcements. The
        contract settles on the LMArena text leaderboard on December 31, so it measures one board only.
      </em>
    </p>

    <p>
      The price went from 10.5% to 38.5% in one day when Argon was announced, before anyone outside a
      security program could use it. It crossed 50% when Carbon was announced a month later.
    </p>
    <p>
      Sundar Pichai was asked about the summer in an{" "}
      <ExternalLink href={BIG_TECH_URL}>October interview with Big Technology</ExternalLink>. The interviewer
      put it to him that the common view had been that Google gave up on the frontier to make fast,
      good-enough models. "Very wrong," he said. "We took a bit longer than our other models, given its
      capabilities."
    </p>

    <h2 id="which-frontier">Is Google at the frontier? It depends which board you read</h2>
    <p>
      "State of the art" sounds like one thing. It's at least five. Here is where Google's best model stood
      on each when I checked on December 3.
    </p>

    <ul
      className="not-prose my-6 divide-y divide-border rounded-lg border border-border sm:hidden"
      aria-label="Where Google's best model ranks on five boards"
    >
      {SCOREBOARDS.map((row) => (
        <li key={row.board} className="px-4 py-3">
          <a
            href={row.href}
            className={`text-body font-semibold ${INLINE_LINK}`}
            {...(row.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {row.board}
          </a>
          <p className="mt-1 text-meta text-text-tertiary">{row.measures}</p>
          <p className="mt-1 text-meta text-text-secondary">Google: {row.google}</p>
          <p className="mt-1 text-meta text-text-secondary">Leader: {row.leader}</p>
        </li>
      ))}
    </ul>
    <div className="hidden sm:block">
      <ResearchTableFrame label="Where Google's best model ranks on five boards">
        <table className="w-full">
          <caption className="sr-only">
            Five leaderboards, what each measures, where Google's best model ranks, and which model leads.
          </caption>
          <thead>
            <tr>
              <th scope="col">Board</th>
              <th scope="col">What it measures</th>
              <th scope="col">Google's best</th>
              <th scope="col">Leader</th>
            </tr>
          </thead>
          <tbody>
            {SCOREBOARDS.map((row) => (
              <tr key={row.board}>
                <td>
                  <a
                    href={row.href}
                    className={INLINE_LINK}
                    {...(row.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  >
                    {row.board}
                  </a>
                </td>
                <td>{row.measures}</td>
                <td>{row.google}</td>
                <td>{row.leader}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ResearchTableFrame>
    </div>

    <p>
      Read literally, the zero was wrong on one board and nearly wrong on two more. On LMArena, where people
      vote between two anonymous answers, Gemini 4 holds the top three places. That is the board the betting market settles on, in a view that leaves out the adjustment for answer
      style. There the lead is wider: Carbon 1,539, Argon 1,528 and Neon 1,523, with the best rival, Claude
      Opus 5.5, at 1,514. That is presumably why the market says 88%. On Epoch's index Neon is 1.3 points behind Claude
      Fable 5.2, and each model's error bar covers the other's score. On Artificial Analysis, Fable 5.2 leads
      by three points. Google says Carbon debuted at number one there on October 28, on a newly updated
      version of the index. Fable 5.2 launched twelve days later and leads it now.
    </p>
    <p>
      The softer claim, that DeepMind "is no longer a frontier lab," is wrong on all four public boards.
    </p>
    <p>
      There are real weak spots, and they are the ones Google's own staff reportedly worried about.{" "}
      <ExternalLink href="https://9to5google.com/2026/10/01/gemini-4-struggle-report/">
        Bloomberg reported
      </ExternalLink>{" "}
      when Argon was announced that some employees found it "does less well when employees
      actually put it to work" and "struggles to handle certain coding tasks." Google told Bloomberg it "would be inaccurate to say that Gemini 4 is underperforming in areas such as
      coding," and the same report cites one employee describing a "large consensus" that it is at the
      frontier. When Epoch first scored Argon,{" "}
      <ExternalLink href="https://the-decoder.com/googles-gemini-4-argon-is-closer-to-the-ai-frontier-than-any-google-model-in-months/">
        it placed eighth on math and sixth on software engineering
      </ExternalLink>
      . And a small team at Kernel{" "}
      <ExternalLink href={KERNEL_URL}>timed Carbon on hard bug fixes</ExternalLink>: it "spent close to an
      hour completing tasks that routinely took Opus and Astra only a few minutes," and about half its steps
      "went into work the ticket never asked for."
    </p>
    <p>
      The coding-agent row deserves its own caution. Neon scores 59 inside Antigravity, Google's own coding
      tool, against 58 for the Claude models inside Claude Code. Each model is being tested in the tool built
      around it. That tells you the products are level. It doesn't tell you the models are.
    </p>
    <p>
      Zvi Mowshowitz, who reads every model release more closely than anyone I know of,{" "}
      <ExternalLink href="https://thezvi.substack.com/p/gemini-4-argon-the-model-and-safety">
        wrote in October
      </ExternalLink>{" "}
      that "Argon is a substantial advance for Google but it does not tempt me to use it over Sol, Astra,
      Opus or Fable." That was two models ago. I haven't found his verdict on Neon.
    </p>

    <h2 id="the-crowd">What the people using it said</h2>
    <p>
      Leaderboards are one kind of evidence. LLM Vibes collects another. It scrapes public posts about
      Claude, ChatGPT, Gemini and Grok every day and scores them. So I can ask whether anyone outside the
      benchmark world noticed.
    </p>
    <p>
      They did. This is Gemini's daily score since late September.
    </p>

    <EmbeddedModelChart modelSlug="gemini" startDate="2026-09-28" endDate="2026-12-02" />
    <p className="mt-2 text-sm text-text-tertiary">
      <em>
        Gemini's daily sentiment score, September 28 – December 2, 2026. The week of the Argon announcement
        averaged 59. The last week of November averaged 77.
      </em>
    </p>

    <p>
      Gemini's monthly average went from 61 in October to 69 in November. Claude, ChatGPT and Grok each
      moved by less than a point. That matters because I changed the model that grades these posts on
      November 17. If the new grader were simply more generous, all four would have risen.
    </p>
    <p>
      That score includes App Store reviews, which are mostly happy five-star ratings from people who will
      never read a benchmark. So I took them out and counted the rest: posts on X, Bluesky, Reddit and Hacker
      News that took a side.
    </p>

    <ResearchTableFrame label="Share of posts that took a side and were positive, by model and month">
      <table className="w-full">
        <caption className="sr-only">
          Share of posts that took a side and were positive for Gemini, Claude, ChatGPT and Grok in
          September, October and November 2026, excluding App Store reviews.
        </caption>
        <thead>
          <tr>
            <th scope="col">Model</th>
            <th scope="col">Sep</th>
            <th scope="col">Oct</th>
            <th scope="col">Nov</th>
          </tr>
        </thead>
        <tbody>
          {MONTHLY_TONE.map((row) => (
            <tr key={row.model}>
              <td>{row.model}</td>
              <td>{row.sep}</td>
              <td>{row.oct}</td>
              <td>{row.nov}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ResearchTableFrame>

    <p>
      In September Gemini was third of four, with 382 positive posts to 586 negative. In November it was 588
      to 376, level with Claude at the top. Claude made its own jump a month earlier, when{" "}
      <a href="/research/opus-5-5-vs-opus-5-launch-sentiment-2026">Opus 5.5 landed</a>.
    </p>
    <p>
      What people complained about changed too. The classifier tags each complaint. Posts saying Gemini had
      gotten worse fell from 80 in September to 20 in November. Complaints about made-up answers halved, from
      85 to 42. Praise for its coding went from 40 posts to 99. One complaint grew: speed, from 6
      posts to 28, which fits what Kernel measured.
    </p>
    <p>
      The later launches also landed better than the first. These are the posts that name the model, in its
      first four days of general availability.
    </p>

    <ShareBars
      title="Tone of posts naming the model · LLM Vibes pipeline · first four days"
      legend={TONE_LEGEND}
      rows={PIPELINE_TONE_ROWS}
      ariaLabel="Tone of posts naming each Gemini 4 model in its first four days of general availability. Argon: 60 positive, 5 neutral, 32 negative. Carbon: 23, 3, 13. Hydrogen: 40, 5, 12. Neon: 38, 3, 4. Neon in days 5 to 14: 128, 7, 33."
    />

    <p>
      Of posts that took a side, Argon and Carbon both opened near 65% positive, Hydrogen at 77% and Neon at
      90%. The highest opening in my{" "}
      <a href="/research/gpt-6-2-astra-launch-claims-vs-reception-2026">earlier ten-launch table</a> was Opus
      5.5 at 81%. Neon's count is small, 38 to 4, and it cooled to 80% over the next ten days on four times
      the volume. That is still where Opus 5.5 opened. The two tables aren't built identically, so read this as "among
      the warmest," not as a record.
    </p>
    <p>
      Neon launched one day after GPT-6.2, which opened at 43%. Theo Browne had called GPT-6.2 Astra "the
      worst model OpenAI has ever released." A day after Neon came out,{" "}
      <ExternalLink href="https://bsky.app/profile/theo.xmirror.bot/post/3n2pnzeevie2f">he posted</ExternalLink>
      : "Whoever lead the 'make it easier to work with' efforts for Gemini 4 Neon needs to be put in charge
      of Deepmind." On Hacker News,{" "}
      <ExternalLink href="https://news.ycombinator.com/item?id=50580019">one commenter</ExternalLink> wrote
      that "Google ultra + Gemini neon finally made me cancel my Claude sub."
    </p>

    <h2 id="second-opinion">A second opinion, and it's cooler</h2>
    <p>
      My pipeline's sample of posts naming Gemini 4 leans on X, where a launch brings a wave of excited
      reposts of benchmark charts. So I checked it the way I checked the GPT-6.2 numbers. I pulled every
      Hacker News story and comment naming a Gemini 4 model in the same windows, 361 in all, and had a
      different model grade them without seeing my pipeline's labels. The grader was strict: a post that only
      relays a headline or a score has no stance and doesn't count.
    </p>

    <ShareBars
      title="Tone of posts naming the model · independent Hacker News sample · first four days"
      legend={TONE_LEGEND}
      rows={HN_TONE_ROWS}
      ariaLabel="Tone of Hacker News posts naming Gemini 4 models, graded independently. Argon: 17 positive, 5 neutral, 25 negative. Carbon and Hydrogen: 6, 3, 14. Neon: 22, 1, 25."
    />

    <p>
      On Hacker News the split never turned positive. Neon was 22 to 25. That looks like it contradicts
      everything above. Then I looked at what the negative posts were about.
    </p>

    <ShareBars
      title="What the negative Hacker News posts were about"
      legend={HN_COMPLAINT_LEGEND}
      rows={HN_COMPLAINT_ROWS}
      ariaLabel="Themes of 75 negative Hacker News posts about Gemini 4: 21 about access and limits, 16 about names and the lineup, 7 about the quality of the work, 7 about benchmarks versus real use, and 24 about speed, price, strategy and other themes."
    />

    <p>
      Half of the 75 complaints, across all four windows, were about getting the model or understanding the lineup. People couldn't
      find Argon in the app. They hit a paywall, or a 404. They couldn't tell which of Argon, Carbon,
      Hydrogen and Neon was the big one. Seven of the 75 were about the quality of the model's work.
    </p>
    <p>
      Among commenters describing their own hands-on use, it was 34 positive to 24 negative. One of them, on
      the day Argon became available:{" "}
      <ExternalLink href="https://news.ycombinator.com/item?id=50079089">
        "I take back everything bad I've ever said about their AI strategy."
      </ExternalLink>
    </p>
    <p>
      The naming complaint is fair. Simon Willison, who tracks model pricing closely,{" "}
      <ExternalLink href="https://simonwillison.net/2026/Nov/18/llm-gemini/">wrote on Neon's launch day</ExternalLink>{" "}
      that the lineup's pricing was confusing and "Neon has somehow made this even worse," and that "the Neon
      announcement pretends that Argon doesn't exist." Argon was seven weeks old. Carbon and Argon doubled in
      price on December 1, from $2 and $10 per million tokens to $4 and $20.
    </p>
    <p>
      So the two samples agree more than the bars suggest. The model is being received well. The product
      around it is where the remaining complaints are.
    </p>

    <h2 id="not-back-yet">What hasn't come back</h2>
    <p>
      Three things moved less than the leaderboards did.
    </p>
    <p>
      <strong>Reddit.</strong> Every source ended warmer than it started, and Reddit stayed the coldest.
    </p>

    <ResearchTableFrame label="Gemini: share of posts that took a side and were positive, by source">
      <table className="w-full">
        <caption className="sr-only">
          Share of Gemini posts that took a side and were positive on X, Bluesky, Hacker News and Reddit in
          September, October and November 2026.
        </caption>
        <thead>
          <tr>
            <th scope="col">Source</th>
            <th scope="col">Sep</th>
            <th scope="col">Oct</th>
            <th scope="col">Nov</th>
          </tr>
        </thead>
        <tbody>
          {GEMINI_BY_SOURCE.map((row) => (
            <tr key={row.source}>
              <td>{row.source}</td>
              <td>{row.sep}</td>
              <td>{row.oct}</td>
              <td>{row.nov}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ResearchTableFrame>

    <p>
      Reddit's Gemini forums are where long-time users go when something breaks, and 154 of November's 242
      Reddit posts that took a side were still complaints. One from Neon's launch week is titled "I miss 3.1
      Pro." A new flagship doesn't fix the app someone has been fighting with since spring.
    </p>
    <p>
      <strong>Attention.</strong> Gemini was 12% of the posts my pipeline kept in September and 13% in
      November, App Store reviews aside. People who talk about Gemini got happier. I can't show that more
      people started talking about it. My scrapers pull a fixed amount per source, so treat that as a weak
      signal.
    </p>
    <p>
      <strong>Business spending.</strong> This is the big one.{" "}
      <ExternalLink href={RAMP_URL}>Ramp's AI Index</ExternalLink> tracks what American companies on its
      cards actually pay for model usage. In the week ending November 27, Anthropic took 60.7% of that
      spending and OpenAI 35.2%. Google took 1.7%, up from 1.4% a month earlier. Ramp sees what its customers pay
      through Ramp, so model usage bought inside a larger Google Cloud contract may not show up, and I'd
      read 1.7% as a floor. Two more cautions. Argon and Carbon were half price until November 30, which shrinks a spend share. And
      Pichai said in October that Google was "capacity constrained" in serving Argon. Even so, Google's
      share of token volume in the same Ramp table went from 0.9% to 0.7%. That is a long way from second
      place on a leaderboard.
    </p>
    <p>
      Google's own numbers point the other way.{" "}
      <ExternalLink href={Q3_URL}>On its October 28 earnings call</ExternalLink> it said Argon's first-week
      developer usage "ramped up three-and-a-half times faster than Gemini 3," that its APIs were processing
      "nearly 32 billion tokens per minute," and that the Gemini app had reached one billion users. Both can
      be true. Token volume and paid business spend are different things.
    </p>
    <p>
      This is the half of the SemiAnalysis article that nobody printed out. Its headline had two parts. The
      second was that Google's cloud business would do well selling compute to everyone, Anthropic included.
      Google reported cloud revenue up 103% for the quarter. The article said the cloud division had won an
      internal fight for compute. Pichai told Big Technology the opposite in October: that cloud "is at any
      given moment in time forgoing short-term revenues because we are making compute trade-offs to support
      frontier AI development." I can't check either claim.
    </p>

    <h2 id="what-i-take">What I take from it</h2>
    <p>
      Four things, and the first is the one I'd want a team at any lab to hear.
    </p>
    <p>
      <strong>The evidence was right and the forecast was wrong.</strong> No top-tier model in nearly six
      months, a cancelled release, famous people leaving, a gap that had grown since February. All true. All
      of it was read as a lab in decline. Schwarz wrote in August that Google seemed to have "scrapped and
      rebuilt the base model" behind 3.5 Pro, and took it to mean the pipeline "was in worse shape than even
      my pessimistic tail priced." Maybe it was. It is also what skipping a release to get to the next one
      looks like. From outside I can't tell those apart, and I don't know what happened inside Google. What
      I do know is that a lab's public releases describe where it was months ago, when the work behind them
      was planned.
    </p>
    <p>
      <strong>Zero is not a forecast.</strong> The market's 7.5% was wrong too, but it left room, and anyone
      who took that side has done very well. The oddest part is that SemiAnalysis wrote the counter-argument itself. Further down the same article is
      a section titled "Attempting to steelman DeepMind's frontier ambitions." It says: "The current setup
      clearly wasn't working… Now that they've cleaned house, the new guys can start from a blank slate."
      Then it answers itself: "Perhaps there's some world in which this happens, but we think the odds are
      basically zero." Their reason was Google's culture, which they called "extremely bureaucratic,
      painfully slow, and strategically timid." A culture that ships four models in seven weeks is
      not that, or not anymore.
    </p>
    <p>
      <strong>Departures predicted less than people assumed.</strong> Schwarz said so at the time: "People
      are overestimating the harm from losing talent." Four models shipped within fifteen weeks of the reorganization. By Schwarz's account Gemini 4's
      pre-training began in late July, just before it, so the people who left were there for the planning.
      Whether their absence costs Google something later is a question for 2027.
    </p>
    <p>
      <strong>Capability came back faster than trust.</strong> The leaderboards moved the day each model
      shipped. Public mood took about two months and is still uneven. Business spend has barely moved. And the complaints
      that remain are about names, access, speed and price. Those are product problems. They are cheaper to
      fix than a model, and they are the difference between second on a leaderboard and 1.7% of spend.
    </p>

    <h2 id="limits">What I can't claim</h2>
    <p>
      <strong>That Google leads.</strong> It leads one board outright. Fable 5.2 is ahead on the two broad indexes and
      on my own benchmark. The honest summary is a three-way race that Google wasn't in four months ago.
    </p>
    <p>
      <strong>That it lasts.</strong> Leads this year have lasted weeks. Carbon was announced at the top of
      Artificial Analysis, and Fable 5.2 launched twelve days later.
    </p>
    <p>
      <strong>That sentiment means adoption.</strong> My posts come from people who post. They skew toward
      developers and enthusiasts, and they say nothing about what a procurement team signs.
    </p>
    <p>
      <strong>That the launch counts are precise.</strong> Neon's first four days are 45 posts. The Hacker
      News sample is 361 posts graded once by one model, and the line between "complaining about access" and
      "stating it's unavailable" is a judgment call. Carbon and Hydrogen became available two days apart, so
      their windows overlap.
    </p>
    <p>
      <strong>Why it happened.</strong> Google says its researchers and models are now "working hand in hand
      to advance capabilities faster," as{" "}
      <ExternalLink href="https://9to5google.com/2026/10/28/gemini-4-carbon-announcement/">
        9to5Google quoted it
      </ExternalLink>
      . That's Google's account, and I have no way to test it.
    </p>
    <p>
      <strong>I'm not neutral.</strong> My benchmark ranks Claude Fable 5.2 first and that ranking is public.
      The classifier that grades my posts is an OpenAI model and the second grader is an Anthropic one. Both are Google's rivals, and I don't know which way that cuts. Every quote here links to its source
      and the counts behind the charts are in the downloads below.
    </p>

    <h2 id="methodology">Methodology</h2>
    <p>
      LLM Vibes scrapes public posts about Claude, ChatGPT, Gemini and Grok from Reddit, Hacker News,
      Bluesky, X and App Store reviews. An LLM classifier tags each post's relevance, sentiment, and
      complaint or praise category, and a daily score runs 0–100 (
      <a href="/research/how-llm-vibes-classifies-sentiment">full method</a>). The classifier was GPT-6.1 Sol until November 17 and GPT-6.2 Sol after, so about half of November was
      graded by each. The score formula also changed on November 17, and its history was recomputed back to
      September 28, which is where the chart starts. Raw posts are kept for about three months, so the post counts
      start in September.
    </p>
    <p>
      "Share positive" is positive posts divided by positive plus negative. Monthly figures use Pacific
      months and every source except App Store reviews. "Posts naming the model" match the model's name
      (<code>argon</code>, <code>carbon</code>, <code>hydrogen</code>, <code>neon</code>) in the title or
      body, among Gemini posts the classifier kept as relevant. Windows use full Pacific days with the day of
      general availability as day 1, and the still-filling current day is never counted. I removed posts from
      accounts that mirror X onto Bluesky and from Techmeme's repost account. The ten-launch table in the
      GPT-6.2 article did not remove them and matched any Gemini 4 name, which is why it shows Argon at 63% and this article shows 65%. Opus 5.5's 81% comes from that table and
      was not recomputed. The daily download uses the older rule too (any Gemini 4 name, mirrors left in),
      so its mention columns run higher than the launch table's.
    </p>
    <p>
      The independent sample is every Hacker News story and comment matching "Gemini 4" or a model name next
      to "Gemini" in four windows of four Pacific days, from the public Algolia API: the Argon announcement
      (September 30), Argon's general availability (October 13), Carbon's (November 10, which also covers
      Hydrogen's launch on the 12th) and Neon's (November 18). That is 361 items after removing duplicates.
      Claude Sonnet 5.5 graded each as positive, neutral, negative or irrelevant toward Gemini 4 or Google's
      position, and tagged whether the author described their own use and the main theme. Announcement
      relays, bare headlines, scores without a judgment, questions and passing mentions were marked
      irrelevant, which is why 228 of 361 carry no stance. The Argon announcement window had 15 posts with a
      stance, 11 of them negative, and is in the download and the complaint chart but not the tone chart.
    </p>
    <p>
      Epoch scores are from{" "}
      <ExternalLink href={EPOCH_URL}>Epoch AI's public CSV</ExternalLink> as downloaded on December 3. Epoch
      re-estimates scores as benchmarks are added, so the table applies today's estimates to each model's
      release date as Epoch lists it. Polymarket prices are daily points from its public price-history API,
      in UTC. The LMArena table was last updated November 22 when I read it. The scoreboard above uses its default
      view, which adjusts for answer style; the Polymarket contract specifies the view with that adjustment
      off, and I read both. Artificial Analysis and Ramp
      were read on December 3. Ship Sense figures are from the <a href="/benchmark">benchmark page</a> on the
      same date.
    </p>
    <p>
      Quotes were read at the source, not from press coverage. The SemiAnalysis quotes are from the free
      preview of the article, whose page metadata dates it 02:32 UTC on August 7. The Theo Browne quote is
      from a Bluesky account that mirrors his X posts; I could not open the original. The Bloomberg report is
      quoted as 9to5Google relayed it, since Bloomberg's page is paywalled.
    </p>
    <p>
      Download the <a href={`${DATA_DIR}/data.csv`}>daily dataset</a> (Gemini score plus positive and
      negative counts by source and for posts naming Gemini 4, September 1 – December 2), the{" "}
      <a href={`${DATA_DIR}/launches.csv`}>launch table</a>, the{" "}
      <a href={`${DATA_DIR}/monthly-tone.csv`}>monthly counts by model and source</a>, the{" "}
      <a href={`${DATA_DIR}/hn-sample.csv`}>361 graded Hacker News posts</a>, the{" "}
      <a href={`${DATA_DIR}/frontier-gap.csv`}>Epoch gap table</a> and the{" "}
      <a href={`${DATA_DIR}/polymarket.csv`}>Polymarket prices</a>, or{" "}
      <ExternalLink href="https://github.com/dkships/llm-moods">fork the pipeline on GitHub</ExternalLink>.
    </p>

    <AuthorBio />
  </>
);

export default GeminiComebackBody;
