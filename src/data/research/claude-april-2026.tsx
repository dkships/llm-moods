/**
 * Body component for /research/claude-april-2026.
 * Hand-ported from markdown to JSX. EmbeddedModelChart renders inline.
 * Footnote uses a sup link to a #note-1 anchor at the end.
 */

import EmbeddedModelChart from "@/components/research/EmbeddedModelChart";
import AuthorBio from "@/components/research/AuthorBio";
import PullQuote from "@/components/research/PullQuote";
import StatCallout from "@/components/research/StatCallout";
import ResearchTableFrame from "@/components/research/ResearchTableFrame";

const ExternalLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

const ClaudeApril2026Body = () => (
  <>
    <h2 id="the-28-day-gap">The 28-day gap</h2>
    <p>
      On March 26, 2026, a Bluesky user posted: “Restart session, clear conversations, clear claude md, give it
      specific skill and working examples and it's dumb af. Feels like sonnet 3.5 wtf…”{" "}
      <ExternalLink href="https://bsky.app/profile/tetrac-official.bsky.social/post/3mhxg72ka722t">
        That post
      </ExternalLink>{" "}
      went up on the date Anthropic later gave for a thinking-cache regression in Claude Sonnet 4.6 and Opus
      4.6. Anthropic{" "}
      <ExternalLink href="https://www.anthropic.com/engineering/april-23-postmortem">
        confirmed the bug 28 days later
      </ExternalLink>
      , on April 23. Claude's score had already dropped 20 points by March 27. I read that as catching the bug
      on day zero. When I <a href="#did-we-catch-the-forgetting">checked again in December</a>, the score drop
      held up and the day-zero claim didn't.
    </p>
    

    <StatCallout
      stats={[
        { value: "20 points", label: "Claude's daily score, six-day average before March 26 (58) → March 27 (38)" },
        { value: "28 days", label: "Until Anthropic confirmed the bug" },
      ]}
    />

    <EmbeddedModelChart modelSlug="claude" startDate="2026-03-10" endDate="2026-04-25" />
    <p className="mt-2 text-sm text-text-tertiary">
      <em>
        Claude's daily sentiment score, March 10 through April 25, 2026 (the publication window). Shaded bands
        are Anthropic's three confirmed bug windows from the April 23 postmortem. The amber line marks March
        27, the user-visible inflection day.
      </em>
    </p>

    <h2 id="the-match-up">The match-up</h2>
    <p>
      Anthropic's{" "}
      <ExternalLink href="https://www.anthropic.com/engineering/april-23-postmortem">
        April 23 engineering postmortem
      </ExternalLink>{" "}
      named three bugs running March 4 – April 20. The LLM Vibes classifier had already tagged complaints for
      all three.
    </p>
    <ResearchTableFrame label="Anthropic confirmed bugs matched to LLM Vibes complaint categories">
      <table className="w-full">
        <caption className="sr-only">
          Anthropic's three confirmed bugs from the April 23 postmortem matched to LLM Vibes complaint
          categories.
        </caption>
        <thead>
          <tr>
            <th scope="col">Bug</th>
            <th scope="col" className="whitespace-nowrap">Anthropic window</th>
            <th scope="col">Stated symptom</th>
            <th scope="col">LLM Vibes complaint tag</th>
            <th scope="col" className="whitespace-nowrap">First captured signal</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Reasoning default high → medium</td>
            <td className="whitespace-nowrap">Mar 4 – Apr 7</td>
            <td>“Less intelligent”</td>
            <td>
              <code>reasoning</code>, <code>general_drop</code>
            </td>
            <td>Mar 8 onward (volume gap before)</td>
          </tr>
          <tr>
            <td>Thinking-cache dropped every turn</td>
            <td className="whitespace-nowrap">Mar 26 – Apr 10</td>
            <td>“Forgetful, repetitive, odd tool choices; usage limits drained faster”</td>
            <td>
              <code>context_window</code>, <code>lazy_responses</code>, <code>general_drop</code>
            </td>
            <td className="whitespace-nowrap">
              None I can confirm
            </td>
          </tr>
          <tr>
            <td>≤25-word verbosity system prompt</td>
            <td className="whitespace-nowrap">Apr 16 – Apr 20</td>
            <td>~3% coding-quality drop</td>
            <td>
              <code>coding_quality</code>, <code>general_drop</code>
            </td>
            <td className="whitespace-nowrap">Apr 16, same-day</td>
          </tr>
        </tbody>
      </table>
    </ResearchTableFrame>
    <p>
      Press coverage (VentureBeat, Fortune, Simon Willison, The Register, The Decoder) landed
      between April 13 and April 24. The cache bug looked like the clearest match. Anthropic listed faster
      usage-limit drain as a symptom, and in the second quote below a user describes it on March 27. Anthropic
      had also cut session limits at peak hours that week, so the drain has a second explanation.
    </p>

    <h2 id="the-receipts">Three posts from the first four days</h2>
    <p>
      All three are rows in the <code>scraped_posts</code> table, posted between March 26 and March 29.
    </p>
    <PullQuote
      text="Restart session, clear conversations, clear claude md, give it specific skill and working examples and it's dumb af. Feels like sonnet 3.5 wtf…"
      handle="@tetrac-official"
      platform="Bluesky"
      timestamp="2026-03-26 10:42 UTC"
      href="https://bsky.app/profile/tetrac-official.bsky.social/post/3mhxg72ka722t"
      archivedHref="https://web.archive.org/web/2026/https://bsky.app/profile/tetrac-official.bsky.social/post/3mhxg72ka722t"
    />
    <PullQuote
      text="I just experienced something weird, and I'm not sure if it's been like this the entire time or just a bug. I was having a long session with Claude Code, probably consumed about 80% of the 1M tokens (haven't paying attention), I've reached 90% of the 5h tokens usage limit, and then, the 5h window has ended, and right when the next window started, I noticed that it jumps straight to 27% usage..."
      handle="r/ClaudeAI"
      platform="Reddit"
      timestamp="2026-03-27 21:36 UTC"
      href="https://www.reddit.com/r/ClaudeAI/comments/1s5hfa4/27_of_the_5hour_tokens_usage_consumed_in_an/"
    />
    <PullQuote
      text="Paying for Claude Max 20x and the token limits still tank mid-session on heavy coding work. If you're selling a premium tier for power users, actually build for power users. …"
      handle="@mkalkere"
      platform="X"
      timestamp="2026-03-29 23:55 UTC"
      href="https://x.com/mkalkere/status/2038404677000216624"
      archivedHref="https://web.archive.org/web/2026/https://x.com/mkalkere/status/2038404677000216624"
    />
    <p>
      The first quote went up at 3:42 a.m. Pacific on March 26 and compares Claude to a model two generations
      old. It almost certainly came before the bug. The classifier tagged it <code>general_drop</code> and{" "}
      <code>lazy_responses</code>. Anthropic's postmortem later described the cache bug's symptoms as
      “forgetfulness, repetition, and odd tool choices.”
    </p>
    <p>
      The second looks like the token-drain symptom from the postmortem. A jump to 27% right at the window
      rollover is the kind of usage drain Anthropic later attributed to the cache bug. I can't show that this
      user hit it. The third comes from a Max 20x subscriber three days in.
      It's one post, two weeks before the first press coverage on April 13.
    </p>

    <h2 id="what-we-got-right">What the data got right</h2>
    <p>
      The score moved. Over the six days before Anthropic's date for the bug (March 20–25), Claude's daily
      score averaged 58. On March 26 it was 48, and on March 27 it
      was 38.
    </p>
    <p>
      The highest day in the run-up, a 70 on March 24, was followed by a 55 on March 25, the day before the
      bug shipped. So some of the fall from the peak is ordinary day-to-day swing, and I'm counting the 20
      points from the six-day average instead.
    </p>
    <p>
      The other three models help here. During the cache-bug window (March 26 – April 10), Claude averaged
      47.6, down about 11 points from its six days before. ChatGPT went the other way, from 25.5 to 32.0.
      Grok was flat (33.5 to 34.6). Gemini slipped from 46.2 to 38.4, on about a third of Claude's post
      volume. Claude was the only well-covered model that fell. I think that's the strongest evidence
      the problem was Claude's and not a bad news week for every model. It doesn't separate the cache bug from
      the lower reasoning default or the limit cut, which were live in the same weeks.
    </p>
    <p>
      After the fix on April 10, Claude's score dropped again, to an average of 36 for April 11–15, while
      ChatGPT rose to 46. Then Claude recovered to the high 40s (48.8 for April 16–20).
    </p>

    <h2 id="what-we-got-wrong">What the data got wrong</h2>
    <p>
      Four things, in order of how much they undercut the dashboard.
    </p>
    <p>
      The April 11–15 trough (single-day low of 29, window average 36, the lowest stretch on Claude's chart
      with real post volume) landed <em>after</em> Anthropic fixed the cache bug on April 10 and{" "}
      <em>before</em> the verbosity-prompt bug on April 16. My read is that this window is an echo of the
      press cycle and not a hidden bug. The Register published on April 13, VentureBeat and Hacker News
      followed, and the scrapers captured the resulting wave of “Claude is broken” posts. Many of those came
      from users whose actual issues had already been fixed. So the lowest score landed on the wrong week.
    </p>
    <p>
      The “before” is only six days. LLM Vibes started scraping on March 8, ran on manual triggers until an
      hourly schedule landed on April 22, and didn't collect steady daily volume for Claude until March 20.
      That was six days before the cache bug shipped. An earlier version of this article compared the bug
      window against a “February baseline.” Those February rows were placeholder data from the app's first
      build, not scraped posts. I've removed every number that depended on them, and the downloadable
      dataset now starts on March 8.
    </p>
    <p>
      The score is all of Claude. The postmortem says the bugs affected Claude Code, the Agent SDK and
      Cowork, and that the API was not impacted. The first quote above is about Claude in general, not Claude
      Code. I split the same window by product surface in{" "}
      <a href="/research/surface-segmentation-march-may-2026">a later piece</a>.
    </p>
    <p>
      The classifier came from one of the tracked labs. When these posts were scored, sentiment ran through
      a Google Gemini Flash model, classifying posts about Gemini alongside Claude, ChatGPT and
      Grok.<sup id="ref-1"><a href="#note-1" className="inline-flex min-h-6 min-w-6 items-center justify-center" aria-label="[1] See footnote 1">[1]</a></sup>{" "}
      The classifier could have favored Gemini.
    </p>

    <h2 id="did-we-catch-the-forgetting">Did the data catch the forgetting?</h2>
    <p>
      On December 21, Boris Cherny, who started the Claude Code team,{" "}
      <ExternalLink href="https://borischerny.com/ai/2026/12/21/software-singularity.html">
        wrote about the cache bug
      </ExternalLink>{" "}
      from his side: “In March I shipped a bug that made Claude forgetful for two weeks, a change that made it
      past every human and automated check we had. When we replayed the review afterward with all of the code
      in view, Opus 4.6 still missed it, and Opus 4.7, released ten weeks later, caught it.”
    </p>
    <p>
      Opus 4.7 came out on April 16, six days after the fix. While the bug was live, that left users. So on
      December 27 I went back to see whether they had described it.
    </p>
    <p>
      My own copy of the March posts is gone, because the database keeps 90 days. I searched public archives
      instead, comparing the 16 days before March 26 with the 16 days from March 26 to April 10.
    </p>
    <ResearchTableFrame label="Complaints about Claude forgetting and usage limits, before and during the cache bug">
      <table className="w-full">
        <caption className="sr-only">
          Posts about Claude forgetting and about usage limits in the 16 days before March 26, 2026 and the 16
          days from March 26 to April 10.
        </caption>
        <thead>
          <tr>
            <th scope="col">What I counted</th>
            <th scope="col" className="whitespace-nowrap">Mar 10 – 25</th>
            <th scope="col" className="whitespace-nowrap">Mar 26 – Apr 10</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Forgetting words, Hacker News comments mentioning Claude</td>
            <td>7 of 3,728</td>
            <td>9 of 4,524</td>
          </tr>
          <tr>
            <td>Forgetting words, Bluesky posts naming Claude Code</td>
            <td>4 of 6,741</td>
            <td>3 of 9,022</td>
          </tr>
          <tr>
            <td>First-hand complaints that Claude forgets, X search</td>
            <td>10</td>
            <td>4</td>
          </tr>
          <tr>
            <td>First-hand complaints that Claude forgets, r/ClaudeCode search</td>
            <td>2</td>
            <td>5</td>
          </tr>
          <tr>
            <td>Usage-limit words, Hacker News</td>
            <td>1.8%</td>
            <td>2.5%</td>
          </tr>
          <tr>
            <td>Usage-limit words, Bluesky</td>
            <td>0.8%</td>
            <td>1.4%</td>
          </tr>
        </tbody>
      </table>
    </ResearchTableFrame>
    <p>
      Complaints about forgetting didn't clearly rise. On X, most posts about Claude forgetting things were ads
      for memory plugins, before the bug and during it. One{" "}
      <ExternalLink href="https://www.reddit.com/r/ClaudeCode/comments/1sb224h/">
        r/ClaudeCode post from April 2
      </ExternalLink>{" "}
      does sound like the bug: “Is anyone else's Claude Sonnet 4.6 (or similar) acting really forgetful?” I
      wouldn't have picked it out at the time.
    </p>
    <p>
      Complaints about usage limits did rise, and Anthropic says the bug drained limits faster. But Anthropic
      also{" "}
      <ExternalLink href="https://www.theregister.com/2026/03/26/anthropic_tweaks_usage_limits">
        cut session limits during peak hours
      </ExternalLink>{" "}
      that same week, so I can't credit the rise to the bug.
    </p>
    <p>
      The timing is off too. I looked inside the Claude Code packages published on npm. The one-hour idle check
      and the setting that keeps only the last turn of thinking first appear in version 2.1.86, published March
      27 at 1:30 p.m. Pacific. Neither is in 2.1.85, from March 26. Anthropic dates the change to March 26, and I
      can't see everything it shipped that day. If the npm package is how users got the bug, the first quote in
      this article came before it, and so did the score's fall to 48 on March 26.
    </p>
    <p>
      So the score showed that something was wrong with Claude, and it stayed about 10 points down while the bug
      was live. It couldn't say what was wrong. Anthropic had the same trouble from the inside: its postmortem
      says the early reports were “challenging to distinguish from normal variation in user feedback at first.”
    </p>

    <h2 id="what-this-changes">What this changes</h2>
    <p>
      Third-party status pages and monitoring tools (StatusGator, Downdetector, Datadog's third-party
      monitors) exist because vendor-published uptime numbers turned out to be a conflict of interest.
      Frontier-model quality is now in roughly the same position. Anthropic published its postmortem 28 days
      after its date for the bug, and Claude's public score had been down for nearly all of that time.
    </p>
    <p>
      For a frontier-model team, an outside signal is useful even when the score is noisy, because it comes
      from somewhere other than the lab. Internal evals measure what the model can do on curated tasks.
      Public grumbling tells you how people feel once they use it for their own work. If the two disagree
      for a week, I'd treat that as a bug report.
    </p>
    <p>
      LLM Vibes is one imperfect outside source. I'd like to see more of them, built by other people.
    </p>

    <h2 id="methodology">Methodology</h2>
    <p>
      During this article's window, LLM Vibes scraped posts about four LLM models (Claude, ChatGPT, Gemini, Grok) across five social platforms:
      Reddit (Apify), Hacker News (Algolia API), Bluesky (AT Protocol), Twitter/X (Apify), and Mastodon (5
      instances). The scrapers ran on manual triggers until April 22, which is why some days are thin, and
      the scoring pipeline aggregated a daily 0–100 score per model.
    </p>
    <p>
      Each post was classified for sentiment and complaint category by a Gemini Flash model, in batches.
      Multi-model posts used a per-model targeted prompt so a sentence like “Claude fixed what Gemini broke”
      scored correctly for each model. The daily score was volume-weighted negative-vs-positive on a 0–100
      scale. The pipeline has changed since; the{" "}
      <a href="/research/how-llm-vibes-classifies-sentiment">methodology page</a> describes the current one.
    </p>
    <p>
      The numbers in this article come from the <code>vibes_scores</code> table as it stands today, and the{" "}
      <a href="/research/claude-april-2026/data.csv">downloadable dataset</a> is the same rows, March 8 –
      April 24. Window figures are plain averages of the daily scores. Quoted text is verbatim, with cuts
      marked. The full data analysis lives in the{" "}
      <ExternalLink href="https://github.com/dkships/llm-moods">public repository</ExternalLink> under{" "}
      <code>docs/claude-april-2026-degradation-analysis.md</code>, and the internal retrospective is at{" "}
      <code>docs/llm-vibes-retrospective-april-2026.md</code>.
    </p>
    <p>
      The December check used every Hacker News comment containing “Claude” and every Bluesky post containing
      “Claude Code” that their search APIs returned, with mirror accounts and repeated posts removed, matched
      against one list of phrases for forgetting and one for usage limits. The X and Reddit rows come from
      keyword searches (“forgets,” “forgetting,” “forgetful” and “amnesia” on X, “forgetting” and “forgetful” on
      Reddit). I read the matches and kept first-hand complaints. Those counts are small, and the searches may have missed posts.
    </p>

    <h2 id="what-you-can-do-next">What you can do next</h2>
    <p>
      See the <a href="/model/claude">live Claude chart</a> for current sentiment. The Anthropic bug windows
      from this article are marked as shaded bands on the embedded charts above.
    </p>
    <p>
      <ExternalLink href="https://github.com/dkships/llm-moods">Read or fork the source on GitHub</ExternalLink>.
      The classifier prompt, the scraper config, and the anomaly-detection logic are all in{" "}
      <code>supabase/functions/_shared/</code>.
    </p>
    <p>
      The comparison that mattered here was Claude against the other three models over the same days. The
      dashboard still doesn't show that as its own number, and it should.
    </p>

    <h2 id="notes">Notes</h2>
    <p id="note-1" className="scroll-mt-24 text-sm text-text-secondary">
      <a
        href="#ref-1"
        className="inline-flex min-h-6 min-w-6 items-center justify-center font-bold no-underline hover:underline"
        aria-label="[1] Back to reference 1"
      >
        [1]
      </a>{" "}
      When this article's posts were scored, a Gemini Flash model did the
      classification, and Gemini is one of the four tracked models, so the risk ran toward favoring Gemini.
      In April 2026 I reran a sample of labels through Claude Sonnet 4.6 and the two graders agreed on
      sentiment about 92% of the time. That suggests the grader's vendor wasn't the main driver of the
      label. It doesn't prove neutrality. The production classifier has changed several times since.
    </p>

    <AuthorBio />
  </>
);

export default ClaudeApril2026Body;
