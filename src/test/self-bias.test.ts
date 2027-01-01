import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { fakeSupabase } from "./helpers/fake-supabase";

// Runs the whole edge function: Deno.serve is captured, supabase-js is faked
// and fetch is stubbed.
const SERVICE_ROLE_KEY = "service-role-key";
const CANDIDATE = "gpt-6.1-sol";
const ENV: Record<string, string> = {
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY,
  OPENAI_API_KEY: "ok",
  CLASSIFIER_MODEL: CANDIDATE,
};

let client: ReturnType<typeof fakeSupabase>;
let handler: (req: Request) => Promise<Response>;

vi.mock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => client }));

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("Deno", {
    env: { get: (name: string) => ENV[name] },
    serve: (h: typeof handler) => {
      handler = h;
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

// Old rows keep the raw "censorship"; new classifier output is stored under the
// merged name, "refusals". The same answer must count as a match.
it("agreement mode compares complaints under their current names", async () => {
  client = fakeSupabase((query) => (query.table === "scraped_posts"
    ? {
      data: [{
        id: "a",
        model_id: "m",
        title: "Claude blocked my question about history again",
        content: null,
        sentiment: "negative",
        complaint_category: "censorship",
        praise_category: null,
        confidence: 0.9,
        original_language: null,
        posted_at: new Date().toISOString(),
        models: { slug: "claude" },
      }],
    }
    : undefined));
  const answer = {
    post: 1,
    relevant: true,
    sentiment: "negative",
    complaint_category: "censorship",
    praise_category: null,
    confidence: 0.9,
    language: null,
    english_translation: null,
  };
  vi.stubGlobal("fetch", vi.fn(async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ results: [answer] }) } }] }))));

  await import("../../supabase/functions/check-gemini-self-bias/index");
  const res = await handler(new Request("https://project.supabase.co/functions/v1/check-gemini-self-bias", {
    method: "POST",
    headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "agreement", candidates: [CANDIDATE], sample_size: 8 }),
  }));

  const { reports } = await res.json();
  expect(reports[CANDIDATE]).toMatchObject({ sentiment_match_rate: 1, complaint_match_rate: 1 });
});
