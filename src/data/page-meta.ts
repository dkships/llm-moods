// Titles and descriptions that two places need: each page's useHead call and
// the route table in scripts/prerender-routes.ts. One copy, so they can't drift.
// JSX-free, and no path aliases, because the prerender script runs under Node.

export interface PageMeta {
  title: string;
  description: string;
}

// index.html holds the same title and description for the first paint of "/".
export const HOME_META: PageMeta = {
  title: "LLM Vibes — Is your AI having a bad day?",
  description:
    "A daily 0–100 score for how people feel about Claude, ChatGPT, Gemini, and Grok, based on public posts and reviews. Updated throughout the day.",
};

export const RANKINGS_META: PageMeta = {
  title: "Top AI models by job and price — LLM Vibes",
  description:
    "Which AI model is best for web apps, agents, chat, and code, and what each one costs. Scores from Epoch, Arena, LiveBench, and Ship Sense, with a note when it's too close to call.",
};

export const DASHBOARD_META: PageMeta = {
  title: "What people say about each AI — LLM Vibes",
  description:
    "The latest sentiment scores for Claude, ChatGPT, Gemini, and Grok, what people like and complain about most, and recent posts.",
};

export const COMPARE_META: PageMeta = {
  title: "Compare AI models — LLM Vibes",
  description:
    "Compare Claude, ChatGPT, Gemini, and Grok two at a time: score, 30-day trend, top complaint, what people like most, and price.",
};

export function modelMeta(name: string): PageMeta {
  return {
    title: `Is ${name} having a bad week? Daily sentiment score — LLM Vibes`,
    description: `How people feel about ${name}, scored 0–100 each day from Reddit, Hacker News, X, and Bluesky posts and App Store reviews. See the trend, what people like and don't, and official incidents.`,
  };
}
