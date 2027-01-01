import { memo, useMemo, useState } from "react";
import ShowAllButton from "@/components/model/ShowAllButton";
import { Shimmer } from "@/components/Skeletons";
import { VENDOR_BY_MODEL, type ModelSlug } from "@/data/vendor-events";
import { useVendorStatus } from "@/hooks/useVendorStatus";
import { companyName, incidentCountText, listIncidents, type Incident } from "@/lib/model-page";
import { getSafeExternalUrl } from "@/lib/safe-url";
import { shortDay } from "@/lib/score-trend";

const SHOWN_INCIDENTS = 4;
const ROW_CLASS = "grid grid-cols-[3.25rem_minmax(0,1fr)] items-baseline gap-x-3 py-2.5";

const IncidentRow = ({ day, title, url }: Incident) => {
  // Links come from the companies' status feeds; render only http(s).
  const safeUrl = getSafeExternalUrl(url);
  const content = (
    <>
      <span className="text-meta text-text-tertiary">{day && shortDay(day)}</span>
      <span className="text-body text-foreground decoration-track underline-offset-4 group-hover:underline">{title}</span>
    </>
  );

  if (!safeUrl) {
    return <div className={ROW_CLASS}>{content}</div>;
  }
  return (
    <a
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`${ROW_CLASS} group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
    >
      {content}
    </a>
  );
};

const LoadingRows = () => (
  <>
    <p className="sr-only" role="status">Loading official incidents</p>
    <Shimmer className="mt-1 h-5 w-64 max-w-full" />
    <div className="mt-2 divide-y divide-border" aria-hidden="true">
      {Array.from({ length: SHOWN_INCIDENTS }, (_, i) => (
        <div key={i} className={ROW_CLASS}>
          <Shimmer className="h-5 w-11" />
          <Shimmer className="h-[25px] w-full" />
        </div>
      ))}
    </div>
  </>
);

/** What the company itself reported as broken. A plain list: it is never tied to the score. */
const StatusCard = ({ modelSlug }: { modelSlug: ModelSlug }) => {
  const vendor = VENDOR_BY_MODEL[modelSlug];
  const { data, isLoading } = useVendorStatus(vendor);
  const [isOpen, setIsOpen] = useState(false);
  const incidents = useMemo(() => listIncidents(data?.events ?? []), [data]);

  const renderBody = () => {
    if (isLoading) {
      return <LoadingRows />;
    }
    // No check of the query's error flag: a failed refresh keeps the list it had.
    if (data?.error || !data?.supported) {
      return (
        <p className="mt-2 text-body text-text-secondary" role="status">
          Couldn't load {companyName(vendor)}'s incidents. Refresh the page to try again.
        </p>
      );
    }

    const shown = isOpen ? incidents : incidents.slice(0, SHOWN_INCIDENTS);
    return (
      <>
        <p className="mt-1 text-meta text-text-tertiary">
          {incidentCountText(vendor, incidents.length)}{" "}
          {data.publicUrl && (
            <a
              href={data.publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-sm text-text-secondary underline decoration-track underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {companyName(vendor)} status page
            </a>
          )}
        </p>
        {shown.length > 0 && (
          <ul className="mt-2 divide-y divide-border">
            {shown.map((incident) => <li key={incident.id}><IncidentRow {...incident} /></li>)}
          </ul>
        )}
        {incidents.length > SHOWN_INCIDENTS && (
          <ShowAllButton
            isOpen={isOpen}
            onToggle={() => setIsOpen(!isOpen)}
            openLabel={`Show all ${incidents.length} incidents`}
            closeLabel={`Show the latest ${SHOWN_INCIDENTS}`}
          />
        )}
      </>
    );
  };

  return (
    <section>
      <h2 className="text-section text-foreground">Official incidents</h2>
      {renderBody()}
    </section>
  );
};

export default memo(StatusCard);
