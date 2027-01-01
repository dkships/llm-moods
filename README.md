# LLM Vibes 🌊

Is your AI having a bad day? LLM Vibes scores how people feel about Claude, ChatGPT, Gemini, and Grok from 0 to 100 every day, based on public posts and reviews.

[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=white)](https://reactjs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Backend-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

<a href="https://llmvibes.ai">
  <img src="docs/dashboard-screenshot.gif" alt="LLM Vibes Dashboard" width="100%" />
</a>

## Why this exists

When a model seems worse than it did last week, it's hard to tell whether other people see it too. The evidence is scattered across Reddit, Hacker News, Bluesky, X, and App Store reviews.

LLM Vibes collects posts from those five sources, labels the sentiment of each one with an LLM, and gives every model a daily 0-100 score that refreshes through the day. It doesn't use surveys or votes.

## Features

- Dashboard with the latest score, top complaint, and most common topics for each of the 4 models
- Top models page: which model leads each of five jobs in public tests, which ones are too close to call, and the score you get at each price
- Model pages that compare the past week with the four before it and show what people like and dislike, sentiment by version, and official incidents
- Side-by-side comparison of any two models on sentiment, tests and price
- One plain topic for each positive or negative post: 14 complaints, such as refused requests, bad code and usage limits, and 10 kinds of praise
- Rumors page for unreleased models, with sources and unconfirmed community launch estimates
- Research articles with charts, many with a CSV download
- Keyword matching and an LLM relevance check to filter out off-topic posts
- English translations of non-English posts

## Data Sources

| Source | Method | Auth Required |
|--------|--------|--------------|
| Reddit | Apify (`harshmaur/reddit-scraper-pro`, HTML-parsing) | API token |
| Hacker News | Algolia Search API | None |
| Twitter/X | Apify (`apidojo/tweet-scraper`) | API token |
| Bluesky | AT Protocol search | App password |
| App Store reviews | Apple's iTunes RSS reviews feed | None |
| Mastodon | Public hashtag timelines (5 instances), unscheduled since Aug 2026 | None |
| GitHub issues | GitHub Issues API, unscheduled since Sep 2026 | None |

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18.3 + TypeScript 5.8 |
| Build | Vite 8 (SWC plugin) |
| Routing | React Router 7 (lazy-loaded pages) |
| UI | shadcn/ui (Radix + Tailwind CSS) |
| Charts | In-house SVG |
| State | TanStack React Query 5 |
| Backend | Supabase (PostgreSQL + Edge Functions) |
| Sentiment AI | GPT-6.1 Sol via the OpenAI API, with Gemini as a fallback (switch providers with `CLASSIFIER_MODEL`) |

## Getting Started

1. Clone the repo
   ```bash
   git clone https://github.com/dkships/llm-moods.git
   cd llm-moods
   ```
2. Install dependencies
   ```bash
   npm install
   ```
3. Start the dev server
   ```bash
   npm run dev
   ```

> **Note:** The scraping edge functions run on Supabase and require their own setup with secrets for API keys (Bluesky, Apify, etc). See `supabase/functions/` for details.

## Project Structure

```
src/
├── components/     # React components (model cards, charts, chatter feed)
├── hooks/          # React Query hooks for data fetching
├── pages/          # Route pages (landing, dashboard, model detail, research)
├── lib/            # Utilities, constants, sentiment scale
└── integrations/   # Supabase client config (auto-generated types)

supabase/
├── functions/      # 21 Deno edge functions (6 active scrapers + utilities)
└── migrations/     # Database schema migrations
```

## Contributing

Contributions welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for setup instructions, contribution ideas, and guidelines for adding new scrapers or models.

## License

[MIT](LICENSE)

## Author

Built by [David Kelly](https://dmkthinks.org)
