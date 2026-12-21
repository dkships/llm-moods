import Tag from "@/components/Tag";
import { formatTimeAgo, formatSourceDisplay } from "@/lib/vibes";
import { getSafeExternalUrl } from "@/lib/safe-url";
import { formatRumorEta, isRumorEtaPast } from "@/lib/rumor-eta";
import type { PublicRumorRow, RumorClaimType, RumorSourceRef } from "@/hooks/useRumors";
import {
  inferSourceQuality,
  rumorNameNotes,
  sourceQualityLabel,
} from "../../../supabase/functions/_shared/rumor-canon";

// Display label + warning flag per lifecycle stage. Only `delayed` carries a
// warning tint; every other stage stays neutral: this is a rumor board, not a status
// page.
const CLAIM_TYPE: Record<RumorClaimType, { label: string; warn: boolean }> = {
  launch: { label: "Rumored launch", warn: false },
  in_testing: { label: "In testing", warn: false },
  imminent: { label: "Imminent", warn: false },
  delayed: { label: "Delayed", warn: true },
  return: { label: "Rumored return", warn: false },
  other: { label: "Rumored", warn: false },
};

function rumorTitle(r: PublicRumorRow): string {
  const version = r.version_label?.trim();
  const codename = r.codename?.trim();
  if (version && codename && codename.toLowerCase() !== version.toLowerCase()) {
    return `${version} (${codename})`;
  }
  return version || codename || "Unnamed model";
}

// Hedged ETA line; null when no source stated a timeframe or it has passed.
function etaLabel(r: PublicRumorRow): string | null {
  if (isRumorEtaPast(r)) {
    return null;
  }

  const eta = formatRumorEta(r);
  if (!eta) return null;
  return `${eta}${r.eta_conflicting ? " (estimates vary)" : ", unconfirmed"}`;
}

// "Imminent" stops being true once its window passes. When estimates vary,
// another source may name a later date, so the tag stays.
function claimDisplay(r: PublicRumorRow) {
  if (r.claim_type === "imminent" && !r.eta_conflicting && isRumorEtaPast(r)) {
    return CLAIM_TYPE.other;
  }
  return CLAIM_TYPE[r.claim_type] ?? CLAIM_TYPE.other;
}

function sourceContextLabel(source: RumorSourceRef): string | null {
  const quality = inferSourceQuality(source);
  return quality === "unknown" ? null : sourceQualityLabel(quality);
}

interface RumorCardProps {
  rumor: PublicRumorRow;
  /** Per-model brand color (the dot beside its name). */
  accent: string;
  /** Resolved display name, e.g. "ChatGPT". */
  modelName: string;
}

const RumorCard = ({ rumor, accent, modelName }: RumorCardProps) => {
  const claim = claimDisplay(rumor);
  const eta = etaLabel(rumor);
  const isSingleSource = rumor.mention_count < 2;
  const sources = (rumor.representative_sources ?? []).slice(0, 3);
  const leadContext = sources.some((source) => source.evidence_kind === "artifact")
    ? "artifact signal"
    : sources.map(sourceContextLabel).find(Boolean);

  const nameNotes = rumorNameNotes(rumor.model_slug, rumor.version_label, rumor.codename);

  const platforms = Array.from(
    new Set((rumor.representative_sources ?? []).map((s) => formatSourceDisplay(s.platform).label)),
  );
  const platformCount = Math.max(rumor.platform_count ?? 0, platforms.length);

  const evidence = isSingleSource
    ? "One vetted source"
    : [
        `${rumor.mention_count} sources on ${platformCount} platform${platformCount === 1 ? "" : "s"}`,
        leadContext ? `including a ${leadContext}`.replace("a artifact", "an artifact") : null,
      ].filter(Boolean).join(", ");

  return (
    <article className="grid gap-x-12 gap-y-4 py-8 md:grid-cols-[minmax(0,4fr)_minmax(0,9fr)]">
      <div>
        {/* h2, not h3: /rumors has no heading between the page h1 and these. */}
        <h2 className="text-section text-foreground [overflow-wrap:anywhere]">{rumorTitle(rumor)}</h2>
        <p className="mt-1.5 flex items-center gap-2 text-body text-text-secondary">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: accent }} aria-hidden />
          {modelName}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Tag tone={claim.warn ? "warning" : "neutral"}>{claim.label}</Tag>
          {eta && <span className="text-meta text-text-tertiary">{eta}</span>}
        </div>
      </div>

      <div className="max-w-[70ch]">
        <p className="text-body text-foreground">{rumor.claim_summary}</p>

        {(rumor.rumored_benefit || rumor.signals || nameNotes.length > 0) && (
          <dl className="mt-4 space-y-3 text-body text-text-secondary">
            {rumor.rumored_benefit && (
              <div>
                <dt className="font-medium text-foreground">
                  Said to be good at{!rumor.benefit_verified && " (unverified)"}
                </dt>
                <dd>{rumor.rumored_benefit}</dd>
              </div>
            )}
            {rumor.signals && (
              <div>
                <dt className="font-medium text-foreground">Evidence</dt>
                <dd>{rumor.signals}</dd>
              </div>
            )}
            {nameNotes.length > 0 && (
              <div>
                <dt className="font-medium text-foreground">Names</dt>
                {nameNotes.map((n) => (
                  <dd key={n.name} className="[overflow-wrap:anywhere]">
                    {n.name}: {n.note}{" "}
                    {n.sources.map((s) => (
                      <span key={s.url}>
                        <a
                          href={getSafeExternalUrl(s.url) ?? undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`@${s.handle} on X about ${n.name}`}
                          className="underline decoration-track underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        >
                          @{s.handle}
                        </a>{" "}
                      </span>
                    ))}
                  </dd>
                ))}
              </div>
            )}
          </dl>
        )}

        <p className="mt-5 text-meta text-text-tertiary">{evidence}</p>
        {sources.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {sources.map((s) => {
              const href = getSafeExternalUrl(s.url);
              const platform = formatSourceDisplay(s.platform).label;
              const handle = s.handle ? `@${s.handle}` : platform;
              const when = s.posted_at ? formatTimeAgo(s.posted_at) : null;
              const title = [
                s.handle ? `@${s.handle}${s.verified ? " (verified)" : ""}` : null,
                platform,
                sourceContextLabel(s),
                when,
              ].filter(Boolean).join(", ");
              const chipClasses =
                "inline-flex min-h-11 max-w-full items-center gap-2 rounded-md border border-border px-3 py-2 text-meta text-text-secondary transition-colors";
              const inner = (
                <>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{handle}</span>
                  {s.verified && s.handle && (
                    <span className="text-text-tertiary" aria-label="verified">✓</span>
                  )}
                  {/* handle already falls back to platform when there's no @handle,
                      so only show the separate platform label when handle is real —
                      otherwise it repeats ("Reddit · Reddit"). */}
                  {s.handle && (
                    <span className="shrink-0 text-text-tertiary">{platform}</span>
                  )}
                  {when && (
                    <span className="shrink-0 text-text-tertiary">{when}</span>
                  )}
                </>
              );
              return (
                <li key={s.url} className="max-w-full">
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={title}
                      aria-label={title}
                      className={`${chipClasses} hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background`}
                    >
                      {inner}
                    </a>
                  ) : (
                    <span className={chipClasses} aria-label={title}>{inner}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </article>
  );
};

export default RumorCard;
