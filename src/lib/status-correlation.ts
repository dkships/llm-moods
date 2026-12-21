import type { VendorStatusEvent } from "@/hooks/useVendorStatus";
import { getPacificDateLabel } from "@/lib/pacific-day";
import type { ScoreAnomaly } from "@/hooks/useScoreAnomalies";

export interface CorrelatedStatusEvent extends VendorStatusEvent {
  correlatedAnomalies: ScoreAnomaly[];
}

/**
 * Convert a date-like string into UTC day-resolution milliseconds. Strips
 * intra-day variation so correlations don't oscillate by timezone.
 */
function startOfUtcDay(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return NaN;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * Pair vendor status events with score drops that occurred within a
 * ±windowDays window of the event date, restricted to a single model and
 * to non-normal negative anomalies. Returned matches are sorted by absolute z
 * descending so the strongest signal renders first.
 *
 * Pure function — no fetching, no React. Both inputs are small (~30
 * events, ~30 anomalies), so the nested loop is fine.
 */
export function correlateStatusWithAnomalies(
  events: VendorStatusEvent[],
  anomalies: ScoreAnomaly[],
  modelSlug: string,
  windowDays = 2,
): CorrelatedStatusEvent[] {
  const windowMs = windowDays * 24 * 60 * 60 * 1000;
  const eligibleAnomalies = anomalies.filter(
    (a) => a.modelSlug === modelSlug && a.severity !== "normal" && a.z < 0,
  );

  return events.map((event) => {
    const eventMs = new Date(event.updatedAt).getTime();
    // Scores are stored per Pacific day, so the incident is placed on its
    // Pacific day too.
    const eventDay = Number.isNaN(eventMs) ? NaN : startOfUtcDay(getPacificDateLabel(new Date(eventMs)));
    if (Number.isNaN(eventDay)) {
      return { ...event, correlatedAnomalies: [] };
    }

    const matches = eligibleAnomalies
      .filter((a) => {
        const anomalyDay = startOfUtcDay(a.periodStart);
        if (Number.isNaN(anomalyDay)) return false;
        return Math.abs(eventDay - anomalyDay) <= windowMs;
      })
      .sort((a, b) => Math.abs(b.z) - Math.abs(a.z));

    return { ...event, correlatedAnomalies: matches };
  });
}
