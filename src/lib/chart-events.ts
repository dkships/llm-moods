// Event markers drawn on the score charts. Kept out of VibesChart so pages can
// use the types and glyphs without loading the chart itself.

export type ChartEventKind = "launch" | "regression" | "incident" | "note";

export interface ChartEventMarker {
  /** X-axis label where the event starts (must match a `day` value in chartData). */
  startLabel: string;
  /** X-axis label where the event ends. If equal to startLabel, renders as a single line. */
  endLabel?: string;
  color: string;
  title: string;
  /** Drives the glyph in legends/tooltips. Defaults to "note". */
  kind?: ChartEventKind;
  /** Short text drawn on the chart next to the marker (e.g. "Fable 5.1"). Omit to draw no label. */
  shortLabel?: string;
}

export function eventGlyph(kind: ChartEventKind | undefined): string {
  switch (kind) {
    case "launch":
      return "▲";
    case "incident":
      return "✕";
    case "regression":
      return "▬";
    default:
      return "●";
  }
}
