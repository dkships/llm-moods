import { flushSync } from "react-dom";

const MOVE_MS = 420;
const MOVE: KeyframeAnimationOptions = { duration: MOVE_MS, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" };
const APPEAR: KeyframeAnimationOptions = { duration: MOVE_MS, easing: "ease-out" };
const MIN_MOVE_PX = 1;

/** Mark a table row with this attribute to let it glide; the value must be unique. */
export const GLIDE_ROW = "data-glide-row";
/** A mark inside a row that has to look still while the row moves. */
export const GLIDE_STILL = "data-glide-still";

function rowsIn(body: HTMLElement): HTMLElement[] {
  return [...body.querySelectorAll<HTMLElement>(`[${GLIDE_ROW}]`)];
}

/**
 * Applies a change, then glides each row from its old place to its new one, so
 * the eye can follow a model. Rows that weren't there fade in.
 */
export function glideRows(body: HTMLElement | null, change: () => void) {
  const before = new Map(body && rowsIn(body).map((row) => [row.getAttribute(GLIDE_ROW), row.getBoundingClientRect().top]));
  flushSync(change);
  if (!body || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }

  for (const row of rowsIn(body)) {
    const old = before.get(row.getAttribute(GLIDE_ROW));
    if (old === undefined) {
      row.animate([{ opacity: 0 }, { opacity: 1 }], APPEAR);
      continue;
    }
    const distance = old - row.getBoundingClientRect().top;
    if (Math.abs(distance) <= MIN_MOVE_PX) {
      continue;
    }
    row.animate([{ transform: `translateY(${distance}px)` }, { transform: "none" }], MOVE);
    for (const mark of row.querySelectorAll(`[${GLIDE_STILL}]`)) {
      mark.animate([{ transform: `translateY(${-distance}px)` }, { transform: "none" }], MOVE);
    }
  }
}
