export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-run-pipeline-trigger-secret, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const CHATGPT_EXPLICIT_PATTERNS = [
  /\bchat\s?gpt\b/i,
  /\bgpt[-\s]?4o\b/i,
  /\bgpt[-\s]?5(?:\.4)?\b/i,
  /\bo4(?:-mini)?\b/i,
];

const LOCAL_GPT_MODEL_PATTERNS = [
  /\bgpt[:\-\s]?oss\b/i,
  /\boss[-\s]?(?:20b|120b)\b/i,
  /\bself-?hosted\b/i,
  /\blocal llms?\b/i,
  /\bhome lab\b/i,
  /\bollama\b/i,
  /\blm studio\b/i,
  /huggingface\.co\/openai\/gpt-oss/i,
];

export interface KeywordEntry { keyword: string; tier: string; context_words: string | null; model_slug: string; }

export async function loadKeywords(supabase: any): Promise<{ modelMap: Record<string, string>; keywords: KeywordEntry[] }> {
  // An empty keyword list would drop every post of a paid run that still logs
  // success, so a failed read stops the scrape instead.
  const { data: models, error: modelsError } = await supabase.from("models").select("id, slug");
  if (modelsError) {
    throw new Error(`Failed to load models: ${modelsError.message}`);
  }
  const modelMap: Record<string, string> = {};
  const slugById: Record<string, string> = {};
  for (const m of models || []) { modelMap[m.slug] = m.id; slugById[m.id] = m.slug; }
  const { data: kws, error: keywordsError } = await supabase.from("model_keywords").select("keyword, tier, context_words, model_id");
  if (keywordsError) {
    throw new Error(`Failed to load model keywords: ${keywordsError.message}`);
  }
  const keywords: KeywordEntry[] = (kws || []).map((k: any) => ({
    keyword: k.keyword, tier: k.tier, context_words: k.context_words, model_slug: slugById[k.model_id] || "",
  }));
  return { modelMap, keywords };
}

// Accounts that post often and never relevantly for this source (bots, SEO
// feeds; see the get_noisy_authors SQL function). Never throws: on error the
// scrape runs unfiltered.
export async function loadNoisyAuthors(supabase: any, source: string): Promise<Set<string>> {
  try {
    const { data, error } = await supabase.rpc("get_noisy_authors", { p_source: source });
    if (error || !Array.isArray(data)) {
      return new Set();
    }
    return new Set(data.map((row: { author_handle: string | null }) => row.author_handle).filter(Boolean) as string[]);
  } catch {
    return new Set();
  }
}

function hasExplicitChatGptMarker(text: string): boolean {
  return CHATGPT_EXPLICIT_PATTERNS.some((pattern) => pattern.test(text));
}

function isLikelyLocalGptModelReference(text: string): boolean {
  return LOCAL_GPT_MODEL_PATTERNS.some((pattern) => pattern.test(text));
}

function shouldSkipAmbiguousMatch(text: string, entry: KeywordEntry): boolean {
  if (entry.model_slug !== "chatgpt") return false;
  if (entry.keyword !== "gpt" && entry.keyword !== "openai") return false;
  if (hasExplicitChatGptMarker(text)) return false;
  return isLikelyLocalGptModelReference(text);
}

export function matchModels(text: string, keywords: KeywordEntry[], communitySlugMap?: Record<string, string>, communityName?: string): string[] {
  const matched: string[] = [];
  if (communityName && communitySlugMap) {
    const subSlug = communitySlugMap[communityName];
    if (subSlug && !matched.includes(subSlug)) matched.push(subSlug);
  }
  const lower = text.toLowerCase();
  const highKws = keywords.filter(k => k.tier === "high").sort((a, b) => b.keyword.length - a.keyword.length);
  for (const k of highKws) {
    if (matched.includes(k.model_slug)) continue;
    const regex = new RegExp(`\\b${k.keyword.replace(/[-.]/g, "[-\\s.]?")}\\b`, "i");
    if (regex.test(lower)) matched.push(k.model_slug);
  }
  const ambigKws = keywords.filter(k => k.tier === "ambiguous");
  for (const k of ambigKws) {
    if (matched.includes(k.model_slug)) continue;
    const regex = new RegExp(`\\b${k.keyword.replace(/[-.]/g, "[-\\s.]?")}\\b`, "i");
    if (!regex.test(lower)) continue;
    if (shouldSkipAmbiguousMatch(lower, k)) continue;
    if (!k.context_words) { matched.push(k.model_slug); continue; }
    const contextList = k.context_words.split(",").map(w => w.trim().toLowerCase());
    if (contextList.some(cw => lower.includes(cw))) matched.push(k.model_slug);
  }
  return matched;
}

export function stripUrls(text: string): string {
  return text.replace(/https?:\/\/\S+/g, "").replace(/<[^>]*>/g, "").trim();
}

export function meetsMinLength(title: string, content: string): boolean {
  return stripUrls(`${title} ${content}`).replace(/\s+/g, " ").trim().length >= 20;
}

// PostgREST returns at most 1000 rows per request, whatever `.limit()` asks for.
const TITLE_PAGE_SIZE = 1000;

// Titles of the last 48 hours (2,208 rows on 2026-12-21), read page by page.
// Dedup is best effort: a failed read is logged and the scrape goes on.
export async function loadRecentTitleKeys(supabase: any): Promise<Set<string>> {
  const since = new Date(Date.now() - 48 * 3600000).toISOString();
  const keys = new Set<string>();

  for (let from = 0; ; from += TITLE_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("scraped_posts")
      .select("title, model_id")
      .gte("posted_at", since)
      .not("title", "is", null)
      .order("id", { ascending: true })
      .range(from, from + TITLE_PAGE_SIZE - 1);
    if (error) {
      await logToErrorLog(supabase, "loadRecentTitleKeys", `Title dedup read failed: ${error.message}`, "title-dedup");
      return keys;
    }

    const page = data ?? [];
    for (const p of page) if (p.title) keys.add(`${p.model_id}:${p.title.slice(0, 80).toLowerCase()}`);
    if (page.length < TITLE_PAGE_SIZE) {
      return keys;
    }
  }
}

export function isDuplicate(titleKeys: Set<string>, title: string, modelId: string): boolean {
  return titleKeys.has(`${modelId}:${title.slice(0, 80).toLowerCase()}`);
}

export function isLikelyNewsShare(title: string, content: string): boolean {
  const text = `${title} ${content}`.trim();
  // Pattern: "Source Name: headline text... URL" — common on Mastodon
  if (/^[A-Z][\w\s&'-]+:\s.{20,}https?:\/\//.test(text)) return true;
  // Mostly a URL with minimal commentary (under 40 chars of non-URL text)
  const stripped = stripUrls(text).replace(/\s+/g, " ").trim();
  const urls = text.match(/https?:\/\/\S+/g) || [];
  if (urls.length > 0 && stripped.length < 40) return true;
  // Emoji-prefixed news headlines (📰, 🔗, etc.)
  if (/^[\u{1F4F0}\u{1F517}\u{1F4E2}\u{2757}]\s*[A-Z][\w\s]+:/u.test(text)) return true;
  return false;
}

export function isLikelyPromotionalShare(title: string, content: string): boolean {
  const raw = `${title} ${content}`.trim();
  const stripped = stripUrls(raw)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const lower = stripped.toLowerCase();
  const hasUrl = /https?:\/\/\S+/i.test(raw);
  const hasDirectExperience = hasDirectExperienceSignal(lower);

  if (/\[\uAD11\uACE0\]/u.test(raw)) return true;
  if (/\b(affiliate|sponsored|paid partnership|partner link|coupon|referral)\b/i.test(lower)) return true;
  if (/\b(coupang partners|commission may be earned|as an amazon associate)\b/i.test(lower)) return true;

  const hasCta = /\b(book (?:a )?(?:call|demo|date)|coffee date|schedule (?:a )?(?:call|demo)|sign up|get started|try (?:it|now)|download now|subscribe to unlock|contact us|learn more)\b/i.test(lower);
  const hasPromoNoun = /\b(agency|course|newsletter|service|startup|template|webinar|whitepaper|workflow|product suite)\b/i.test(lower);
  if (hasCta && (hasUrl || hasPromoNoun) && !hasDirectExperience) return true;

  const looksLikeAnnouncement = /\b(announces?|became an api call|integration|integrations|launch(?:ed|es)?|now supports?|released?|rolls? out|unveils?)\b/i.test(lower);
  if (looksLikeAnnouncement && hasUrl && !hasDirectExperience) return true;

  return false;
}

// Direct-experience signal shared by the experience-vs-share heuristics: first
// person actually using/comparing a model. Guards against false-dropping genuine
// posts that happen to contain announcement/novelty words.
function hasDirectExperienceSignal(lower: string): boolean {
  return (
    /\b(?:i|we)\s+(?:asked|connected|debugged|hooked up|noticed|prefer|prompted|ran|rely|switched|tested|tried|use|used)\b/i.test(lower) ||
    /\bi(?:'ve| have| just)?\s+(?:asked|connected|debugged|hooked up|noticed|preferred|prompted|run|ran|relied|switched|tested|tried|used|been using)\b/i.test(lower) ||
    /\b(?:my|our)\s+(?:code|project|prompt|prompts|refactor|setup|usage|workflow)\b/i.test(lower)
  );
}

// Catches the leak classes the classifier prompt also lists but which slip
// through when there's no URL: benchmark/novelty stunts reported as news,
// news-outlet bylines, and third-person product/feature announcements. All
// gated on the ABSENCE of a direct-experience signal so genuine posts survive.
export function isLikelyNoveltyOrAnnouncement(title: string, content: string): boolean {
  const text = `${title} ${content}`.replace(/\s+/g, " ").trim();
  const lower = text.toLowerCase();
  if (hasDirectExperienceSignal(lower)) return false;

  // News-outlet byline suffix, e.g. "...- CNET Japan", "... | The Verge", "(Reuters)"
  if (/[\s([|–—-]\s*(cnet|techcrunch|the verge|reuters|ars technica|engadget|zdnet|wired|bloomberg|cnbc|venturebeat|gizmodo|mashable|tom's (?:guide|hardware)|bbc|forbes|the information|axios)\b/i.test(lower)) {
    return true;
  }
  // Benchmark / novelty stunt reported as a result ("X loses at chess to an Atari", "X plays chess vs Stockfish")
  if (/\b(?:plays?|playing|lost|loses|losing|beat(?:en)?|defeat(?:ed|s)?|wins?|won)\b[^.!?]{0,25}\b(?:chess|checkers|tic[\s-]?tac[\s-]?toe|stockfish|atari|pok[eé]mon|doom|2048|wordle)\b/i.test(lower)) {
    return true;
  }
  // Third-person product/feature announcement or changelog, even without a URL
  // ("ChatGPT just rebuilt X into its own page, rolling out to paid plans")
  if (/\b(?:chatgpt|claude|gemini|grok|openai|anthropic|google|gpt)\b[^.!?]{0,60}\b(?:rebuilt|rolling out|rolls? out|now (?:available|supports?|live)|introduc(?:ing|es)|unveil(?:s|ed)?|just launched|now in (?:beta|preview))\b/i.test(lower)) {
    return true;
  }
  return false;
}

// A link to a third-party site with no first-person voice is almost always a
// news or SEO reshare. Bluesky renders links as bare `domain.tld/path...`, so
// both forms count. Links to hosts where people publish their own words
// (GitHub issues, X/Bluesky threads, personal blogs, shared chats) are
// commentary, not news, and are kept. Measured 2026-11-17 on 14 days of
// labeled Bluesky posts: drops 22% of volume, loses 1.8% of relevant posts.
const LINK_IN_TEXT = /https?:\/\/\S+|\b[\w-]+\.(?:com|ai|io|co|net|org|app|cloud|news|dev|me|ly|gg)\/\S*/i;
const USER_CONTENT_HOST =
  /\b(?:github\.com|github\.io|gist\.github|x\.com|twitter\.com|t\.co|bsky\.app|youtube\.com|youtu\.be|note\.com|zenn\.dev|qiita\.com|substack\.com|hatenablog|medium\.com|linkedin\.com|reddit\.com|news\.ycombinator\.com|mastodon|claude\.ai|chatgpt\.com|gemini\.google\.com|g\.co|grok\.com|neocities\.org|netlify\.app|simonwillison\.net)\b/i;
const FIRST_PERSON_USE = [
  /\b(?:i|we)\s+(?:asked|connected|debugged|hooked up|noticed|prefer|prompted|ran|rely|switched|tested|tried|use|used|love|hate|pay|paid|cancel(?:led)?|got|had|gave|built|made|spent)\b/i,
  /\bi(?:'ve| have| just| am|'m)?\s+(?:asked|connected|debugged|hooked up|noticed|preferred|prompted|run|ran|relied|switched|tested|tried|used|been using|using|paying|cancel(?:l)?ing)\b/i,
  /\b(?:my|our)\s+(?:code|project|prompt|prompts|refactor|setup|usage|workflow|subscription|plan|account|chats?|conversation|codebase|app)\b/i,
];

export function isLikelyLinkShare(title: string, content: string): boolean {
  const text = `${title} ${content}`;
  if (!LINK_IN_TEXT.test(text)) return false;
  if (USER_CONTENT_HOST.test(text)) return false;
  return !FIRST_PERSON_USE.some((pattern) => pattern.test(text));
}

export function isLikelyNonExperienceShare(title: string, content: string): boolean {
  return (
    isLikelyNewsShare(title, content) ||
    isLikelyPromotionalShare(title, content) ||
    isLikelyNoveltyOrAnnouncement(title, content)
  );
}

export async function logToErrorLog(supabase: any, functionName: string, msg: string, ctx?: string) {
  try { await supabase.from("error_log").insert({ function_name: functionName, error_message: msg, context: ctx || null }); } catch (e) { console.error("logToErrorLog failed:", msg, e); }
}

// Soft alert: logs a zero_data_warning to error_log when a scrape returns
// suspiciously few posts. Run status stays whatever the caller derived
// (usually `success`) — this just makes silent API failures visible in
// the admin error feed so ops can distinguish "quiet day" from "actor broken".
export async function logZeroDataWarning(
  supabase: any,
  source: string,
  postsFound: number,
  threshold = 5,
) {
  if (postsFound >= threshold) return;
  await logToErrorLog(
    supabase,
    source,
    `Zero/low data: posts_found=${postsFound} (threshold=${threshold})`,
    "zero_data_warning",
  );
}

// A scraper's `text.slice(0, 120)` title can cut an emoji in half, leaving an
// unpaired UTF-16 surrogate. Postgres rejects it ("Empty or invalid json") and
// the row was lost: one row on about a quarter of X and Bluesky runs in the 60
// days to 2026-12-10. Drop the unpaired half; whole emoji are untouched.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

function withWellFormedText(row: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    clean[key] = typeof value === "string" ? value.replace(LONE_SURROGATE, "") : value;
  }
  return clean;
}

export async function upsertScrapedPost(
  supabase: any,
  rawPayload: Record<string, unknown>,
): Promise<{ inserted: boolean; error: string | null }> {
  const payload = withWellFormedText(rawPayload);
  const now = new Date().toISOString();
  const hasClassifierState = typeof payload.classification_status === "string";
  const hasInlineClassification = typeof payload.sentiment === "string" && payload.sentiment.length > 0;
  const row = hasClassifierState
    ? payload
    : hasInlineClassification
      ? {
        ...payload,
        classification_status: "classified",
        classification_attempts: 1,
        classified_at: now,
        classifier_version: "legacy-inline-v1",
        last_classification_error: null,
      }
      : {
        ...payload,
        classification_status: "pending",
        classification_attempts: 0,
        next_classification_at: now,
        classified_at: null,
        classifier_version: null,
        last_classification_error: null,
      };

  const { data, error } = await supabase
    .from("scraped_posts")
    .upsert(row, { onConflict: "source_url,model_id", ignoreDuplicates: true })
    .select("id");

  if (error) {
    return { inserted: false, error: error.message };
  }

  return {
    inserted: Array.isArray(data) && data.length > 0,
    error: null,
  };
}

export async function upsertPendingScrapedPost(
  supabase: any,
  payload: Record<string, unknown>,
): Promise<{ inserted: boolean; error: string | null }> {
  return upsertScrapedPost(supabase, {
    ...payload,
    sentiment: null,
    complaint_category: null,
    praise_category: null,
    confidence: null,
    original_language: null,
    translated_content: null,
    classification_status: "pending",
    classification_attempts: 0,
    next_classification_at: new Date().toISOString(),
    classified_at: null,
    classifier_version: null,
    last_classification_error: null,
  });
}
