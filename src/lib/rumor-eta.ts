import { isStartDateText } from "../../supabase/functions/_shared/rumor-canon";

export interface RumorEtaInput {
  eta_text?: string | null;
  eta_date?: string | null;
  first_seen_at?: string | null;
  last_seen_at?: string | null;
}

const MONTHS = [
  ["january", "jan"],
  ["february", "feb"],
  ["march", "mar"],
  ["april", "apr"],
  ["may", "may"],
  ["june", "jun"],
  ["july", "jul"],
  ["august", "aug"],
  ["september", "sep"],
  ["october", "oct"],
  ["november", "nov"],
  ["december", "dec"],
] as const;

const MONTH_LOOKUP = new Map<string, number>(
  MONTHS.flatMap(([long, short], index) => [
    [long, index],
    [short, index],
  ]),
);

const MONTH_PATTERN = MONTHS.map(([long, short]) => `${long}|${short}`).join("|");

/** What the card shows, plus the window's last day (null when it has no known end). */
interface EtaWindow {
  label: string;
  end: Date | null;
}

// Last day of "early-" and "mid-" month windows; "late-" runs to month end.
const PART_OF_MONTH_END: Record<string, number | undefined> = { early: 10, mid: 20 };

// These give the earliest possible date, so the window never closes.
const OPEN_ENDED_RE = /\b(?:as early as|as soon as|from|starting|after|not before|no earlier than)\b/i;

// "next week or by the end of this month" runs to the later of the two.
const MONTH_END_RE = /\b(?:this month|end[- ]of[- ](?:the[- ])?month)\b/i;

// Window ends are stored at noon UTC; 24 hours later the day is over everywhere
// in the US.
const ETA_GRACE_MS = 24 * 60 * 60 * 1000;

function cleanEtaText(text: string | null | undefined): string | null {
  if (!text) return null;
  const cleaned = text.replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : null;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00Z`)
    : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day, 12));
}

function addDays(date: Date, days: number): Date {
  const out = new Date(date.getTime());
  out.setUTCDate(out.getUTCDate() + days);
  return out;
}

function startOfWeek(date: Date): Date {
  const out = utcDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const daysSinceMonday = (out.getUTCDay() + 6) % 7;
  out.setUTCDate(out.getUTCDate() - daysSinceMonday);
  return out;
}

function addMonths(date: Date, months: number): Date {
  return utcDate(date.getUTCFullYear(), date.getUTCMonth() + months, 1);
}

function endOfMonth(date: Date): Date {
  return addDays(addMonths(date, 1), -1);
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatMonthYear(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(date);
}

function dayEta(date: Date, prefix = ""): EtaWindow {
  return { label: `${prefix}${formatDate(date)}`, end: date };
}

function weekEta(start: Date): EtaWindow {
  return { label: `Week of ${formatDate(start)}`, end: addDays(start, 6) };
}

function monthEta(date: Date): EtaWindow {
  return { label: formatMonthYear(date), end: endOfMonth(date) };
}

function titleRaw(raw: string): string {
  const cleaned = raw
    .replace(/^~+/, "")
    .replace(/^(?:new\s+)?target(?:\s+is)?\s+/i, "")
    .replace(/^expected\s+/i, "")
    .trim();
  return cleaned ? cleaned[0].toUpperCase() + cleaned.slice(1) : raw;
}

function monthIndex(rawMonth: string): number | null {
  const lower = rawMonth.toLowerCase();
  return MONTH_LOOKUP.get(lower.slice(0, 3)) ?? MONTH_LOOKUP.get(lower) ?? null;
}

// A yearless month this close behind the post is past, not next year.
const RECENT_PAST_MONTHS = 2;

function yearForMonth(reference: Date, month: number, explicitYear?: string): number {
  if (explicitYear) return Number(explicitYear);
  const refYear = reference.getUTCFullYear();
  const refMonth = reference.getUTCMonth();

  // "Nov 24" in a December post just passed; "Dec 20" in a January post was last year.
  const monthsAgo = (refMonth - month + 12) % 12;
  if (monthsAgo > 0 && monthsAgo <= RECENT_PAST_MONTHS) {
    return month > refMonth ? refYear - 1 : refYear;
  }
  return month < refMonth ? refYear + 1 : refYear;
}

function monthDateFromText(lower: string, reference: Date): Date | null {
  const match = lower.match(
    new RegExp(`\\b(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?`, "i"),
  );
  if (!match) return null;
  const month = monthIndex(match[1]);
  const day = Number(match[2]);
  if (month === null || !Number.isInteger(day) || day < 1 || day > 31) return null;
  return utcDate(yearForMonth(reference, month, match[3]), month, day);
}

/**
 * A stated day range ("September 11-12", "August 12–14"). Leak ETAs often pair
 * an anchor with the real target — "10 days from September 2, September 11-12" —
 * and `monthDateFromText` returns the first match, which is the anchor. The
 * range is the target, so it takes precedence.
 */
function monthRangeFromText(lower: string, reference: Date): EtaWindow | null {
  const match = lower.match(
    new RegExp(`\\b(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})\\s*[-\u2013\u2014]\\s*(\\d{1,2})\\b`, "i"),
  );
  if (!match) return null;
  const month = monthIndex(match[1]);
  const start = Number(match[2]);
  const end = Number(match[3]);
  if (month === null || start < 1 || start > 31 || end <= start || end > 31) return null;
  const year = yearForMonth(reference, month);
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
  }).format(utcDate(year, month, start));
  return { label: `${monthLabel} ${start}\u2013${end}, ${year}`, end: utcDate(year, month, end) };
}

function monthWindowFromText(lower: string, reference: Date): EtaWindow | null {
  const match = lower.match(new RegExp(`\\b(early|mid|late)[-\\s]+(${MONTH_PATTERN})\\b`, "i"));
  if (!match) return null;
  const month = monthIndex(match[2]);
  if (month === null) return null;
  const year = yearForMonth(reference, month);
  const label = match[1] === "mid" ? "Mid" : match[1][0].toUpperCase() + match[1].slice(1);
  const lastDay = PART_OF_MONTH_END[match[1].toLowerCase()];
  return {
    label: `${label}-${formatMonthYear(utcDate(year, month, 1))}`,
    end: lastDay ? utcDate(year, month, lastDay) : endOfMonth(utcDate(year, month, 1)),
  };
}

function monthOnlyFromText(lower: string, reference: Date): EtaWindow | null {
  const match = lower.match(new RegExp(`\\b(?:in|into|during|through)\\s+(${MONTH_PATTERN})\\b`, "i"));
  if (!match) return null;
  const month = monthIndex(match[1]);
  if (month === null) return null;
  return monthEta(utcDate(yearForMonth(reference, month), month, 1));
}

function quarterFromText(lower: string, reference: Date): EtaWindow | null {
  const match = lower.match(/\bq([1-4])(?:\s*(\d{4}))?\b/i);
  if (!match) return null;
  const quartersAgo = Math.floor(reference.getUTCMonth() / 3) + 1 - Number(match[1]);

  // "Q3" in November just passed; "Q1" in December means next year's.
  const inferredYear = reference.getUTCFullYear() + (quartersAgo > 1 ? 1 : 0);
  const year = Number(match[2] ?? inferredYear);
  const lastMonth = Number(match[1]) * 3 - 1;
  return { label: `Q${match[1]} ${year}`, end: endOfMonth(utcDate(year, lastMonth, 1)) };
}

function resolveEta(eta: RumorEtaInput): EtaWindow | null {
  const raw = cleanEtaText(eta.eta_text);
  if (raw && isStartDateText(raw)) {
    return null;
  }

  const etaDate = parseDate(eta.eta_date);
  const reference = parseDate(eta.last_seen_at) ?? parseDate(eta.first_seen_at) ?? etaDate;
  if (!raw) return etaDate ? dayEta(etaDate) : null;
  if (!reference) return { label: titleRaw(raw), end: null };

  const lower = raw.toLowerCase();
  const explicitDate = monthDateFromText(lower, reference) ?? etaDate;

  if (lower.includes("week of") && explicitDate) {
    return weekEta(explicitDate);
  }
  if (/\bby\b/.test(lower) && explicitDate) {
    return dayEta(explicitDate, "By ");
  }

  const monthWindow = monthWindowFromText(lower, reference);
  if (monthWindow) return monthWindow;

  const monthOnly = monthOnlyFromText(lower, reference);
  if (monthOnly) return monthOnly;

  const quarter = quarterFromText(lower, reference);
  if (quarter) return quarter;

  if (lower.includes("next week")) {
    const week = weekEta(startOfWeek(addDays(reference, 7)));
    if (lower.includes("as early as")) {
      return { label: `As early as the w${week.label.slice(1)}`, end: null };
    }

    const monthEnd = endOfMonth(reference);
    const end = MONTH_END_RE.test(lower) && week.end && monthEnd > week.end ? monthEnd : week.end;
    return { label: week.label, end };
  }

  if (lower.includes("this week")) {
    return weekEta(startOfWeek(reference));
  }

  if (lower.includes("next month")) {
    return monthEta(addMonths(reference, 1));
  }

  if (lower.includes("this month")) {
    return monthEta(reference);
  }

  const monthRange = monthRangeFromText(lower, reference);
  if (monthRange) return monthRange;

  if (explicitDate) return dayEta(explicitDate);
  return { label: titleRaw(raw), end: null };
}

export function formatRumorEta(eta: RumorEtaInput): string | null {
  return resolveEta(eta)?.label ?? null;
}

/** True once the whole rumored window is over. Open-ended and vague ones never are. */
export function isRumorEtaPast(eta: RumorEtaInput, now: Date = new Date()): boolean {
  const end = resolveEta(eta)?.end;
  if (!end || OPEN_ENDED_RE.test(eta.eta_text ?? "")) {
    return false;
  }
  return now.getTime() > end.getTime() + ETA_GRACE_MS;
}
