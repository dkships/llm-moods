import { classifyBatchTargeted, type ClassifyOptions } from "../../supabase/functions/_shared/classifier";

// Production classification for tests that only care about transport, not targets.
export function classifyTexts(
  texts: string[],
  apiKey: string,
  batchSize = 25,
  logError?: (msg: string, ctx?: string) => Promise<void>,
  options: ClassifyOptions = {},
) {
  return classifyBatchTargeted(texts.map((text) => ({ text, targetModel: "Claude" })), apiKey, batchSize, logError, options);
}
