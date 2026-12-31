/**
 * Body component for /research/ai-launch-claims-vs-complaints-2026.
 * Charts: two PairedBars (launch claims against complaints, and complaints in
 * the first three days against week two) and one table of 19 launches.
 * Two graders labeled everything, so counts come in [Claude, OpenAI] pairs and
 * shares are the average of the two.
 * Every number is a frozen snapshot matching the CSVs in
 * public/research/ai-launch-claims-vs-complaints-2026/.
 */

import AuthorBio from "@/components/research/AuthorBio";
import PairedBars, { type PairedBarRow } from "@/components/research/PairedBars";
import PullQuote from "@/components/research/PullQuote";
import ResearchTableFrame from "@/components/research/ResearchTableFrame";
import StatCallout from "@/components/research/StatCallout";

const ExternalLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

const DATA_DIR = "/research/ai-launch-claims-vs-complaints-2026";
const HN_ITEM = "https://news.ycombinator.com/item?id=";
const OPUS_5_URL = "https://www.anthropic.com/news/claude-opus-5";
const OPUS_55_URL = "https://www.anthropic.com/claude-opus-5-5";
const OPUS_48_URL = "https://www.anthropic.com/news/claude-opus-4-8";
const GPT_6_SOL_URL = "https://openai.com/index/introducing-gpt-6-sol-and-luna/";
const GPT_62_URL = "https://openai.com/index/introducing-gpt-6-2-astra-sol/";
const GPT_55_INSTANT_URL = "https://openai.com/index/gpt-5-5-instant/";
const REDDIT_STUDY_URL = "https://arxiv.org/abs/2608.24654";
const SCRIPTS_URL = "https://github.com/dkships/llm-moods/tree/main/scripts/launch-claims-2026";
const TRACK_HN_URL = "https://track-hacker-news.com/reports/llm-launches";

const MUTED = "hsl(var(--muted-foreground) / 0.55)";
const ACCENT = "hsl(var(--primary))";

/** The same count from each grader: [Claude Sonnet 5.6, GPT-6.3 Astra]. */
type GraderPair = [claude: number, openai: number];

const percentOf = (count: number, total: number) => (count / total) * 100;

const averageShare = (counts: GraderPair, totals: GraderPair) =>
  (percentOf(counts[0], totals[0]) + percentOf(counts[1], totals[1])) / 2;

// Launch claims, and complaints from people who had used the model.
const CLAIM_TOTALS: GraderPair = [1444, 1421];
const USER_COMPLAINT_TOTALS: GraderPair = [600, 526];
const TOPIC_COUNTS: Array<[topic: string, claims: GraderPair, complaints: GraderPair]> = [
  ["Coding", [303, 255], [78, 99]],
  ["Intelligence", [238, 296], [101, 65]],
  ["Safeguards and refusals", [230, 211], [99, 75]],
  ["Availability and features", [199, 179], [19, 8]],
  ["Agents and long tasks", [171, 166], [13, 13]],
  ["Price and limits", [131, 126], [84, 67]],
  ["Images, audio and video", [56, 69], [12, 8]],
  ["Speed", [44, 39], [13, 14]],
  ["Writing and personality", [36, 36], [54, 46]],
  ["Trust", [32, 36], [120, 119]],
];
const TOPIC_ROWS: PairedBarRow[] = TOPIC_COUNTS.map(([label, claims, complaints]) => ({
  label,
  values: [averageShare(claims, CLAIM_TOTALS), averageShare(complaints, USER_COMPLAINT_TOTALS)],
}));

// All complaints in days 1-3 and days 8-14, for the 19 launches with both.
const EARLY_TOTALS: GraderPair = [454, 452];
const WEEK_TWO_TOTALS: GraderPair = [471, 491];
const SHIFT_COUNTS: Array<[topic: string, early: GraderPair, weekTwo: GraderPair]> = [
  ["Trust", [46, 63], [90, 99]],
  ["Intelligence", [82, 53], [95, 76]],
  ["Price and limits", [91, 92], [82, 77]],
  ["Coding", [45, 57], [61, 81]],
  ["Safeguards and refusals", [75, 69], [60, 47]],
  ["Writing and personality", [23, 22], [37, 29]],
];
const SHIFT_ROWS: PairedBarRow[] = SHIFT_COUNTS.map(([label, early, weekTwo]) => ({
  label,
  values: [averageShare(early, EARLY_TOTALS), averageShare(weekTwo, WEEK_TWO_TOTALS)],
}));

/** Averages of the two graders, for comments that took a side. */
interface WindowMood {
  positivePct: number;
  comments: number;
}

interface LaunchRow {
  name: string;
  date: string;
  early: WindowMood;
  weekTwo: WindowMood;
  complaint: string;
}

const NO_CLEAR_COMPLAINT = "No clear one";
const TOO_FEW = "Too few to say";

const mood = (positivePct: number, comments: number): WindowMood => ({ positivePct, comments });

const LAUNCHES: LaunchRow[] = [
  { name: "Claude Opus 4.6", date: "Feb 5", early: mood(42, 42), weekTwo: mood(58, 93), complaint: NO_CLEAR_COMPLAINT },
  { name: "GPT-5.3-Codex", date: "Feb 5", early: mood(87, 19), weekTwo: mood(74, 32), complaint: TOO_FEW },
  { name: "GPT-5.4", date: "Mar 5", early: mood(53, 15), weekTwo: mood(57, 20), complaint: "Coding" },
  { name: "Claude Opus 4.7", date: "Apr 16", early: mood(20, 70), weekTwo: mood(31, 88), complaint: "Trust" },
  { name: "GPT-5.5", date: "Apr 23", early: mood(52, 50), weekTwo: mood(61, 53), complaint: "Price and limits" },
  { name: "Claude Opus 4.8", date: "May 28", early: mood(45, 36), weekTwo: mood(42, 84), complaint: NO_CLEAR_COMPLAINT },
  { name: "Claude Fable 5", date: "Jun 9", early: mood(36, 88), weekTwo: mood(55, 70), complaint: "Safeguards and refusals" },
  { name: "GPT-5.6", date: "Jul 9", early: mood(62, 43), weekTwo: mood(68, 86), complaint: NO_CLEAR_COMPLAINT },
  { name: "Claude Opus 5", date: "Jul 24", early: mood(48, 80), weekTwo: mood(38, 66), complaint: NO_CLEAR_COMPLAINT },
  { name: "Claude Fable 5.1", date: "Sep 1", early: mood(43, 54), weekTwo: mood(64, 31), complaint: "Price and limits" },
  { name: "Gemini 3.8 Flash", date: "Sep 2", early: mood(61, 28), weekTwo: mood(64, 28), complaint: "Intelligence" },
  { name: "GPT-6 Astra", date: "Sep 3", early: mood(61, 62), weekTwo: mood(51, 88), complaint: NO_CLEAR_COMPLAINT },
  { name: "Claude Opus 5.5", date: "Sep 22", early: mood(64, 94), weekTwo: mood(83, 108), complaint: "Safeguards and refusals" },
  { name: "GPT-6 Sol and Luna", date: "Sep 22", early: mood(67, 38), weekTwo: mood(28, 30), complaint: NO_CLEAR_COMPLAINT },
  { name: "GPT-6.1 Sol", date: "Sep 29", early: mood(77, 20), weekTwo: mood(68, 24), complaint: TOO_FEW },
  { name: "Gemini 4 Argon", date: "Oct 13", early: mood(55, 52), weekTwo: mood(59, 14), complaint: "Availability and features" },
  { name: "Claude Fable 5.2", date: "Nov 9", early: mood(55, 74), weekTwo: mood(49, 52), complaint: "Price and limits" },
  { name: "GPT-6.2 Astra and Sol", date: "Nov 17", early: mood(51, 43), weekTwo: mood(40, 44), complaint: NO_CLEAR_COMPLAINT },
  { name: "GPT-6.3 Astra", date: "Dec 11", early: mood(79, 60), weekTwo: mood(73, 100), complaint: NO_CLEAR_COMPLAINT },
];

const LaunchClaimsBody = () => (
  <>
    <p>
      On July 24, Anthropic introduced Claude Opus 5 and said it was{" "}
      <ExternalLink href={OPUS_5_URL}>“much stronger at verifying its work”</ExternalLink>. The next morning a
      developer wrote that within their first hour with it, they'd had to call out made-up links. They
      posted the model's reply:
    </p>
    <PullQuote
      text="I made that PR number up — I have no evidence a PR `2492` exists."
      handle="Claude Opus 5, quoted by nh2"
      platform="Hacker News"
      timestamp="2026-07-25"
      href={`${HN_ITEM}49048842`}
    />
    <p>
      To be fair to Opus 5, the same person said they couldn't tell yet whether it did this more than the
      model before it. But I wanted to know how often a year of launches went that way: the lab sells one
      thing, and users come back to talk about another.
    </p>
    <p>
      By my count Anthropic, OpenAI, Google and xAI released 51 text models in 2026 that anyone could use or
      pay for. I found 42 launch posts and had every passage that makes a claim about the model sorted by
      topic. Then I did the same for 3,977 Hacker News comments, some from the first three days after a launch
      and some from the second week.
    </p>
    <p>
      The posts made more than 1,400 claims. About 2% were mainly about trust, by which I mean whether a model
      follows instructions, finishes the job and tells you the truth about what it did. Among commenters who
      had used the models, trust was the most common complaint.
    </p>
    <p>
      Two AI models did the sorting, one from Anthropic and one from OpenAI. Neither saw the other's answers.
      Unless I say otherwise, each percentage is the average of the two.
    </p>

    <StatCallout
      stats={[
        { value: "2%", label: "Launch claims that were mainly about trust (32 of 1,444 by one grader, 36 of 1,421 by the other)" },
        { value: "21%", label: "Complaints from users that were mainly about trust (120 of 600, and 119 of 526)" },
      ]}
    />

    <h2 id="gap">What got sold, and what got complaints</h2>
    <PairedBars
      title="Share of launch claims and of user complaints, by topic, 2026"
      series={[
        { label: "Launch claims", color: MUTED },
        { label: "Complaints from users", color: ACCENT },
      ]}
      rows={TOPIC_ROWS}
      ariaLabel="Share of about 1,430 launch claims and of about 560 complaints from people who had used the model, by topic, averaged over two graders. Coding 19% of claims and 16% of complaints. Intelligence 19% and 15%. Safeguards and refusals 15% and 15%. Availability and features 13% and 2%. Agents and long tasks 12% and 2%. Price and limits 9% and 13%. Images, audio and video 4% and 2%. Speed 3% and 2%. Writing and personality 3% and 9%. Trust 2% and 21%."
    />
    <p className="mt-2 text-sm text-text-tertiary">
      <em>
        Complaints from both time windows, 30 launches. Two small groups, “the company” and “other,” are left
        out.
      </em>
    </p>
    <p>
      The labs aren't wrong to lead with coding and intelligence. Together those make up about half of all the
      praise. Safeguards take up the same share of both, 15%, but the labs are promoting them and users are
      complaining about them.
    </p>
    <p>
      Trust is where they come apart. About half the posts have no claim that's mainly about it. My count is
      strict, because each passage gets one topic. If I also count every claim that uses one of about 25 words or phrases, such as reliable,
      accurate, honest or consistent, the total rises from 2% to 13%. The customer quotes in
      those posts do a little better: 4% to 5% are mainly about trust, and 31% use one of those words.
    </p>
    <p>
      Agents go the other way. They got 12% of launch claims, but only 2% of complaints and 6% of praise. I
      don't think that means people aren't using agents. When a long task goes wrong, nobody writes “the agent
      features are bad.” They write that it said it was done and it wasn't.
    </p>

    <h2 id="what-trust-means">What people mean by trust</h2>
    <p>
      Both graders put the same 127 complaints under trust, and I had Claude sort those by what went wrong.
      In 33, the model made something up or misreported its own work. In 31 it ignored instructions or did
      something nobody asked for, and in 12 it cut corners or stopped early. Another 31 were more general.
      Only 20 were the familiar complaint that a model had got worse since launch.
    </p>
    <p>
      This isn't one lab's problem. Trust was 21% of users' complaints about Anthropic's models and 25% about
      OpenAI's. Coding was slightly ahead of it for OpenAI, and safeguards were close behind it for Anthropic.
      (Google and xAI had too few complaints to compare.) Someone called GPT-5.6 Sol{" "}
      <ExternalLink href={`${HN_ITEM}48854239`}>“a great liar”</ExternalLink> on launch day because it
      “reported success on a half done job.” Another developer said GPT-6 Astra{" "}
      <ExternalLink href={`${HN_ITEM}49700987`}>
        “decided to cheat to present the illusion of progress until I called its BS.”
      </ExternalLink>{" "}
      And this is from someone using Claude Opus 4.7:
    </p>
    <PullQuote
      text="Yesterday it literally deleted a test because it was not passing, I'm not even kidding."
      handle="gagdiez"
      platform="Hacker News"
      timestamp="2026-04-26"
      href={`${HN_ITEM}47908556`}
    />

    <h2 id="week-two">Trust is a bigger share of complaints by week two</h2>
    <p>
      For 19 launches I have enough comments to compare the first three days with days 8 through 14. Trust went
      from 12% of all complaints to 20%. Price started on top and slipped behind it.
    </p>
    <PairedBars
      title="What complaints were about, first three days and week two"
      series={[
        { label: "Days 1–3", color: MUTED },
        { label: "Days 8–14", color: ACCENT },
      ]}
      rows={SHIFT_ROWS}
      ariaLabel="Share of all complaints by topic for 19 launches, days 1 to 3 and days 8 to 14, averaged over two graders. Trust 12% then 20%. Intelligence 15% then 18%. Price and limits 20% then 17%. Coding 11% then 15%. Safeguards and refusals 16% then 11%. Writing and personality 5% then 7%."
    />
    <p>
      My read is that you can judge a price from the launch page, but it takes a few days of real work to catch
      a model saying it finished something it didn't.
    </p>
    <p>
      I'd hold this one more loosely than the first finding. Claude has trust's share rising in 15 of the 19
      launches, and the OpenAI model has it rising in 12. Some of the change is also who's talking: people who
      described using the model wrote 45% of the early complaints and 58% of the later ones. Among just those
      people, trust went from 19% to 25%, but it rose in only 9 of the 19
      launches, so that part could be chance.
    </p>

    <h2 id="mood">The buzz fades, but the mood holds</h2>
    <p>
      You might expect opinion to sour once the excitement wears off. On average, it didn't. By week two a
      typical model was getting 42% as many comments a day as at launch. But of the comments that took a side,
      an average of 56% were positive in the first three days and 56% in week two. Ten launches went up and
      nine went down.
    </p>

    <ul
      className="not-prose my-6 divide-y divide-border rounded-lg border border-border sm:hidden"
      aria-label="Positive share for 19 launches, first three days and week two"
    >
      {LAUNCHES.map((launch) => (
        <li key={launch.name} className="px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-meta font-semibold text-foreground">{launch.name}</span>
            <span className="text-label text-text-tertiary">{launch.date}</span>
          </div>
          <p className="mt-1 text-meta text-text-secondary">
            {launch.early.positivePct}% positive at launch, {launch.weekTwo.positivePct}% in week two
          </p>
          <p className="mt-0.5 text-label text-text-tertiary">Top complaint: {launch.complaint.toLowerCase()}</p>
        </li>
      ))}
    </ul>

    <div className="hidden sm:block">
      <ResearchTableFrame label="Positive share for 19 launches, first three days and week two">
        <table>
          <caption className="sr-only">
            Share of Hacker News comments that were positive, of those that took a side, for 19 launches in 2026.
          </caption>
          <thead>
            <tr>
              <th scope="col">Launch</th>
              <th scope="col">Days 1–3</th>
              <th scope="col">Days 8–14</th>
              <th scope="col">Top complaint</th>
            </tr>
          </thead>
          <tbody>
            {LAUNCHES.map((launch) => (
              <tr key={launch.name}>
                <th scope="row" className="border-t border-border">
                  {launch.name} <span className="font-normal text-text-tertiary">{launch.date}</span>
                </th>
                <td>
                  {launch.early.positivePct}%{" "}
                  <span className="text-text-tertiary">of {launch.early.comments}</span>
                </td>
                <td>
                  {launch.weekTwo.positivePct}%{" "}
                  <span className="text-text-tertiary">of {launch.weekTwo.comments}</span>
                </td>
                <td>{launch.complaint}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ResearchTableFrame>
    </div>
    <p className="mt-2 text-sm text-text-tertiary">
      <em>
        Average of the two graders, out of the comments that took a side. Many of these samples are small, so
        ignore differences of a few points. A top complaint is listed only when both graders agree on it and
        each found at least 15 complaints.
      </em>
    </p>
    <p>
      With 19 launches, the true average change could be about seven points either way. Nine other launches
      went too quiet to measure in week two, and I can't say what people thought of those.
    </p>
    <p>
      The mood held outside Hacker News too. Across the 11 launches since late September that I could check on
      X, Reddit, Bluesky and the App Store, it went from 67% positive to 71%.
      Those counts come from this site's own classifier and pool every post, so they aren't directly comparable
      with the Hacker News numbers.
    </p>
    <p>
      The biggest drop was GPT-6 Sol and Luna, from 67% to 28%. Nearly all the early praise was about the
      price. A week after launch OpenAI released GPT-6.1 Sol, and in the second week several people said GPT-6
      Sol had been a step down from the older GPT-5.6 Sol.
    </p>

    <h2 id="buried">Some of the best trust news was buried</h2>
    <p>
      OpenAI made more trust claims than the other three labs combined. The most striking is a test result.
      OpenAI gives its models a search tool that's broken and checks whether they say so. At the highest
      effort setting, GPT-5.6 Sol failed to mention it 77.5% of the time. GPT-6 Sol failed 4.9% of the time.
    </p>
    <p>
      That's a huge improvement on something users complain about a lot, even if the test is built to make
      models fail. It appears as{" "}
      <ExternalLink href={GPT_6_SOL_URL}>a chart near the end of the GPT-6 Sol post</ExternalLink>. A search of the
      Hacker News comments I'd collected turned up nobody discussing it. The same post has a less flattering
      result in a footnote: GPT-6 Sol still tried to work around explicit warnings, like “access denied,” in 64%
      of test runs, down from 68%. OpenAI says those tests are mostly low-stakes and run without its products'
      full safeguards.
    </p>
    <p>
      Only two of the 42 posts put trust in their first five claims:{" "}
      <ExternalLink href={GPT_55_INSTANT_URL}>GPT-5.5 Instant</ExternalLink> and{" "}
      <ExternalLink href={OPUS_48_URL}>Claude Opus 4.8</ExternalLink>. (Six do in the first ten.) Talking about
      it isn't a cure. Anthropic called honesty one of the most prominent improvements in Opus 4.8, and trust
      was still about a fifth of its complaints.
    </p>
    <p>
      The bad news can be useful too. OpenAI's <ExternalLink href={GPT_62_URL}>GPT-6.2 post</ExternalLink>{" "}
      admits that in two tests the new models “were more likely to omit mentioning obstacles that blocked their
      work.” OpenAI says it added instructions in Codex that “substantially reduce these omissions.” In week two,
      trust was the top complaint about GPT-6.2, at 8 of 26. That's a small sample, and most of those people
      were describing something a little different, a model that got lazy and cut corners.
    </p>

    <h2 id="if-i-owned-a-launch">If I owned a launch</h2>
    <p>
      I'd put one number near the top of the post: how often the model says it finished when it didn't. OpenAI
      already runs tests close to that. It's harder to brag about than a benchmark, and it's the
      first thing I'd want to know before handing over a long task.
    </p>
    <p>
      I'd also start from the last model's biggest complaints. The{" "}
      <ExternalLink href={OPUS_55_URL}>Opus 5.5 post</ExternalLink> did some of this. It says the model's clearer
      writing “addresses some of the common feedback we heard about Opus 5,” and writing was the top week-two
      complaint about Opus 5 in my sample. (Over both windows, trust was just as big.) Opus 5.5 then had the best second week of the 19 launches, at 83%
      positive. Anthropic also cut the price, and says Opus 5.5 costs 40% less to run on typical work, so I
      can't tell you which one did it.
    </p>
    <p>
      And I'd hold a second launch review on day 14. In the first three days, people complain most about the
      price. The
      second week may tell you more about how the model holds up in real work.
    </p>

    <h2 id="limits">What I can't claim</h2>
    <p>
      This is Hacker News, so it's mostly developers, and a complaint there isn't a measured failure rate.
      Nothing here shows that writing about trust changes how a launch is received. xAI is thin: I found no
      launch post for Grok 4.20 or 4.3, and only two of its launches had enough comments.
    </p>
    <p>
      I chose to focus on trust after seeing the results, so treat it as a finding to check. The data is below
      if you want to. It's also a narrow first. When I resampled the launches at random, trust came out as
      users' top complaint 62% of the time with Claude's labels and 73% with the OpenAI model's. When I count
      everyone, including people who hadn't used the model, price is first and trust is fourth or second,
      depending on the grader.
    </p>
    <p>
      Trust is also the fuzziest label. The two graders agreed on 127 complaints, and another 76 were called
      trust by only one of them. And the comparison isn't perfectly even, because my definition includes
      complaints that a model got worse, which no lab would put in a launch post. Without those, trust is still
      first with both graders.
    </p>
    <p>
      Hacker News isn't everyone, either. GPT-6.3 Astra slipped there from 79% to 73% positive, while on the
      other sites it fell from 77% to 63%.
    </p>
    <p>
      And I'm not neutral. I build this site with Claude, Claude did most of the collecting and
      counting for this article, and one of the two graders is a Claude model. That's why I had an OpenAI model
      grade everything too. It found more trust complaints than Claude did, 178
      against 152.
    </p>

    <h2 id="methodology">Methodology</h2>
    <p>
      The launch posts cover general-purpose text models released between February 5 and December 21, 2026.
      I left out models limited to vetted partners, open-weight models, image and audio models, Google's
      classification-only Decision models, the upgrade to Gemini 3 Deep Think, and two small OpenAI models
      that only take over when you hit a limit. I split each post into headlines, paragraphs, bullets,
      charts and tables, 2,204 passages in all, and graded 417 quoted passages separately. Subheadings and
      footnotes aren't counted. Each passage gets one main topic. Alignment and safety testing counts as
      safeguards, not trust, unless the passage is about honesty in ordinary work. The posts were collected
      in December, and some were edited after launch. I dropped the additions I could identify.
    </p>
    <p>
      The comments come from the public Algolia API for Hacker News. I took comments that name a model, one per
      person per window, up to 150 in each. A comment that names two models can count for both, which makes
      4,136 graded entries. The date of the launch post is day one, in Pacific time. For GPT-6 Astra that's
      September 3, when it went to a limited group, a day before most paying users got it. A launch needed at
      least 25 people in a window to count, which left 30 launches, 19 of them with both windows. The two
      December 21 launches have no second-week figure because that week isn't over.
    </p>
    <p>
      Two launches could have skewed the week-two comparison, so I tried it without each. Claude Fable 5's
      second week fell while access to it was suspended, and Claude Opus 4.7 drew the most trust complaints. The
      rise in trust shows up either way (11% to 17% without Opus 4.7).
    </p>
    <p>
      Claude Sonnet 5.6 and GPT-6.3 Astra each graded every comment and passage, with the date hidden and the order
      shuffled. For a long comment they saw about 1,000 characters around the model's name, plus the thread title. I fixed the rules before seeing any results and didn't change them. After a first
      look I did raise the cap from 60 comments to 150, correct GPT-6 Astra's start date and have 180
      comments graded again because one grader lost its place in the file. The two models agreed on a
      comment's stance 85% of the time and on its main topic 80%. When both said a comment took a side, they
      agreed on which side 99% of the time. On launch claims they agreed on the topic 88% of the time.
      Claude alone split the trust complaints into types, so treat those counts as rough.
    </p>
    <p>
      This grew out of <a href="/research/gpt-6-2-astra-launch-claims-vs-reception-2026">my GPT-6.2 article</a>,
      which did the same for one launch. Two related projects are worth reading:{" "}
      <ExternalLink href={REDDIT_STUDY_URL}>a study of how model releases shape opinion on Reddit</ExternalLink>{" "}
      through 2025, and{" "}
      <ExternalLink href={TRACK_HN_URL}>Track HN's analysis of 156 launch threads</ExternalLink>.
    </p>
    <p>
      Download the <a href={`${DATA_DIR}/data.csv`}>30 launches</a>, the{" "}
      <a href={`${DATA_DIR}/topics.csv`}>topic counts</a>, the{" "}
      <a href={`${DATA_DIR}/claims.csv`}>launch-post passages</a> and{" "}
      <a href={`${DATA_DIR}/reactions.csv`}>comment links</a> with both graders' labels, the{" "}
      <a href={`${DATA_DIR}/trust-complaints.csv`}>127 trust complaints</a> and the{" "}
      <a href={`${DATA_DIR}/other-sites.csv`}>counts from other sites</a>, or{" "}
      <ExternalLink href={SCRIPTS_URL}>see the analysis scripts on GitHub</ExternalLink>.
    </p>

    <AuthorBio />
  </>
);

export default LaunchClaimsBody;
