import Surface from "@/components/Surface";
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
// warning tint; every other stage is a quiet mono-cap eyebrow — this is a rumor
// board, not a status page.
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
    return `${version} · ${codename}`;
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
  return `${eta}${r.eta_conflicting ? " (estimates vary)" : " · unconfirmed"}`;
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
  /** Per-model brand color (the one allowed accent use — dot + meter fill). */
  accent: string;
  /** Resolved display name, e.g. "ChatGPT". */
  modelName: string;
  /** Corroboration bar length (0–100), normalized against the board's top card. */
  strengthPct: number;
  /** Grid-placement utilities from the caller (e.g. a single-card col-span). */
  className?: string;
}

const RumorCard = ({ rumor, accent, modelName, strengthPct, className }: RumorCardProps) => {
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

  return (
    <Surface as="article" className={`flex h-full flex-col${className ? ` ${className}` : ""}`}>
      {/* Header: model + claim */}
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: accent }} aria-hidden />
          <span className="truncate text-mono-cap text-text-secondary">{modelName}</span>
        </span>
        <Tag tone={claim.warn ? "warning" : "neutral"} className="shrink-0">
          {claim.label}
        </Tag>
      </div>

      {/* Title + ETA lockup.
          h2, not h3: /rumors has no intermediate heading between the page h1
          and these cards, so h3 skipped a level (axe heading-order flags it).
          ResearchIndex's card titles are already h2 for the same reason. */}
      <h2 className="mt-3 text-section text-foreground">{rumorTitle(rumor)}</h2>
      {eta && (
        <p className="mt-1 text-meta text-text-tertiary">{eta}</p>
      )}

      {/* Summary */}
      <p className="mt-4 text-body text-text-secondary">{rumor.claim_summary}</p>

      {/* Details — quiet definition list; only render if present */}
      {(rumor.rumored_benefit || rumor.signals || nameNotes.length > 0) && (
        <dl className="mt-5 space-y-3">
          {rumor.rumored_benefit && (
            <div>
              <dt className="text-mono-cap text-text-tertiary">
                Rumored benefit
                {!rumor.benefit_verified && <Tag className="ml-1.5">unverified</Tag>}
              </dt>
              <dd className="mt-1 text-body text-text-secondary">{rumor.rumored_benefit}</dd>
            </div>
          )}
          {rumor.signals && (
            <div>
              <dt className="text-mono-cap text-text-tertiary">Signals</dt>
              <dd className="mt-1 text-body text-text-secondary">{rumor.signals}</dd>
            </div>
          )}
          {nameNotes.length > 0 && (
            <div>
              <dt className="text-mono-cap text-text-tertiary">Names</dt>
              {nameNotes.map((n) => (
                <dd key={n.name} className="mt-1 text-body text-text-secondary [overflow-wrap:anywhere]">
                  <span className="text-foreground">{n.name}</span>: {n.note}{" "}
                  {n.sources.map((s) => (
                    <span key={s.url}>
                      <a
                        href={getSafeExternalUrl(s.url) ?? undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`@${s.handle} on X about ${n.name}`}
                        className="underline decoration-border underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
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

      {/* Evidence footer — pushed to bottom for equal-height cards */}
      <div className="mt-6 flex-1" />
      <div className="border-t border-border pt-4">
        {/* Corroboration line: thin meter + inline counts */}
        {/* flex-wrap, not a rigid two-up row: at 320px "Corroboration" plus an
            unshrinkable "single vetted source" Tag needed ~334px and overflowed
            the card (silently, because body has overflow-x: clip). Wrapping
            also stops the multi-source variant from stacking three ragged lines
            against a vertically-centred label. */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="text-mono-cap text-text-tertiary">Corroboration</span>
          {isSingleSource ? (
            <Tag tone="warning">single vetted source</Tag>
          ) : (
            <span className="text-meta text-text-tertiary">
              {rumor.mention_count} sources on {platformCount} platform{platformCount === 1 ? "" : "s"}
              {leadContext && <> · <span className="text-text-secondary">{leadContext}</span></>}
            </span>
          )}
        </div>
        <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-track">
          <div
            className="h-full rounded-full transition-[width] duration-500"
            style={{ width: `${Math.max(4, strengthPct)}%`, background: accent }}
            aria-hidden
          />
        </div>

        {/* Sources as inline chips */}
        {sources.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-1.5">
            {sources.map((s) => {
              const href = getSafeExternalUrl(s.url);
              const platform = formatSourceDisplay(s.platform).label;
              const handle = s.handle ? `@${s.handle}` : platform;
              const when = s.posted_at ? formatTimeAgo(s.posted_at) : null;
              const title = [
                s.handle ? `@${s.handle}${s.verified ? " ✓" : ""}` : null,
                platform,
                sourceContextLabel(s),
                when,
              ].filter(Boolean).join(" · ");
              // Aligned to Tag's pill recipe (rounded-full, border-border,
              // bg-secondary/40) so /rumors doesn't introduce a third pill
              // style. Deliberately text-meta rather than Tag's text-mono-cap:
              // these carry @handles, and uppercasing a username misrepresents
              // an identifier. min-h-10 + py-2 lifts the tap target to a real
              // 40px touch target; these are real links out to third-party posts.
              const chipClasses =
                "inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full border border-border bg-secondary/40 px-2.5 py-2 text-meta text-text-secondary transition-colors";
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
                    <>
                      <span className="text-text-tertiary">·</span>
                      <span className="shrink-0 text-text-tertiary">{platform}</span>
                    </>
                  )}
                  {when && (
                    <>
                      <span className="text-text-tertiary">·</span>
                      <span className="shrink-0 text-text-tertiary">{when}</span>
                    </>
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
    </Surface>
  );
};

export default RumorCard;
