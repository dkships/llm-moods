// Which subreddits a Reddit run scrapes, and how many posts from each.
//
// The scraper reads each subreddit's 20 newest posts once a day. On a busy
// subreddit those 20 cover two or three hours, so the day's Reddit read came
// from one slice of the clock (measured 2026-12-10: r/ClaudeAI 2 h, r/ChatGPT
// 3 h, against 12 h on r/grok). A "split" subreddit spends the same daily
// posts over two runs twelve hours apart:
//
//   subreddit     primary run (04:00 UTC)   second run (16:00 UTC)
//   quiet         20 posts                  not scraped
//   split         10 posts                  10 posts
//
// The only added cost is the actor's start fee for each split subreddit.
//
// Zero-import and Deno-free so vitest can load it.

export type RedditRunSlot = "primary" | "second";

export interface SubredditQuota {
  sub: string;
  posts: number;
}

const SPLIT_RUNS_PER_DAY = 2;

export function planRedditRun(
  configuredSubs: string[],
  splitSubs: string[],
  maxPostsPerSub: number,
  slot: RedditRunSlot,
): SubredditQuota[] {
  const split = new Set(splitSubs.map((sub) => sub.toLowerCase()));
  const splitPosts = Math.ceil(maxPostsPerSub / SPLIT_RUNS_PER_DAY);
  const plan: SubredditQuota[] = [];

  for (const sub of configuredSubs) {
    const isSplit = split.has(sub.toLowerCase());
    if (slot === "second" && !isSplit) {
      continue;
    }
    plan.push({ sub, posts: isSplit ? splitPosts : maxPostsPerSub });
  }

  return plan;
}
