// Ambient types for the Deno edge runtime. The handler tests import whole
// edge-function entrypoints, so the frontend typecheck reads those files too
// and needs the few runtime names they use. Type-only: nothing here ships.

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): unknown;
};

interface ImportMeta {
  // True when Deno runs the file as the entrypoint, false when it is imported.
  readonly main?: boolean;
}

// Edge functions load supabase-js from a pinned esm.sh URL that this
// typecheck cannot resolve. The client stays loosely typed here: the npm
// package the frontend installs is a newer version with different types, and
// the tests replace the client with a fake anyway.
declare module "https://esm.sh/@supabase/supabase-js@2.45.4" {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  export function createClient(...args: any[]): any;
}
