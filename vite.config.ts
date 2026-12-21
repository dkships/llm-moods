import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { prerenderRoutes } from "./scripts/prerender-routes";
import { rpcUrl, SPARKLINE_FETCH_DAYS, supabaseConfig } from "./src/lib/supabase-config";

// Fills the Supabase placeholders in index.html, so the inline early fetch and
// the app's RPC helper read one definition of the endpoint and key.
function earlyFetchUrls(): Plugin {
  let env: Record<string, unknown> = {};
  return {
    name: "early-fetch-urls",
    configResolved(config) {
      env = config.env;
    },
    transformIndexHtml(html) {
      const supabase = supabaseConfig(env);
      return html
        .replace("__SUPABASE_URL__", supabase.url)
        .replace("__EARLY_LANDING_URL__", rpcUrl(supabase, "get_landing_vibes"))
        .replace(
          "__EARLY_SPARKLINE_URL__",
          rpcUrl(supabase, "get_public_vibes_sparkline", { days_back: SPARKLINE_FETCH_DAYS }),
        );
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), mode === "development" && componentTagger(), earlyFetchUrls(), prerenderRoutes()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // recharts is intentionally NOT pinned to a manual chunk: it's only
        // reached via the lazy VibesChart, so letting Rollup auto-split it keeps
        // it out of the eager entry graph (a manual "vendor-charts" bucket
        // dragged a shared util into it, forcing recharts to preload on every
        // page). It now loads only on /model/:slug and chart-embedding articles.
        manualChunks: {
          "vendor-react": ["react", "react-dom", "react-router-dom"],
          "vendor-query": ["@tanstack/react-query"],
        },
      },
    },
  },
}));
