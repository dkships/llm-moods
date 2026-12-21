// In-memory stand-in for supabase-js, for testing edge functions. Every query
// is recorded; `respond` decides what it returns. Like PostgREST, one response
// never holds more than 1000 rows.

const POSTGREST_MAX_ROWS = 1000;

export interface FakeQuery {
  table: string;
  action: "select" | "insert" | "update" | "upsert" | "delete" | "rpc";
  values?: unknown;
  filters: [method: string, ...args: unknown[]][];
}

export interface FakeResult {
  data?: unknown;
  error?: { message: string } | null;
  count?: number;
}

type Respond = (query: FakeQuery) => FakeResult | undefined;

const ACTIONS = ["insert", "update", "upsert", "delete"] as const;
const FILTERS = ["eq", "neq", "is", "in", "not", "or", "gt", "gte", "lt", "lte", "order", "limit", "range"] as const;

function applyWindow(query: FakeQuery, data: unknown): unknown {
  if (!Array.isArray(data)) {
    return data;
  }
  const range = query.filters.find(([method]) => method === "range") as [string, number, number] | undefined;
  const limit = query.filters.find(([method]) => method === "limit") as [string, number] | undefined;
  const windowed = range ? data.slice(range[1], range[2] + 1) : data.slice(0, limit?.[1] ?? data.length);
  return windowed.slice(0, POSTGREST_MAX_ROWS);
}

export function fakeSupabase(respond: Respond = () => undefined) {
  const queries: FakeQuery[] = [];

  function builderFor(query: FakeQuery) {
    queries.push(query);
    const settle = () => {
      const result = respond(query) ?? {};
      return { data: applyWindow(query, result.data ?? null), error: result.error ?? null, count: result.count ?? null };
    };

    const builder: Record<string, unknown> = {
      select: () => builder,
      maybeSingle: async () => {
        const { data, ...rest } = settle();
        return { data: Array.isArray(data) ? data[0] ?? null : data, ...rest };
      },
      then: (onOk: (value: unknown) => unknown, onErr?: (reason: unknown) => unknown) =>
        Promise.resolve().then(settle).then(onOk, onErr),
    };
    builder.single = builder.maybeSingle;
    for (const action of ACTIONS) {
      builder[action] = (values?: unknown) => {
        query.action = action;
        query.values = values;
        return builder;
      };
    }
    for (const method of FILTERS) {
      builder[method] = (...args: unknown[]) => {
        query.filters.push([method, ...args]);
        return builder;
      };
    }
    return builder;
  }

  return {
    queries,
    from: (table: string) => builderFor({ table, action: "select", filters: [] }),
    rpc: (name: string, values?: unknown) => builderFor({ table: name, action: "rpc", values, filters: [] }),
  };
}
