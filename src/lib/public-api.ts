/**
 * Read-only client for the public Supabase API. The site only ever calls
 * read-only database functions and one status Edge Function, so this replaces
 * supabase-js (59 KB gzip of auth, storage and realtime code) in the bundle.
 * Both calls reject on failure, which is what React Query's retry expects.
 */

import type { RankingRow } from "@/data/rankings";
import type { Database } from "@/integrations/supabase/types";
import { rpcUrl, supabaseConfig } from "@/lib/supabase-config";
import type { TopicRow } from "@/shared/topics";

type GeneratedFunctions = Database["public"]["Functions"];
type GeneratedRow<Name extends keyof GeneratedFunctions> = GeneratedFunctions[Name]["Returns"] extends (infer Row)[] ? Row : never;

// Functions and columns from the 2027-01-01 migrations, typed by hand because
// the generated file only learns about them after they reach production. A
// column is optional while the database may still be on the older version.
interface NewFunctions {
  get_public_ranking_boards: { Args: Record<PropertyKey, never>; Returns: RankingRow[] };
  get_public_topic_breakdown: { Args: { p_days?: number }; Returns: TopicRow[] };
  get_public_version_sentiment: {
    Args: Record<PropertyKey, never>;
    Returns: {
      model_slug: string;
      version_label: string;
      released_on: string;
      posts: number;
      /** Null under 100 posts. */
      positive: number | null;
      negative: number | null;
      since: string;
    }[];
  };
  get_public_model_posts: {
    Args: GeneratedFunctions["get_public_model_posts"]["Args"];
    Returns: (GeneratedRow<"get_public_model_posts"> & { topic?: string | null })[];
  };
  get_public_recent_chatter: {
    Args: GeneratedFunctions["get_public_recent_chatter"]["Args"];
    Returns: (GeneratedRow<"get_public_recent_chatter"> & { sentiment?: string | null; topic?: string | null })[];
  };
}

type PublicFunctions = Omit<GeneratedFunctions, keyof NewFunctions> & NewFunctions;
type RpcName = keyof PublicFunctions;
/** One row of what a database function returns. */
export type RpcRow<Name extends RpcName> = PublicFunctions[Name]["Returns"] extends (infer Row)[] ? Row : never;
// null means "not set": rpcUrl leaves it out and the function's default applies.
type RpcArgs<Name extends RpcName> = {
  [Key in keyof PublicFunctions[Name]["Args"]]: PublicFunctions[Name]["Args"][Key] | null;
};

const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;

const config = supabaseConfig(import.meta.env);

export class PublicApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "PublicApiError";
  }
}

// PostgREST errors are JSON ({ message, code }); a gateway error may be HTML.
async function toApiError(name: string, response: Response): Promise<PublicApiError> {
  const body = await response.json().catch(() => null);
  return new PublicApiError(body?.message ?? `${name} failed (${response.status})`, response.status, body?.code);
}

// Header auth, the form supabase-js uses. Only needed if the gateway ever
// stops accepting the key in the query string.
function postRpc(fn: string, args: Record<string, unknown>): Promise<Response> {
  return fetch(`${config.url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: config.anonKey,
      Authorization: `Bearer ${config.anonKey}`,
    },
    body: JSON.stringify(args),
  });
}

/** Call a read-only database function; arguments and rows are typed from the generated schema. */
export async function callRpc<Name extends RpcName>(
  fn: Name,
  args: RpcArgs<Name> = {} as RpcArgs<Name>,
): Promise<PublicFunctions[Name]["Returns"]> {
  let response = await fetch(rpcUrl(config, fn, args));
  if (response.status === HTTP_UNAUTHORIZED) {
    response = await postRpc(fn, args);
  }
  if (!response.ok) {
    throw await toApiError(fn, response);
  }
  return response.json();
}

/** callRpc for a function the database may not have yet: null means it isn't there. */
export async function callRpcIfPresent<Name extends RpcName>(
  fn: Name,
  args?: RpcArgs<Name>,
): Promise<PublicFunctions[Name]["Returns"] | null> {
  try {
    return await callRpc(fn, args);
  } catch (error) {
    if (error instanceof PublicApiError && error.status === HTTP_NOT_FOUND) {
      return null;
    }
    throw error;
  }
}

/** GET a public Edge Function. No headers, so no preflight, and its Cache-Control applies. */
export async function getEdgeFunction<Result>(name: string, params: Record<string, string>): Promise<Result> {
  const response = await fetch(`${config.url}/functions/v1/${name}?${new URLSearchParams(params)}`);
  if (!response.ok) {
    throw await toApiError(name, response);
  }
  return response.json();
}
