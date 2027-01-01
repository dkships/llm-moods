/**
 * Score against price: a dot for each model, and a line along the best score
 * at each price.
 *
 *   score |                  o-----   white: the leader, or too close to call
 *         |        o---------|
 *         |  .-----|   .  .          grey: clearly lower
 *         +-----------------------
 *           $0.50      $5     $40    (log scale)
 *
 * Everything but the names is drawn in shares of the box, so the static page
 * shows the same chart. Names follow once the box can be measured.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { formatPrice, jobLabel, type Staircase } from "@/lib/rankings";
import ChartTip from "./ChartTip";
import { placeLabels, type ChartLabel } from "./staircase-labels";
import { dotLabel } from "./staircase-copy";
import {
  dotRadius,
  nearestDot,
  neighborDot,
  planChart,
  spreadDots,
  type ArrowKey,
  type ChartPlan,
  type PlacedDot,
  type Size,
} from "./staircase-layout";

const LABEL_FONT = '500 13px "Space Grotesk"';
const LABEL_FADE_MS = 700;
// Close enough to spread touching dots before the real width is known.
const GUESSED_SIZE: Size = { width: 1168, height: 410 };

const ARROW_KEYS: string[] = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"] satisfies ArrowKey[];

const LABEL_TONE: Record<ChartLabel["tone"], string> = {
  level: "fill-foreground",
  step: "fill-text-secondary",
  plain: "fill-text-tertiary",
};

const percent = (share: number) => `${share * 100}%`;

/** The plot's size in pixels, known once it is on screen and the font is in. */
function usePlotSize() {
  const plot = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => {
      setSize(contentRect.width > 0 ? { width: contentRect.width, height: contentRect.height } : null);
    });
    let isGone = false;
    const start = () => {
      if (!isGone && plot.current) {
        observer.observe(plot.current);
      }
    };
    // Names are measured, so wait for their font. Without it they still show.
    Promise.resolve(document.fonts?.load(LABEL_FONT)).then(start, start);
    return () => {
      isGone = true;
      observer.disconnect();
    };
  }, []);

  return { plot, size };
}

function textMeasure(): (text: string) => number {
  const pen = document.createElement("canvas").getContext("2d");
  if (pen) {
    pen.font = `${LABEL_FONT}, sans-serif`;
  }
  return (text) => pen?.measureText(text).width ?? 0;
}

const Axes = ({ xTicks, yTicks }: Pick<ChartPlan, "xTicks" | "yTicks">) => (
  <div className="text-meta tabular-nums text-text-tertiary" aria-hidden="true">
    {yTicks.map(({ at, label }) => (
      <span key={label} className="absolute -left-[42px] -translate-y-1/2 sm:-left-12" style={{ top: percent(at) }}>{label}</span>
    ))}
    {xTicks.map(({ at, label }, index) => (
      // They all fit from about 360px. Below that, every other one steps aside.
      <span
        key={label}
        className={`absolute top-[calc(100%+10px)] -translate-x-1/2 ${(xTicks.length - index) % 2 === 0 ? "max-[360px]:hidden" : ""}`}
        style={{ left: percent(at) }}
      >
        {label}
      </span>
    ))}
    <span className="absolute left-0 top-[calc(100%+32px)] whitespace-nowrap">Price per million output tokens</span>
  </div>
);

/** Grid, the line of best scores, and the space under it. */
const Backdrop = ({ plan: { steps, xTicks, yTicks } }: { plan: ChartPlan }) => (
  <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
    <g className="stroke-border" shapeRendering="crispEdges">
      {yTicks.map(({ at, label }) => <line key={label} x1="0" x2="100%" y1={percent(at)} y2={percent(at)} />)}
      <line x1="0" x2="100%" y1="100%" y2="100%" />
      {xTicks.map(({ at, label }) => (
        <line key={label} x1={percent(at)} x2={percent(at)} y1="100%" y2="100%" transform="translate(0 5)" strokeWidth="5" />
      ))}
    </g>
    {steps.map((step, index) => {
      const next = steps[index + 1];
      const end = next?.x ?? 1;
      return (
        <g key={step.model.model}>
          <rect
            className="fill-foreground/[0.035]"
            shapeRendering="crispEdges"
            x={percent(step.x)} y={percent(step.y)} width={percent(end - step.x)} height={percent(1 - step.y)}
          />
          <g className="stroke-foreground/65" strokeWidth="2" strokeLinecap="round">
            <line x1={percent(step.x)} x2={percent(end)} y1={percent(step.y)} y2={percent(step.y)} />
            {next && <line x1={percent(end)} x2={percent(end)} y1={percent(step.y)} y2={percent(next.y)} />}
          </g>
        </g>
      );
    })}
  </svg>
);

/** The margin of error of one dot, drawn while its details are open. */
const Whisker = ({ spot, tone }: { spot: PlacedDot; tone: string }) => {
  const { highY, lowY } = spot.dot;
  if (highY === null || lowY === null) {
    return null;
  }
  const end = { x1: spot.x - 4, x2: spot.x + 4 };
  return (
    <g className={tone} strokeWidth="2" strokeLinecap="round">
      <line x1={spot.x} x2={spot.x} y1={percent(highY)} y2={percent(lowY)} />
      <line {...end} y1={percent(highY)} y2={percent(highY)} />
      <line {...end} y1={percent(lowY)} y2={percent(lowY)} />
    </g>
  );
};

const Names = ({ labels, hidden }: { labels: ChartLabel[]; hidden: string | null }) => (
  <>
    {labels.filter(({ text }) => text !== hidden).map(({ text, x, y, tone, wire }) => (
      <g key={text}>
        {wire && <line {...wire} className="stroke-usual" />}
        <text x={x} y={y} className={`stroke-background text-label [paint-order:stroke] [stroke-width:4px] ${LABEL_TONE[tone]}`}>{text}</text>
      </g>
    ))}
  </>
);

interface Active {
  model: string;
  /** Hover and focus let go by themselves. A click keeps the details open. */
  hold: "passing" | "pinned";
}

const StaircaseChart = ({ stair }: { stair: Staircase }) => {
  const { plot, size } = usePlotSize();
  const names = useRef<SVGGElement>(null);
  const [active, setActive] = useState<Active | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);

  const plan = useMemo(() => planChart(stair, formatPrice), [stair]);
  const placed = useMemo(() => spreadDots(plan?.dots ?? [], size ?? GUESSED_SIZE), [plan, size]);
  const labels = useMemo(
    () => (plan && size ? placeLabels({ placed, steps: plan.steps, sentence: stair.sentence, size, widthOf: textMeasure() }) : []),
    [plan, placed, size, stair.sentence],
  );

  // On a new job the dots travel, so their names wait until they have arrived.
  const shownJob = useRef(stair.job);
  useEffect(() => {
    if (shownJob.current === stair.job) {
      return;
    }
    shownJob.current = stair.job;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      names.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], LABEL_FADE_MS);
    }
  }, [stair.job]);

  const isPinned = active?.hold === "pinned";
  useEffect(() => {
    if (!isPinned) {
      return;
    }
    const close = (event: Event) => {
      if (!plot.current?.contains(event.target as Node)) {
        setActive(null);
      }
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [isPinned, plot]);

  if (!plan) {
    return <p className="mt-5 text-body text-text-tertiary">No model here has both a score and a list price yet.</p>;
  }

  const spotOf = (model: string | null | undefined) => placed.find(({ dot }) => dot.model.model === model);
  const activeSpot = spotOf(active?.model);
  const leaderSpot = spotOf(stair.level[0]?.model);
  // One dot is in the tab order; the arrow keys reach the rest.
  const entry = spotOf(cursor) ?? leaderSpot ?? placed[placed.length - 1];

  const spotAt = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    const frame = plot.current!.getBoundingClientRect();
    return nearestDot(placed, clientX - frame.left, clientY - frame.top);
  };
  const pass = (model: string | undefined) => setActive((now) => (now?.hold === "pinned" ? now : model ? { model, hold: "passing" } : null));

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== "touch") {
      pass(spotAt(event)?.dot.model.model);
    }
  };

  const onClick = (event: MouseEvent) => {
    // Enter and Space arrive as clicks with no position.
    const model = event.detail === 0 ? entry.dot.model.model : spotAt(event)?.dot.model.model;
    const isSame = isPinned && active?.model === model;
    setActive(model && !isSame ? { model, hold: "pinned" } : null);
  };

  const onBlur = ({ relatedTarget }: FocusEvent) => {
    // Moving on to the next control closes pinned details too.
    if (relatedTarget && !plot.current?.contains(relatedTarget)) {
      setActive(null);
      return;
    }
    pass(undefined);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      setActive(null);
      return;
    }
    if (!ARROW_KEYS.includes(event.key)) {
      return;
    }
    event.preventDefault();
    const next = neighborDot(placed, entry, event.key as ArrowKey);
    if (next) {
      const { model } = next.dot.model;
      setCursor(model);
      setActive({ model, hold: "passing" });
      const dots = [...(plot.current?.querySelectorAll<HTMLElement>("[data-dot]") ?? [])];
      dots.find((dot) => dot.dataset.dot === model)?.focus();
    }
  };

  return (
    <div className="relative h-[400px] sm:h-[440px] lg:h-[470px]">
      <div
        ref={plot}
        role="group"
        aria-label={`${jobLabel(stair.job)} against price, ${plan.dots.length} models. Left and right arrow keys move by price, up and down by score.`}
        className="absolute bottom-[52px] left-[42px] right-2 top-2 touch-pan-y sm:left-12 sm:right-0"
        onPointerMove={onPointerMove}
        onPointerLeave={(event) => event.pointerType !== "touch" && pass(undefined)}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      >
        <Axes xTicks={plan.xTicks} yTicks={plan.yTicks} />
        <Backdrop plan={plan} />
        <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          {activeSpot && leaderSpot && leaderSpot !== activeSpot && <Whisker spot={leaderSpot} tone="stroke-foreground/45" />}
          {activeSpot && <Whisker spot={activeSpot} tone="stroke-foreground" />}
        </svg>

        {placed.map(({ dot, x }) => {
          const { model } = dot.model;
          const diameter = dotRadius(dot) * 2;
          const isActive = active?.model === model;
          const shift = x - dot.x * (size ?? GUESSED_SIZE).width;
          return (
            <button
              key={model}
              type="button"
              data-dot={model}
              tabIndex={entry.dot === dot ? 0 : -1}
              aria-label={dotLabel(stair, dot.model)}
              onFocus={() => {
                setCursor(model);
                pass(model);
              }}
              className={`absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full transition-[left,top] duration-500 ease-[cubic-bezier(0.2,0.9,0.25,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${isActive ? "z-[1] ring-[1.5px] ring-foreground/45" : ""}`}
              style={{ left: percent(dot.x), top: percent(dot.y), marginLeft: shift }}
            >
              <span
                className={`rounded-full ring-2 ring-background ${dot.isLevel || isActive ? "bg-foreground" : "bg-usual"}`}
                style={{ width: diameter, height: diameter }}
              />
            </button>
          );
        })}

        <svg className="pointer-events-none absolute inset-0 z-[2] h-full w-full overflow-visible" aria-hidden="true">
          <g ref={names}>
            <Names labels={labels} hidden={active?.model ?? null} />
          </g>
        </svg>
        {activeSpot && size && <ChartTip stair={stair} spot={activeSpot} plot={size} />}
      </div>
    </div>
  );
};

export default StaircaseChart;
