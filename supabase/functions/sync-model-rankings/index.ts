import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {
  asOfFor,
  fetchSourceFile,
  loadSource,
  RANKING_SOURCES,
  type RankingSource,
  refuseShrunk,
  type SourceResult,
} from "../_shared/model-rankings.ts";
import {
  internalOnlyResponse,
  isInternalServiceRequest,
  isRunPipelineTriggerRequest,
  isSchedulerRequest,
  readJsonBody,
} from "../_shared/runtime.ts";
import { corsHeaders, logToErrorLog } from "../_shared/utils.ts";

// Copies the public benchmark boards and vendor prices into ranking_boards,
// once a day (cron row sync-model-rankings-daily). Every source stands alone: one
// that fails, loses a column or loses a fifth of its models keeps its last good
// row and date, and only its last_error changes. pipeline-watchdog speaks up when
// a row is not refreshed for 50 hours.
//
// Body: {"dry_run": true} fetches and parses everything and writes nothing.

// Bump on every change to this file or to _shared/model-rankings.ts. It is the
// only outside check that a deploy shipped this code.
const CODE_VERSION = "2027-01-01.3";
const SOURCE = "sync-model-rankings";
const MODELS_IN_REPORT = 3;

interface StoredBoard {
  board: RankingSource;
  as_of: string | null;
  readings: unknown[];
  source_version: string | null;
}

interface SourceReport {
  board: RankingSource;
  status: "updated" | "failed";
  as_of: string | null;
  models: number;
  first: string[];
  source_version: string | null;
  error: string | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function loadStored(supabase: any): Promise<Map<RankingSource, StoredBoard>> {
  const { data, error } = await supabase.from("ranking_boards").select("board, as_of, readings, source_version");
  if (error) {
    throw new Error(`ranking_boards read failed: ${error.message}`);
  }
  return new Map((data ?? []).map((row: StoredBoard) => [row.board, row]));
}

async function saveBoard(supabase: any, row: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.from("ranking_boards").upsert(row, { onConflict: "board" });
  if (error) {
    throw new Error(`ranking_boards write failed: ${error.message}`);
  }
}

// Fetch, parse and store one source. Never throws.
async function syncSource(
  supabase: any,
  board: RankingSource,
  stored: StoredBoard | null,
  mode: "write" | "dry run",
): Promise<SourceReport> {
  const startedAt = new Date().toISOString();
  let result: SourceResult;
  let asOf: string;

  try {
    result = await loadSource(board, fetchSourceFile, {
      today: startedAt.slice(0, 10),
      lastVersion: stored?.source_version ?? null,
    });
    refuseShrunk(board, result.readings, stored);
    asOf = asOfFor(result, stored);
    if (mode === "write") {
      await saveBoard(supabase, {
        board,
        as_of: asOf,
        fetched_at: startedAt,
        readings: result.readings,
        source_version: result.version,
        last_error: result.warning,
      });
    }
  } catch (error) {
    const message = messageOf(error);
    if (mode === "write") {
      await logToErrorLog(supabase, SOURCE, message, `source failed: ${board}`);
      // Only last_error: the good readings and their dates stay.
      await saveBoard(supabase, { board, last_error: message }).catch((e) => console.error(messageOf(e)));
    }
    return {
      board,
      status: "failed",
      as_of: stored?.as_of ?? null,
      models: stored?.readings.length ?? 0,
      first: [],
      source_version: stored?.source_version ?? null,
      error: message,
    };
  }

  if (mode === "write" && result.warning) {
    await logToErrorLog(supabase, SOURCE, result.warning, `source warning: ${board}`);
  }
  return {
    board,
    status: "updated",
    as_of: asOf,
    models: result.readings.length,
    first: result.readings.slice(0, MODELS_IN_REPORT).map((reading) => reading.model),
    source_version: result.version,
    error: result.warning,
  };
}

function overallStatus(reports: SourceReport[]): "success" | "partial" | "failed" {
  const failed = reports.filter((report) => report.status === "failed").length;
  if (failed === 0) {
    return "success";
  }
  return failed === reports.length ? "failed" : "partial";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const body = await readJsonBody(req);
  if (
    !isInternalServiceRequest(req)
    && !isRunPipelineTriggerRequest(req)
    && !await isSchedulerRequest(body, SOURCE)
  ) {
    return internalOnlyResponse(corsHeaders);
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const mode = body?.dry_run === true ? "dry run" : "write";
  try {
    const stored = await loadStored(supabase);
    const sources = await Promise.all(
      RANKING_SOURCES.map((board) => syncSource(supabase, board, stored.get(board) ?? null, mode)),
    );
    return json({ codeVersion: CODE_VERSION, status: overallStatus(sources), dry_run: mode === "dry run", sources });
  } catch (error) {
    const message = messageOf(error);
    await logToErrorLog(supabase, SOURCE, message, "top-level error");
    return json({ codeVersion: CODE_VERSION, status: "failed", error: message }, 500);
  }
});
