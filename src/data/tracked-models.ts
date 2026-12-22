import type { ModelSlug } from "./vendor-events";

/**
 * Names and colors of the tracked models, copied from the `models` table so a
 * page can show its heading before the database answers. Scores never live here.
 */
export const TRACKED_MODELS: { slug: ModelSlug; name: string; accent_color: string }[] = [
  { slug: "chatgpt", name: "ChatGPT", accent_color: "#10A37F" },
  { slug: "claude", name: "Claude", accent_color: "#E87B35" },
  { slug: "gemini", name: "Gemini", accent_color: "#4285F4" },
  { slug: "grok", name: "Grok", accent_color: "#FF0000" },
];
