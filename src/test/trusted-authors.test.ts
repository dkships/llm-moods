import { describe, expect, it } from "vitest";

import { matchModels, meetsMinLength, type KeywordEntry } from "../../supabase/functions/_shared/utils";
import {
  matchTrustedPost,
  trustedAuthorSet,
} from "../../supabase/functions/_shared/trusted-authors";
import { rumorPostHeader } from "../../supabase/functions/_shared/rumor-extract";

const KEYWORDS: KeywordEntry[] = [
  { keyword: "astra", tier: "ambiguous", context_words: "openai,chatgpt,gpt,altman", model_slug: "chatgpt" },
  { keyword: "fable 5", tier: "high", context_words: null, model_slug: "claude" },
  { keyword: "gemini", tier: "ambiguous", context_words: "ai,google,model,llm,chatbot", model_slug: "gemini" },
];

describe("trusted authors", () => {
  it("normalizes configured handles", () => {
    const trusted = trustedAuthorSet(["@IcedRitual", " ", "other_one"]);
    expect(trusted.has("icedritual")).toBe(true);
    expect(trusted.has("other_one")).toBe(true);
    expect(trusted.size).toBe(2);
  });

  it("attributes a codename with no context word, which the normal match drops", () => {
    const post = "6.3-Astra today :)";
    expect(meetsMinLength(post, "")).toBe(false);
    expect(matchModels(post, KEYWORDS)).toEqual([]);
    expect(matchTrustedPost(post, KEYWORDS)).toEqual(["chatgpt"]);
    expect(matchTrustedPost("6.2-Astra and 6.2-Sol today :)", KEYWORDS)).toEqual(["chatgpt"]);
    expect(matchTrustedPost("Fable 5.2 launching in 35 minutes. You heard it from me first :)", KEYWORDS)).toEqual(["claude"]);
  });

  it("still needs a model keyword", () => {
    expect(matchTrustedPost("breathe, it'll be out in less than an hour :)", KEYWORDS)).toEqual([]);
  });
});

describe("rumorPostHeader", () => {
  it("tells the extractor when the author is a tracked leaker", () => {
    expect(rumorPostHeader(0, "twitter", "2026-12-11T09:42:15Z", "tracked_leaker"))
      .toBe("POST 0 [twitter, 2026-12-11T09:42:15Z, author: vetted leaker]");
  });

  it("leaves every other post as it was", () => {
    expect(rumorPostHeader(3, "reddit", null, "unknown")).toBe("POST 3 [reddit, unknown date]");
  });
});
