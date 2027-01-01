import { describe, expect, it } from "vitest";

import { RANKINGS_SNAPSHOT } from "@/data/rankings-snapshot";
import { getModelLaunches, VENDOR_EVENTS } from "@/data/vendor-events";

// The seed rows are the product here: a wrong date counts posts from before a
// launch, and a loose pattern counts posts about another model.
const FIRST_LAUNCH = "2026-09-01";
const SEED_INSERT = "INSERT INTO public.model_versions";
const SEED_ROW = /\('(claude|chatgpt|gemini|grok)',\s+'([^']+)',\s+'([^']+)',\s+'(\d{4}-\d{2}-\d{2})'\)/g;

interface Seed {
  slug: string;
  label: string;
  pattern: RegExp;
  releasedOn: string;
}

// Rows come from every migration, in the order they run, because a later launch
// gets its own file. The last row for a version wins, as its upsert does.
function readSeeds(migrations: Record<string, string>): Seed[] {
  const seeds = new Map<string, Seed>();
  for (const name of Object.keys(migrations).sort()) {
    if (!migrations[name].includes(SEED_INSERT)) {
      continue;
    }
    for (const [, slug, label, pattern, releasedOn] of migrations[name].matchAll(SEED_ROW)) {
      // \y is Postgres for a word edge; the patterns otherwise read the same in both.
      seeds.set(label, { slug, label, pattern: new RegExp(pattern.replace(/\\y/g, "\\b")), releasedOn });
    }
  }
  return [...seeds.values()];
}

const MIGRATIONS = import.meta.glob<string>("../../supabase/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});
const seeds = readSeeds(MIGRATIONS);

function versionsNamed(slug: string, text: string): string[] {
  const body = text.toLowerCase();
  return seeds.filter((seed) => seed.slug === slug && seed.pattern.test(body)).map((seed) => seed.label);
}

describe("launch entries", () => {
  const launches = VENDOR_EVENTS.filter(
    (event) => event.eventType === "model_launch" && event.eventDate >= FIRST_LAUNCH,
  );

  it("name their models and say who can use them", () => {
    expect(launches.length).toBeGreaterThan(0);
    for (const launch of launches) {
      expect(launch.models?.length, launch.id).toBeGreaterThan(0);
      expect(["open", "limited"], launch.id).toContain(launch.access);
    }
  });

  it("spell a model the way the rankings do", () => {
    const spelling = (name: string) => name.toLowerCase().replace(/[^a-z0-9.]/g, "");
    const ranked = new Map<string, string>();
    for (const { readings } of RANKINGS_SNAPSHOT) {
      for (const { model } of readings) {
        ranked.set(spelling(model), model);
      }
    }

    const named = launches.flatMap((launch) => launch.models ?? []);
    for (const model of named) {
      expect(ranked.get(spelling(model)) ?? model).toBe(model);
    }
  });

  it("let a general release replace the preview before it", () => {
    const carbon = getModelLaunches().filter((launch) => launch.model === "Gemini 4 Carbon");
    expect(carbon).toEqual([
      { model: "Gemini 4 Carbon", vendor: "google", modelSlug: "gemini", launchedOn: "2026-11-10", access: "open" },
    ]);
  });

  it("keep one row per model, newest first", () => {
    const models = getModelLaunches();
    expect(new Set(models.map((launch) => launch.model)).size).toBe(models.length);
    const dates = models.map((launch) => launch.launchedOn);
    expect(dates).toEqual([...dates].sort().reverse());
  });
});

describe("model_versions seed", () => {
  it("reads rows a later migration adds or changes", () => {
    const later = readSeeds({
      "20270112000000_next.sql": `${SEED_INSERT} (model_slug, label, pattern, released_on) VALUES
        ('claude', 'Claude Haiku 5.6', '\\yhaiku[ -]?5\\.6\\y', '2027-01-12'),
        ('claude', 'Claude Opus 5.6', '\\yopus[ -]?5\\.6\\y', '2026-12-22')`,
      "20270101212000_version_sentiment.sql": MIGRATIONS[
        "../../supabase/migrations/20270101212000_version_sentiment.sql"
      ],
    });

    const released = new Map(later.map((seed) => [seed.label, seed.releasedOn]));
    expect(released.get("Claude Haiku 5.6")).toBe("2027-01-12");
    expect(released.get("Claude Opus 5.6")).toBe("2026-12-22");
    expect(released.get("Grok 4.7")).toBe("2026-09-21");
  });

  it("covers every model launched since September, on the same date", () => {
    const launches = getModelLaunches().filter((launch) => launch.launchedOn >= FIRST_LAUNCH);
    const launched = launches.map(({ model, modelSlug, launchedOn }) => [model, modelSlug, launchedOn]);
    const seeded = seeds.map(({ label, slug, releasedOn }) => [label, slug, releasedOn]);
    expect(seeded.sort()).toEqual(launched.sort());
  });

  it("recognises the ways people write a version", () => {
    expect(versionsNamed("claude", "Opus5.6 is fast")).toEqual(["Claude Opus 5.6"]);
    expect(versionsNamed("claude", "claude-opus-5.5 in Cursor")).toEqual(["Claude Opus 5.5"]);
    expect(versionsNamed("chatgpt", "Astra 6.3 is great")).toEqual(["GPT-6.3 Astra"]);
    expect(versionsNamed("chatgpt", "ChatGPT 6.3 Astra")).toEqual(["GPT-6.3 Astra"]);
    expect(versionsNamed("chatgpt", "gpt-6.3 dropped")).toEqual(["GPT-6.3 Astra"]);
    expect(versionsNamed("chatgpt", "GPT-6 Sol")).toEqual(["GPT-6 Sol"]);
    expect(versionsNamed("gemini", "Neon is my daily driver")).toEqual(["Gemini 4 Neon"]);
    expect(versionsNamed("gemini", "gemini-4-neon high")).toEqual(["Gemini 4 Neon"]);
    expect(versionsNamed("grok", "Grok 5 is here")).toEqual(["Grok 5"]);
  });

  it("does not guess when the version is unclear or is another model", () => {
    expect(versionsNamed("claude", "Opus 5 was better")).toEqual([]);
    expect(versionsNamed("chatgpt", "GPT-6.3 Sol leaked")).toEqual([]);
    expect(versionsNamed("chatgpt", "GPT-6.2 feels slow")).toEqual([]); // Astra or Sol
    expect(versionsNamed("chatgpt", "Astra is down")).toEqual([]);
    expect(versionsNamed("gemini", "Neon 2 spotted")).toEqual([]);
    expect(versionsNamed("gemini", "Gemini Neon Next spotted")).toEqual([]);
    expect(versionsNamed("grok", "Grok 5.1 soon")).toEqual([]);
  });
});
