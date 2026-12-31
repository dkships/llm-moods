import { useQuery } from "@tanstack/react-query";
import { callRpc } from "@/lib/public-api";
import {
  isStrongPublicRumor,
  mergeRumorRows,
  type RumorClaimMode,
  type RumorEvidenceKind,
  type SourceQuality,
} from "../../supabase/functions/_shared/rumor-canon";

// Self-contained source reference stored in `model_rumors.representative_sources`
// (jsonb), so links survive `cleanup-old-posts` deleting the underlying row.
export interface RumorSourceRef {
  url: string;
  handle?: string | null;
  platform: string;
  snippet?: string | null;
  posted_at?: string | null;
  score?: number | null;
  verified?: boolean | null;
  followers?: number | null;
  quotedStatusId?: string | null;
  source_quality?: SourceQuality | null;
  claim_mode?: RumorClaimMode | null;
  evidence_kind?: RumorEvidenceKind | null;
  claim_confidence?: number | null;
}

export type RumorClaimType =
  | "launch"
  | "in_testing"
  | "imminent"
  | "delayed"
  | "return"
  | "other";

export interface PublicRumorRow {
  model_slug: string;
  version_label: string | null;
  codename: string | null;
  claim_type: RumorClaimType;
  claim_summary: string;
  rumored_benefit: string | null;
  benefit_verified: boolean;
  signals: string | null;
  eta_text: string | null;
  eta_date: string | null;
  eta_conflicting: boolean;
  mention_count: number;
  platform_count: number;
  has_credible_source: boolean;
  representative_sources: RumorSourceRef[] | null;
  first_seen_at: string | null;
  last_seen_at: string | null;
}

// Rumors are recomputed hourly; a 10-min stale window matches the rest of the
// dashboard and avoids refetch churn on revisit.
const QUERY_STALE_TIME = 10 * 60_000;

declare global {
  interface Window {
    /** Set by the inline early-fetch script in index.html; single-use. */
    __earlyRumors?: Promise<Response>;
  }
}

// The request index.html started before the JS arrived. Null when there is none
// or it failed; refetches and retries go through callRpc.
async function consumeEarlyRumors(): Promise<PublicRumorRow[] | null> {
  const early = window.__earlyRumors;
  window.__earlyRumors = undefined;
  try {
    const response = await early;
    const rows: unknown = response?.ok ? await response.json() : null;
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

export function useRumors() {
  return useQuery<PublicRumorRow[]>({
    queryKey: ["public-rumors"],
    staleTime: QUERY_STALE_TIME,
    queryFn: async () => {
      const rows = await consumeEarlyRumors()
        ?? (await callRpc("get_public_rumors")) as unknown as PublicRumorRow[];
      // Collapse alias-duplicate rows (Fable/Mythos/…) and drop non-frontier
      // labels at the display layer — see _shared/rumor-canon.ts. This cleans up
      // rows already persisted under the old keys; the backend adopts the same
      // canon at write-time so new rows are clean too.
      return mergeRumorRows(rows).filter(isStrongPublicRumor);
    },
  });
}
