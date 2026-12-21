import { memo, useMemo } from "react";
import { ExternalLink } from "lucide-react";
import Tag, { type TagTone } from "@/components/Tag";
import { StatusEventsSkeleton } from "@/components/Skeletons";
import Surface from "@/components/Surface";
import SectionHeader from "@/components/SectionHeader";
import { useVendorStatus, type StatusSeverity } from "@/hooks/useVendorStatus";
import { useScoreAnomalies } from "@/hooks/useScoreAnomalies";
import { VENDOR_BY_MODEL, type ModelSlug } from "@/data/vendor-events";
import { formatTimeAgo } from "@/lib/vibes";
import { getSafeExternalUrl } from "@/lib/safe-url";
import { correlateStatusWithAnomalies, type CorrelatedStatusEvent } from "@/lib/status-correlation";

interface StatusCardProps {
  modelSlug: string;
}

const VENDOR_LABEL: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google Cloud",
  xai: "xAI",
};

function severityTone(severity: StatusSeverity): TagTone {
  if (severity === "critical" || severity === "major") return "destructive";
  if (severity === "minor") return "warning";
  return "neutral";
}

function severityLabel(severity: StatusSeverity): string {
  switch (severity) {
    case "critical":
      return "Critical";
    case "major":
      return "Major";
    case "minor":
      return "Minor";
    case "maintenance":
      return "Maintenance";
    default:
      return "Update";
  }
}

// Score days are stored as UTC-dated Pacific days; incidents are real instants.
type DayZone = "UTC" | "America/Los_Angeles";

function formatDay(iso: string, timeZone: DayZone): string {
  const d = new Date(iso);
  // Scraped/vendor timestamps have shown up malformed; without this the UI
  // renders a literal "Invalid Date". Mirrors formatTimeAgo in lib/vibes.ts.
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone,
  });
}

function anomalyDetail(anomaly: CorrelatedStatusEvent["correlatedAnomalies"][number]): string {
  const sign = anomaly.z >= 0 ? "+" : "";
  return `Score below its usual range (${anomaly.severity}), z=${sign}${anomaly.z.toFixed(1)}`;
}

// Only this many incidents render; the "no matching score drop" note must be
// judged on the same slice, not on incidents the reader never sees.
const VISIBLE_EVENT_LIMIT = 3;

const StatusEventRow = memo(({ event }: { event: CorrelatedStatusEvent }) => {
  const dateLabel = formatDay(event.updatedAt, "America/Los_Angeles");
  const topCorrelations = event.correlatedAnomalies.slice(0, 2);
  const remainingCount = event.correlatedAnomalies.length - topCorrelations.length;
  // Incident links come from third-party status feeds; render only http(s).
  const eventUrl = getSafeExternalUrl(event.url);

  return (
    <li className="flex items-start justify-between gap-3 py-3 border-b border-border last:border-b-0">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Tag tone={severityTone(event.severity)} className="shrink-0">
            {severityLabel(event.severity)}
          </Tag>
          <span className="text-meta text-text-tertiary">{dateLabel}</span>
        </div>
        <p className="mt-1.5 text-body text-text-secondary">{event.title}</p>
        {topCorrelations.length > 0 && (
          <ul className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Low scores near this incident">
            {topCorrelations.map((a) => (
              <li key={`${a.modelSlug}-${a.periodStart}`}>
                {/* Severity and z-score are internal anomaly-detector terms;
                    they stay available on hover rather than in the label. */}
                <Tag shape="pill" title={anomalyDetail(a)}>
                  Low score on {formatDay(a.periodStart, "UTC")}
                </Tag>
              </li>
            ))}
            {remainingCount > 0 && (
              <li className="text-label text-text-tertiary">
                +{remainingCount} more
              </li>
            )}
          </ul>
        )}
      </div>
      {eventUrl && (
        <a
          href={eventUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Read ${event.title} on the official status page`}
          className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center self-start rounded-md text-text-tertiary transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      )}
    </li>
  );
});
StatusEventRow.displayName = "StatusEventRow";

const StatusCard = ({ modelSlug }: StatusCardProps) => {
  const slug = modelSlug as ModelSlug;
  const vendor = VENDOR_BY_MODEL[slug];
  const { data, isLoading, isError } = useVendorStatus(vendor);
  const { data: anomalies } = useScoreAnomalies();

  const vendorName = VENDOR_LABEL[vendor] ?? vendor;

  const events = data?.events;
  const correlatedEvents = useMemo(
    () => (events?.length ? correlateStatusWithAnomalies(events, anomalies ?? [], modelSlug) : []),
    [events, anomalies, modelSlug],
  );
  const visibleEvents = correlatedEvents.slice(0, VISIBLE_EVENT_LIMIT);

  return (
    <Surface as="section" aria-label={`Official status for ${vendorName}`}>
      <SectionHeader
        title="Official status"
        meta={vendorName}
        action={data?.publicUrl && (
          <a
            href={data.publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1 rounded-md text-meta text-text-tertiary underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            aria-label={`Open ${vendorName} status page`}
          >
            Status page
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      />

      {isLoading ? (
        <div role="status" aria-live="polite">
          <span className="sr-only">Loading official status</span>
          <StatusEventsSkeleton count={3} />
        </div>
      ) : isError || data?.error ? (
        <p className="text-body text-text-tertiary" role="status" aria-live="polite">
          Couldn't load official status. Refresh the page to try again.
        </p>
      ) : !data?.supported ? (
        <p className="text-body text-text-tertiary">
          {data?.message ?? "This vendor doesn't publish a status feed."}
        </p>
      ) : data.events.length === 0 ? (
        <>
          <p className="text-body text-text-secondary">
            No incidents reported in the last 30 days.
          </p>
          {data.fetchedAt && (
            <p className="mt-3 text-label text-text-tertiary">
              Last checked {formatTimeAgo(data.fetchedAt)}
            </p>
          )}
        </>
      ) : (
        <>
          <ul>
            {visibleEvents.map((event) => (
              <StatusEventRow key={event.id} event={event} />
            ))}
          </ul>
          {visibleEvents.every((event) => event.correlatedAnomalies.length === 0) && (
            <p className="mt-3 text-body text-text-tertiary">
              No unusually low scores near these incidents.
            </p>
          )}
          {data.fetchedAt && (
            <p className="mt-3 text-label text-text-tertiary">
              Last checked {formatTimeAgo(data.fetchedAt)}
            </p>
          )}
        </>
      )}
    </Surface>
  );
};

export default memo(StatusCard);
