// Look shared by every score chart. Colors map to the CSS variables in index.css.

export const CHART_COLORS = {
  mutedForeground: "hsl(var(--muted-foreground))",
  foreground: "hsl(var(--foreground))",
  card: "hsl(var(--card))",
  border: "hsl(var(--border))",
} as const;

export const CHART_FONT = "JetBrains Mono, monospace";

/** Inset of the first and last day from the plot edges, in px. */
export const CHART_X_PADDING = 10;
