import { describe, expect, it } from "vitest";

import { matchModels, type KeywordEntry } from "../../supabase/functions/_shared/utils";
import migration from "../../supabase/migrations/20270101215000_gemini_keywords.sql?raw";

const HIGH_ROW = /SELECT m\.id, '([a-z-]+)', 'high'/g;
const BARE_ROWS = /'ambiguous', '([a-z,]+)'\nFROM \(VALUES ([^\n]+)\) AS k \(keyword\)/;
const ANTIGRAVITY_ROW = /'antigravity', 'ambiguous', '([a-z,]+)'/;

// Read from the migration, so the test checks the rows that go live.
function readRows(): KeywordEntry[] {
  const high = [...migration.matchAll(HIGH_ROW)].map(([, keyword]) => ({
    keyword,
    tier: "high",
    context_words: null,
    model_slug: "gemini",
  }));

  const [, bareContext, bareValues] = migration.match(BARE_ROWS) ?? [];
  const bare = [...bareValues.matchAll(/'([a-z]+)'/g)].map(([, keyword]) => ({
    keyword,
    tier: "ambiguous",
    context_words: bareContext,
    model_slug: "gemini",
  }));

  const [, antigravityContext] = migration.match(ANTIGRAVITY_ROW) ?? [];
  const antigravity = {
    keyword: "antigravity",
    tier: "ambiguous",
    context_words: antigravityContext,
    model_slug: "gemini",
  };

  return [...high, ...bare, antigravity];
}

const rows = readRows();

describe("Gemini product keywords", () => {
  it("reads all four rows", () => {
    expect(rows.map((row) => row.keyword)).toEqual([
      "gemini-neon", "neon", "agy", "antigravity",
    ]);
  });

  it("matches product names however they are spaced", () => {
    expect(matchModels("gemini neon was nerfed 7 days ago", rows)).toEqual(["gemini"]);
    expect(matchModels("Gemini-Neon on high", rows)).toEqual(["gemini"]);
  });

  it("needs an AI name next to the everyday words", () => {
    expect(matchModels("Neon is good enough, no more Claude for me", rows)).toEqual(["gemini"]);
    expect(matchModels("agy burned my weekly quota, Codex never does", rows)).toEqual(["gemini"]);
    expect(matchModels("Antigravity closed the gap with Claude", rows)).toEqual(["gemini"]);
    expect(matchModels("Neon lights over Tokyo", rows)).toEqual([]);
    expect(matchModels("An antigravity ride at the fair", rows)).toEqual([]);
  });

  it("leaves Grok's keywords for the January re-measure", () => {
    expect(migration).not.toMatch(/'grok/);
  });

  it("ends the r/OpenAI trial and touches no other subreddit", () => {
    const deletes = migration.match(/DELETE FROM public\.scraper_config[^;]*;/g) ?? [];
    expect(deletes).toHaveLength(1);
    expect(deletes[0]).toContain("value = 'https://www.reddit.com/r/OpenAI/new/'");
  });
});
