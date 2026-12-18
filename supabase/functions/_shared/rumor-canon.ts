// Canonicalization + frontier-filtering for the upcoming-model rumors radar.
// Deno-free and ZERO imports, so it bundles cleanly in BOTH the edge runtime
// (write-time, via `buildContribution` in rumor-rollup.ts) and the Vite
// frontend (display-time, via `useRumors`). Pure logic — unit-tested in
// `src/test/rumors.test.ts`.
//
// EPHEMERAL DATA: `FAMILY_ALIASES`, `COMPETITOR_DENY`, `NON_MODEL_DENY`, and
// `TRACKED_LEAKER_HANDLES` are refreshed each model cycle alongside the codename
// `model_keywords` rows. `releasedSetPrompt()` derives the extractor's released
// list from this catalog so the write path and display filter cannot drift.

export type TrackedFamily = "claude" | "chatgpt" | "gemini" | "grok";

export const TRACKED_FAMILIES: ReadonlySet<string> = new Set([
  "claude",
  "chatgpt",
  "gemini",
  "grok",
]);

export type SourceQuality =
  | "tracked_leaker"
  | "press_scoop"
  | "artifact_leak"
  | "prediction_market"
  | "press_echo"
  | "official"
  | "unknown";

export type RumorClaimMode =
  | "observed_signal"
  | "reported_information"
  | "inference"
  | "speculation";

export type RumorEvidenceKind =
  | "artifact"
  | "firsthand_access"
  | "named_source"
  | "official_hint"
  | "prediction_market"
  | "none";

export interface SourceQualityInput {
  url?: string | null;
  platform?: string | null;
  handle?: string | null;
  snippet?: string | null;
  posted_at?: string | null;
  quotedStatusId?: string | null;
  source_quality?: string | null;
  claim_mode?: RumorClaimMode | null;
  evidence_kind?: RumorEvidenceKind | null;
  claim_confidence?: number | null;
}

// Tracked leaker handles (lowercased, no @). Mirrors scraper_config X search
// terms and the old KNOWN_LEAKERS export in rumor-rollup.ts.
export const TRACKED_LEAKER_HANDLES: ReadonlySet<string> = new Set([
  "synthwavedd",
  "btibor91",
  "apples_jimmy",
  "testingcatalog",
  // TestingCatalog's Bluesky handle: the same outlet as the X account above.
  "testingcatalog.com",
  "m1astra",
  "lyraxana",
  // Posts a version and a day, hours before launch: Fable 5.2 (2026-11-09),
  // GPT-6.2 (11-17) and GPT-6.3 Astra (12-11), each checked against the post.
  "icedritual",
]);

// Security researchers and reverse engineers with a demonstrated primary-
// artifact track record. Their posts are labeled as artifact leaks rather than
// generic leaker reports so concrete app/API/source findings rank correctly.
// Empty since 2026-09-26: fried_rice went quiet and pankajkumar_dev mostly
// relays other leakers, so neither earned the tier.
export const ARTIFACT_LEAKER_HANDLES: ReadonlySet<string> = new Set([]);

const PRESS_SCOOP_HANDLES: ReadonlySet<string> = new Set([
  "axios",
  "semafor",
  "theinformation",
  "fortunemagazine",
  "alexeheath",
  "haydenfield",
]);

// Company accounts are authoritative for previews and release status. Keep
// celebrity/executive accounts in release-detect only when their posts need to
// retire a launch; this smaller set stays precise enough for rumor cards too.
export const OFFICIAL_VENDOR_HANDLES: ReadonlySet<string> = new Set([
  "openai",
  "openaidevs",
  "anthropicai",
  "anthropic",
  "claudeai",
  "googledeepmind",
  "googleai",
  "geminiapp",
  "xai",
  "grok",
]);

const VALID_SOURCE_QUALITIES: ReadonlySet<string> = new Set([
  "tracked_leaker",
  "press_scoop",
  "artifact_leak",
  "prediction_market",
  "press_echo",
  "official",
  "unknown",
]);

const OFFICIAL_DOMAINS = [
  "openai.com",
  "anthropic.com",
  "google.com",
  "google.dev",
  "googleblog.com",
  "deepmind.google",
  "x.ai",
];

const PREDICTION_MARKET_DOMAINS = [
  "polymarket.com",
  "kalshi.com",
  "manifold.markets",
];

const ARTIFACT_LEAK_DOMAINS = [
  "testingcatalog.com",
  "github.com",
  "huggingface.co",
  "lmarena.ai",
];

const PRESS_SCOOP_DOMAINS = [
  "axios.com",
  "semafor.com",
  "theinformation.com",
  "fortune.com",
];

const PRESS_ECHO_DOMAINS = [
  "androidauthority.com",
  "digg.com",
  "theverge.com",
  "techcrunch.com",
  "venturebeat.com",
  "windowscentral.com",
  "tomsguide.com",
  "9to5google.com",
  "neowin.net",
];

const SOURCE_QUALITY_LABELS: Record<SourceQuality, string> = {
  tracked_leaker: "tracked leaker",
  press_scoop: "reported scoop",
  artifact_leak: "artifact leak",
  prediction_market: "prediction market signal",
  press_echo: "press echo",
  official: "official status check",
  unknown: "community signal",
};

const SOURCE_QUALITY_RANK: Record<SourceQuality, number> = {
  official: 5,
  tracked_leaker: 4,
  press_scoop: 3,
  artifact_leak: 3,
  prediction_market: 2,
  press_echo: 1,
  unknown: 0,
};

export function normalizeSourceHandle(handle: string | null | undefined): string {
  return (handle ?? "").trim().replace(/^@/, "").toLowerCase();
}

/** Recover an account handle from the canonical X/Bluesky URL when old rows did not store one. */
export function sourceHandleFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const parts = parsed.pathname.split("/").filter(Boolean);
    if ((host === "x.com" || host === "twitter.com") && parts[1] === "status") {
      return normalizeSourceHandle(parts[0]) || null;
    }
    if (host === "bsky.app" && parts[0] === "profile" && parts[2] === "post") {
      return normalizeSourceHandle(parts[1]) || null;
    }
  } catch {
    // Invalid external URLs are already rendered as inert text by the frontend.
  }
  return null;
}

function normalizeSourceQuality(value: string | null | undefined): SourceQuality | null {
  const q = (value ?? "").trim().toLowerCase();
  return VALID_SOURCE_QUALITIES.has(q) ? (q as SourceQuality) : null;
}

function hostnameFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function hostMatches(host: string | null, domains: string[]): boolean {
  if (!host) return false;
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export function inferSourceQuality(source: SourceQualityInput): SourceQuality {
  const explicit = normalizeSourceQuality(source.source_quality);
  if (explicit && explicit !== "unknown") return explicit;

  const handle = normalizeSourceHandle(source.handle) || sourceHandleFromUrl(source.url) || "";
  if (TRACKED_LEAKER_HANDLES.has(handle)) return "tracked_leaker";
  if (ARTIFACT_LEAKER_HANDLES.has(handle)) return "artifact_leak";
  if (PRESS_SCOOP_HANDLES.has(handle)) return "press_scoop";
  if (OFFICIAL_VENDOR_HANDLES.has(handle)) return "official";

  const platform = (source.platform ?? "").toLowerCase();
  const host = hostnameFromUrl(source.url);
  if (hostMatches(host, OFFICIAL_DOMAINS) || platform === "official") return "official";
  if (hostMatches(host, PRESS_SCOOP_DOMAINS)) return "press_scoop";
  if (hostMatches(host, ARTIFACT_LEAK_DOMAINS) || platform === "github") return "artifact_leak";
  if (hostMatches(host, PREDICTION_MARKET_DOMAINS) || platform === "prediction_market") {
    return "prediction_market";
  }
  if (source.quotedStatusId || hostMatches(host, PRESS_ECHO_DOMAINS) || platform === "press") {
    return "press_echo";
  }

  return explicit ?? "unknown";
}

function sourcePostToken(source: SourceQualityInput): string | null {
  const platform = (source.platform ?? "unknown").trim().toLowerCase() || "unknown";
  if (!source.url) return null;
  try {
    const parsed = new URL(source.url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const parts = parsed.pathname.split("/").filter(Boolean);
    if ((host === "x.com" || host === "twitter.com") && parts[1] === "status" && parts[2]) {
      return `${platform}:post:${parts[2]}`;
    }
    if (host === "bsky.app" && parts[0] === "profile" && parts[2] === "post" && parts[3]) {
      return `${platform}:post:${parts[3]}`;
    }
  } catch {
    // Invalid URLs fall through to ordinary URL identity.
  }
  return null;
}

/** All identities that can prove two source rows share one origin. */
export function sourceIdentityTokens(source: SourceQualityInput): string[] {
  const platform = (source.platform ?? "unknown").trim().toLowerCase() || "unknown";
  const tokens = new Set<string>();
  const handle = normalizeSourceHandle(source.handle) || sourceHandleFromUrl(source.url);
  if (handle) tokens.add(`${platform}:account:${handle}`);
  const ownPost = sourcePostToken(source);
  if (ownPost) tokens.add(ownPost);
  if (source.quotedStatusId) {
    // Numeric status ids are X ids even when a Reddit/HN post links them.
    const quotedPlatform = /^\d+$/.test(source.quotedStatusId) ? "twitter" : platform;
    tokens.add(`${quotedPlatform}:post:${source.quotedStatusId}`);
  }

  const host = hostnameFromUrl(source.url);
  if (host && (platform === "web" || platform === "press" || platform === "official")) {
    tokens.add(`${platform}:domain:${host}`);
  }
  if (tokens.size === 0) tokens.add(`${platform}:url:${source.url ?? "unknown"}`);
  return [...tokens];
}

/** Primary stable identity for sets/logging; use dedupeRumorSources for full echo linking. */
export function sourceIdentityKey(source: SourceQualityInput): string {
  const tokens = sourceIdentityTokens(source);
  return tokens.find((token) => token.includes(":account:")) ??
    tokens.find((token) => token.includes(":domain:")) ??
    tokens[tokens.length - 1];
}

/**
 * Keep the first (caller-ranked) source from each connected origin component.
 * Account, own-post, and quoted-post tokens make both repeated authors and
 * multi-account quote echoes collapse correctly.
 */
export function dedupeRumorSources<T extends SourceQualityInput>(sources: T[]): T[] {
  const parent = sources.map((_source, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    while (parent[index] !== index) {
      const next = parent[index];
      parent[index] = root;
      index = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };
  const tokenOwner = new Map<string, number>();
  sources.forEach((source, index) => {
    for (const token of sourceIdentityTokens(source)) {
      const owner = tokenOwner.get(token);
      if (owner == null) tokenOwner.set(token, index);
      else union(index, owner);
    }
  });
  const firstByRoot = new Map<number, T>();
  sources.forEach((source, index) => {
    const root = find(index);
    if (!firstByRoot.has(root)) firstByRoot.set(root, source);
  });
  return [...firstByRoot.values()];
}

/** Only curated sources or a concrete observed artifact can open a one-source card. */
export function isVettedRumorSource(source: SourceQualityInput): boolean {
  const quality = inferSourceQuality(source);
  return (
    quality === "official" ||
    quality === "tracked_leaker" ||
    quality === "press_scoop" ||
    quality === "artifact_leak" ||
    (source.claim_mode === "observed_signal" && source.evidence_kind === "artifact")
  );
}

export function sourceQualityRank(source: SourceQuality | SourceQualityInput | null | undefined): number {
  if (!source) return 0;
  const quality = typeof source === "string" ? normalizeSourceQuality(source) ?? "unknown" : inferSourceQuality(source);
  return SOURCE_QUALITY_RANK[quality];
}

export function sourceQualityLabel(source: SourceQuality | SourceQualityInput | null | undefined): string {
  if (!source) return SOURCE_QUALITY_LABELS.unknown;
  const quality = typeof source === "string" ? normalizeSourceQuality(source) ?? "unknown" : inferSourceQuality(source);
  return SOURCE_QUALITY_LABELS[quality];
}

/** A post that coined, spotted or disputes one of a rumor's names. */
export interface RumorNameSource {
  handle: string;
  url: string;
}

/** What one name on a rumor card refers to, shown in the card's details. */
export interface RumorNameNote {
  name: string;
  note: string;
  sources: RumorNameSource[];
}

/** A canonical upcoming-version identity and the spellings that map to it. */
interface AliasEntry {
  key: string; // canonical version_key (already squashed)
  label: string | null; // canonical human label
  codename: string | null; // canonical codename
  aliases: string[]; // squashed spellings that resolve here
  released?: boolean; // true once shipped → retired from the radar (see isReleasedVersion)
  releasePrompt?: string; // released-set wording; omit on superseded snapshots
  releaseAliases?: string[]; // distinctive names safe to scan in GA announcement text
  releasedOn?: string; // YYYY-MM-DD ship date; retires "<Line>-Next"/"-new" placeholders seen before it
  // Never shipped, but a later release took its place: the key of that entry.
  // Retires from the radar like a release, yet stays out of the released-set
  // prompt and the release-line map, since the model itself never launched.
  overtakenBy?: string;
  // Also retire rows that carry only this entry's codename and no version label.
  // For a suffix reused across generations (Terra), which can't be an alias:
  // aliases match any codename part, so "GPT-6.2" + "Sol, Terra" would retire too.
  retiresBareCodename?: boolean;
  // Hand-checked explanations of the names people use for this rumor. Say so in
  // the note when a link between a name and the model is only a guess.
  nameNotes?: RumorNameNote[];
}

// Known upcoming versions whose codenames/labels are aliases of one model. The
// dominant live case: Claude's next-gen is discussed as Fable, Mythos, Fable 5,
// Mythos 5, and the compound "Mythos/Fable 5" — all one model. Add new entries
// (e.g. Gemini's "Orionmist") as they leak; leave a family empty when its
// versions are plain version numbers that `canonicalVersionKey` handles already.
// Set `released: true` once a version ships — `isReleasedVersion` derives its
// retire-list from these, so flipping the flag drops it from the radar.
const FAMILY_ALIASES: Record<TrackedFamily, AliasEntry[]> = {
  claude: [
    {
      key: "opus47",
      label: "Opus 4.7",
      codename: null,
      aliases: ["opus47", "claudeopus47"],
      released: true,
    },
    {
      key: "opus48",
      label: "Opus 4.8",
      codename: null,
      aliases: ["opus48", "claudeopus48"],
      released: true,
    },
    {
      key: "opus5",
      label: "Opus 5",
      codename: null,
      aliases: ["opus5", "claudeopus5"],
      released: true,
    },
    {
      key: "opus55",
      label: "Opus 5.5",
      codename: null,
      aliases: ["opus55", "claudeopus55"],
      released: true,
      releasePrompt: "Opus 5.5 and earlier",
      releasedOn: "2026-09-22",
    },
    {
      // "Opus-Next" is the stealth-test name leakers use for Opus 5.6. When 5.6
      // ships, drop the "next" aliases and codename, as for Sonnet 5.6 below.
      // "claude-nougat" is disputed (see its note): if it turns out to be the
      // old Opus 4.7 ID, move its aliases to the opus47 entry.
      key: "opus56",
      label: "Opus 5.6",
      codename: "Opus Next",
      aliases: [
        "opus56",
        "claudeopus56",
        "opusnext",
        "claudeopusnext",
        "nextopus",
        "nougat",
        "claudenougat",
        "nougateap",
        "claudenougateap",
      ],
      nameNotes: [
        {
          name: "Opus Next",
          note: "Testers' name for the model that some Opus 5.5 requests have reached since November 24. The 5.6 number is their guess.",
          sources: [
            { handle: "synthwavedd", url: "https://x.com/synthwavedd/status/2125018875217547382" },
            { handle: "legit_api", url: "https://x.com/legit_api/status/2125215156380557656" },
          ],
        },
        {
          name: "claude-nougat",
          note: "Disputed. The ID appeared in Cursor's code on December 10, next to claude-fruitcake, an ID from June tied to Fable 5. Some read nougat as Opus 5.6; @lyraxana says it is an old Opus 4.7 ID.",
          sources: [
            { handle: "tensorson", url: "https://x.com/tensorson/status/2130934756854640664" },
            { handle: "lyraxana", url: "https://x.com/lyraxana/status/2131146359751205056" },
          ],
        },
      ],
    },
    {
      key: "sonnet46",
      label: "Sonnet 4.6",
      codename: null,
      aliases: ["sonnet46", "claudesonnet46"],
      released: true,
    },
    {
      // "claude-fruitcake-eap" leaked in June 2026, days before Fable 5 shipped.
      // Cursor still listed it on 2026-12-10, which reopened it as a new rumor.
      key: "fable5",
      label: "Fable 5",
      codename: "Mythos",
      aliases: [
        "fable",
        "mythos",
        "fable5",
        "mythos5",
        "fruitcake",
        "claudefruitcake",
        "fruitcakeeap",
        "claudefruitcakeeap",
      ],
      released: true,
      releaseAliases: ["fable", "mythos", "fable5", "mythos5"],
    },
    {
      key: "fable51",
      label: "Fable 5.1",
      codename: null,
      aliases: ["fable51", "mythos51", "claudefable51"],
      released: true,
      releaseAliases: ["fable51", "mythos51"],
    },
    {
      // Shipped 2026-11-09 as claude-fable-5-2 (GA), with the gated Mythos 5.2
      // sibling; same convention as 5.1, so both spellings retire together.
      key: "fable52",
      label: "Fable 5.2",
      codename: null,
      aliases: ["fable52", "mythos52", "claudefable52"],
      released: true,
      releasePrompt: "Fable 5.2 / Mythos 5.2 and earlier",
      releaseAliases: ["fable52", "mythos52"],
      releasedOn: "2026-11-09",
    },
    {
      // Rumored for weeks as "Fable 5.5" / "Mythos 5.5" (partner checkpoints, Arena
      // routing, a hidden site mention, "coming next week" on Nov 7); the launch
      // on 2026-11-09 shipped as Fable 5.2 / Mythos 5.2, so these cards retire with
      // it. Overtaken, not released: no model called 5.5 has shipped.
      key: "fable55",
      label: "Fable 5.5",
      codename: null,
      aliases: ["fable55", "mythos55", "claudefable55", "claudemythos55"],
      overtakenBy: "fable52",
    },
    {
      // A separate checkpoint from Opus Next, per the testers who reached both.
      // No number has leaked, so there is no label. Once it ships or gets a
      // number, replace this entry with a numbered one.
      key: "fablenext",
      label: null,
      codename: "Fable Next",
      aliases: ["fablenext", "claudefablenext", "nextfable"],
      nameNotes: [
        {
          name: "Fable Next",
          note: "Testers' name for the model that some Fable 5.2 requests in Claude Code have reached since December 15. No version number has leaked.",
          sources: [
            { handle: "synthwavedd", url: "https://x.com/synthwavedd/status/2132904071610745012" },
            { handle: "legit_api", url: "https://x.com/legit_api/status/2132927163540054127" },
          ],
        },
      ],
    },
    {
      key: "sonnet5",
      label: "Sonnet 5",
      codename: null,
      // "sonic5" is a common mis-spelling of the shipped Sonnet 5; fold it in so
      // it canonically collapses here rather than surfacing as a stray card.
      aliases: ["sonnet5", "sonic5"],
      released: true,
    },
    {
      key: "sonnet55",
      label: "Sonnet 5.5",
      codename: null,
      aliases: ["sonnet55", "claudesonnet55"],
      released: true,
      releasePrompt: "Sonnet 5.5 and earlier",
      releasedOn: "2026-09-28",
    },
    {
      // "Sonnet-Next" is the stealth-test name leakers use for Sonnet 5.6. When
      // 5.6 ships, drop the "next" aliases and codename: released aliases retire
      // for good, and the next "Sonnet Next" will be a different model.
      // releasedOn already retires the old placeholder cards.
      key: "sonnet56",
      label: "Sonnet 5.6",
      codename: "Sonnet Next",
      aliases: ["sonnet56", "claudesonnet56", "sonnetnext", "claudesonnetnext", "nextsonnet"],
      nameNotes: [
        {
          name: "Sonnet Next",
          note: "Testers' name for the model that some Claude Code users have been getting since late November. The 5.6 number is their guess.",
          sources: [
            { handle: "synthwavedd", url: "https://x.com/synthwavedd/status/2126375716518252889" },
          ],
        },
      ],
    },
    {
      key: "haiku45",
      label: "Haiku 4.5",
      codename: null,
      aliases: ["haiku45", "claudehaiku45"],
      released: true,
    },
    {
      key: "haiku55",
      label: "Haiku 5.5",
      codename: null,
      aliases: ["haiku55", "claudehaiku55"],
      released: true,
      releasePrompt: "Haiku 5.5 and earlier",
      releasedOn: "2026-10-07",
    },
    {
      // Launched 2026-10-21 as a research-preview agent app built on Opus 5.5,
      // not a new model. No releasedOn: it is not a numbered model line, so
      // there are no "Opus-Next"-style placeholders for it to retire.
      key: "duet",
      label: "Claude Duet",
      codename: null,
      aliases: ["duet", "claudeduet"],
      released: true,
      releasePrompt: "Claude Duet (agent app)",
      releaseAliases: ["claudeduet"],
    },
  ],
  chatgpt: [
    {
      // Superseded snapshots: no releasePrompt, since the GPT-5.6 entry's
      // "and earlier" wording already covers them. The tokens still retire.
      key: "gpt5",
      label: "GPT-5",
      codename: null,
      aliases: ["gpt5"],
      released: true,
    },
    {
      key: "gpt55",
      label: "GPT-5.5",
      codename: null,
      aliases: ["gpt55"],
      released: true,
    },
    {
      key: "gpt55cyber",
      label: "GPT-5.5-Cyber",
      codename: null,
      aliases: ["gpt55cyber"],
      released: true,
    },
    {
      key: "gpt56",
      label: "GPT-5.6",
      codename: null,
      aliases: ["gpt56", "gpt56sol", "gpt56terra", "gpt56luna"],
      released: true,
      releasePrompt: "GPT-5.6 (Sol, Terra, Luna) and earlier",
    },
    {
      key: "bidi",
      label: "GPT Bidi 1",
      codename: "Bidi",
      aliases: ["bidi", "gptbidi", "gptbidi1", "gptlive", "gptlive1"],
      released: true,
      releasePrompt: "GPT-Live 1 / Bidi",
      releaseAliases: ["bidi", "gptbidi", "gptbidi1", "gptlive", "gptlive1"],
    },
    {
      // Shipped 2026-09-04 as GPT-6 Astra, so the codename retires with the
      // generation. "Sol"/"Terra"/"Luna" stay out of the alias list on purpose
      // — they are variant suffixes reused across generations.
      key: "gpt6",
      label: "GPT-6",
      // No canonical codename: the generation collects both Astra and the
      // variant suffixes (Sol/Terra/Luna), so each row keeps the one it stated.
      codename: null,
      aliases: ["gpt6", "astra", "gpt6astra", "gpt6sol", "gpt6luna"],
      released: true,
      releasePrompt: "GPT-6 (Astra) and earlier",
      releaseAliases: ["astra", "gpt6astra"],
    },
    {
      // Shipped 2026-09-29 at DevDay as a Sol-only point release.
      key: "gpt61",
      label: "GPT-6.1",
      codename: null,
      aliases: ["gpt61", "gpt61sol"],
      released: true,
      releasePrompt: "GPT-6.1 (Sol) and earlier",
      releasedOn: "2026-09-29",
    },
    {
      // Shipped 2026-10-26, four weeks after Sol, restoring the mid tier GPT-6
      // dropped. Own key: "GPT-6.1 Terra" squashes to gpt61terra; bare "Terra"
      // belongs to the overtaken gpt6terra entry below.
      key: "gpt61terra",
      label: "GPT-6.1 Terra",
      codename: null,
      aliases: ["gpt61terra"],
      released: true,
      releasePrompt: "GPT-6.1 Terra",
      releasedOn: "2026-10-26",
    },
    {
      // Shipped 2026-11-17 as GPT-6.2 Astra and GPT-6.2 Sol, with no Terra or
      // Luna. Leak posts called it "GPT-6.2" with codename Sol, which resolves
      // to this generation key. A numbered "GPT-6.2 Terra" or "GPT-6.2 Luna"
      // label keeps its own key and stays on the radar.
      key: "gpt62",
      label: "GPT-6.2",
      codename: null,
      aliases: ["gpt62", "gpt62astra", "gpt62sol", "gpt62astraandsol"],
      released: true,
      releasePrompt: "GPT-6.2 (Astra, Sol) and earlier",
      releasedOn: "2026-11-17",
    },
    {
      // Shipped 2026-12-11 as GPT-6.3 Astra alone, with no Sol, Terra or Luna.
      // A numbered "GPT-6.3 Sol", "GPT-6.3 Terra" or "GPT-6.3 Luna" label
      // keeps its own key and stays on the radar.
      key: "gpt63",
      label: "GPT-6.3",
      codename: null,
      aliases: ["gpt63", "gpt63astra"],
      released: true,
      releasePrompt: "GPT-6.3 (Astra) and earlier",
      releasedOn: "2026-12-11",
    },
    {
      // The rumored GPT-6 Terra never shipped (GPT-6 launched without a mid
      // tier); GPT-6.1 Terra took that slot on 2026-10-26. Codename-only "Terra"
      // rows meant this tier, so they retire with it; any numbered spelling
      // ("GPT-6.2 Terra") keeps its own key and stays on the radar.
      key: "gpt6terra",
      label: "GPT-6 Terra",
      codename: "Terra",
      aliases: ["gpt6terra"],
      overtakenBy: "gpt61terra",
      retiresBareCodename: true,
    },
    {
      // Shipped in the API and ChatGPT as two variants; the variant names are
      // the only way leak posts refer to it.
      key: "gptimage25",
      label: "GPT Image 2.5",
      codename: null,
      aliases: ["gptimage25", "flare", "sunburst", "gptimage25flare", "gptimage25sunburst"],
      released: true,
      releasePrompt: "GPT Image 2.5 (Flare, Sunburst)",
      releaseAliases: ["gptimage25"],
    },
    {
      // Unreleased image models seen in OpenAI's API on 2026-10-18 as
      // aurora-red/green/blue-alpha, then in Arena. The color variants are one
      // rumor, so they share a card; unconfirmed as GPT Image 3, so no label.
      key: "aurora",
      label: null,
      codename: "Aurora",
      aliases: [
        "aurora",
        "auroraalpha",
        "aurorared",
        "auroragreen",
        "aurorablue",
        "auroraredalpha",
        "auroragreenalpha",
        "aurorabluealpha",
      ],
    },
  ],
  gemini: [
    {
      key: "gemini3pro",
      label: "Gemini 3 Pro",
      codename: null,
      aliases: ["gemini3pro"],
      released: true,
      releasePrompt: "Gemini 3 Pro",
    },
    {
      key: "gemini31pro",
      label: "Gemini 3.1 Pro",
      codename: null,
      aliases: ["gemini31pro"],
      released: true,
      releasePrompt: "Gemini 3.1 Pro",
    },
    {
      key: "gemini3flash",
      label: "Gemini 3 Flash",
      codename: null,
      aliases: ["gemini3flash"],
      released: true,
      releasePrompt: "Gemini 3 Flash",
    },
    {
      key: "gemini35flash",
      label: "Gemini 3.5 Flash",
      codename: null,
      aliases: ["gemini35flash"],
      released: true,
      releasePrompt: "Gemini 3.5 Flash",
    },
    {
      key: "gemini36flash",
      label: "Gemini 3.6 Flash",
      codename: null,
      aliases: ["gemini36flash"],
      released: true,
      releasePrompt: "Gemini 3.6 Flash",
    },
    {
      key: "gemini37flash",
      label: "Gemini 3.7 Flash",
      codename: null,
      // Bare "Gemini 3.7" folds in here: unlike 3.5 (where Pro is still
      // pending), no 3.7 Pro is rumored, so bare 3.7 chatter means Flash.
      aliases: ["gemini37flash", "gemini37"],
      released: true,
      releasePrompt: "Gemini 3.7 Flash",
    },
    {
      key: "gemini38flash",
      label: "Gemini 3.8 Flash",
      codename: null,
      // "Skimaki" was the pre-launch codename; it shipped as 3.8 Flash, so the
      // codename-only rows retire with it.
      aliases: ["gemini38flash", "gemini38", "skimaki"],
      released: true,
      releasePrompt: "Gemini 3.8 Flash",
      releaseAliases: ["skimaki"],
    },
    {
      // Exact spelling only — a bare "Flash-Lite" alias would wrongly retire the
      // next Flash-Lite the way "Flash Cyber" safely can't (that name is unique
      // to one release).
      key: "gemini35flashlite",
      label: "Gemini 3.5 Flash-Lite",
      codename: null,
      aliases: ["gemini35flashlite"],
      released: true,
      releasePrompt: "Gemini 3.5 Flash-Lite",
    },
    {
      key: "gemini35flashcyber",
      label: "Gemini 3.5 Flash Cyber",
      codename: null,
      aliases: ["gemini35flashcyber", "35flashcyber", "flashcyber"],
      released: true,
      releasePrompt: "Gemini 3.5 Flash Cyber",
      releaseAliases: ["flashcyber"],
    },
    {
      key: "gemini35pro",
      label: "Gemini 3.5 Pro",
      codename: null,
      // Bare "Gemini 3.5" chatter means the pending Pro (Flash 3.5 already
      // shipped), so fold it in rather than surfacing a duplicate card.
      aliases: ["35", "gemini35", "35pro", "gemini35pro"],
      // Promised for June, never shipped; Gemini 4 Argon took the flagship
      // slot on 2026-10-13, so the card retires with that launch.
      overtakenBy: "gemini4",
    },
    {
      key: "gemini4",
      label: "Gemini 4",
      codename: "Argon",
      // The generation is the rumor: "Gemini 4" and "Gemini 4 Pro" chatter
      // describe the same pending launch, so both land on one card. A "Gemini 4
      // Flash" leak stays separate — only the Pro spelling folds in. "Argon" is
      // its Arena/trusted-tester codename ("gemini-4-argon").
      aliases: ["gemini4", "gemini4pro", "4pro", "argon", "gemini4argon"],
      // Shipped 2026-10-13 as gemini-4-argon (Stable), Google's new flagship.
      released: true,
      releasePrompt: "Gemini 4 Argon",
      releaseAliases: ["argon", "gemini4argon"],
      releasedOn: "2026-10-13",
    },
    {
      // Announced 2026-10-28, two weeks after Argon, first to Fairwind cyber
      // defenders; generally available 2026-11-10. Own key: "Gemini 4 Carbon"
      // squashes to gemini4carbon, so it never folds into the Argon card.
      key: "gemini4carbon",
      label: "Gemini 4 Carbon",
      codename: "Carbon",
      aliases: ["carbon", "gemini4carbon"],
      released: true,
      releasePrompt: "Gemini 4 Carbon",
      releaseAliases: ["gemini4carbon"],
      releasedOn: "2026-10-28",
    },
    {
      // Generally available 2026-11-12 as gemini-4-hydrogen: the fast Gemini 4
      // model, Google's "recommended upgrade from Gemini 3.8 Flash". Own key,
      // so it never folds into the Argon or Carbon cards.
      key: "gemini4hydrogen",
      label: "Gemini 4 Hydrogen",
      codename: "Hydrogen",
      aliases: ["hydrogen", "gemini4hydrogen"],
      released: true,
      releasePrompt: "Gemini 4 Hydrogen",
      releaseAliases: ["gemini4hydrogen"],
      releasedOn: "2026-11-12",
    },
    {
      // Generally available 2026-11-18 as gemini-4-neon: a new Gemini 4 tier
      // that Google places "between Gemini 4 Hydrogen and Gemini 4 Carbon".
      // Own key, so it never folds into another Gemini 4 card.
      key: "gemini4neon",
      label: "Gemini 4 Neon",
      codename: "Neon",
      aliases: ["neon", "gemini4neon"],
      released: true,
      releasePrompt: "Gemini 4 Neon",
      releaseAliases: ["gemini4neon"],
      releasedOn: "2026-11-18",
    },
    {
      // Launched 2026-12-16 as Google's cyber-defense model, for vetted partners
      // in the Fairwind Beacon tier only. Google names it without a "4".
      key: "geminititanium",
      label: "Gemini Titanium",
      codename: "Titanium",
      aliases: ["titanium", "geminititanium", "gemini4titanium"],
      released: true,
      releasePrompt: "Gemini Titanium",
      releaseAliases: ["geminititanium", "gemini4titanium"],
      releasedOn: "2026-12-16",
    },
    {
      // Generally available 2026-12-18 as gemini-helium, "succeeding
      // gemini-4-hydrogen" in Google's changelog. Google names it without a
      // "4"; the gemini4helium spelling folds in for posts that add one.
      key: "geminihelium",
      label: "Gemini Helium",
      codename: "Helium",
      aliases: ["helium", "geminihelium", "gemini4helium"],
      released: true,
      releasePrompt: "Gemini Helium",
      releaseAliases: ["geminihelium", "gemini4helium"],
      releasedOn: "2026-12-18",
    },
    {
      // The rumored Flash-tier Gemini 4 model. Nothing shipped under this name:
      // Gemini 4 Hydrogen took the Flash slot on 2026-11-12, so the card
      // retires with that launch (the Gemini 3.5 Pro precedent).
      key: "gemini4flash",
      label: "Gemini 4 Flash",
      codename: null,
      aliases: ["gemini4flash", "4flash"],
      overtakenBy: "gemini4hydrogen",
    },
    {
      // Shipped 2026-06-30 as gemini-3.1-flash-lite-image; leak posts about an
      // "updated NB2Lite" describe a refresh of a live model, not a new one.
      key: "nb2lite",
      label: "Nano Banana 2 Lite",
      codename: null,
      aliases: ["nb2lite", "nanobanana2lite"],
      released: true,
    },
    {
      // Unreleased successor to Nano Banana 2. The Arena codename and the
      // "2.5 Flash" spelling describe the same pending model, so one card.
      key: "nanobanana25",
      label: "Nano Banana 2.5",
      codename: "Spicy-Mayo",
      aliases: ["nanobanana25", "nanobanana25flash", "spicymayo"],
    },
  ],
  grok: [
    {
      key: "grok45",
      label: "Grok 4.5",
      codename: null,
      aliases: ["grok45"],
      released: true,
    },
    {
      // xAI publishes no Models API, so the auto-retire layer can only catch a
      // Grok launch through a credible "generally available" post. 4.6 shipped
      // without one and sat on the radar as an in-testing rumor — this manual
      // entry is the documented backstop for exactly that gap.
      key: "grok46",
      label: "Grok 4.6",
      codename: null,
      aliases: ["grok46"],
      released: true,
    },
    {
      // Shipped 2026-09-21 (Ship Sense v3.6 board); same no-Models-API backstop.
      key: "grok47",
      label: "Grok 4.7",
      codename: null,
      aliases: ["grok47"],
      released: true,
      releasePrompt: "Grok 4.7 and earlier",
    },
  ],
};

const FAMILY_PROMPT_LABELS: Record<TrackedFamily, string> = {
  claude: "Claude",
  chatgpt: "ChatGPT/OpenAI",
  gemini: "Gemini",
  grok: "Grok",
};

/** Build the extractor's released-set prompt from the display/write-time catalog. */
export function releasedSetPrompt(): string {
  const families = Object.entries(FAMILY_ALIASES).map(([family, entries]) => {
    const releases = entries
      .filter((entry) => entry.released && entry.releasePrompt)
      .map((entry) => entry.releasePrompt);
    return `${FAMILY_PROMPT_LABELS[family as TrackedFamily]}: ${releases.join(", ")}.`;
  });
  return `${families.join(" ")} Anything newer, or an unrecognized codename, is UNRELEASED.`;
}

// Non-frontier model/company names. A claim whose label or codename matches one
// is dropped — it isn't a Claude/ChatGPT/Gemini/Grok version, regardless of which
// family the extractor attributed it to. (Gemma is intentionally absent: it's
// Google but not Gemini, so it's filtered by family-consistency, not as a rival.)
const COMPETITOR_DENY: string[] = [
  "deepseek",
  "qwen",
  "qwq",
  "llama",
  "mistral",
  "mixtral",
  "kimi",
  "glm",
  "nova",
  "reka",
  "jamba",
  "dbrx",
  "falcon",
  "ernie",
  "hunyuan",
  "minimax",
  "command",
  "commandr",
  "yi",
  "phi",
];

// Short deny tokens would false-positive as substrings, so match them only as a
// whole squashed string; longer ones match as substrings ("Qwen3" → "qwen3").
const DENY_SUBSTR = COMPETITOR_DENY.filter((d) => d.length >= 4);
const DENY_EXACT = COMPETITOR_DENY.filter((d) => d.length < 4);

// Names that surface in leak chatter from the right vendor but aren't a next
// model version: product surfaces and feature flags ("Claude Code",
// CLAUDE_CODE_BASALT_COVE) and image-generation checkpoints (the GPT-Image
// Mona-Lisa / Luna-Lisa arena names). The radar tracks LLM versions, so these
// are dropped rather than shown as unreleased models. Matched as substrings,
// which also collapses checkpoint suffixes ("luna-lisa-alpha").
const NON_MODEL_DENY: string[] = [
  "claudecode",
  "basaltcove",
  "lunalisa",
  "monalisa",
  "gptimage",
  // ChatGPT agent products launched at DevDay 2026-09-29; Aeon was a
  // pre-launch name for Dots.
  "dots",
  "space",
  "aeon",
];

// Tokens that make a stated version_label "look like" each family. Tested against
// the squashed label, so "GPT-5.6" → "gpt56" still matches /gpt/.
const FAMILY_LABEL_RE: Record<TrackedFamily, RegExp> = {
  claude: /claude|opus|sonnet|haiku|fable|mythos/,
  chatgpt: /gpt|chatgpt|o[1-9]/,
  gemini: /gemini|flash|pro|ultra|nano/,
  grok: /grok/,
};

// A bare version like "5", "5.6", "v5" is family-consistent for any family.
const BARE_VERSION_RE = /^v?\d+(\.\d+)?$/;

function cleanStr(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

function tsNum(v: string | null | undefined): number {
  if (!v) return 0;
  const n = new Date(v).getTime();
  return Number.isFinite(n) ? n : 0;
}

function etaKey(v: string | null | undefined): string | null {
  const q = squash(v);
  return q.length > 0 ? q : null;
}

/** Lowercase and strip every non-alphanumeric. Matches normalizeVersionKey's core. */
// "since Nov 24" says when something already began (usually testing), so it is
// never a launch estimate. Shared by the write path and the card display.
const START_DATE_RE = /^\s*since\b/i;

export function isStartDateText(text: string | null | undefined): boolean {
  return START_DATE_RE.test(text ?? "");
}

export function squash(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/**
 * Split a compound label/codename into its component versions, distributing a
 * trailing version number across bare parts. "Mythos/Fable 5" → ["Mythos 5",
 * "Fable 5"]; "Sonnet 5 or Opus 5" → ["Sonnet 5", "Opus 5"]; "GPT-5.6" →
 * ["GPT-5.6"] (no separator). Returns [] for empty input.
 */
export function splitCompoundLabel(label: string | null | undefined): string[] {
  const raw = (label ?? "").trim();
  if (!raw) return [];
  const parts = raw
    .split(/\s*(?:\/|\bor\b|\baka\b|,|&)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) return [raw];
  const trailing = parts[parts.length - 1].match(/\s(\d+(?:\.\d+)?)$/);
  if (trailing) {
    const num = trailing[1];
    return parts.map((p) => (/\d/.test(p) ? p : `${p} ${num}`));
  }
  return parts;
}

// The OpenAI tier that ships under the bare generation number: every
// generation since GPT-6 has had an Astra. Sol, Terra and Luna have shipped
// late or not at all, so a numbered label for one of them keeps its own key.
const GENERATION_TIERS: ReadonlySet<string> = new Set(["astra"]);

/**
 * Resolve a (family, label, codename) to a canonical version identity. Splits
 * compound labels/codenames and matches each component against the family's
 * alias map; the first hit wins. Numbered ChatGPT generations also collapse a
 * repeated codename suffix ("GPT-6 Sol" + codename "Sol") into the generation
 * key. Falls back to the squashed label/codename (preserving novel codenames)
 * so the radar still surfaces never-seen leaks.
 */
function canonicalChatGptGeneration(
  label: string | null | undefined,
  codename: string | null | undefined,
): { key: string; label: string; codename: string | null } | null {
  const rawLabel = cleanStr(label);
  if (!rawLabel) return null;

  // Accept "GPT-6", "ChatGPT 6", and a family-scoped bare "6". A suffix is
  // folded into the generation only when the extractor also identified it as a
  // codename. This catches the observed "GPT-5.6 Sol" / codename "Sol" split
  // without conflating real product variants such as GPT-6 Mini.
  const match = rawLabel.match(
    /^(?:(?:chatgpt|gpt)[\s-]*)?(?:v\s*)?(\d+(?:[.,]\d+)*)(.*)$/i,
  );
  if (!match) return null;

  const rawSuffix = cleanStr(
    (match[2] ?? "").replace(/^[\s\-\u2013\u2014:·/|,()]+/, ""),
  );
  let cleanCodename = cleanStr(codename);
  if (rawSuffix) {
    const suffixParts = splitCompoundLabel(rawSuffix).map(squash).filter(Boolean);
    // "6.3-Astra" with no separate codename: a flagship tier names the
    // generation itself, so the suffix is the codename.
    if (!cleanCodename && suffixParts.length > 0 && suffixParts.every((part) => GENERATION_TIERS.has(part))) {
      cleanCodename = rawSuffix;
    }
    if (!cleanCodename) return null;
    const codenameParts = new Set(splitCompoundLabel(cleanCodename).map(squash).filter(Boolean));
    if (suffixParts.length === 0 || suffixParts.some((part) => !codenameParts.has(part))) {
      return null;
    }
  }

  const version = match[1].replace(/,/g, ".");
  return {
    key: `gpt${version.replace(/[^0-9]/g, "")}`,
    label: `GPT-${version}`,
    codename: cleanCodename,
  };
}

export function canonicalVersionKey(
  family: string | null | undefined,
  label: string | null | undefined,
  codename: string | null | undefined,
): { key: string | null; label: string | null; codename: string | null } {
  const fam = (family ?? "").toLowerCase();
  const entries = FAMILY_ALIASES[fam as TrackedFamily] ?? [];
  const aliasMatch = (candidates: string[]) => {
    for (const cand of candidates) {
      const q = squash(cand);
      if (q.length < 2) continue;
      const entry = entries.find((e) => e.aliases.includes(q));
      if (entry) return { key: entry.key, label: entry.label, codename: entry.codename };
    }
    return null;
  };

  // A stated version outranks a codename: "Astra" alone means the released
  // GPT-6, but "GPT-6.4" with codename "Astra" is a new generation.
  const fromLabel = aliasMatch(splitCompoundLabel(label));
  if (fromLabel) return fromLabel;

  if (fam === "chatgpt") {
    const generation = canonicalChatGptGeneration(label, codename);
    if (generation) {
      // Catalogued generations keep their own label and release flags.
      return aliasMatch([generation.key]) ?? generation;
    }
  }

  const fromCodename = aliasMatch(splitCompoundLabel(codename));
  if (fromCodename) return fromCodename;

  const fallback = squash(label || codename || "");
  return {
    key: fallback.length >= 2 ? fallback : null,
    label: cleanStr(label),
    codename: cleanStr(codename),
  };
}

/** The catalog's explanations of the names on a rumor's card; empty when none. */
export function rumorNameNotes(
  family: string | null | undefined,
  label: string | null | undefined,
  codename: string | null | undefined,
): RumorNameNote[] {
  const { key } = canonicalVersionKey(family, label, codename);
  const entries = FAMILY_ALIASES[(family ?? "").toLowerCase() as TrackedFamily] ?? [];
  return entries.find((entry) => entry.key === key)?.nameNotes ?? [];
}

const RELEASE_LABEL_PATTERNS: ReadonlyArray<{ family: TrackedFamily; source: string }> = [
  { family: "chatgpt", source: "\\bGPT[-\\s]?\\d+(?:[.,]\\d+)*(?:\\s+(?:Sol|Terra|Luna))?\\b" },
  { family: "grok", source: "\\bGrok[-\\s]?\\d+(?:[.,]\\d+)*\\b" },
  { family: "claude", source: "\\b(?:Claude\\s+)?(?:Opus|Sonnet|Haiku|Fable)\\s+\\d+(?:[.,]\\d+)*\\b" },
  { family: "gemini", source: "\\bGemini\\s+\\d+(?:[.,]\\d+)*(?:\\s+(?:Pro|Flash|Ultra|Nano))?\\b" },
];

/**
 * Extract canonical model keys from a credible release announcement. Known
 * aliases catch codename-to-public-name launches (Bidi -> GPT-Live); family
 * patterns catch future numbered releases before the catalog is refreshed.
 */
export function versionKeysFromReleaseText(text: string | null | undefined): string[] {
  const raw = text ?? "";
  if (!raw.trim()) return [];
  const squashedText = squash(raw);
  const keys = new Set<string>();

  for (const entries of Object.values(FAMILY_ALIASES)) {
    for (const entry of entries) {
      if ((entry.releaseAliases ?? []).some((alias) => squashedText.includes(alias))) {
        keys.add(entry.key);
      }
    }
  }

  for (const pattern of RELEASE_LABEL_PATTERNS) {
    for (const match of raw.matchAll(new RegExp(pattern.source, "gi"))) {
      const key = canonicalVersionKey(pattern.family, match[0], null).key;
      if (key) keys.add(key);
    }
  }

  return [...keys];
}

// Squashed family stems stripped from a leading label word so a family-prefixed
// spelling ("Claude Sonnet 5") matches the same released token as "Sonnet 5".
const FAMILY_STEMS = ["claude", "chatgpt", "gpt", "gemini", "grok"];

// Canonical keys + every alias spelling of the FAMILY_ALIASES entries flagged
// `released` or `overtakenBy`. Derived once, so flipping one flag retires a model
// across every consumer. Default-false: a novel unreleased leak can't be denied.
const RELEASED_TOKENS: ReadonlySet<string> = new Set(
  Object.values(FAMILY_ALIASES)
    .flat()
    .filter((e) => e.released || e.overtakenBy)
    .flatMap((e) => [e.key, ...e.aliases]),
);

// Codenames retired only when a row has no version label (see retiresBareCodename).
const BARE_CODENAME_TOKENS: ReadonlySet<string> = new Set(
  Object.values(FAMILY_ALIASES)
    .flat()
    .filter((e) => e.retiresBareCodename && e.codename)
    .map((e) => squash(e.codename)),
);

/**
 * Has this version already shipped? The radar tracks UNRELEASED models only, so a
 * launched version is retired from both the write path (`buildContribution`) and
 * the display merge (`mergeRumorRows`). Family-agnostic like the competitor deny:
 * a launched version is out regardless of which family it's tagged to.
 */
export function isReleasedVersion(
  family: string | null | undefined,
  label: string | null | undefined,
  codename: string | null | undefined,
): boolean {
  const { key } = canonicalVersionKey(family, label, codename);
  if (key && RELEASED_TOKENS.has(key)) return true;
  if (!cleanStr(label) && BARE_CODENAME_TOKENS.has(squash(codename))) return true;
  // Family-prefixed spellings ("Claude Sonnet 5") fall past the alias map; strip
  // a leading family stem and re-test the squashed remainder.
  // A stated version outranks a codename here too: "GPT-6.4" with codename
  // "Astra" must not retire on the released GPT-6's "astra" alias.
  const spellings = cleanStr(label) ? [label] : [codename];
  for (const raw of spellings) {
    const q = squash(raw);
    if (!q) continue;
    if (RELEASED_TOKENS.has(q)) return true;
    for (const stem of FAMILY_STEMS) {
      if (q.startsWith(stem) && RELEASED_TOKENS.has(q.slice(stem.length))) return true;
    }
  }
  return false;
}

// A numbered release line: "Opus 5.2" → { line: "claude:opus", version: [5, 2] }.
// Gemini keeps its tier in the line so "Gemini 3.5 Pro" never compares against
// a Flash release, and a tierless "Gemini 3.5" only against tierless ones.
interface LineVersion {
  line: string;
  version: number[];
}

const LINE_VERSION_RES: Record<string, RegExp> = {
  claude: /^(?:claude\s*)?(opus|sonnet|haiku|fable|mythos)[\s-]*(\d+(?:\.\d+)*)\b/i,
  chatgpt: /^(?:chat)?(gpt)[\s-]*(\d+(?:\.\d+)*)\b/i,
  gemini: /^(gemini)[\s-]*(\d+(?:\.\d+)*)((?:[\s-]+(?:pro|flash|lite|ultra|nano))*)/i,
  grok: /^(grok)[\s-]*(\d+(?:\.\d+)*)\b/i,
};

function parseLineVersion(family: string, raw: string | null | undefined): LineVersion | null {
  const re = LINE_VERSION_RES[family];
  const text = cleanStr(raw);
  if (!re || !text) return null;

  const m = text.match(re);
  if (!m) return null;

  const tier = squash(m[3] ?? "");
  const line = `${family}:${m[1].toLowerCase().replace("mythos", "fable")}${tier ? `-${tier}` : ""}`;
  return { line, version: m[2].split(".").map(Number) };
}

function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

interface LineRelease {
  version: number[];
  releasedOn: string | null;
}

// Newest shipped version (and ship date, when recorded) per release line.
const LATEST_RELEASE_BY_LINE: ReadonlyMap<string, LineRelease> = (() => {
  const latest = new Map<string, LineRelease>();
  for (const [family, entries] of Object.entries(FAMILY_ALIASES)) {
    for (const entry of entries) {
      if (!entry.released) {
        continue;
      }
      const parsed = parseLineVersion(family, entry.label);
      if (!parsed) {
        continue;
      }
      const current = latest.get(parsed.line);
      if (!current || compareVersions(parsed.version, current.version) > 0) {
        latest.set(parsed.line, { version: parsed.version, releasedOn: entry.releasedOn ?? null });
      }
    }
  }
  return latest;
})();

// "Opus-Next", "Opus new", "next Sonnet": a placeholder for whatever the line
// ships next, not a version of its own.
const NEXT_PLACEHOLDER_RE =
  /^(?:next[\s-]*)?(opus|sonnet|haiku|fable|astra|sol|terra|luna)(?:[\s-]*(?:next|new))?$/i;

// Newest recorded ship date per OpenAI tier, read from the catalog aliases:
// "gpt63astra" released 2026-12-11 → "chatgpt:astra". Tiers ship separately, so
// GPT-6.3 Astra must not retire a "Sol Next" rumor.
const OPENAI_TIER_ALIAS_RE = /^gpt\d+(astra|sol|terra|luna)$/;

const TIER_RELEASED_ON: ReadonlyMap<string, string> = (() => {
  const latest = new Map<string, string>();
  for (const entry of FAMILY_ALIASES.chatgpt) {
    if (!entry.released || !entry.releasedOn) {
      continue;
    }
    for (const alias of entry.aliases) {
      const tier = alias.match(OPENAI_TIER_ALIAS_RE)?.[1];
      if (!tier) {
        continue;
      }
      const key = `chatgpt:${tier}`;
      if (entry.releasedOn > (latest.get(key) ?? "")) {
        latest.set(key, entry.releasedOn);
      }
    }
  }
  return latest;
})();

/**
 * Has a newer release already overtaken this rumor? Two cases:
 *
 *   Opus 5.2 rumored, Opus 5.5 shipped      → superseded (older number, same line)
 *   "Opus-Next" last seen Sep 18, Opus 5.5
 *   shipped Sep 22                          → superseded (the "next" one arrived)
 *   "Astra Next" last seen Dec 7, GPT-6.3
 *   Astra shipped Dec 11                    → superseded (same, per OpenAI tier)
 *
 * Only numbered versions strictly below the newest release count, so a variant
 * of the current generation ("GPT-6 Mini") and anything newer stay on the radar.
 */
export function isSupersededVersion(
  family: string | null | undefined,
  label: string | null | undefined,
  codename: string | null | undefined,
  lastSeenAt?: string | null,
): boolean {
  const fam = (family ?? "").toLowerCase();

  // Judge an aliased rumor by the card it folds into: bare "Gemini 3.5" means
  // the pending 3.5 Pro, so the tierless "Gemini 4" shipping must not retire it.
  const canonLabel = canonicalVersionKey(fam, label, codename).label ?? label;

  for (const raw of [canonLabel, codename]) {
    const parsed = parseLineVersion(fam, raw);
    if (!parsed) {
      continue;
    }
    const latest = LATEST_RELEASE_BY_LINE.get(parsed.line);
    if (latest && compareVersions(parsed.version, latest.version) < 0) {
      return true;
    }
  }

  if (!lastSeenAt) {
    return false;
  }
  for (const raw of [label, codename]) {
    const text = cleanStr(raw);
    const m = text?.match(NEXT_PLACEHOLDER_RE);
    if (!m || !/next|new/i.test(text ?? "")) {
      continue;
    }
    const lineKey = `${fam}:${m[1].toLowerCase()}`;
    const releasedOn = LATEST_RELEASE_BY_LINE.get(lineKey)?.releasedOn ?? TIER_RELEASED_ON.get(lineKey);
    if (releasedOn && lastSeenAt.slice(0, 10) < releasedOn) {
      return true;
    }
  }
  return false;
}

function hitsDeny(s: string | null | undefined): boolean {
  const q = squash(s);
  if (!q) return false;
  if (DENY_EXACT.includes(q)) return true;
  return DENY_SUBSTR.some((d) => q.includes(d));
}

function hitsNonModelDeny(s: string | null | undefined): boolean {
  const q = squash(s);
  if (!q) return false;
  return NON_MODEL_DENY.some((d) => q.includes(d));
}

/**
 * Does a stated version_label look like it belongs to `family`? Accepts a bare
 * version number, a family product keyword, or a known alias codename for that
 * family. Used only when a version_label is present.
 */
export function isFamilyConsistentLabel(family: string, label: string): boolean {
  const trimmed = label.trim().toLowerCase();
  if (!trimmed) return true;
  if (BARE_VERSION_RE.test(trimmed)) return true;
  const q = squash(label);
  const re = FAMILY_LABEL_RE[family as TrackedFamily];
  if (re && re.test(q)) return true;
  const aliasTokens = (FAMILY_ALIASES[family as TrackedFamily] ?? []).flatMap((e) => e.aliases);
  return aliasTokens.some((a) => q.includes(a));
}

/**
 * Should this claim be dropped as not-actually-a-tracked-frontier-model?
 * - A competitor name in the label OR codename → drop.
 * - A stated version_label that isn't family-consistent → drop (catches "Badoo"
 *   dressed as a version, or a rival coerced into one of the four).
 * - A codename-only claim (no label) stays — the credibility / ≥2-mention gate is
 *   its backstop. This is the deliberate "don't blind the radar to new codenames"
 *   choice.
 */
export function isNonFrontierLabel(
  family: string,
  label: string | null | undefined,
  codename: string | null | undefined,
): boolean {
  if (hitsDeny(label) || hitsDeny(codename)) return true;
  if (hitsNonModelDeny(label) || hitsNonModelDeny(codename)) return true;
  const l = cleanStr(label);
  if (l && !isFamilyConsistentLabel(family, l)) return true;
  return false;
}

// Highest precedence first (mirrors CLAIM_TYPE_PRECEDENCE in rumor-rollup.ts;
// inlined to keep this a zero-import leaf). delayed/return are sticky lifecycle
// states that win over an older launch/in_testing.
const CLAIM_TYPE_PRECEDENCE = ["delayed", "return", "imminent", "in_testing", "launch", "other"];

function claimTypeRank(type: string | null | undefined): number {
  const index = CLAIM_TYPE_PRECEDENCE.indexOf(type ?? "other");
  return index >= 0 ? CLAIM_TYPE_PRECEDENCE.length - index : 0;
}

/** Minimal source shape the merge needs; richer fields pass through untouched. */
interface MergeSource {
  url?: string | null;
  platform?: string | null;
  handle?: string | null;
  snippet?: string | null;
  posted_at?: string | null;
  verified?: boolean | null;
  followers?: number | null;
  score?: number | null;
  quotedStatusId?: string | null;
  source_quality?: SourceQuality | null;
  claim_mode?: RumorClaimMode | null;
  evidence_kind?: RumorEvidenceKind | null;
  claim_confidence?: number | null;
}

/** Minimal row shape both PublicRumorRow and the backend RumorRow satisfy. */
export interface MergeableRumor {
  model_slug: string;
  version_label: string | null;
  codename: string | null;
  claim_type: string;
  claim_summary: string;
  signals?: string | null;
  mention_count: number;
  platform_count: number;
  has_credible_source?: boolean;
  representative_sources: MergeSource[] | null;
  last_seen_at: string | null;
}

const ARTIFACT_SIGNAL_RE =
  /\b(?:api|app|cursor|config(?:uration)?|feature[- ]?flag|model[- ]?(?:id|string|selector)|sitemap|changelog|source code|checkpoint|canary|arena|endpoint)\b/i;
const SPECULATIVE_SIGNAL_RE = /\b(?:speculative|wish|guess|prediction|comparison|vibes?)\b/i;
const STRICT_SPECULATION_RE = [
  /^\s*if\b/i,
  /\bif i were\b/i,
  /\bwould not be surprised if\b/i,
  /\bi (?:think|guess|bet|hope|wish|expect)\b/i,
  /\b(?:needs?|would need|has to)\b[^.!?\n]{0,120}\b(?:hit|be|make|release|launch|drop)\b/i,
  /\b(?:should|could|might|would)\b[^.!?\n]{0,80}\b(?:make room|be interesting|be better|contend|hit)\b/i,
];

/** Strict fallback for legacy rows created before claim_mode was stored. */
export function isSpeculativeRumorSource(source: SourceQualityInput): boolean {
  if (source.claim_mode === "speculation") return true;
  if (source.claim_mode) return false;
  const snippet = (source.snippet ?? "").trim();
  return snippet.length > 0 && STRICT_SPECULATION_RE.some((pattern) => pattern.test(snippet));
}

function sourceEvidenceRank(source: MergeSource | null | undefined): number {
  if (!source || isSpeculativeRumorSource(source)) return -100;
  const qualityRank = sourceQualityRank(source) * 10;
  const evidenceRank =
    source.evidence_kind === "artifact"
      ? 38
      : source.evidence_kind === "official_hint"
        ? 34
        : source.evidence_kind === "prediction_market"
          ? 20
          : source.evidence_kind === "firsthand_access"
            ? 18
            : source.evidence_kind === "named_source"
              ? 12
              : 0;
  return Math.max(qualityRank, evidenceRank);
}

function sourceSortRank(source: MergeSource | null | undefined): number {
  if (!source) return 0;
  const quality = inferSourceQuality(source);
  const evidenceRank = sourceEvidenceRank(source);
  const accountRank =
    quality === "tracked_leaker"
      ? 0
      : source.verified === true && (source.followers ?? 0) >= 10000
        ? 8
        : source.handle
          ? 4
          : 0;
  return Math.max(evidenceRank, accountRank);
}

function withSourceQuality<T extends MergeSource>(source: T): T {
  const recoveredHandle = normalizeSourceHandle(source.handle) || sourceHandleFromUrl(source.url);
  return {
    ...source,
    handle: normalizeSourceHandle(source.handle) ? source.handle : recoveredHandle,
    source_quality: inferSourceQuality(source),
  } as T;
}

function rowEvidenceRank<T extends MergeableRumor>(row: T): number {
  const sources = (row.representative_sources ?? []).filter((source) => !isSpeculativeRumorSource(source));
  const sourceRank = Math.max(...sources.map(sourceEvidenceRank), sources.length > 0 ? 0 : -100);
  const signals = row.signals ?? "";
  const signalRank = ARTIFACT_SIGNAL_RE.test(signals)
    ? 36
    : SPECULATIVE_SIGNAL_RE.test(signals)
      ? -20
      : 0;
  return Math.max(sourceRank, signalRank);
}

function compareMergeRows<T extends MergeableRumor>(a: T, b: T): number {
  const evidenceDelta = rowEvidenceRank(b) - rowEvidenceRank(a);
  if (evidenceDelta !== 0) return evidenceDelta;
  const sourceDelta =
    sourceSortRank((b.representative_sources ?? [])[0]) -
    sourceSortRank((a.representative_sources ?? [])[0]);
  if (sourceDelta !== 0) return sourceDelta;
  const claimDelta = claimTypeRank(b.claim_type) - claimTypeRank(a.claim_type);
  if (claimDelta !== 0) return claimDelta;
  return tsNum(b.last_seen_at) - tsNum(a.last_seen_at);
}

function identitySpecificity<T extends MergeableRumor>(row: T): number {
  const label = cleanStr(row.version_label);
  const codename = cleanStr(row.codename);
  return (label ? 20 : 0) + (codename ? 10 : 0);
}

function identityTokens<T extends MergeableRumor>(row: T): string[] {
  const slug = row.model_slug.toLowerCase();
  const tokens = new Set<string>();
  const canon = canonicalVersionKey(slug, row.version_label, row.codename);
  if (canon.key) tokens.add(canon.key);
  const label = squash(row.version_label);
  if (label.length >= 2) tokens.add(label);

  // "Claude Sonnet 5.5" must share a token with "Sonnet 5.5". Strip a leading
  // family stem only when a line name follows, so "Grok 5" never becomes "5".
  const stem = FAMILY_STEMS.find((s) => label.startsWith(s));
  const unprefixed = stem ? label.slice(stem.length) : "";
  if (/^[a-z]/.test(unprefixed)) tokens.add(unprefixed);

  for (const part of splitCompoundLabel(row.codename)) {
    const raw = squash(part);
    if (raw.length >= 2) tokens.add(raw);
    const key = canonicalVersionKey(slug, null, part).key;
    if (key) tokens.add(key);
  }
  return [...tokens];
}

function compareSources(a: MergeSource, b: MergeSource): number {
  return (
    sourceSortRank(b) - sourceSortRank(a) ||
    Number(Boolean(b.verified)) - Number(Boolean(a.verified)) ||
    tsNum(b.posted_at) - tsNum(a.posted_at) ||
    (b.score ?? 0) - (a.score ?? 0)
  );
}

function mergeIndependentSources(group: MergeableRumor[]): MergeSource[] {
  const sources = group
    .flatMap((row) => {
      const artifact = ARTIFACT_SIGNAL_RE.test(row.signals ?? "");
      const speculative = SPECULATIVE_SIGNAL_RE.test(row.signals ?? "") && !artifact;
      return (row.representative_sources ?? [])
        .filter((source) => !speculative || isVettedRumorSource(source))
        .map((source) => artifact
          ? {
            ...source,
            claim_mode: source.claim_mode ?? "observed_signal",
            evidence_kind: source.evidence_kind ?? "artifact",
          }
          : source);
    })
    .filter((source): source is MergeSource => Boolean(source?.url))
    .map(withSourceQuality)
    .filter((source) => !isSpeculativeRumorSource(source))
    .sort(compareSources);
  return dedupeRumorSources(sources);
}

function mergeGroup<T extends MergeableRumor>(group: T[]): T {
  const sortedByTime = [...group].sort((a, b) => tsNum(b.last_seen_at) - tsNum(a.last_seen_at));
  const newest = sortedByTime[0];
  const sortedByLead = [...group].sort(compareMergeRows);
  const lead = sortedByLead[0];
  const identityLead = [...group].sort(
    (a, b) => identitySpecificity(b) - identitySpecificity(a) || tsNum(b.last_seen_at) - tsNum(a.last_seen_at),
  )[0];
  const canon = canonicalVersionKey(
    identityLead.model_slug,
    identityLead.version_label,
    identityLead.codename,
  );

  // Preserve every distinct codename attached to the now-single model card.
  // Legacy duplicate rows can contain a broad list on one row ("Sol, Terra,
  // Luna") and one repeated codename on another; unioning keeps the richer
  // display without repeating values.
  const codenameByKey = new Map<string, string>();
  for (const r of sortedByLead) {
    const canonicalCodename = canonicalVersionKey(
      r.model_slug,
      r.version_label,
      r.codename,
    ).codename ?? cleanStr(r.codename);
    for (const part of splitCompoundLabel(canonicalCodename)) {
      const key = squash(part);
      if (key && !codenameByKey.has(key)) codenameByKey.set(key, part);
    }
  }
  const mergedCodename = codenameByKey.size > 0 ? [...codenameByKey.values()].join(", ") : null;

  // A source account is one corroborating origin even when it posted repeatedly.
  // Strictly hypothetical legacy snippets are removed before counts and display.
  const hadRepresentativeEvidence = group.some((row) =>
    (row.representative_sources ?? []).some((source) => Boolean(source?.url))
  );
  const reps = mergeIndependentSources(group);
  const repPlatforms = new Set(reps.map((s) => s.platform).filter(Boolean));
  // Old rows retained only four representative URLs, so exact historic origin
  // counts cannot be reconstructed. Prefer the evidence we can audit instead of
  // carrying forward opaque tail counts that may contain echoes/speculation.
  const platformCount = reps.length > 0
    ? repPlatforms.size
    : hadRepresentativeEvidence
      ? 0
      : Math.max(...group.map((r) => r.platform_count ?? 0), 0);
  const mentionCount = reps.length > 0
    ? reps.length
    : hadRepresentativeEvidence
      ? 0
      : Math.max(...group.map((r) => r.mention_count ?? 0), 0);

  const etaTexts = new Set(
    group
      .map((r) => etaKey((r as { eta_text?: string | null }).eta_text))
      .filter(Boolean) as string[],
  );
  const etaDates = new Set(
    group
      .map((r) => cleanStr((r as { eta_date?: string | null }).eta_date))
      .filter(Boolean) as string[],
  );
  const etaSource = sortedByLead.find(
    (r) =>
      r.claim_type === lead.claim_type &&
      (cleanStr((r as { eta_text?: string | null }).eta_text) ||
        cleanStr((r as { eta_date?: string | null }).eta_date)),
  );

  const merged = { ...lead } as T;
  merged.version_label = canon.label ?? identityLead.version_label ?? newest.version_label;
  merged.codename = mergedCodename ?? canon.codename ?? identityLead.codename ?? newest.codename;
  merged.claim_type = lead.claim_type;
  merged.mention_count = mentionCount;
  merged.platform_count = platformCount;
  merged.representative_sources = reps as T["representative_sources"];
  merged.last_seen_at = newest.last_seen_at;

  // Passthrough fields not in MergeableRumor (present on PublicRumorRow / RumorRow).
  const m = merged as unknown as Record<string, unknown>;
  m.has_credible_source = reps.some(isVettedRumorSource);
  m.eta_text = etaSource ? cleanStr((etaSource as { eta_text?: string | null }).eta_text) : null;
  m.eta_date = etaSource ? cleanStr((etaSource as { eta_date?: string | null }).eta_date) : null;
  m.eta_conflicting =
    group.some((r) => (r as { eta_conflicting?: boolean }).eta_conflicting) ||
    etaTexts.size > 1 ||
    etaDates.size > 1;
  m.first_seen_at =
    group
      .map((r) => (r as { first_seen_at?: string | null }).first_seen_at)
      .filter(Boolean)
      .sort((a, b) => tsNum(a) - tsNum(b))[0] ?? (newest as { first_seen_at?: string | null }).first_seen_at;
  return merged;
}

/**
 * Filter to tracked-frontier rumors and collapse alias-duplicate rows into one
 * card each. In addition to the maintained alias catalog, rows are connected by
 * identities explicitly observed together: "Opus 5" + codename "Honeycomb"
 * bridges a later codename-only Honeycomb row automatically. Singletons pass
 * through with canonical display identity applied.
 */
export function mergeRumorRows<T extends MergeableRumor>(rows: T[]): T[] {
  const filtered: T[] = [];
  for (const r of rows ?? []) {
    const slug = (r.model_slug ?? "").toLowerCase();
    if (!TRACKED_FAMILIES.has(slug)) continue;
    if (isNonFrontierLabel(slug, r.version_label, r.codename)) continue;
    if (isReleasedVersion(slug, r.version_label, r.codename)) continue;
    if (isSupersededVersion(slug, r.version_label, r.codename, r.last_seen_at)) continue;
    filtered.push(r);
  }

  const parent = filtered.map((_row, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    while (parent[index] !== index) {
      const next = parent[index];
      parent[index] = root;
      index = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };

  const tokenOwner = new Map<string, number>();
  filtered.forEach((row, index) => {
    const slug = row.model_slug.toLowerCase();
    for (const token of identityTokens(row)) {
      const scoped = `${slug}:${token}`;
      const owner = tokenOwner.get(scoped);
      if (owner == null) tokenOwner.set(scoped, index);
      else union(index, owner);
    }
  });

  const groups = new Map<number, T[]>();
  filtered.forEach((row, index) => {
    const root = find(index);
    const group = groups.get(root) ?? [];
    group.push(row);
    groups.set(root, group);
  });

  const out: T[] = [];
  for (const group of groups.values()) out.push(mergeGroup(group));
  return out;
}

/**
 * Public quality gate after display-time source cleanup. Curated/artifact
 * sources can surface alone; untracked reports need either two platforms or
 * three independent origins on one platform.
 */
export function isStrongPublicRumor(row: MergeableRumor): boolean {
  const sources = (row.representative_sources ?? []).filter(
    (source) => source?.url && !isSpeculativeRumorSource(source),
  );
  if (sources.length === 0) return false;
  if (sources.some(isVettedRumorSource)) return true;
  const origins = new Set(sources.map(sourceIdentityKey));
  const platforms = new Set(sources.map((source) => source.platform).filter(Boolean));
  const sourceCount = Math.max(origins.size, row.mention_count ?? 0);
  const platformCount = Math.max(platforms.size, row.platform_count ?? 0);
  return sourceCount >= 3 || (sourceCount >= 2 && platformCount >= 2);
}

/** Evidence-first board ordering and corroboration-meter input. */
export function rumorStrengthScore(row: MergeableRumor): number {
  const sources = (row.representative_sources ?? []).filter(
    (source) => source?.url && !isSpeculativeRumorSource(source),
  );
  const sourceRank = Math.max(...sources.map(sourceEvidenceRank), 0);
  const signalRank = ARTIFACT_SIGNAL_RE.test(row.signals ?? "") ? 36 : 0;
  const evidence = Math.max(sourceRank, signalRank);
  return evidence * 10_000 + (row.platform_count ?? 0) * 100 + (row.mention_count ?? 0);
}
