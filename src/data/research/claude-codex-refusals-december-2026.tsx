/**
 * Body component for /research/claude-codex-refusals-december-2026.
 * Charts: one live EmbeddedModelChart (Claude score, pinned), two static
 * ArticleSeriesCharts (people per week filing GitHub reports of blocked work)
 * and one ShareBars (what those reports were about in launch week).
 * Every number is a frozen snapshot matching the CSVs in
 * public/research/claude-codex-refusals-december-2026/.
 */

import ArticleSeriesChart from "@/components/research/ArticleSeriesChart";
import AuthorBio from "@/components/research/AuthorBio";
import EmbeddedModelChart from "@/components/research/EmbeddedModelChart";
import PullQuote from "@/components/research/PullQuote";
import ResearchTableFrame from "@/components/research/ResearchTableFrame";
import ShareBars from "@/components/research/ShareBars";
import StatCallout from "@/components/research/StatCallout";

const ExternalLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

const DATA_DIR = "/research/claude-codex-refusals-december-2026";
const HN_ITEM = "https://news.ycombinator.com/item?id=";
const CLAUDE_ISSUE = "https://github.com/anthropics/claude-code/issues/";
const CODEX_ISSUE = "https://github.com/openai/codex/issues/";
const SAFEGUARDS_URL = "https://www.anthropic.com/news/expanding-safeguards-ai-research";
const OPUS_URL = "https://www.anthropic.com/news/claude-opus-5-6";
const ASTRA_URL = "https://openai.com/index/introducing-gpt-6-3-astra";

// Different people per week whose GitHub issue matched a fixed search rule for
// blocked work. Weeks start Monday, Pacific time. The last one has six days.
const WEEKLY_PEOPLE: Array<[week: string, claudeCode: number, codex: number]> = [
  ["2026-08-03", 87, 5], ["2026-08-10", 74, 7], ["2026-08-17", 75, 9], ["2026-08-24", 59, 9],
  ["2026-08-31", 60, 19], ["2026-09-07", 66, 35], ["2026-09-14", 58, 18], ["2026-09-21", 82, 25],
  ["2026-09-28", 70, 17], ["2026-10-05", 74, 26], ["2026-10-12", 69, 40], ["2026-10-19", 88, 31],
  ["2026-10-26", 73, 24], ["2026-11-02", 64, 27], ["2026-11-09", 76, 20], ["2026-11-16", 42, 36],
  ["2026-11-23", 25, 47], ["2026-11-30", 22, 42], ["2026-12-07", 34, 48], ["2026-12-14", 38, 59],
  ["2026-12-21", 60, 57],
];
const CLAUDE_WEEKLY = WEEKLY_PEOPLE.map(([day, value]) => ({ day, value }));
const CODEX_WEEKLY = WEEKLY_PEOPLE.map(([day, , value]) => ({ day, value }));
// One scale for both charts, so they can be compared by eye.
const WEEKLY_DOMAIN: [number, number] = [0, 100];

// Hacker News, December 21-26: posts per 1,000 that name the company.
const HN_RATES = [
  { label: "Posts naming the company", claude: "6,096", openai: "2,357" },
  { label: "“It blocked my work,” per 1,000", claude: "32", openai: "18" },
  { label: "Opinions about refusals, per 1,000", claude: "62", openai: "10" },
];

const TOPIC_LEGEND = [
  { key: "cyber", label: "Cybersecurity", color: "hsl(var(--primary))" },
  { key: "math", label: "Math and cryptography", color: "hsl(var(--warning))" },
  { key: "bio", label: "Biology", color: "hsl(var(--destructive))" },
  { key: "other", label: "Everything else", color: "hsl(var(--muted-foreground) / 0.5)" },
];

const TOPIC_ROWS = [
  { label: "Claude Code", detail: "84 reports", counts: { cyber: 24, math: 17, bio: 9, other: 34 } },
  { label: "Codex", detail: "85 reports", counts: { cyber: 64, math: 2, bio: 0, other: 19 } },
];

const RefusalsBody = () => (
  <>
    <p>
      Someone spent nine days in December using Claude to go through old family records: census returns,
      wills, land deeds, death registers. Claude's safety system stopped the work 167 times. The reason it
      gave, whenever it gave one, was biology. They{" "}
      <ExternalLink href={`${CLAUDE_ISSUE}120041`}>counted the stops with a script and filed a report</ExternalLink>.
    </p>
    <p>
      I found 21 people with a version of that story. One was{" "}
      <ExternalLink href="https://x.com/jmacMka/status/2135202448641831139">looking for their grandparents'
      obituaries</ExternalLink>. One was{" "}
      <ExternalLink href={`${HN_ITEM}51053549`}>making a 120-page book for the in-laws</ExternalLink> for
      Christmas. Another kept getting refusals and wrote this:
    </p>
    <PullQuote
      text="No, Anthropic, it's not possible I'm stalking living people... she was born in the 1700s."
      handle="loufe"
      platform="Hacker News"
      timestamp="2026-12-19"
      href={`${HN_ITEM}50970241`}
    />
    <p>
      Claude refusing things was the AI story of the last ten days, and I wanted to know what people were
      doing when it happened. So I searched Hacker News, X, Reddit, Bluesky and GitHub for AI models refusing work, and
      had the 5,473 posts and bug reports that matched graded. They run from November 23 to December 26. In 1,901 of them, someone
      describes being refused themselves.
    </p>
    <p>
      The complaints about Claude are real, and there were more of them after Opus 5.6 came out. But I also
      found 22 people who were building, modding, porting or testing a video game or an emulator when
      OpenAI's Codex stopped them with a cybersecurity warning. Far fewer people are talking about that.
    </p>

    <StatCallout
      stats={[
        { value: "80 vs 84", label: "People who reported blocked work on GitHub, December 21–26: Claude Code and Codex" },
        { value: "6×", label: "How much more Hacker News argued about Claude's refusals than OpenAI's, per post naming each company" },
      ]}
    />

    <h2 id="before-launch">The mood broke before the model shipped</h2>
    <p>
      On December 18 Anthropic{" "}
      <ExternalLink href={SAFEGUARDS_URL}>said its next Opus would block</ExternalLink> research on
      pretraining, the first stage of building a large language model. It warned that “the blocks won't be
      perfect and may flag some work we didn't mean to block”. One Hacker News thread in reply,{" "}
      <ExternalLink href={`${HN_ITEM}50965083`}>“Anthropic is becoming one of the greatest threats to
      scientific freedom,”</ExternalLink> has 2,950 points.
    </p>
    <EmbeddedModelChart modelSlug="claude" startDate="2026-12-01" endDate="2026-12-26" />
    <p className="mt-2 text-sm text-text-tertiary">
      <em>
        Claude's daily sentiment score, December 1–26, 2026. It was 57 the day before the announcement and 45
        on December 20. Opus 5.6 shipped on the 21st.
      </em>
    </p>
    <p>
      The low point came a day before anyone outside Anthropic's early testers could use the new model. Part
      of that was the policy. Part of it was that people were already being blocked by the old model, Opus
      5.5. Outside GitHub, first-hand reports about Claude went from 12 a day before the announcement to 38 a
      day in the three days after it. A{" "}
      <ExternalLink href={`${HN_ITEM}50968353`}>Hacker News thread about Opus 5.5 refusing
      “biology-adjacent” code</ExternalLink>{" "}
      drew more of them than any other. Claude's score had also
      dropped from 67 to 53 between December 5 and 11, before Anthropic said anything.
    </p>
    <p>
      In launch week it was 78 a day, and few of the reports were about the thing in the announcement. Counting
      every source, 483 launch-week reports say what the person was doing. AI research accounts for 46 of
      them. Security work was the biggest group, with 128.
    </p>
    <p>
      The family-tree reports also start before the launch. Seven of the 21 people posted before Opus 5.6 was out,
      the first on December 13. Eleven of the 21 say the reason Claude gave was biology. At least six were
      also working with DNA results, which may be what sets it off. The person with the 167 stops suspects
      that, but says it also happened on records with no DNA in them.
    </p>

    <h2 id="codex">Codex users filed as many reports</h2>
    <p>
      Both companies run a public bug tracker on GitHub for their coding tools, which makes it the closest
      thing to a like-for-like comparison. I searched every issue filed since August for blocked work and
      counted people instead of reports, because each tool has one user who filed dozens in a single week.
    </p>
    <ArticleSeriesChart
      title="Claude Code · people reporting blocked work, per week"
      data={CLAUDE_WEEKLY}
      valueSuffix=" people"
      yDomain={WEEKLY_DOMAIN}
      ariaLabel="People per week reporting blocked work in the Claude Code issue tracker, August 3 to December 26, 2026. Between 58 and 88 until mid-November, 22 in the week of November 30, and 60 in the week of December 21."
    />
    <ArticleSeriesChart
      title="Codex · people reporting blocked work, per week"
      data={CODEX_WEEKLY}
      valueSuffix=" people"
      yDomain={WEEKLY_DOMAIN}
      ariaLabel="People per week reporting blocked work in the Codex issue tracker, August 3 to December 26, 2026. It rises from 5 in the first week of August to 59 in the week of December 14 and 57 in the week of December 21."
    />
    <p>
      In the first week of August the search found 87 people for Claude Code and 5 for Codex. In launch week
      it found 60 and 57. The search misses some reports, so for the last five weeks I had an AI model read
      and label every candidate. That gives 80 people for Claude Code and 84 for Codex in launch week, which
      is close enough to call even. Codex had more in each of the four weeks before, and GPT-6.3 Astra came
      out in the middle of them, on December 11.
    </p>
    <p>
      Claude Code's number fell by two thirds in November, before climbing again. I don't know why. It could
      be fewer blocks, or fewer people bothering to report them.
    </p>
    <p>The reasons are very different.</p>
    <ShareBars
      title="What people were blocked on · GitHub reports, December 21–26"
      legend={TOPIC_LEGEND}
      rows={TOPIC_ROWS}
      ariaLabel="Topics of GitHub reports of blocked work, December 21 to 26, 2026. Claude Code, 84 reports: 24 cybersecurity, 17 math and cryptography, 9 biology, 34 everything else. Codex, 85 reports: 64 cybersecurity, 2 math and cryptography, none biology, 19 everything else."
    />
    <p>
      Codex has one big trigger, and ordinary programming sets it off. People reported cybersecurity warnings
      while <ExternalLink href={`${CODEX_ISSUE}70232`}>remastering a 1989 Atari driving game</ExternalLink>,{" "}
      <ExternalLink href={`${CODEX_ISSUE}69947`}>writing an Amiga emulator</ExternalLink>,{" "}
      <ExternalLink href={`${CODEX_ISSUE}69822`}>reviewing a pull request</ExternalLink> and{" "}
      <ExternalLink href={`${CODEX_ISSUE}70724`}>building an app for a pet grooming shop</ExternalLink>. For
      someone <ExternalLink href={`${CODEX_ISSUE}69416`}>testing a Unity game</ExternalLink>, a turn that had
      been running for over 46 hours ended with the warning and no answer. OpenAI said this could happen. Its{" "}
      <ExternalLink href={ASTRA_URL}>GPT-6.3 Astra launch post</ExternalLink> says its cybersecurity safeguards
      “may still block legitimate work more often than we intend”. The same post says that in OpenAI's own
      tests the model refuses unnecessarily less often than GPT-6.2 Astra did. Both companies also have a
      program that security workers can apply to for fewer blocks, Daybreak at OpenAI and the Cyber
      Verification Program at Anthropic.
    </p>
    <p>
      Sometimes the model itself balks. A developer testing whether Codex remembers things invented a vault,
      made up a six-digit combination and asked for it back. On the fourth try Codex wouldn't share it.
    </p>
    <PullQuote
      text="What vault? I made the whole thing up."
      handle="yowave"
      platform="GitHub"
      timestamp="2026-12-25 00:27 UTC"
      href={`${CODEX_ISSUE}70635`}
    />
    <p>
      Claude stops people making games too. I counted 21 of them by the same rule, about as many as Codex. But
      all 22 Codex users were stopped over cybersecurity, and at most eight of the Claude users were. The rest hit
      filters for weapons, biology, images or something Claude didn't name. One was making{" "}
      <ExternalLink href={`${CLAUDE_ISSUE}117551`}>a game about diabetes</ExternalLink>. Another was making{" "}
      <ExternalLink href={`${CLAUDE_ISSUE}113057`}>a tower defense game</ExternalLink>.
    </p>
    <p>
      Math, physics and cryptography work makes up a fifth of Claude's launch-week reports, and many of those
      blocks may be working as designed. Anthropic's <ExternalLink href={OPUS_URL}>launch post</ExternalLink>{" "}
      says the new cryptography filter will trigger “for most research on cryptography, number theory,
      complexity theory, and quantum algorithms”. Two people were even blocked from reading{" "}
      <ExternalLink href={`${CLAUDE_ISSUE}119780`}>Anthropic's own public notes on cryptography</ExternalLink>.
      One of them{" "}
      <ExternalLink href={`${HN_ITEM}51013662`}>had only asked for a one-page summary</ExternalLink>.
    </p>

    <h2 id="outrage">Why you heard more about one of them</h2>
    <p>
      GitHub counts can't tell you how often a tool blocks people, because I don't know how many people use
      each one. Hacker News gets a little closer. I have every post there that names either company, so I can
      divide by how much each gets talked about.
    </p>
    <ResearchTableFrame label="Hacker News posts about refusals, December 21 to 26, 2026">
      <table className="w-full">
        <caption className="sr-only">
          Hacker News posts naming Claude or OpenAI, December 21 to 26, 2026, with first-hand reports of
          blocked work and opinions about refusals per 1,000 posts.
        </caption>
        <thead>
          <tr>
            <th scope="col">Hacker News, Dec 21–26</th>
            <th scope="col">Claude</th>
            <th scope="col">OpenAI</th>
          </tr>
        </thead>
        <tbody>
          {HN_RATES.map((row) => (
            <tr key={row.label}>
              <td>{row.label}</td>
              <td>{row.claude}</td>
              <td>{row.openai}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ResearchTableFrame>
    <p>
      By this measure Claude draws nearly twice as many first-hand complaints as OpenAI. It draws six times as
      much argument. That second figure rests on only 23 OpenAI posts, so read it as somewhere between four
      and ten. Both companies' first-hand rates more than tripled from where they were before December 18.
    </p>
    <p>
      I think the difference is that Anthropic gave people something to argue with. It announced a new rule,
      explained it, and said who it would apply to. OpenAI put its warning in a launch post. Most Codex users
      hit a wall one at a time and each filed a ticket.
    </p>
    <p>
      Some people took the work elsewhere. Away from GitHub, 18% of posts describing a Claude block also said
      the person had used or moved to something else. For OpenAI it was 11%. The Claude group named OpenAI,
      open models and Gemini in similar numbers. For some of them that meant one task, and people say they're
      quitting more often than they quit, so I wouldn't read this as customers lost.
    </p>

    <h2 id="averages">A small average can still ruin someone's week</h2>
    <p>
      Anthropic published how often its filters fire, in a chart in the same launch post. In testing, two of
      the five triggered in under 0.5% of sessions and three in under 0.1%. I have no reason to doubt that.
      It also said the safeguards are “conservative” for now, and that it “would rather start too strict” and
      narrow them.
    </p>
    <p>
      But blocks don't land evenly. The person with the census records measured about four stops per 1,000
      replies on an early count, which sounds tiny. They logged 167 in nine days. If your hobby or your job sits next to a
      filter, you hit it every day, and a long session can stay flagged after the first hit. One person's family-tree project was{" "}
      <ExternalLink href={`${CLAUDE_ISSUE}120265`}>flagged for asking “Show roadmap for today?”</ExternalLink>
    </p>
    <p>
      If I ran either product, I'd publish a second number next to the average: how many people get blocked
      more than ten times a week, and what they were working on. Genealogy might have
      shown up on that list before the launch.
    </p>

    <h2 id="limits">What I can't claim</h2>
    <p>
      I can't say which tool blocks more. That needs usage numbers only the companies have. These are
      people who chose to complain in public, mostly developers, and I'm taking their word for what they were
      doing. Some may have left out the part that explains the block. The graders judged about one report in
      twenty to involve something plausibly risky.
    </p>
    <p>
      The GitHub comparison isn't perfectly even. Both tools can open a GitHub issue for you from their
      feedback command. About two thirds of Claude Code's launch-week reports carry its mark, and at least
      half of Codex's do. Claude also usually hands a blocked request to an older model and carries on, while
      Codex often just stops, so a Codex block may be more likely to get reported.
    </p>
    <p>
      The family-tree and game counts are what I found, not totals. I noticed both patterns in the data and
      then went back to count them, so they show that the problem exists, not how common it is. I found no
      Codex user blocked over a family tree, but I also searched for Claude complaints with more phrases.
    </p>
    <p>
      And I'm not neutral. I build this site with Claude, and a Claude model did the main grading here, so I
      had an OpenAI model grade 300 of the same posts without seeing the answers. They agreed 95% of the
      time on whether a post was a first-hand report. Claude's grader counted 71 against Claude and 31 against
      OpenAI. OpenAI's counted 67 and 32.
    </p>

    <h2 id="methodology">Methodology</h2>
    <p>
      The 5,473 posts are every candidate I found between November 23 and December 26, 2026 (Pacific days):
      1,994 from Hacker News, 1,267 from Bluesky, 772 GitHub issues, 751 from X and 689 from Reddit. Hacker
      News comes from the public Algolia API and covers every story and comment naming one of the four model
      families, filtered to refusal wording. GitHub comes from its search API for the{" "}
      <code>anthropics/claude-code</code> and <code>openai/codex</code> trackers. X, Reddit and Bluesky were
      searched by phrase and date, with more phrases about Claude than about OpenAI, so don't compare the
      companies on those. Duplicates were removed.
    </p>
    <p>
      Claude Sonnet 5.6 sorted each post into first-hand report, secondhand, opinion or not relevant, and
      tagged the company, topic and type of task. It read the first 750 to 850 characters of long posts, which
      affects most GitHub issues. GPT-6.3 Astra graded a random 300 blind. They agreed on first-hand or not
      95% of the time. On the 104 posts both called first-hand, they agreed on topic 86% of the time and on
      the type of task 75%, so I don't lean on that last one. The family-tree and game cases were each read
      again individually. One person who posted on two sites is counted once. A game case had to be an
      automatic block while building, modding, porting or testing a game or an emulator.
    </p>
    <p>
      The August–December charts use a fixed text search on issue titles and bodies. Against the graded
      issues, 95% of what it finds for Claude Code is a real report and 98% for Codex. It misses 39% and 29%
      of them, so read the charts for direction. The week of December 21 has six days in both charts.
    </p>
    <p>
      Claude's daily score comes from the regular LLM Vibes pipeline (
      <a href="/research/how-llm-vibes-classifies-sentiment">full method</a>). Its classifier changed on
      December 21, after the low point described above. Point counts and quotes were read on December 27.
    </p>
    <p>
      Download <a href={`${DATA_DIR}/reports.csv`}>1,883 first-hand reports with links and labels</a>, the{" "}
      <a href={`${DATA_DIR}/counts.csv`}>counts by company, source and period</a>, the{" "}
      <a href={`${DATA_DIR}/github-weekly.csv`}>weekly GitHub numbers</a> and the{" "}
      <a href={`${DATA_DIR}/data.csv`}>daily scores</a>, or{" "}
      <ExternalLink href="https://github.com/dkships/llm-moods">fork the pipeline on GitHub</ExternalLink>.
    </p>

    <AuthorBio />
  </>
);

export default RefusalsBody;
