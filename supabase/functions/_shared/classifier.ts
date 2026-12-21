import { normalizeComplaintCategory, normalizePraiseCategory, normalizeSentiment } from "./taxonomy.ts";
import {
  claudeBudgetFields,
  claudeToolChoice,
  defaultToolChoice,
  readToolInput,
  type ClaudeEffort,
  type ToolChoiceMode,
} from "./claude-request.ts";

const API_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
const DEFAULT_MODEL = "gemini-2.5-flash";
type DenoGlobal = typeof globalThis & {
  Deno?: { env: { get(name: string): string | undefined } };
};
type JsonRecord = Record<string, unknown>;

function envValue(name: string, fallback: string): string {
  return (globalThis as DenoGlobal).Deno?.env.get(name) ?? fallback;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

const MAX_REMOTE_429_RETRY_WAIT_MS = Number(envValue("GEMINI_429_MAX_RETRY_WAIT_MS", "65000"));
// 529 = Anthropic "overloaded"; treat as transient so overload events retry/defer
// rather than dead-lettering posts as a non-retryable classifier_error.
// 520-524 = Cloudflare could not reach the provider (OpenAI, 2026-12-16).
const TRANSIENT_STATUSES = new Set([408, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524, 529]);
const SAFE_ERROR_HEADERS = [
  "retry-after",
  "x-ratelimit-limit-requests",
  "x-ratelimit-limit-tokens",
  "x-ratelimit-remaining-requests",
  "x-ratelimit-remaining-tokens",
  "x-ratelimit-reset-requests",
  "x-ratelimit-reset-tokens",
  "x-request-id",
  "x-goog-request-id",
  "anthropic-ratelimit-requests-limit",
  "anthropic-ratelimit-requests-remaining",
  "anthropic-ratelimit-tokens-limit",
  "anthropic-ratelimit-tokens-remaining",
  "anthropic-ratelimit-input-tokens-remaining",
  "anthropic-ratelimit-output-tokens-remaining",
  "request-id",
];

export interface UsageSample {
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  // Prompt-cache reads, billed at ~0.1x input on both Anthropic (explicit
  // cache_control) and OpenAI (automatic prefix caching). Null for Gemini.
  // promptTokens always means freshly-billed input; cache reads live here so
  // the eval harness prices cached runs fairly.
  cacheReadTokens?: number | null;
  // OpenAI echoes the tier that actually served the request ("flex" bills at
  // 50% of standard; "default" when a flex call fell back). Null elsewhere.
  serviceTier?: string | null;
  latencyMs: number;
  mode: "single" | "batch";
}

export type OpenAiServiceTier = "flex" | "auto" | "default";

// How the OpenAI request lays out instructions and posts. GPT-5.6 and later
// cache up to a breakpoint at the END of a message, not an arbitrary shared
// prefix, so one message holding instructions + posts only ever hits on a
// byte-identical request (0 of 76 production calls, 2026-11-18).
//
//   single     [user: instructions + posts]            never cached
//   two_user   [user: instructions] [user: posts]      instructions cached
//   developer  [developer: instructions] [user: posts] instructions cached
export type OpenAiPromptLayout = "single" | "two_user" | "developer";

// What a flex capacity 429 (unbilled) does. "auto" retries the request at
// standard price right away; "defer" returns a quota_deferred result so the
// queue retries on flex after FLEX_DEFER_RETRY_MS. Callers that need an answer
// now (evals, one-shot reclassify) keep the "auto" default.
export type FlexFallback = "auto" | "defer";
export const FLEX_UNAVAILABLE = "flex_unavailable";
const FLEX_DEFER_RETRY_MS = 4 * 60 * 1000;

export interface ClassifyOptions {
  model?: string;
  onUsage?: (sample: UsageSample) => void | Promise<void>;
  // "none" (default) keeps current production behavior. "omit" leaves the
  // field unset entirely, which is required for thinking-only models like
  // gemini-2.5-pro that reject reasoning_effort=none with a 400.
  reasoningEffort?: "none" | "low" | "medium" | "high" | "omit";
  // Override max_tokens for the underlying request. Useful for thinking-only
  // models where the default 4096-token batch budget gets eaten by reasoning.
  maxTokensOverride?: number;
  // OpenAI only. "flex" (production default, env OPENAI_SERVICE_TIER) bills at
  // Batch rates with no batching rework; capacity 429s / timeouts fall back to
  // "auto" for that request. "default" forces standard pricing.
  serviceTier?: OpenAiServiceTier;
  // OpenAI flex only. See FlexFallback.
  flexFallback?: FlexFallback;
  // OpenAI only. Default is env OPENAI_PROMPT_LAYOUT. See OpenAiPromptLayout.
  promptLayout?: OpenAiPromptLayout;
  // Anthropic only. Eval knob; the default is defaultToolChoice(model). Models
  // that reject forcing (Sonnet 5.5, Opus 5.5) get auto either way.
  toolChoice?: ToolChoiceMode;
  // Default is env CLASSIFIER_OUTPUT_FORMAT. See ClassifierOutputFormat.
  outputFormat?: ClassifierOutputFormat;
}

// What a batch reply looks like. Output tokens are most of the classifier bill
// and about two thirds of posts are irrelevant.
//
//   full  every post gets all seven fields, matched to posts by position
//   lean  an irrelevant post gets only {post, relevant:false}; every result
//         carries its post number, so alignByPostNumber places it by key and a
//         skipped post is retried instead of shifting its neighbours' labels
export type ClassifierOutputFormat = "full" | "lean";
const OUTPUT_FORMATS = new Set<ClassifierOutputFormat>(["full", "lean"]);

function outputFormat(options: ClassifyOptions = {}): ClassifierOutputFormat {
  const raw = (options.outputFormat ?? envValue("CLASSIFIER_OUTPUT_FORMAT", "full")).toLowerCase();
  return OUTPUT_FORMATS.has(raw as ClassifierOutputFormat) ? raw as ClassifierOutputFormat : "full";
}

const OPENAI_SERVICE_TIERS = new Set<OpenAiServiceTier>(["flex", "auto", "default"]);
// Flex requests are slower and may hang; bound them so one call can't eat the
// drain's pass budget (a 20-post batch normally completes in well under 60 s).
const OPENAI_FLEX_TIMEOUT_MS = Number(envValue("OPENAI_FLEX_TIMEOUT_MS", "120000"));
// Every other request is bounded too: a hung one would hold the drain until the
// platform kills it at 400 s, losing (and later re-billing) the whole pass. A
// timed-out request is not repeated in the same pass; the rows go to Gemini
// spillover or the next retry. Claude thinks before it answers, so it gets longer.
const CLASSIFIER_TIMEOUT_MS = Number(envValue("CLASSIFIER_TIMEOUT_MS", "90000"));
const ANTHROPIC_TIMEOUT_MS = Number(envValue("ANTHROPIC_TIMEOUT_MS", "180000"));

function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;
}

function isTimeout(e: unknown): boolean {
  return (e as { name?: unknown } | null)?.name === "TimeoutError";
}

// gpt-6.2-sol rejects service_tier=flex on Chat Completions with a 400 ("use
// background=true with background_options.completion_window"), verified
// 2026-11-17. It runs at standard priority, where prompt caching works (see
// OpenAiPromptLayout for what it takes to get a hit).
const NO_FLEX = /^gpt-6\.2/;

export function openAiServiceTier(options: ClassifyOptions = {}): OpenAiServiceTier {
  const raw = (options.serviceTier ?? envValue("OPENAI_SERVICE_TIER", "flex")).toLowerCase();
  const tier = OPENAI_SERVICE_TIERS.has(raw as OpenAiServiceTier) ? raw as OpenAiServiceTier : "flex";
  return tier === "flex" && NO_FLEX.test(classifierModel(options).toLowerCase()) ? "auto" : tier;
}

const OPENAI_PROMPT_LAYOUTS = new Set<OpenAiPromptLayout>(["single", "two_user", "developer"]);

// gpt-6.2-sol caches the instructions under the developer layout (1,936 of
// ~4,300 prompt tokens on a new batch, 2 of 2 probes; two_user got 0 of 2) and
// labels the same as under single (2026-11-18 eval, OPERATIONS-HISTORY). Other
// models keep the layout they were evaluated on. Revert without a redeploy:
// OPENAI_PROMPT_LAYOUT=single.
const DEVELOPER_LAYOUT_MODELS = /^gpt-6\.2/;

function openAiPromptLayout(options: ClassifyOptions = {}): OpenAiPromptLayout {
  const fallback: OpenAiPromptLayout = DEVELOPER_LAYOUT_MODELS.test(classifierModel(options).toLowerCase())
    ? "developer"
    : "single";
  const raw = (options.promptLayout ?? envValue("OPENAI_PROMPT_LAYOUT", fallback)).toLowerCase();
  return OPENAI_PROMPT_LAYOUTS.has(raw as OpenAiPromptLayout) ? raw as OpenAiPromptLayout : fallback;
}

function classifierModel(options: ClassifyOptions = {}): string {
  // CLASSIFIER_MODEL is the provider-neutral knob; GEMINI_CLASSIFIER_MODEL is the
  // legacy name kept as a fallback so an existing secret keeps working.
  return options.model ?? envValue("CLASSIFIER_MODEL", envValue("GEMINI_CLASSIFIER_MODEL", DEFAULT_MODEL));
}

export type ClassifierProvider = "anthropic" | "gemini" | "openai";

// Provider is selected by model-id prefix alone, so setting CLASSIFIER_MODEL (or
// passing options.model) is the only switch needed. claude-* → Anthropic native
// Messages API; gpt-* → OpenAI chat completions; everything else → Gemini's
// OpenAI-compatible endpoint.
export function providerForModel(model: string): ClassifierProvider {
  const normalized = model.toLowerCase();
  if (normalized.startsWith("claude")) return "anthropic";
  if (normalized.startsWith("gpt")) return "openai";
  return "gemini";
}

// The active production model (env-driven) unless an explicit model is passed.
export function resolveClassifierModel(options: ClassifyOptions = {}): string {
  return classifierModel(options);
}

// Returns the API key for the active (or given) model's provider. Callers use
// this instead of reading GEMINI_API_KEY directly so a claude-* model gets the
// Anthropic key rather than a mismatched Gemini key.
export function getClassifierApiKey(model?: string): string | undefined {
  const provider = providerForModel(model ?? classifierModel());
  const env = (globalThis as DenoGlobal).Deno?.env;
  if (provider === "anthropic") return env?.get("ANTHROPIC_API_KEY");
  if (provider === "openai") return env?.get("OPENAI_API_KEY");
  return env?.get("GEMINI_API_KEY");
}

export const CLASSIFY_PROMPT = `You are classifying a social media post about AI language models (ChatGPT, Claude, Gemini, Grok, DeepSeek, Perplexity, etc).

STEP 1 — RELEVANCE
Is this post expressing a PERSONAL opinion about an AI model's quality, behavior, or usefulness based on direct or reported experience?
- RELEVANT: direct experience, quality complaints/praise, model comparisons, switching decisions, user-reported quality trends
  Examples: "Claude keeps refusing my coding requests", "GPT-4 just hallucinated my bibliography", "Claude is way better than GPT for coding", "has anyone noticed Gemini getting worse?", "I switched from ChatGPT to Claude"
- NOT RELEVANT:
  - News articles or research reporting: "PsyPost: ChatGPT acts as a cognitive crutch", "MIT Tech Review: 2025 is the year of AI hype correction", "ChatGPT Global Outage: OpenAI's Critical Disclosure"
  - Novelty / benchmark stunts reported as news: "ChatGPT loses at chess to an Atari 2600", "ChatGPT and DeepSeek play chess against Stockfish"
  - Societal/behavioral/policy commentary about AI in general: "In 10 years will anyone know how to code?", "People are becoming dependent on AI", "why schools should (not) allow LLMs", "A person spending 300 hours with ChatGPT going deranged"
  - Product/feature announcements or changelogs: "ChatGPT rebuilt Scheduled Tasks into its own page, rolling out to paid plans", "Gemini now available on…", anything framed as "introducing / rolling out / now available"
  - Third-party business decisions that mention a model: "DeviantArt added a Grok video generator", "Company X is using ChatGPT for interviews"
  - Benchmark/spec reporting without personal opinion: "Gemini 3 Flash: 218 tokens/sec vs GPT-4.5: 125 t/s"
  - Pricing observations without quality judgment: "ChatGPT costs the same as a Starbucks drink"
  - Pure news/funding/company strategy: "OpenAI raised $6B", "Sam Altman tweeted about AGI"
  - Tutorials with no quality opinion: "Here's a tutorial on using the ChatGPT API"
  - Ads, affiliate posts, newsletter promos, or company marketing unless the author gives direct model-quality experience
  - Posts where the model is mentioned but the opinion is about something else entirely (a platform, a person, society)

KEY TEST: Ask yourself "Is this person expressing satisfaction or frustration with the MODEL ITSELF based on using it?" If no → not relevant. When unsure whether a post is personal experience vs. news/announcement/commentary, DEFAULT TO NOT RELEVANT.

If not relevant, return {"relevant": false, "sentiment": null, "complaint_category": null, "praise_category": null, "confidence": 0.0, "language": null, "english_translation": null}

STEP 1b — LANGUAGE
If the post is NOT in English, detect the language (ISO 639-1 code, e.g. "ja", "ko", "zh", "de", "fr", "es", "pt") and provide a concise English translation. Classify sentiment based on the translated meaning.
If the post IS in English, set "language" to null and "english_translation" to null.

STEP 2 — SENTIMENT
- "positive": Praising quality, impressed by output, favorably comparing to alternatives, expressing satisfaction
- "negative": Complaining about quality, frustrated with output, unfavorably comparing, expressing disappointment
- "neutral": Genuinely mixed or purely factual comparison with no opinion. Use it when that is truly the case — do not force polarity onto ambiguous posts; reflect genuine ambiguity as confidence 0.5-0.6 instead.

IMPORTANT: If the post describes switching away from, leaving, or replacing this model, that is NEGATIVE sentiment — even if the overall tone is positive. "I'm happily moving to X, done with Y" is negative for Y. Conversely, if someone is switching TO this model, that is POSITIVE for it.

IMPORTANT: Watch for sarcasm and irony. If the surface tone seems positive but the underlying meaning is critical or mocking, classify based on the TRUE intent. Example: "At least ChatGPT would be sycophants who read books" is NEGATIVE (calling the model sycophantic), not positive.

STEP 3 — CATEGORY
If negative, set complaint_category to one of: lazy_responses, hallucinations, refusals, coding_quality, speed, general_drop, pricing_value, censorship, context_window, api_reliability, multimodal_quality, reasoning
If positive, set praise_category to one of: output_quality, coding_quality, speed, reasoning, creativity, value, reliability, context_handling, multimodal_quality, general_improvement
If neutral, both should be null.

Category guidance:
- hallucinations: The model generated factually incorrect information. NOT someone using the model to generate content.
- censorship: The model refused content due to safety filters. NOT copyright concerns about AI-generated content.
- general_drop: Quality declined compared to before. NOT societal concerns about AI dependency.
- lazy_responses: Short, generic, or low-effort text responses. NOT image/video generation artifacts (use multimodal_quality).
- multimodal_quality: Issues with image, video, or audio generation quality.

STEP 4 — CONFIDENCE (0.0-1.0)
- 0.9-1.0: Explicitly names a model AND has clear sentiment from direct experience ("Claude 3.5 is amazing at code")
- 0.7-0.8: Clearly about a model with discernible sentiment, but less direct
- 0.5-0.6: Ambiguous — could be about this model, or sentiment is unclear
- Below 0.5: Weak signal, likely not relevant

Return ONLY valid JSON:
{"result":{"relevant": true/false, "sentiment": "positive"/"negative"/"neutral"/null, "complaint_category": "<category>"/null, "praise_category": "<category>"/null, "confidence": 0.0-1.0, "language": "<iso-code>"/null, "english_translation": "<translation>"/null}}

Post to classify: `;

const BATCH_CLASSIFY_PROMPT = `You are classifying social media posts about AI language models (ChatGPT, Claude, Gemini, Grok, DeepSeek, Perplexity, etc).

For EACH post, determine:

RELEVANCE: Is this post expressing a PERSONAL opinion about an AI model's quality, behavior, or usefulness based on direct or reported experience?
- RELEVANT: direct experience, quality complaints/praise, model comparisons, switching decisions, user-reported quality trends
  Examples: "Claude keeps refusing my coding requests", "GPT-4 just hallucinated my bibliography", "Claude is way better than GPT for coding", "has anyone noticed Gemini getting worse?", "I switched from ChatGPT to Claude"
- NOT RELEVANT:
  - News/research/novelty reporting, incl. benchmark stunts: "PsyPost: ChatGPT acts as a cognitive crutch", "ChatGPT loses at chess to an Atari 2600", "ChatGPT and DeepSeek play chess against Stockfish"
  - Societal/behavioral/policy commentary: "In 10 years will anyone know how to code?", "People are becoming dependent on AI", "why schools should (not) allow LLMs"
  - Product/feature announcements or changelogs: "ChatGPT rebuilt Scheduled Tasks into its own page, rolling out to paid plans", "Gemini now available on…", anything framed as "introducing / rolling out / now available"
  - Third-party business decisions mentioning a model: "DeviantArt added a Grok video generator"
  - Benchmark/spec comparisons without personal opinion: "Gemini 3 Flash: 218 tokens/sec vs GPT-4.5: 125 t/s"
  - Pricing observations without quality judgment: "ChatGPT costs the same as a Starbucks drink"
  - Pure news/funding/company strategy: "OpenAI raised $6B"
  - Ads, affiliate posts, newsletter promos, or company marketing unless the author gives direct model-quality experience
  - Posts where the model is mentioned but the opinion is about something else (a platform, a person, society)

KEY TEST: "Is this person expressing satisfaction or frustration with the MODEL ITSELF based on using it?" If no → not relevant. When unsure whether a post is personal experience vs. news/announcement/commentary, DEFAULT TO NOT RELEVANT.

LANGUAGE: If a post is NOT in English, detect the language (ISO 639-1 code) and provide a concise English translation. Classify sentiment based on the translated meaning. If the post IS in English, set both to null.

SENTIMENT (if relevant):
- "positive": praising, impressed, satisfied
- "negative": complaining, frustrated, disappointed
- "neutral": genuinely mixed or purely factual. Use it when that is truly the case — do not force polarity onto ambiguous posts; reflect genuine ambiguity as confidence 0.5-0.6 instead.

IMPORTANT: If the post describes switching away from, leaving, or replacing the model being discussed, that is NEGATIVE sentiment — even if the overall tone is positive. "I'm happily moving to X, done with Y" is negative for Y. Conversely, if someone is switching TO the model, that is POSITIVE.

IMPORTANT: Watch for sarcasm and irony. Classify based on TRUE intent, not surface tone. "At least ChatGPT would be sycophants" is NEGATIVE.

CATEGORY (if relevant):
If negative: lazy_responses, hallucinations, refusals, coding_quality, speed, general_drop, pricing_value, censorship, context_window, api_reliability, multimodal_quality, reasoning
If positive: output_quality, coding_quality, speed, reasoning, creativity, value, reliability, context_handling, multimodal_quality, general_improvement

Category guidance: hallucinations = model generated false info (NOT someone using the model to generate content). censorship = model refused due to safety filters (NOT copyright concerns). general_drop = quality declined (NOT societal AI concerns). lazy_responses = low-effort text (NOT image/video artifacts — use multimodal_quality).

CONFIDENCE: 0.0-1.0 (0.9+ = explicit model name + clear sentiment from direct experience, 0.7-0.8 = clear but indirect, below 0.5 = weak)

Return ONLY a JSON object with one result per post in the same order:
{"results":[{"relevant": true/false, "sentiment": "..."/null, "complaint_category": "..."/null, "praise_category": "..."/null, "confidence": 0.0-1.0, "language": "..."/null, "english_translation": "..."/null}, ...]}

Posts to classify:
`;

// Classifier input cap (chars). Was 600, which cut long Reddit self-posts whose
// sentiment-bearing verdict lands at the end ("...so I cancelled my sub"); ingest
// stores up to 2000 chars of content (scrape-reddit-apify) so 2000 matches what
// the pipeline already keeps. Cost impact is input-tokens only (~$1-2/mo at
// Haiku 4.5 $1/MTok; output is fixed-shape JSON and unchanged).
const CLASSIFY_INPUT_MAX_CHARS = 2000;

const TARGETED_OUTPUT_FULL = `Return ONLY a JSON object with one result per post in the same order:
{"results":[{"relevant": true/false, "sentiment": "..."/null, "complaint_category": "..."/null, "praise_category": "..."/null, "confidence": 0.0-1.0, "language": "..."/null, "english_translation": "..."/null}, ...]}

Posts to classify:
`;

const BATCH_CLASSIFY_TARGETED_PROMPT = `You are classifying social media posts about AI language models. Each post has a TARGET MODEL indicated in brackets. You must classify the sentiment SPECIFICALLY TOWARD that target model.

IMPORTANT: A post may mention multiple AI models. Focus ONLY on what it says about the TARGET model. For example:
- "DeepSeek just debugged a massive Stripe mess that Gemini made" → [TARGET: Gemini] = NEGATIVE (Gemini made a mess), [TARGET: DeepSeek] = POSITIVE (DeepSeek fixed it)
- "I switched from ChatGPT to Claude and it's so much better" → [TARGET: Claude] = POSITIVE, [TARGET: ChatGPT] = NEGATIVE
- "I'm settling into Mistral comfortably, with the desire to let go of ChatGPT" → [TARGET: ChatGPT] = NEGATIVE (wants to leave), [TARGET: Mistral] = POSITIVE (settling in happily)

CONTRAST PATTERNS — read carefully, the surface tone often misleads:
- "ChatGPT can be misleading and overreaching, which Claude is not as good at" → [TARGET: Claude] = NEGATIVE (the "not as good at" applies to Claude per the sentence structure — it's saying Claude IS misleading too, just less skillfully). Look at what adjectives ATTACH to the target by sentence structure, not what's nearby.
- "Claude nailed the reasoning, but ChatGPT excels at prose" → [TARGET: Claude] = POSITIVE (nailed reasoning), [TARGET: ChatGPT] = POSITIVE (excels at prose). Both can be positive.
- "Moving from ChatGPT to Claude because of hallucinations" → [TARGET: ChatGPT] = NEGATIVE (the reason for leaving is the target's flaw), [TARGET: Claude] = POSITIVE (chosen as replacement)
- "Gemini 3 outperforms Claude on benchmarks but Claude still wins on long context" → [TARGET: Gemini] = POSITIVE (outperforms), [TARGET: Claude] = POSITIVE (wins on long context). Comparative wins both ways.
- "X is faster than Y but less accurate" → when two attributes trade off, pick the sentiment for the attribute the author seems to weight more; if the trade-off is genuinely balanced, use "neutral". Only ever output "positive", "negative", or "neutral" — no other sentiment values exist.

CRITICAL: The overall TONE of a sentence may differ from sentiment toward the TARGET model. Always ask: is the author expressing satisfaction or frustration with the TARGET specifically? Switching away from / leaving / replacing the target = NEGATIVE, even if the overall tone is positive ("I'm happily moving to X, done with TARGET" is negative for TARGET). Switching to / adopting / praising the target = POSITIVE.

DISAMBIGUATION RULE: When a sentence says "X is [adjective] which Y is not as good at", the [adjective] applies to BOTH X and Y — Y is just less proficient at being [adjective]. If [adjective] is negative ("misleading", "overreaching"), both targets are NEGATIVE. If [adjective] is positive ("careful", "thoughtful"), both are POSITIVE (with Y less so).

For EACH post, determine:

RELEVANCE: Is this post expressing a PERSONAL opinion about the TARGET model's quality, behavior, or usefulness based on direct or reported experience? If the target model is only mentioned in passing with no opinion about it, mark as not relevant.
- RELEVANT: direct experience, quality complaints/praise, model comparisons, switching decisions, user-reported quality trends
  Examples: "Claude keeps refusing my coding requests", "GPT just hallucinated my bibliography", "has anyone noticed Gemini getting worse?", "I switched from ChatGPT to Claude"
- IMPLICIT TARGET: if the post context says it was posted in the TARGET model's dedicated community (e.g. "(posted in r/ClaudeAI)") or is an App Store review of the TARGET model's app, the author may refer to the target implicitly — "it just deleted my whole repo" in r/ClaudeAI is a RELEVANT experience post about Claude even though no model is named. For app reviews, judge only opinions about the MODEL's output/behavior; app-shell complaints (login, crashes, billing, UI) stay NOT RELEVANT.
- NOT RELEVANT (return relevant:false, sentiment:null even when a model name appears and the tone seems positive/negative):
  - Pure availability/status posts with no judgment of output quality: "is X down?", outage reports, login failures, 5xx/API errors, app crashes, billing/subscription gripes about the app or plan. (Complaints that the model's OUTPUT quality degraded remain relevant negative — api_reliability.)
  - News / research / novelty reporting, incl. benchmark stunts: "ChatGPT loses at chess to an Atari 2600", "ChatGPT and DeepSeek play chess against Stockfish", "study finds ChatGPT acts as a cognitive crutch"
  - Product / feature announcements or changelogs: "ChatGPT rebuilt Scheduled Tasks into its own page, rolling out to paid plans", "Gemini now available on…", anything framed as "introducing / rolling out / now available"
  - Societal / policy / behavioral commentary: "why schools should (not) allow LLMs", "people are becoming dependent on AI", "in 10 years will anyone know how to code?"
  - Third-party business decisions mentioning the model, benchmark/spec tables without personal opinion, pricing without a quality judgment, funding/company strategy, tutorials, ads/affiliate/newsletter/marketing.
  - Posts where the model is named but the opinion is about something else (a platform, a person, society).
- KEY TEST: "Is this person expressing satisfaction or frustration with the TARGET MODEL ITSELF based on using it?" If no → relevant:false. When unsure whether a post is personal experience vs. news/announcement/commentary, DEFAULT TO NOT RELEVANT.

LANGUAGE: If a post is NOT in English, detect the language (ISO 639-1 code) and provide a concise English translation. Classify sentiment based on the translated meaning. If the post IS in English, set both to null.

SENTIMENT (if relevant, toward the TARGET model only):
- "positive": praising, impressed, satisfied with the target model
- "negative": complaining, frustrated, disappointed with the target model
- "neutral": genuinely mixed or purely factual about the target model. Use it when that is truly the case — do not force polarity onto ambiguous posts; reflect genuine ambiguity as confidence 0.5-0.6 instead.

IMPORTANT: Watch for sarcasm and irony. Classify based on TRUE intent, not surface tone. Example: "At least ChatGPT would be sycophants who read books" is NEGATIVE toward ChatGPT (calling the model sycophantic), not positive.

CATEGORY (if relevant):
If negative: lazy_responses, hallucinations, refusals, coding_quality, speed, general_drop, pricing_value, censorship, context_window, api_reliability, multimodal_quality, reasoning
If positive: output_quality, coding_quality, speed, reasoning, creativity, value, reliability, context_handling, multimodal_quality, general_improvement

Category guidance: hallucinations = model generated factually incorrect info (NOT someone using the model to generate content). censorship = model refused due to safety filters (NOT copyright concerns about AI content). general_drop = quality declined vs before (NOT societal concerns about AI dependency). lazy_responses = low-effort text (NOT image/video artifacts — use multimodal_quality).

CONFIDENCE: 0.0-1.0 (0.9+ = explicit target model name + clear sentiment from direct experience, 0.7-0.8 = clear but indirect, below 0.5 = weak)

${TARGETED_OUTPUT_FULL}`;

const TARGETED_OUTPUT_LEAN = `Return ONLY a JSON object with exactly one result for EVERY post, in the same order. "post" is the post's number. Never skip a post: a post that is not relevant still gets its short result.
- Not relevant: {"post": 1, "relevant": false} and nothing else.
- Relevant: {"post": 2, "relevant": true, "sentiment": "...", "complaint_category": "..."/null, "praise_category": "..."/null, "confidence": 0.0-1.0, "language": "..."/null, "english_translation": "..."/null}
{"results":[...]}

Posts to classify:
`;

// Appended to the category guidance in the lean prompt. The 2026-10-07 eval
// found smaller models confuse exactly these pairs.
const LEAN_CATEGORY_NOTES = `
- general_improvement only when the author says the model got BETTER THAN BEFORE; general praise is output_quality.
- general_drop only when the author claims a DECLINE; a complaint that fits no category is "other".`;

const CATEGORY_GUIDANCE_END = "lazy_responses = low-effort text (NOT image/video artifacts — use multimodal_quality).";

const LEAN_TARGETED_PROMPT = BATCH_CLASSIFY_TARGETED_PROMPT
  .replace(TARGETED_OUTPUT_FULL, () => TARGETED_OUTPUT_LEAN)
  .replace(CATEGORY_GUIDANCE_END, () => CATEGORY_GUIDANCE_END + LEAN_CATEGORY_NOTES);

export type ClassifierStatus = "classified" | "irrelevant" | "classifier_error" | "parse_error" | "quota_deferred";

export interface ClassifyResult {
  relevant: boolean;
  sentiment: string | null;
  complaint_category: string | null;
  praise_category: string | null;
  confidence: number;
  language?: string | null;
  english_translation?: string | null;
  status?: ClassifierStatus;
  error?: string | null;
  error_type?: string | null;
  request_error_id?: string | null;
  retry_after_ms?: number | null;
}

interface SkippedResultMetadata {
  error_type?: string | null;
  request_error_id?: string | null;
  retry_after_ms?: number | null;
}

function makeSkippedResult(
  status: Exclude<ClassifierStatus, "classified" | "irrelevant">,
  error: string,
  metadata: SkippedResultMetadata = {},
): ClassifyResult {
  return {
    relevant: false,
    sentiment: null,
    complaint_category: null,
    praise_category: null,
    confidence: 0,
    status,
    error,
    error_type: metadata.error_type ?? null,
    request_error_id: metadata.request_error_id ?? null,
    retry_after_ms: metadata.retry_after_ms ?? null,
  };
}

const IRRELEVANT_RESULT: ClassifyResult = {
  relevant: false,
  sentiment: null,
  complaint_category: null,
  praise_category: null,
  confidence: 0,
  status: "irrelevant",
  error: null,
};

export function isClassifierFailure(result: ClassifyResult | undefined | null): boolean {
  return result?.status === "classifier_error"
    || result?.status === "parse_error"
    || result?.status === "quota_deferred";
}

function readUsageField(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function emitUsage(
  options: ClassifyOptions,
  model: string,
  mode: "single" | "batch",
  responseData: unknown,
  startedAt: number,
): Promise<void> {
  if (!options.onUsage) return;
  const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
  const usage = isRecord(responseData) && isRecord(responseData.usage) ? responseData.usage : null;
  const promptTokens = usage ? readUsageField(usage.prompt_tokens) : null;
  // Anthropic path: cache reads arrive pre-split via the synthetic envelope.
  // OpenAI path: automatic prefix-caching reads are INSIDE prompt_tokens
  // (usage.prompt_tokens_details.cached_tokens, billed ~0.1x) — split them out
  // so promptTokens uniformly means freshly-billed input across providers.
  const anthropicCacheRead = usage ? readUsageField(usage.cache_read_input_tokens) : null;
  const openAiCached = usage && isRecord(usage.prompt_tokens_details)
    ? readUsageField(usage.prompt_tokens_details.cached_tokens)
    : null;
  const splitOpenAiCache = anthropicCacheRead === null && openAiCached !== null && promptTokens !== null;
  const sample: UsageSample = {
    model,
    promptTokens: splitOpenAiCache ? Math.max(0, promptTokens - openAiCached) : promptTokens,
    completionTokens: usage ? readUsageField(usage.completion_tokens) : null,
    totalTokens: usage ? readUsageField(usage.total_tokens) : null,
    cacheReadTokens: anthropicCacheRead ?? openAiCached,
    serviceTier: isRecord(responseData) && typeof responseData.service_tier === "string" ? responseData.service_tier : null,
    latencyMs,
    mode,
  };
  try {
    await options.onUsage(sample);
  } catch {
    // Usage telemetry is best-effort; never let it break classification.
  }
}

function parseResult(value: unknown): ClassifyResult {
  if (!isRecord(value)) return makeSkippedResult("parse_error", "result_not_object");
  if (typeof value.relevant !== "boolean") return makeSkippedResult("parse_error", "missing_relevant_boolean");
  if (value.relevant === false) return IRRELEVANT_RESULT;

  const sentiment = normalizeSentiment(nullableString(value.sentiment));
  if (!sentiment) return makeSkippedResult("parse_error", "missing_or_invalid_sentiment");

  const rawConfidence = typeof value.confidence === "number" ? value.confidence : NaN;
  if (!Number.isFinite(rawConfidence)) return makeSkippedResult("parse_error", "missing_confidence");
  const confidence = Math.max(0, Math.min(1, rawConfidence));

  const complaintCategory = normalizeComplaintCategory(nullableString(value.complaint_category));
  const praiseCategory = normalizePraiseCategory(nullableString(value.praise_category));

  return {
    relevant: true,
    sentiment,
    complaint_category: sentiment === "negative" ? complaintCategory ?? "other" : null,
    praise_category: sentiment === "positive" ? praiseCategory : null,
    confidence,
    language: nullableString(value.language),
    english_translation: nullableString(value.english_translation),
    status: "classified",
    error: null,
  };
}

const CLASSIFICATION_RESULT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "relevant",
    "sentiment",
    "complaint_category",
    "praise_category",
    "confidence",
    "language",
    "english_translation",
  ],
  properties: {
    relevant: { type: "boolean" },
    sentiment: { type: ["string", "null"], enum: ["positive", "negative", "neutral", null] },
    complaint_category: {
      type: ["string", "null"],
      enum: [
        "lazy_responses",
        "hallucinations",
        "refusals",
        "coding_quality",
        "speed",
        "general_drop",
        "pricing_value",
        "censorship",
        "context_window",
        "api_reliability",
        "multimodal_quality",
        "reasoning",
        "other",
        null,
      ],
    },
    praise_category: {
      type: ["string", "null"],
      enum: [
        "output_quality",
        "coding_quality",
        "speed",
        "reasoning",
        "creativity",
        "value",
        "reliability",
        "context_handling",
        "multimodal_quality",
        "general_improvement",
        null,
      ],
    },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    language: { type: ["string", "null"] },
    english_translation: { type: ["string", "null"] },
  },
};

// Lean batch items: one of two closed shapes, picked by `relevant`.
const LEAN_ITEM_SCHEMA = {
  anyOf: [
    {
      type: "object",
      additionalProperties: false,
      required: ["post", "relevant"],
      properties: { post: { type: "integer" }, relevant: { type: "boolean", enum: [false] } },
    },
    {
      type: "object",
      additionalProperties: false,
      required: ["post", ...CLASSIFICATION_RESULT_SCHEMA.required],
      properties: {
        post: { type: "integer" },
        ...CLASSIFICATION_RESULT_SCHEMA.properties,
        relevant: { type: "boolean", enum: [true] },
      },
    },
  ],
};

function responseSchema(mode: "single" | "batch", format: ClassifierOutputFormat = "full") {
  const items = format === "lean" ? LEAN_ITEM_SCHEMA : CLASSIFICATION_RESULT_SCHEMA;
  return mode === "single"
    ? {
      name: "llm_vibes_single_classification",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["result"],
        properties: { result: CLASSIFICATION_RESULT_SCHEMA },
      },
    }
    : {
      name: "llm_vibes_batch_classification",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["results"],
        properties: { results: { type: "array", items } },
      },
    };
}

// gpt-6.1-sol has no reasoning_effort "none" (HTTP 400, verified 2026-10-07);
// "low" is its floor. gpt-6.1-terra accepts "none" but also gets "low": the
// 2026-10-29 eval scored them within noise (OPERATIONS-HISTORY). gpt-6.2-sol
// lists low..max with no "none" either. Every other model keeps "none".
const NO_NONE_EFFORT = /^gpt-6\.[12]/;

function defaultReasoningEffort(model: string): "none" | "low" {
  return NO_NONE_EFFORT.test(model.toLowerCase()) ? "low" : "none";
}

// Instructions and posts kept apart so the OpenAI path can put a message
// boundary (a cache breakpoint) between them.
interface PromptParts {
  instructions: string;
  postsBlock: string;
}

function openAiMessages(parts: PromptParts, layout: OpenAiPromptLayout) {
  if (layout === "single") {
    return [{ role: "user", content: parts.instructions + parts.postsBlock }];
  }

  const instructionRole = layout === "developer" ? "developer" : "user";
  return [
    { role: instructionRole, content: parts.instructions },
    { role: "user", content: parts.postsBlock },
  ];
}

function requestBody(
  prompt: string | PromptParts,
  maxTokens: number,
  mode: "single" | "batch",
  options: ClassifyOptions = {},
  tierOverride?: OpenAiServiceTier,
) {
  const model = classifierModel(options);
  const provider = providerForModel(model);
  const effort = options.reasoningEffort ?? defaultReasoningEffort(model);
  const body: Record<string, unknown> = {
    model,
    messages: typeof prompt === "string"
      ? [{ role: "user", content: prompt }]
      : openAiMessages(prompt, openAiPromptLayout(options)),
    response_format: {
      type: "json_schema",
      json_schema: responseSchema(mode, outputFormat(options)),
    },
  };
  if (provider === "openai") {
    // GPT-5.x chat completions reject `max_tokens` (use max_completion_tokens)
    // and reject any non-default `temperature`; forced json_schema output keeps
    // classification stable without it.
    body.max_completion_tokens = maxTokens;
    const tier = tierOverride ?? openAiServiceTier(options);
    if (tier !== "default") body.service_tier = tier;
  } else {
    body.max_tokens = maxTokens;
    body.temperature = 0;
  }
  if (effort !== "omit") {
    body.reasoning_effort = effort;
  }
  return JSON.stringify(body);
}

function retryAfterMs(res: Response | null): number | null {
  const retryAfter = res?.headers.get("retry-after");
  if (!retryAfter) return null;
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds > 0) return Math.round(seconds * 1000);
  const dateMs = Date.parse(retryAfter);
  if (Number.isFinite(dateMs)) return Math.max(0, dateMs - Date.now());
  return null;
}

function retryDelayMs(res: Response | null, attempt: number): number {
  const explicitRetryAfter = retryAfterMs(res);
  if (explicitRetryAfter !== null) return explicitRetryAfter;
  const base = Math.min(20_000, 1_000 * (2 ** attempt));
  return Math.round(base * (0.5 + Math.random()));
}

let requestErrorSequence = 0;

function nextRequestErrorId(): string {
  requestErrorSequence = (requestErrorSequence + 1) % 1_000_000;
  return `${Date.now().toString(36)}-${requestErrorSequence}`;
}

function clipped(value: unknown, maxLength = 220): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function sanitizedHeaders(res: Response): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const name of SAFE_ERROR_HEADERS) {
    const value = res.headers.get(name);
    if (value) headers[name] = value;
  }
  return headers;
}

async function readGeminiFailure(res: Response): Promise<{
  reason: string;
  statusText: string | null;
  errorType: string | null;
  retryAfterMs: number | null;
  headers: Record<string, string>;
}> {
  const retryMs = retryAfterMs(res);
  let parsed: unknown;
  let raw: string | null = null;

  try {
    raw = await res.text();
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }

  const parsedRecord = isRecord(parsed) ? parsed : {};
  const error = isRecord(parsedRecord.error) ? parsedRecord.error : parsedRecord;
  const details = Array.isArray(error.details) ? error.details : [];
  const quotaViolation = details
    .flatMap((detail) => isRecord(detail) && Array.isArray(detail.violations) ? detail.violations.filter(isRecord) : [])
    .find((violation) => violation.quotaMetric || violation.quotaId || violation.quota_metric || violation.quota_id);
  const findDetailString = (key: string) => {
    const detail = details.find((entry) => isRecord(entry) && typeof entry[key] === "string");
    return isRecord(detail) ? detail[key] : undefined;
  };
  const statusText = clipped(error.status ?? error.type ?? parsedRecord.status ?? parsedRecord.type);
  const message = clipped(error.message ?? parsedRecord.message ?? raw, 260);
  const quotaReason = clipped(
    findDetailString("reason")
      ?? findDetailString("quota_limit")
      ?? findDetailString("quotaLimit")
      ?? quotaViolation?.quotaMetric
      ?? quotaViolation?.quotaId
      ?? quotaViolation?.quota_metric
      ?? quotaViolation?.quota_id
      ?? error.code,
    120,
  );
  const headers = sanitizedHeaders(res);
  const headerDetail = Object.entries(headers)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
  const parts = [
    `HTTP ${res.status}`,
    statusText,
    quotaReason,
    message,
    headerDetail || null,
  ].filter(Boolean);

  return {
    reason: parts.join(" | "),
    statusText,
    errorType: quotaReason ?? statusText,
    retryAfterMs: retryMs,
    headers,
  };
}

// Anthropic errors are shaped {type:"error", error:{type, message}} — different
// from Gemini's. Parse them so 429/529 carry a usable reason + retry-after rather
// than being mis-read by readGeminiFailure and dropped to a non-retryable error.
async function readAnthropicFailure(res: Response): Promise<{
  reason: string;
  statusText: string | null;
  errorType: string | null;
  retryAfterMs: number | null;
  headers: Record<string, string>;
}> {
  const retryMs = retryAfterMs(res);
  let parsed: unknown;
  let raw: string | null = null;
  try {
    raw = await res.text();
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }

  const parsedRecord = isRecord(parsed) ? parsed : {};
  const error = isRecord(parsedRecord.error) ? parsedRecord.error : parsedRecord;
  const errorType = clipped(error.type ?? parsedRecord.type, 120);
  const message = clipped(error.message ?? parsedRecord.message ?? raw, 260);
  const headers = sanitizedHeaders(res);
  const headerDetail = Object.entries(headers)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
  const parts = [`HTTP ${res.status}`, errorType, message, headerDetail || null].filter(Boolean);

  return {
    reason: parts.join(" | "),
    statusText: errorType,
    errorType,
    retryAfterMs: retryMs,
    headers,
  };
}

async function fetchGemini(
  prompt: string,
  apiKey: string,
  maxTokens: number,
  mode: "single" | "batch",
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<Response | ClassifyResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await fetch(API_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: requestBody(prompt, maxTokens, mode, options),
        signal: timeoutSignal(CLASSIFIER_TIMEOUT_MS),
      });
    } catch (e) {
      if (attempt === 2 || isTimeout(e)) {
        return makeSkippedResult("classifier_error", e instanceof Error ? e.message : String(e));
      }
      await new Promise((r) => setTimeout(r, retryDelayMs(null, attempt)));
      continue;
    }

    if (res.ok) return res;

    if (res.status === 429) {
      const details = await readGeminiFailure(res);
      const requestErrorId = nextRequestErrorId();
      if (logError) {
        await logError(`Gemini request quota deferred (${requestErrorId}): ${details.reason}`, "classify-request-quota");
      }
      if (
        details.retryAfterMs !== null
        && details.retryAfterMs > 0
        && details.retryAfterMs <= MAX_REMOTE_429_RETRY_WAIT_MS
        && attempt < 2
      ) {
        if (logError) {
          await logError(
            `Gemini 429 retry-after ${details.retryAfterMs}ms, retrying request ${requestErrorId} (attempt ${attempt + 1}/3)`,
            "classify-request-retry-after",
          );
        }
        await new Promise((r) => setTimeout(r, details.retryAfterMs!));
        continue;
      }

      return makeSkippedResult("quota_deferred", details.reason, {
        error_type: details.errorType ?? "RESOURCE_EXHAUSTED",
        request_error_id: requestErrorId,
        retry_after_ms: details.retryAfterMs,
      });
    }

    if (!TRANSIENT_STATUSES.has(res.status) || attempt === 2) {
      const details = await readGeminiFailure(res);
      const requestErrorId = nextRequestErrorId();
      if (logError) await logError(`Gemini request failed (${requestErrorId}): ${details.reason}`, "classify-request-error");
      return makeSkippedResult("classifier_error", details.reason, {
        error_type: details.errorType,
        request_error_id: requestErrorId,
        retry_after_ms: details.retryAfterMs,
      });
    }

    const waitMs = retryDelayMs(res, attempt);
    if (logError) await logError(`Gemini HTTP ${res.status}, retrying in ${waitMs}ms (attempt ${attempt + 1}/3)`, "classify-retry");
    await new Promise((r) => setTimeout(r, waitMs));
  }

  return makeSkippedResult("classifier_error", "retry_exhausted");
}

// OpenAI path: same request/response dialect as the Gemini path (chat
// completions + strict json_schema response_format), but no Postgres quota
// gate — paid-tier OpenAI limits dwarf the pipeline's ~10 calls/pass, so
// 429/transient backoff is the safety net, mirroring the Anthropic path.
// readGeminiFailure parses OpenAI's {error:{type,message}} shape fine.
async function fetchOpenAi(
  prompt: PromptParts,
  apiKey: string,
  maxTokens: number,
  mode: "single" | "batch",
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<Response | ClassifyResult> {
  let tier = openAiServiceTier(options);
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await fetch(OPENAI_API_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: requestBody(prompt, maxTokens, mode, options, tier),
        signal: timeoutSignal(tier === "flex" ? OPENAI_FLEX_TIMEOUT_MS : CLASSIFIER_TIMEOUT_MS),
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (tier === "flex") {
        // A hung flex request (timeout) is the documented failure mode; retry
        // the same payload at standard priority rather than burning attempts.
        if (logError) await logError(`OpenAI flex request failed (${message}); retrying with service_tier=auto`, "classify-flex-fallback");
        tier = "auto";
        continue;
      }
      if (attempt === 2 || isTimeout(e)) {
        return makeSkippedResult("classifier_error", message);
      }
      await new Promise((r) => setTimeout(r, retryDelayMs(null, attempt)));
      continue;
    }

    if (res.ok) return res;

    if (res.status === 429) {
      const details = await readGeminiFailure(res);
      // Flex capacity exhaustion is a 429 with type/code "resource_unavailable"
      // (not billed). Fall back to standard priority for this request instead
      // of deferring the batch on the quota path.
      if (tier === "flex" && /resource_unavailable/i.test(details.reason)) {
        if (options.flexFallback === "defer") {
          if (logError) await logError(`OpenAI flex capacity unavailable; deferring batch for a later flex retry`, "classify-flex-deferred");
          return makeSkippedResult("quota_deferred", FLEX_UNAVAILABLE, {
            error_type: FLEX_UNAVAILABLE,
            retry_after_ms: FLEX_DEFER_RETRY_MS,
          });
        }
        if (logError) await logError(`OpenAI flex capacity unavailable; retrying with service_tier=auto`, "classify-flex-fallback");
        tier = "auto";
        continue;
      }
      const requestErrorId = nextRequestErrorId();
      if (logError) {
        await logError(`OpenAI 429 (${requestErrorId}): ${details.reason}`, "classify-request-quota");
      }
      if (
        details.retryAfterMs !== null
        && details.retryAfterMs > 0
        && details.retryAfterMs <= MAX_REMOTE_429_RETRY_WAIT_MS
        && attempt < 2
      ) {
        await new Promise((r) => setTimeout(r, details.retryAfterMs!));
        continue;
      }
      return makeSkippedResult("quota_deferred", details.reason, {
        error_type: details.errorType ?? "rate_limit_error",
        request_error_id: requestErrorId,
        retry_after_ms: details.retryAfterMs,
      });
    }

    if (!TRANSIENT_STATUSES.has(res.status) || attempt === 2) {
      const details = await readGeminiFailure(res);
      const requestErrorId = nextRequestErrorId();
      if (logError) await logError(`OpenAI request failed (${requestErrorId}): ${details.reason}`, "classify-request-error");
      return makeSkippedResult("classifier_error", details.reason, {
        error_type: details.errorType,
        request_error_id: requestErrorId,
        retry_after_ms: details.retryAfterMs,
      });
    }

    const waitMs = retryDelayMs(res, attempt);
    if (logError) await logError(`OpenAI HTTP ${res.status}, retrying in ${waitMs}ms (attempt ${attempt + 1}/3)`, "classify-retry");
    await new Promise((r) => setTimeout(r, waitMs));
  }

  return makeSkippedResult("classifier_error", "retry_exhausted");
}

// Tool whose input_schema wraps results exactly as the Gemini path returns them
// ({result} single / {results} batch), so the downstream JSON parser is shared.
// Forcing this tool guarantees schema-shaped output without prose JSON.
const ANTHROPIC_CLASSIFY_TOOL_NAME = "record_classifications";
// With tool_choice auto (required on Sonnet 5.5 / Opus 5.5) the user turn has
// to ask for the call; harmless when the call is forced.
const ANTHROPIC_TOOL_INSTRUCTION =
  `\n\nRecord your answer by calling the ${ANTHROPIC_CLASSIFY_TOOL_NAME} tool exactly once. Do not answer in text.`;
// Batch results are keyed by post number on the Claude path: Haiku 5.5 returned
// 21 results for 20 posts in 4 of 6 positional batches (2026-10-07 eval), and
// a keyed result lands on its own post however the array is ordered.
const ANTHROPIC_BATCH_KEY_INSTRUCTION = " Set each result's `post` to that post's number.";

// NOTE (2026-07-30, validated live — do NOT re-attempt as-is): asking for a
// compact {"relevant": false} on irrelevant posts (with `required` relaxed to
// ["relevant"] here) made the classifier OMIT irrelevant posts from the
// results array entirely instead of emitting compact entries. A short array
// then kept its "trustworthy prefix" (until 2026-12-21), so interleaved
// omissions silently shifted sentiment onto the wrong posts as terminal
// `classified`. Caught same-day by a live drain (66 posts → 30 classified /
// 0 irrelevant / 36 parse_error) and reverted; cleanup keyed on
// classifier_version `…2026-07-30`. Observed on the GEMINI spillover path
// (Anthropic was blocked on the monthly usage cap; strict response_format
// constrains item shape, not array length) — treat full-shape output as an
// alignment invariant for BOTH providers. Any retry needs index-keyed results
// (e.g. {"i": N, ...}) or a hard length-match guard, not prompt wording. Full
// record in OPERATIONS-HISTORY.md.
function anthropicTool(mode: "single" | "batch", format: ClassifierOutputFormat = "full") {
  const keyedResult = {
    ...CLASSIFICATION_RESULT_SCHEMA,
    required: ["post", ...CLASSIFICATION_RESULT_SCHEMA.required],
    properties: { post: { type: "integer" }, ...CLASSIFICATION_RESULT_SCHEMA.properties },
  };
  const input_schema = mode === "single"
    ? {
      type: "object",
      additionalProperties: false,
      required: ["result"],
      properties: { result: CLASSIFICATION_RESULT_SCHEMA },
    }
    : {
      type: "object",
      additionalProperties: false,
      required: ["results"],
      properties: { results: { type: "array", items: format === "lean" ? LEAN_ITEM_SCHEMA : keyedResult } },
    };
  return {
    name: ANTHROPIC_CLASSIFY_TOOL_NAME,
    description: "Record the sentiment classification result(s) for the posts.",
    // NOTE: strict tool use (`strict: true`) is deliberately NOT enabled. Our
    // schema uses nullable union types (`type: ["string","null"]`) and null-in-enum,
    // which the structured-output / strict JSON Schema subset rejects with a 400
    // (verified in prod 2026-06-02 — every batch failed). Forced tool_choice already
    // yields schema-shaped output. Re-enabling strict needs an anyOf-based nullable
    // rewrite + live-API testing; tracked as a follow-up, not a drop-in flag.
    input_schema,
  };
}

// Claude effort chosen by the 2026-10-07 eval (OPERATIONS-HISTORY.md): Haiku
// 5.5 needed high to come near gpt-6-sol on complaint categories.
// reasoningEffort low/medium/high overrides it; "none"/"omit" keep it.
const CLAUDE_EFFORT: ClaudeEffort = "high";

function claudeEffort(options: ClassifyOptions): ClaudeEffort {
  const effort = options.reasoningEffort;
  return effort === "low" || effort === "medium" || effort === "high" ? effort : CLAUDE_EFFORT;
}

function anthropicRequestBody(
  instructions: string,
  postsBlock: string,
  maxTokens: number,
  mode: "single" | "batch",
  options: ClassifyOptions = {},
): string {
  const model = classifierModel(options);
  const toolChoice = claudeToolChoice(model, ANTHROPIC_CLASSIFY_TOOL_NAME, options.toolChoice ?? defaultToolChoice(model));
  return JSON.stringify({
    model,
    // max_tokens (with thinking headroom when the model thinks) and effort.
    ...claudeBudgetFields(model, maxTokens, claudeEffort(options), toolChoice),
    // No `temperature`, `top_p` or prefill: current Claude models reject them.
    // The record_classifications tool carries the output shape.
    // Static instruction prefix in a cached system block (1.5-2.5k tokens); the
    // per-call posts go in the user turn so the cache prefix is identical each
    // call. Haiku 4.5 (4096 min) silently won't cache; Haiku 5.5 (512 min) and
    // Sonnet/Opus do. cache_control after system also caches tools.
    system: [{ type: "text", text: instructions, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: postsBlock + ANTHROPIC_TOOL_INSTRUCTION + (mode === "batch" ? ANTHROPIC_BATCH_KEY_INSTRUCTION : "") }],
    tools: [anthropicTool(mode, outputFormat(options))],
    tool_choice: toolChoice,
  });
}

// Re-shape Claude's Messages response into the OpenAI envelope the callers already
// parse: tool_use.input → JSON string at choices[0].message.content, and Anthropic
// usage fields mapped onto prompt/completion/total (+ cache_read for cost).
function anthropicAsOpenAiResponse(data: unknown, input: JsonRecord): Response {
  const record = isRecord(data) ? data : {};
  const usage = isRecord(record.usage) ? record.usage : {};
  const inputTokens = readUsageField(usage.input_tokens) ?? 0;
  const cacheCreate = readUsageField(usage.cache_creation_input_tokens) ?? 0;
  const cacheRead = readUsageField(usage.cache_read_input_tokens) ?? 0;
  const outputTokens = readUsageField(usage.output_tokens);
  // promptTokens = freshly-billed input (uncached + cache write). cache_read is
  // carried separately so the harness can price it at 0.1x.
  const promptTokens = inputTokens + cacheCreate;
  const synthetic = {
    choices: [{ message: { content: JSON.stringify(input) } }],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: outputTokens,
      total_tokens: promptTokens + cacheRead + (outputTokens ?? 0),
      cache_read_input_tokens: cacheRead,
    },
  };
  return new Response(JSON.stringify(synthetic), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

async function fetchAnthropic(
  instructions: string,
  postsBlock: string,
  apiKey: string,
  maxTokens: number,
  mode: "single" | "batch",
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<Response | ClassifyResult> {
  const body = anthropicRequestBody(instructions, postsBlock, maxTokens, mode, options);
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await fetch(ANTHROPIC_API_URL, {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
          "Content-Type": "application/json",
        },
        body,
        signal: timeoutSignal(ANTHROPIC_TIMEOUT_MS),
      });
    } catch (e) {
      if (attempt === 2 || isTimeout(e)) return makeSkippedResult("classifier_error", e instanceof Error ? e.message : String(e));
      await new Promise((r) => setTimeout(r, retryDelayMs(null, attempt)));
      continue;
    }

    if (res.ok) {
      const data = await res.json();
      const read = readToolInput(data, ANTHROPIC_CLASSIFY_TOOL_NAME);
      if ("input" in read) {
        return anthropicAsOpenAiResponse(data, read.input);
      }

      if (logError) {
        await logError(`Anthropic ${read.failure}`, "classify-anthropic-no-result");
      }
      // A refusal is deterministic for this text, so it is not retried here.
      if (read.kind === "refusal") {
        return makeSkippedResult("classifier_error", read.failure, { error_type: "refusal" });
      }
      // tool_choice auto does not guarantee the call; ask again.
      if (read.kind === "no_tool_call" && attempt < 2) {
        continue;
      }
      return makeSkippedResult("parse_error", read.failure);
    }

    if (res.status === 429 || res.status === 529) {
      const details = await readAnthropicFailure(res);
      const requestErrorId = nextRequestErrorId();
      if (logError) {
        await logError(`Anthropic ${res.status} (${requestErrorId}): ${details.reason}`, "classify-request-quota");
      }
      if (
        details.retryAfterMs !== null
        && details.retryAfterMs > 0
        && details.retryAfterMs <= MAX_REMOTE_429_RETRY_WAIT_MS
        && attempt < 2
      ) {
        await new Promise((r) => setTimeout(r, details.retryAfterMs!));
        continue;
      }
      if (res.status === 529 && attempt < 2) {
        // Overloaded with no usable retry-after: back off and retry rather than defer.
        await new Promise((r) => setTimeout(r, retryDelayMs(res, attempt)));
        continue;
      }
      return makeSkippedResult("quota_deferred", details.reason, {
        error_type: details.errorType ?? "rate_limit_error",
        request_error_id: requestErrorId,
        retry_after_ms: details.retryAfterMs,
      });
    }

    if (!TRANSIENT_STATUSES.has(res.status) || attempt === 2) {
      const details = await readAnthropicFailure(res);
      const requestErrorId = nextRequestErrorId();
      if (logError) await logError(`Anthropic request failed (${requestErrorId}): ${details.reason}`, "classify-request-error");
      return makeSkippedResult("classifier_error", details.reason, {
        error_type: details.errorType,
        request_error_id: requestErrorId,
        retry_after_ms: details.retryAfterMs,
      });
    }

    const waitMs = retryDelayMs(res, attempt);
    if (logError) await logError(`Anthropic HTTP ${res.status}, retrying in ${waitMs}ms (attempt ${attempt + 1}/3)`, "classify-retry");
    await new Promise((r) => setTimeout(r, waitMs));
  }

  return makeSkippedResult("classifier_error", "retry_exhausted");
}

// Single dispatch point: claude-* models go to the Anthropic native path,
// gpt-* to OpenAI, everything else to Gemini. Gemini and
// OpenAI keep the single concatenated prompt (OpenAI's automatic prefix caching
// picks up the static instruction prefix); Anthropic gets the instruction/posts
// split for explicit caching.
function callClassifier(
  instructions: string,
  postsBlock: string,
  apiKey: string,
  maxTokens: number,
  mode: "single" | "batch",
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<Response | ClassifyResult> {
  const provider = providerForModel(classifierModel(options));
  if (provider === "anthropic") {
    return fetchAnthropic(instructions, postsBlock, apiKey, maxTokens, mode, logError, options);
  }
  if (provider === "openai") {
    return fetchOpenAi({ instructions, postsBlock }, apiKey, maxTokens, mode, logError, options);
  }
  return fetchGemini(instructions + postsBlock, apiKey, maxTokens, mode, logError, options);
}

export async function classifyPost(
  text: string,
  apiKey: string,
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<ClassifyResult> {
  const startedAt = performance.now();
  try {
    const singleTokens = options.maxTokensOverride && options.maxTokensOverride > 0 ? options.maxTokensOverride : 700;
    // Surrogate stripping is transport-level, so it has to happen here too:
    // classifyBatch short-circuits a single post straight to this function,
    // which never touches sanitizeBatchText.
    const singleText = stripLoneSurrogates(text.slice(0, CLASSIFY_INPUT_MAX_CHARS));
    const res = await callClassifier(CLASSIFY_PROMPT, singleText, apiKey, singleTokens, "single", logError, options);
    if (!(res instanceof Response)) {
      if (logError) await logError(`AI gateway ${res.status}: ${res.error}`, "classify-error");
      return res;
    }
    const data = await res.json();
    await emitUsage(options, classifierModel(options), "single", data, startedAt);
    const raw = data.choices?.[0]?.message?.content || "";
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] ?? raw);
    } catch {
      if (logError) await logError(`AI gateway returned unparseable response: ${raw.slice(0, 200)}`, "classify-parse-error");
      return makeSkippedResult("parse_error", "unparseable_response");
    }
    return parseResult(isRecord(parsed) ? parsed.result ?? parsed : parsed);
  } catch (e) {
    if (logError) await logError(`classifyPost exception: ${e instanceof Error ? e.message : String(e)}`, "classify-exception");
    return makeSkippedResult("classifier_error", e instanceof Error ? e.message : String(e));
  }
}

// Results keyed by `post` (1-based, the Claude batch tool) are placed by key
// instead of by position. Positional (unkeyed) output returns null and keeps
// the length guards below. A duplicate or out-of-range key is a mismatch.
function alignByPostNumber(results: unknown[], batchLength: number): unknown[] | "mismatch" | null {
  const keyed = results.length > 0 && results.every((r) => isRecord(r) && Number.isInteger(r.post));
  if (!keyed) {
    return null;
  }

  const aligned: unknown[] = new Array(batchLength).fill(undefined);
  for (const r of results as JsonRecord[]) {
    const slot = (r.post as number) - 1;
    if (slot < 0 || slot >= batchLength || aligned[slot] !== undefined) {
      return "mismatch";
    }
    aligned[slot] = r;
  }
  return aligned;
}

async function batchClassifyWithPrompt(
  prompt: string,
  numbered: string,
  batchLength: number,
  apiKey: string,
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<ClassifyResult[]> {
  const startedAt = performance.now();
  // 4096 truncates batches that include translations: each result is ~120-300
  // tokens (more when english_translation is populated), so a full batch can
  // exceed 4096 and the JSON response cuts off mid-array. Canary harness (commit
  // 7d49112) validated 8192 for translation-heavy posts; the live drain uses
  // batchSize=20 (May-15 migration) and keeps this headroom. On Anthropic
  // max_tokens is a cap only (billed on actual output), so 8192 has no cost downside.
  const batchTokens = options.maxTokensOverride && options.maxTokensOverride > 0 ? options.maxTokensOverride : 8192;
  const res = await callClassifier(prompt, numbered, apiKey, batchTokens, "batch", logError, options);
  if (!(res instanceof Response)) {
    if (logError) await logError(`Batch classify ${res.status}: ${res.error}`, "batch-classify-error");
    return Array.from({ length: batchLength }, () => res);
  }
  const data = await res.json();
  await emitUsage(options, classifierModel(options), "batch", data, startedAt);
  const raw = data.choices?.[0]?.message?.content || "";
  const trimmed = raw.trim();
  const jsonMatch = trimmed.startsWith("[")
    ? trimmed.match(/\[[\s\S]*\]/)
    : trimmed.match(/\{[\s\S]*\}/) || trimmed.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    if (logError) await logError(`Batch classify unparseable: ${raw.slice(0, 200)}`, "batch-classify-parse");
    return Array.from({ length: batchLength }, () => makeSkippedResult("parse_error", "unparseable_response"));
  }
  const parsed = JSON.parse(jsonMatch[0]) as unknown;
  const parsedResults = Array.isArray(parsed) ? parsed : isRecord(parsed) ? parsed.results : null;
  if (!Array.isArray(parsedResults)) {
    return Array.from({ length: batchLength }, () => makeSkippedResult("parse_error", "missing_results_array"));
  }
  const keyed = alignByPostNumber(parsedResults, batchLength);
  if (keyed === "mismatch") {
    if (logError) {
      await logError(`Batch returned duplicate or out-of-range post numbers for ${batchLength} posts`, "batch-classify-parse");
    }
    return Array.from({ length: batchLength }, () => makeSkippedResult("parse_error", "result_count_mismatch"));
  }
  if (keyed) {
    return keyed.map((item) => item === undefined ? makeSkippedResult("parse_error", "missing_result_index") : parseResult(item));
  }
  // Any other count than one result per post means the model miscounted (framing
  // tokens inside a post) or skipped a post at an unknown position, so positional
  // alignment is untrusted for the whole batch: every row gets a retryable
  // parse_error instead of shifted labels. A short array is never a truncated
  // one with a good prefix, because cut-off JSON already failed to parse above.
  if (parsedResults.length !== batchLength) {
    if (logError) {
      await logError(`Batch returned ${parsedResults.length} results for ${batchLength} posts — alignment untrusted`, "batch-classify-parse");
    }
    return Array.from({ length: batchLength }, () => makeSkippedResult("parse_error", "result_count_mismatch"));
  }
  return parsedResults.map(parseResult);
}

function shouldStopAfterBatch(results: ClassifyResult[]): ClassifyResult | null {
  return results.find((result) => result.status === "quota_deferred") ?? null;
}

function fillRemainingFromStop(stopResult: ClassifyResult, count: number): ClassifyResult[] {
  return Array.from({ length: count }, () => ({ ...stopResult }));
}

// A pre-built batch: the numbered prompt body + how many posts it covers.
interface BatchDescriptor {
  numbered: string;
  length: number;
  // Each entry is the same body rendered as a one-post batch, used by the
  // result_count_mismatch fallback below. Same prompt, same schema — only the
  // length differs.
  singles: string[];
}

const MISMATCH_ERROR = "result_count_mismatch";

function isBatchWideMismatch(results: ClassifyResult[], expected: number): boolean {
  return results.length === expected
    && results.every((r) => r.status === "parse_error" && r.error === MISMATCH_ERROR);
}

// A batch whose results array is not one per post is discarded wholesale,
// because one miscounted post makes every position untrustworthy. Re-running the
// same posts one at a time isolates the offender: a batch of one cannot be
// misaligned, so the other N-1 posts classify normally instead of dead-lettering
// alongside it. Twenty posts sat permanently failed on this, burning all five
// attempts each, because every retry re-batched the same poisoned cohort.
//
// AGENT-REFERENCE.md records the alignment invariant from the 2026-07-30
// compact-irrelevant incident: any retry needs index-keyed results or a hard
// length-match guard. Length one IS that guard, and the prompt and schema are
// untouched, so this does not reopen that failure mode.
async function runDescriptor(
  prompt: string,
  d: BatchDescriptor,
  apiKey: string,
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<ClassifyResult[]> {
  const results = await batchClassifyWithPrompt(prompt, d.numbered, d.length, apiKey, logError, options);
  if (d.length < 2 || !isBatchWideMismatch(results, d.length)) return results;

  if (logError) {
    await logError(`Batch of ${d.length} returned a count mismatch — retrying one post at a time`, "batch-classify-singleton-retry");
  }

  const singles: ClassifyResult[] = [];
  for (const single of d.singles) {
    try {
      // Length 1, so this cannot recurse: isBatchWideMismatch is skipped above.
      const [result] = await batchClassifyWithPrompt(prompt, single, 1, apiKey, logError, options);
      singles.push(result ?? makeSkippedResult("parse_error", MISMATCH_ERROR));
    } catch (e) {
      singles.push(...batchExceptionResults(1, e));
    }
  }
  return singles;
}

// Post text is interpolated raw into the numbered plain-text batch format, so a
// post that itself contains a quote-and-marker sequence like `" Post 2 [TARGET:`
// can make the model count N+1 posts and shift every later result by one row —
// wrong sentiment AND wrong model, written as terminal `classified`. Neutralize
// the framing tokens before interpolation. Occurs organically (people quote the
// dashboard's own format, tweets containing "Post 2:" patterns), not just adversarially.
// Scraped text can carry an unpaired UTF-16 surrogate (truncated emoji, bad
// upstream encoding). JSON.stringify escapes it to a bare \udXXX, which is
// well-formed per ES2019 but which Anthropic's parser rejects outright:
// "The request body is not valid JSON: no low surrogate in string". That 400
// kills the whole batch and is permanent — the same bytes fail every retry, so
// the rows sit in the dead-letter queue until the text is repaired. Drop the
// unpaired halves; paired surrogates (real emoji) are untouched.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

function stripLoneSurrogates(text: string): string {
  return text.replace(LONE_SURROGATE, "");
}

function sanitizeBatchText(text: string): string {
  return stripLoneSurrogates(text)
    .replace(/"/g, "'")
    .replace(/\[\s*TARGET\s*:/gi, "(TARGET:")
    .replace(/\b(Post)\s+(\d+)\s*:/gi, "$1 $2 -");
}

// Anthropic has no quota gate and Tier 1 Haiku (50 RPM / 100k OTPM) dwarfs our
// ~10 calls/pass, so batches run concurrently. The cap also bounds burst against
// a concurrent reclassify sharing the account; 429/529 backoff is the safety net.
const ANTHROPIC_BATCH_CONCURRENCY = Math.max(1, Number(envValue("ANTHROPIC_BATCH_CONCURRENCY", "4")));

function batchExceptionResults(length: number, e: unknown): ClassifyResult[] {
  return Array.from({ length }, () => makeSkippedResult("classifier_error", e instanceof Error ? e.message : String(e)));
}

// Anthropic path: bounded-concurrency workers, each writing its batch into the
// descriptor's POSITIONAL slot (never completion order) so results[i] stays
// aligned to rows[i] — the per-row update loop and spillover failedIdx mapping
// both depend on that. No inter-batch sleep; no Gemini-only quota early-break.
async function runBatchesConcurrent(
  prompt: string,
  descriptors: BatchDescriptor[],
  apiKey: string,
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<ClassifyResult[]> {
  const out: ClassifyResult[][] = new Array(descriptors.length);
  let next = 0;
  const worker = async () => {
    while (true) {
      const idx = next++;
      if (idx >= descriptors.length) return;
      const d = descriptors[idx];
      try {
        out[idx] = await runDescriptor(prompt, d, apiKey, logError, options);
      } catch (e) {
        if (logError) await logError(`Batch classify exception: ${e instanceof Error ? e.message : String(e)}`, "batch-classify-exception");
        out[idx] = batchExceptionResults(d.length, e);
      }
    }
  };
  const lanes = Math.min(ANTHROPIC_BATCH_CONCURRENCY, descriptors.length);
  await Promise.all(Array.from({ length: lanes }, () => worker()));
  return out.flat();
}

// Gemini path: serial, with the 2s inter-batch pacing and the quota early-break
// (a quota_deferred batch fans the stop sentinel across all remaining posts).
async function runBatchesSerial(
  prompt: string,
  descriptors: BatchDescriptor[],
  totalLength: number,
  apiKey: string,
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<ClassifyResult[]> {
  const allResults: ClassifyResult[] = [];
  let consumed = 0;
  for (const d of descriptors) {
    consumed += d.length;
    try {
      const results = await runDescriptor(prompt, d, apiKey, logError, options);
      allResults.push(...results);
      const stopResult = shouldStopAfterBatch(results);
      if (stopResult && consumed < totalLength) {
        allResults.push(...fillRemainingFromStop(stopResult, totalLength - consumed));
        break;
      }
      if (consumed < totalLength) {
        await new Promise(r => setTimeout(r, 2000));
      }
    } catch (e) {
      if (logError) await logError(`Batch classify exception: ${e instanceof Error ? e.message : String(e)}`, "batch-classify-exception");
      allResults.push(...batchExceptionResults(d.length, e));
    }
  }
  return allResults;
}

function runBatches(
  prompt: string,
  descriptors: BatchDescriptor[],
  totalLength: number,
  apiKey: string,
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<ClassifyResult[]> {
  if (descriptors.length === 0) return Promise.resolve([]);
  // Gemini is the only provider with serial pacing needs;
  // Anthropic and OpenAI both run bounded-concurrency lanes.
  return providerForModel(classifierModel(options)) === "gemini"
    ? runBatchesSerial(prompt, descriptors, totalLength, apiKey, logError, options)
    : runBatchesConcurrent(prompt, descriptors, apiKey, logError, options);
}

export async function classifyBatch(
  texts: string[],
  apiKey: string,
  batchSize = 25,
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<ClassifyResult[]> {
  if (texts.length === 0) return [];
  if (texts.length === 1) return [await classifyPost(texts[0], apiKey, logError, options)];

  const descriptors: BatchDescriptor[] = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const cleaned = batch.map((t) => sanitizeBatchText(t.slice(0, CLASSIFY_INPUT_MAX_CHARS)));
    const numbered = cleaned.map((t, j) => `Post ${j + 1}: "${t}"`).join("\n\n");
    descriptors.push({ numbered, length: batch.length, singles: cleaned.map((t) => `Post 1: "${t}"`) });
  }
  return runBatches(BATCH_CLASSIFY_PROMPT, descriptors, texts.length, apiKey, logError, options);
}

export async function classifyBatchTargeted(
  items: { text: string; targetModel: string }[],
  apiKey: string,
  batchSize = 25,
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
): Promise<ClassifyResult[]> {
  if (items.length === 0) return [];

  const descriptors: BatchDescriptor[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const cleaned = batch.map((item) => ({ target: item.targetModel, text: sanitizeBatchText(item.text.slice(0, CLASSIFY_INPUT_MAX_CHARS)) }));
    const numbered = cleaned.map((c, j) => `Post ${j + 1} [TARGET: ${c.target}]: "${c.text}"`).join("\n\n");
    descriptors.push({
      numbered,
      length: batch.length,
      // Target is carried through, so a singleton retry keeps per-model
      // attribution instead of falling back to untargeted classification.
      singles: cleaned.map((c) => `Post 1 [TARGET: ${c.target}]: "${c.text}"`),
    });
  }
  const prompt = outputFormat(options) === "lean" ? LEAN_TARGETED_PROMPT : BATCH_CLASSIFY_TARGETED_PROMPT;
  return runBatches(prompt, descriptors, items.length, apiKey, logError, options);
}
