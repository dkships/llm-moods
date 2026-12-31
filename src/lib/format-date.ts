// "2026-12-31" -> "December 31, 2026" ("Dec 31, 2026" when short). Noon UTC
// keeps the day the same in every reader's time zone.
export function formatDate(iso: string, month: "long" | "short" = "long"): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month,
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
