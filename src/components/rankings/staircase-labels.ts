// Names beside the dots of the price chart. Each has to sit clear of every dot,
// the line and the other names; one that can't is left to the details box and
// the table. Runs after mount, because it needs real pixel widths.

import type { ChartDot, PlacedDot, Size } from "./staircase-layout";

export interface ChartLabel {
  text: string;
  /** Baseline start of the text, in plot pixels. */
  x: number;
  y: number;
  tone: "level" | "step" | "plain";
  /** A thin wire back to the dot, for a name that had to sit further away. */
  wire: Wire | null;
}

interface Wire {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Point {
  x: number;
  y: number;
}

export interface LabelInput {
  placed: PlacedDot[];
  steps: ChartDot[];
  /** Names the sentence above the chart uses, which have to be findable in it. */
  sentence: string;
  size: Size;
  widthOf: (text: string) => number;
}

// Text box around a 13px baseline.
const ASCENT = 12;
const DESCENT = 4;
const SIDE_ROOM = 3;
// Centers a 13px line on its dot.
const MIDDLE = 4.5;
const DOT_ROOM = 2;
const LABEL_GAP = 6;
const TOP_OVERFLOW = 24;
const WIRE_MIN = 4;
const SAME_LINE_PULL = 10;
// A name on a wire must not look like it belongs to a dot it sits beside.
const STRANGER_ROOM = 7;
// Past this a wire is clutter, unless the sentence sends readers to the name.
const WIRE_MAX = 60;
// Extra pixels a wire may run to avoid crossing the line.
const CROSSING_COST = 50;
const WIRE_SAMPLES = 24;

const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

// The point of a box nearest to another point.
const edgeOf = (point: Point, box: Box): Point => ({
  x: clamp(point.x, box.left, box.right),
  y: clamp(point.y, box.top, box.bottom),
});

// Pixels between a dot's rim and a box.
function reach(spot: PlacedDot, box: Box): number {
  const edge = edgeOf(spot, box);
  return Math.hypot(edge.x - spot.x, edge.y - spot.y) - spot.radius;
}

// Reading order ties a name to a dot on its own line more than to one above it.
function looseness(spot: PlacedDot, box: Box): number {
  const isOnLine = spot.y > box.top && spot.y < box.bottom;
  return reach(spot, box) - (isOnLine ? SAME_LINE_PULL : 0);
}

function crosses({ x1, y1, x2, y2 }: Wire, box: Box): boolean {
  for (let sample = 0; sample <= WIRE_SAMPLES; sample++) {
    const x = x1 + ((x2 - x1) * sample) / WIRE_SAMPLES;
    const y = y1 + ((y2 - y1) * sample) / WIRE_SAMPLES;
    if (x > box.left && x < box.right && y > box.top && y < box.bottom) {
      return true;
    }
  }
  return false;
}

// From the dot's rim to the box, so a dot that sits on the line isn't cut off by it.
function wireTo({ x, y, radius }: PlacedDot, box: Box): Wire {
  const edge = edgeOf({ x, y }, box);
  const length = Math.hypot(edge.x - x, edge.y - y) || 1;
  const start = Math.min(radius + DOT_ROOM, length) / length;
  return { x1: x + (edge.x - x) * start, y1: y + (edge.y - y) * start, x2: edge.x, y2: edge.y };
}

// The staircase as thin boxes: across to the next step, then up to it.
function lineBoxes(steps: ChartDot[], { width, height }: Size): Box[] {
  return steps.flatMap((step, index) => {
    const next = steps[index + 1];
    const [x, y] = [step.x * width, step.y * height];
    const endX = next ? next.x * width : width;
    const across = { left: x, right: endX, top: y, bottom: y };
    const up = next ? [{ left: endX, right: endX, top: next.y * height, bottom: y }] : [];
    return [across, ...up].map((box) => ({
      left: box.left - DOT_ROOM, right: box.right + DOT_ROOM, top: box.top - DOT_ROOM, bottom: box.bottom + DOT_ROOM,
    }));
  });
}

// Nothing is ever above the line, so names of models on it go left and up first.
function nearSpots({ x, y, radius }: PlacedDot, width: number, isStep: boolean): Point[] {
  const gap = radius + LABEL_GAP;
  const left = { x: x - gap - width, y: y + MIDDLE };
  const right = { x: x + gap, y: y + MIDDLE };
  const above = y - gap - DOT_ROOM;
  const below = y + gap + ASCENT - DOT_ROOM;
  const [before, centered, after] = [x + DESCENT - width, x - width / 2, x - DESCENT];
  return isStep
    ? [left, { x: before, y: above }, { x: centered, y: above }, { x: after, y: above }, right, { x: after, y: below }]
    : [
        right, left, { x: after, y: below }, { x: before, y: below }, { x: centered, y: below },
        { x: centered, y: above }, { x: after, y: above }, { x: before, y: above },
      ];
}

// A grid of spots around the dot for a name that needs a wire.
function farSpots({ x, y }: PlacedDot, width: number): Point[] {
  const spots: Point[] = [];
  for (let dy = -150; dy <= 170; dy += 6) {
    for (let dx = -width - 110; dx <= 40; dx += 8) {
      spots.push({ x: x + dx, y: y + dy });
    }
  }
  return spots;
}

export function placeLabels({ placed, steps, sentence, size, widthOf }: LabelInput): ChartLabel[] {
  const isStep = ({ dot }: PlacedDot) => steps.includes(dot);
  const isNamed = ({ dot }: PlacedDot) => sentence.includes(dot.model.model);
  const line = lineBoxes(steps, size);
  const dotBoxes = placed.map((spot) => ({
    spot,
    box: {
      left: spot.x - spot.radius - DOT_ROOM,
      right: spot.x + spot.radius + DOT_ROOM,
      top: spot.y - spot.radius - DOT_ROOM,
      bottom: spot.y + spot.radius + DOT_ROOM,
    },
  }));

  const labels: ChartLabel[] = [];
  const taken: Box[] = [];
  const wires: Wire[] = [];

  const boxAt = (spot: PlacedDot, { x, y }: Point): Box => ({
    left: x - SIDE_ROOM,
    right: x + widthOf(spot.dot.model.model) + SIDE_ROOM,
    top: y - ASCENT,
    bottom: y + DESCENT,
  });

  const fits = (spot: PlacedDot, box: Box, link: "near" | "wired"): boolean => {
    const isInside = box.left >= 2 && box.right <= size.width + 2 && box.top >= -TOP_OVERFLOW && box.bottom <= size.height - 2;
    const others = dotBoxes.filter((other) => other.spot !== spot).map((other) => other.box);
    if (!isInside || [...others, ...line, ...taken].some((other) => overlaps(box, other)) || wires.some((wire) => crosses(wire, box))) {
      return false;
    }
    const wire = wireTo(spot, box);
    const nearest = Math.min(...placed.filter((other) => other !== spot).map((other) => looseness(other, box)));
    if (link === "wired") {
      return nearest >= STRANGER_ROOM && ![...taken, ...others].some((other) => crosses(wire, other));
    }
    // Without a wire, a name belongs to the nearest dot on its side of the line.
    if (!isStep(spot) && line.some((other) => crosses(wire, other))) {
      return false;
    }
    return nearest > looseness(spot, box);
  };

  const add = (spot: PlacedDot, { x, y }: Point, wire: Wire | null) => {
    const text = spot.dot.model.model;
    labels.push({ text, x, y, wire, tone: spot.dot.isLevel ? "level" : isStep(spot) ? "step" : "plain" });
    taken.push(boxAt(spot, { x, y }));
    if (wire) {
      wires.push(wire);
    }
  };

  const addNear = (spot: PlacedDot): boolean => {
    const at = nearSpots(spot, widthOf(spot.dot.model.model), isStep(spot)).find((point) => fits(spot, boxAt(spot, point), "near"));
    if (at) {
      add(spot, at, null);
    }
    return Boolean(at);
  };

  const addWired = (spot: PlacedDot) => {
    const width = widthOf(spot.dot.model.model);
    const at = farSpots(spot, width)
      .map((point) => ({ point, distance: reach(spot, boxAt(spot, point)) }))
      .filter(({ distance }) => distance > WIRE_MIN && (isNamed(spot) || distance <= WIRE_MAX))
      .map(({ point, distance }) => {
        const wire = wireTo(spot, boxAt(spot, point));
        return { point, cost: distance + (line.some((box) => crosses(wire, box)) ? CROSSING_COST : 0) };
      })
      .sort((a, b) => a.cost - b.cost)
      .find(({ point }) => fits(spot, boxAt(spot, point), "wired"));
    if (at) {
      add(spot, at.point, wireTo(spot, boxAt(spot, at.point)));
    }
  };

  // The names a reader looks for first get first pick of the free spots. Within
  // a group, the ones that fit beside their dot go before the ones on a wire.
  const byHeight = [...placed].sort((a, b) => a.y - b.y);
  const isKey = (spot: PlacedDot) => isNamed(spot) || spot.dot.isLevel;
  const groups = [
    byHeight.filter((spot) => spot.dot.isLevel && isNamed(spot)),
    byHeight.filter((spot) => isKey(spot) && !(spot.dot.isLevel && isNamed(spot))),
    byHeight.filter((spot) => !isKey(spot) && isStep(spot)),
    byHeight.filter((spot) => !isKey(spot) && !isStep(spot)),
  ];
  for (const group of groups) {
    const crowded = group.filter((spot) => !addNear(spot));
    crowded.filter(isKey).forEach(addWired);
  }
  return labels;
}
