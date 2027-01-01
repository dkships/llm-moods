export type Vendor = "anthropic" | "openai" | "google" | "xai";
export type ModelSlug = "claude" | "chatgpt" | "gemini" | "grok";
export type VendorEventType =
  | "postmortem"
  | "model_launch"
  | "known_regression"
  | "pricing_change"
  | "outage"
  | "infrastructure_change"
  | "incident_observed";

export interface VendorEvent {
  id: string;
  vendor: Vendor;
  /** If omitted, event applies to every model from this vendor. */
  modelSlug?: ModelSlug;
  /** ISO date YYYY-MM-DD. */
  eventDate: string;
  /** ISO date YYYY-MM-DD for ranged events; omit for single-day. */
  eventEndDate?: string;
  eventType: VendorEventType;
  title: string;
  url?: string;
  notes?: string;
  /**
   * model_launch only: the models that came out, spelled as in
   * rankings-snapshot.ts ("GPT-6.3 Astra"). Every launch since 2026-09-01 has
   * them, and each model also needs a row in the model_versions table, added in
   * a migration (version-sentiment.test.ts checks).
   */
  models?: string[];
  /** model_launch only: who can use them. Needed wherever `models` is set. */
  access?: ModelAccess;
}

/** "limited": a closed beta or vetted customers, with no date for anyone else. */
export type ModelAccess = "open" | "limited";

/** One model's newest launch entry. */
export interface ModelLaunch {
  model: string;
  vendor: Vendor;
  modelSlug: ModelSlug;
  /** ISO date YYYY-MM-DD. */
  launchedOn: string;
  access: ModelAccess;
}

export const VENDOR_BY_MODEL: Record<ModelSlug, Vendor> = {
  claude: "anthropic",
  chatgpt: "openai",
  gemini: "google",
  grok: "xai",
};

export const VENDOR_EVENTS: VendorEvent[] = [
  {
    id: "anthropic-2026-bug1-reasoning-effort",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-03-04",
    eventEndDate: "2026-04-07",
    eventType: "known_regression",
    title: "Reasoning effort default lowered (Bug 1)",
    url: "https://www.anthropic.com/engineering/april-23-postmortem",
    notes: "Default reasoning effort changed high → medium for Claude Code. Users reported the model felt 'less intelligent.'",
  },
  {
    id: "anthropic-2026-bug2-thinking-cache",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-03-26",
    eventEndDate: "2026-04-10",
    eventType: "known_regression",
    title: "Thinking-cache bug (Bug 2)",
    url: "https://www.anthropic.com/engineering/april-23-postmortem",
    notes: "Cache cleared thinking every turn instead of once per idle session. Forgetful, repetitive, usage limits drained faster.",
  },
  {
    id: "anthropic-2026-bug3-verbosity-prompt",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-04-16",
    eventEndDate: "2026-04-20",
    eventType: "known_regression",
    title: "≤25-word verbosity prompt (Bug 3)",
    url: "https://www.anthropic.com/engineering/april-23-postmortem",
    notes: "System prompt added a verbosity cap on Opus 4.7. ~3% drop in coding quality evals.",
  },
  {
    id: "anthropic-2026-04-23-postmortem",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-04-23",
    eventType: "postmortem",
    title: "Anthropic publishes Claude Code quality postmortem",
    url: "https://www.anthropic.com/engineering/april-23-postmortem",
  },
  {
    id: "anthropic-opus-4-7-launch",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-04-16",
    eventType: "model_launch",
    title: "Opus 4.7 launch",
    notes: "Date inferred from public chatter (`Opus 4.7 Dropped` posts on April 17).",
  },
  {
    id: "claude-2026-03-27-first-community-signal",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-03-27",
    eventType: "incident_observed",
    title: "First community signal in LLM Vibes",
    notes: "Score fell 32 points (70 → 38) Mar 24 → Mar 27 as Anthropic shipped the cache change.",
  },
  {
    id: "google-gemini-3-5-flash-launch",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-05-19",
    eventType: "model_launch",
    title: "Gemini 3.5 Flash launch",
    url: "https://gemini.google/release-notes/",
    notes: "Date from Google's own release notes (2026.05.19 entry), timed to I/O.",
  },
  {
    id: "anthropic-fable-5-launch",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-06-09",
    eventType: "model_launch",
    title: "Claude Fable 5 launch",
    url: "https://www.anthropic.com/news/claude-fable-5-mythos-5",
    notes: "Launched alongside Claude Mythos 5 (restricted cyberdefender release).",
  },
  {
    id: "anthropic-fable-5-suspension",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-06-12",
    eventEndDate: "2026-06-30",
    eventType: "outage",
    title: "Fable 5 access suspended (US export-control directive)",
    url: "https://www.anthropic.com/news/redeploying-fable-5",
    notes: "US government export-control directive suspended Fable 5 and Mythos 5 access after a reported jailbreak. Lifted June 30.",
  },
  {
    id: "anthropic-fable-5-redeploy",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-07-01",
    eventType: "infrastructure_change",
    title: "Fable 5 redeployed with new cybersecurity classifiers",
    url: "https://www.anthropic.com/news/redeploying-fable-5",
    notes: "Global redeploy behind a retrained safety classifier; some flagged tasks fall back to Opus 4.8.",
  },
  {
    id: "anthropic-fable-5-access-extension",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-07-07",
    eventType: "pricing_change",
    title: "Fable 5 paid-plan access extended",
    notes: "Included-in-plans window extended to July 12 (announced July 7), then to July 19 (announced July 12).",
  },
  {
    id: "anthropic-fable-5-permanent-plans",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-07-20",
    eventType: "pricing_change",
    title: "Fable 5 included in Max and Team Premium plans",
    url: "https://x.com/claudeai/status/2078302415804379218",
    notes:
      "Announced July 18, effective July 20: included at 50% of usage limits, with no end date given; Pro and Team Standard keep usage-credit access plus a one-time $100 credit.",
  },
  {
    id: "openai-gpt-5-6-launch",
    vendor: "openai",
    modelSlug: "chatgpt",
    eventDate: "2026-07-09",
    eventType: "model_launch",
    title: "GPT-5.6 launch",
    notes: "All three variants (Sol, Luna, Terra) went public July 9 per OpenAI's announcement on X, after a late-June partner preview.",
  },
  {
    id: "xai-grok-4-5-launch",
    vendor: "xai",
    modelSlug: "grok",
    eventDate: "2026-07-08",
    eventType: "model_launch",
    title: "Grok 4.5 launch",
    url: "https://x.ai/news/grok-4-5",
    notes: "Announced on x.ai July 8, with Cursor users getting it that day; general release July 9.",
  },
  {
    id: "google-gemini-3-6-flash-launch",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-07-21",
    eventType: "model_launch",
    title: "Gemini 3.6 Flash launch",
    url: "https://ai.google.dev/gemini-api/docs/models/gemini-3.6-flash",
    notes: "GA as gemini-3.6-flash, alongside Gemini 3.5 Flash-Lite and 3.5 Flash Cyber; 3.5 Pro was still in partner testing.",
  },
  {
    id: "anthropic-opus-5-launch",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-07-24",
    eventType: "model_launch",
    title: "Claude Opus 5 launch",
    url: "https://www.anthropic.com/news/claude-opus-5",
    notes: "$5/$25 per million tokens, same as Opus 4.8; new default on Claude Max.",
  },
  {
    id: "xai-grok-4-6-launch",
    vendor: "xai",
    modelSlug: "grok",
    eventDate: "2026-08-12",
    eventType: "model_launch",
    title: "Grok 4.6 launch",
    url: "https://x.ai/news/grok-4-6",
    notes:
      "Announced on x.ai August 12, five weeks after 4.5, focused on long-running agents and more ambitious interactive and visual work. Musk's July 25 'two weeks' estimate slipped a few days.",
  },
  {
    id: "google-gemini-3-7-flash-launch",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-08-13",
    eventType: "model_launch",
    title: "Gemini 3.7 Flash launch",
    url: "https://9to5google.com/2026/08/13/gemini-3-7-flash-launch/",
    notes: "Second Flash release in the summer cadence; superseded three weeks later by 3.8 Flash.",
  },
  {
    id: "anthropic-fable-5-1-launch",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-09-01",
    eventType: "model_launch",
    title: "Claude Fable 5.1 launch",
    url: "https://www.macrumors.com/2026/09/01/anthropic-claude-fable-5-1/",
    notes: "API id claude-fable-5-1 went live the same day, alongside the restricted-access Claude Mythos 5.1 sibling.",
    models: ["Claude Fable 5.1"],
    access: "open",
  },
  {
    id: "google-gemini-3-8-flash-launch",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-09-02",
    eventType: "model_launch",
    title: "Gemini 3.8 Flash launch",
    url: "https://blog.google/innovation-and-ai/models-and-research/gemini-models/3-8-flash-and-3-8-flash-cyber/",
    notes: "Third Flash release in six weeks, with a 3.8 Flash Cyber variant. Introductory pricing $0.75 / $3.75 per million tokens.",
    models: ["Gemini 3.8 Flash"],
    access: "open",
  },
  {
    id: "openai-gpt-6-astra-launch",
    vendor: "openai",
    modelSlug: "chatgpt",
    eventDate: "2026-09-03",
    eventType: "model_launch",
    title: "GPT-6 Astra launch",
    url: "https://www.cnbc.com/2026/09/03/open-ai-astra-gpt-6-cyber.html",
    notes: "Approved-user rollout September 3, general availability the next day. Computer-use headline feature; API priced at 2.5x GPT-5.6 Sol.",
    models: ["GPT-6 Astra"],
    access: "open",
  },
  {
    id: "xai-grok-4-7-launch",
    vendor: "xai",
    modelSlug: "grok",
    eventDate: "2026-09-21",
    eventType: "model_launch",
    title: "Grok 4.7 launch",
    url: "https://x.ai/news/grok-4-7",
    notes: "Announced on x.ai September 21 as xAI's most capable model for coding and knowledge work; 500k context, same token rates as 4.6. Shipped the same day as an API/Grok.com/Grok Build outage.",
    models: ["Grok 4.7"],
    access: "open",
  },
  {
    id: "openai-gpt-6-sol-launch",
    vendor: "openai",
    modelSlug: "chatgpt",
    eventDate: "2026-09-22",
    eventType: "model_launch",
    title: "GPT-6 Sol launch",
    url: "https://siliconangle.com/2026/09/22/anthropic-releases-claude-opus-5-5-and-openai-counters-with-two-cheaper-gpt-6-models/",
    notes: "Shipped alongside GPT-6 Luna, the same day as Opus 5.5. Sol $2/$10 and Luna $0.10/$0.50 per million tokens, half their GPT-5.6 namesakes.",
    models: ["GPT-6 Sol", "GPT-6 Luna"],
    access: "open",
  },
  {
    id: "anthropic-opus-5-5-launch",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-09-22",
    eventType: "model_launch",
    title: "Claude Opus 5.5 launch",
    url: "https://www.anthropic.com/news/claude-opus-5-5",
    notes: "$4/$20 per million tokens, higher five-hour limits on paid plans, and a saved rate-limit reset. Ships with Fable 5.1-style safeguards; flagged tasks fall back to an older model.",
    models: ["Claude Opus 5.5"],
    access: "open",
  },
  {
    id: "anthropic-sonnet-5-5-launch",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-09-28",
    eventType: "model_launch",
    title: "Claude Sonnet 5.5 launch",
    url: "https://techcrunch.com/2026/09/28/anthropic-releases-sonnet-5-5-which-it-calls-a-significantly-cheaper-faster-work-partner/",
    notes: "Same $2/$10 per million tokens as Sonnet 5, over 30% faster output and up to 30% less per task. First Sonnet to ship with frontier-style cyber safeguards.",
    models: ["Claude Sonnet 5.5"],
    access: "open",
  },
  {
    id: "openai-gpt-6-1-sol-launch",
    vendor: "openai",
    modelSlug: "chatgpt",
    eventDate: "2026-09-29",
    eventType: "model_launch",
    title: "GPT-6.1 Sol launch",
    url: "https://techcrunch.com/2026/09/29/openai-launches-gpt-6-1-sol-says-it-nearly-matches-gpt-6-astra-and-costs-less/",
    notes: "Announced at DevDay a week after GPT-6 Sol. Same $2/$10 per million tokens; OpenAI says it nearly matches GPT-6 Astra at one-fifth of Astra's price.",
    models: ["GPT-6.1 Sol"],
    access: "open",
  },
  {
    id: "anthropic-haiku-5-5-launch",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-10-07",
    eventType: "model_launch",
    title: "Claude Haiku 5.5 launch",
    url: "https://www.anthropic.com/claude-haiku-5-5",
    notes: "Third Claude 5.5 model in about a month. $0.10/$0.50 per million tokens up to 100k context, about 75% cheaper to run than Haiku 4.5; first Haiku with effort controls.",
    models: ["Claude Haiku 5.5"],
    access: "open",
  },
  {
    id: "google-gemini-4-argon-launch",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-10-13",
    eventType: "model_launch",
    title: "Gemini 4 Argon launch",
    url: "https://cloud.google.com/blog/products/ai-machine-learning/gemini-4-argon-available-on-google-cloud",
    notes: "Google's new flagship, Stable as gemini-4-argon; takes over from the Gemini 3.1 Pro preview. Introductory $2/$10 per million tokens through November 30, then $4/$20.",
    models: ["Gemini 4 Argon"],
    access: "open",
  },
  {
    id: "google-gemini-4-carbon-launch",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-10-28",
    eventType: "model_launch",
    title: "Gemini 4 Carbon launch",
    url: "https://9to5google.com/2026/10/28/gemini-4-carbon-announcement/",
    notes: "Google's strongest model, pitched at autonomous coding and cyber defense. Available first to trusted cyber defenders in the Fairwind program; developer and consumer access has no date yet.",
    models: ["Gemini 4 Carbon"],
    access: "limited",
  },
  {
    id: "google-gemini-4-carbon-ga",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-11-10",
    eventType: "model_launch",
    title: "Gemini 4 Carbon launch",
    url: "https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-4-carbon-now-available/",
    notes: "Now generally available through the API in Google AI Studio and Gemini for business for paying developers and enterprises; rolling out to Google AI Ultra subscribers in other Google products.",
    models: ["Gemini 4 Carbon"],
    access: "open",
  },
  {
    id: "google-gemini-4-hydrogen-launch",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-11-12",
    eventType: "model_launch",
    title: "Gemini 4 Hydrogen launch",
    url: "https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-hydrogen/",
    notes: "Google's fast Gemini 4 model, generally available as gemini-4-hydrogen and its recommended upgrade from Gemini 3.8 Flash. $1.50/$7.50 per million tokens; thinking level high by default, with a new xhigh level.",
    models: ["Gemini 4 Hydrogen"],
    access: "open",
  },
  {
    id: "google-gemini-4-neon-launch",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-11-18",
    eventType: "model_launch",
    title: "Gemini 4 Neon launch",
    url: "https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/",
    notes: "A new Gemini 4 tier between Hydrogen and Carbon, generally available as gemini-4-neon on the paid API tier. $3/$15 per million tokens; thinking level high by default, with xhigh above it.",
    models: ["Gemini 4 Neon"],
    access: "open",
  },
  {
    id: "google-gemini-helium-launch",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-12-18",
    eventType: "model_launch",
    title: "Gemini Helium launch",
    url: "https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-helium/",
    notes: "Succeeds Gemini 4 Hydrogen as Google's fast model, generally available as gemini-helium on the free and paid API tiers. $1.50/$7.50 per million tokens, the same as Hydrogen; Google names it without a \"4\".",
    models: ["Gemini Helium"],
    access: "open",
  },
  {
    id: "openai-gpt-6-1-terra-launch",
    vendor: "openai",
    modelSlug: "chatgpt",
    eventDate: "2026-10-26",
    eventType: "model_launch",
    title: "GPT-6.1 Terra launch",
    url: "https://developers.openai.com/api/docs/models/gpt-6.1-terra",
    notes: "Brings back the mid tier GPT-6 skipped, between Sol and Luna. $1/$5 per million tokens, half of GPT-6.1 Sol's price; pitched at visual reasoning, computer use and writing.",
    models: ["GPT-6.1 Terra"],
    access: "open",
  },
  {
    id: "anthropic-fable-5-2-launch",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-11-09",
    eventType: "model_launch",
    title: "Claude Fable 5.2 launch",
    url: "https://www.anthropic.com/news/claude-fable-and-mythos-5-2",
    notes: "API id claude-fable-5-2, generally available the same day; the Mythos 5.2 sibling is limited to verified programs. $8/$40 per million tokens, 20% below Fable 5.1.",
    models: ["Claude Fable 5.2"],
    access: "open",
  },
  {
    id: "openai-gpt-6-2-astra-sol-launch",
    vendor: "openai",
    modelSlug: "chatgpt",
    eventDate: "2026-11-17",
    eventType: "model_launch",
    title: "GPT-6.2 Astra and Sol launch",
    url: "https://openai.com/index/introducing-gpt-6-2-astra-sol",
    notes: "Two models at once, in ChatGPT, Codex and the API the same day. Astra is $8/$40 per million tokens, 20% below GPT-6 Astra; Sol keeps GPT-6.1 Sol's $2/$10. OpenAI says both give better results with fewer output tokens.",
    models: ["GPT-6.2 Astra", "GPT-6.2 Sol"],
    access: "open",
  },
  {
    id: "openai-gpt-6-3-astra-launch",
    vendor: "openai",
    modelSlug: "chatgpt",
    eventDate: "2026-12-11",
    eventType: "model_launch",
    title: "GPT-6.3 Astra launch",
    url: "https://openai.com/index/introducing-gpt-6-3-astra",
    notes: "Astra alone, with no new Sol, Terra or Luna. Rolling out in ChatGPT and Codex on paid plans and in the API the same day. $8/$40 per million tokens, unchanged from GPT-6.2 Astra.",
    models: ["GPT-6.3 Astra"],
    access: "open",
  },
  {
    id: "google-gemini-titanium-launch",
    vendor: "google",
    modelSlug: "gemini",
    eventDate: "2026-12-16",
    eventType: "model_launch",
    title: "Gemini Titanium launch",
    url: "https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-titanium-frontier-cyber-defense/",
    notes: "Google's cyber-defense model, open only to vetted partners through the new Fairwind Beacon tier. $6/$30 per million tokens; no date for general access.",
    models: ["Gemini Titanium"],
    access: "limited",
  },
  {
    id: "anthropic-opus-5-6-launch",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-12-21",
    eventType: "model_launch",
    title: "Claude Opus 5.6 launch",
    url: "https://www.anthropic.com/news/claude-opus-5-6",
    notes: "$4/$20 per million tokens, same as Opus 5.5. Paid plans get up to double usage limits until January 3.",
    models: ["Claude Opus 5.6"],
    access: "open",
  },
  {
    id: "anthropic-sonnet-5-6-launch",
    vendor: "anthropic",
    modelSlug: "claude",
    eventDate: "2026-12-21",
    eventType: "model_launch",
    title: "Claude Sonnet 5.6 launch",
    url: "https://www.anthropic.com/news/claude-opus-5-6",
    notes: "Launched with Opus 5.6 at Sonnet 5.5's $2/$10 per million tokens. The new default on Claude's free plan.",
    models: ["Claude Sonnet 5.6"],
    access: "open",
  },
  {
    id: "xai-grok-5-launch",
    vendor: "xai",
    modelSlug: "grok",
    eventDate: "2026-12-31",
    eventType: "model_launch",
    title: "Grok 5 launch",
    url: "https://x.ai/news/grok-5",
    notes: "Launched in beta for coding, engineering and knowledge work. People apply to join, and the API is open to selected enterprise teams; no date for general access. $2/$6 per million tokens, half off during the beta.",
    models: ["Grok 5"],
    access: "limited",
  },
];

export function getEventsForModel(slug: string | undefined): VendorEvent[] {
  if (!slug) return [];
  const normalizedSlug = slug as ModelSlug;
  const vendor = VENDOR_BY_MODEL[normalizedSlug];
  return VENDOR_EVENTS.filter((event) => {
    if (event.modelSlug) return event.modelSlug === normalizedSlug;
    return event.vendor === vendor;
  });
}

/**
 * Every named model with its newest launch entry, newest first. A general
 * release replaces the preview before it, so Gemini 4 Carbon is open since
 * Nov 10 and no longer limited.
 */
export function getModelLaunches(): ModelLaunch[] {
  const byModel = new Map<string, ModelLaunch>();
  const byDate = [...VENDOR_EVENTS].sort((a, b) => a.eventDate.localeCompare(b.eventDate));

  for (const { vendor, modelSlug, eventDate, models, access } of byDate) {
    if (!modelSlug || !models || !access) {
      continue;
    }
    for (const model of models) {
      byModel.set(model, { model, vendor, modelSlug, launchedOn: eventDate, access });
    }
  }

  return [...byModel.values()].sort((a, b) => b.launchedOn.localeCompare(a.launchedOn));
}

const EVENT_TYPE_COLORS: Record<VendorEventType, string> = {
  postmortem: "hsl(220 80% 65%)",
  model_launch: "hsl(200 70% 60%)",
  known_regression: "hsl(0 75% 60%)",
  pricing_change: "hsl(40 85% 60%)",
  outage: "hsl(0 60% 50%)",
  infrastructure_change: "hsl(260 60% 65%)",
  incident_observed: "hsl(38 90% 60%)",
};

export function getEventColor(type: VendorEventType): string {
  return EVENT_TYPE_COLORS[type];
}
