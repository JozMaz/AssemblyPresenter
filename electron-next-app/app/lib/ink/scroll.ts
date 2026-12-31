import type { InkRect } from "./model";

export interface ScrollRange {
  start: number;
  length: number;
}

export type ScrollAxis = "x" | "y";

const along = (rect: InkRect, axis: ScrollAxis): ScrollRange =>
  axis === "x" ? { start: rect.x, length: rect.w } : { start: rect.y, length: rect.h };

export function scrollRange(
  view: InkRect,
  drawn: InkRect | null,
  axis: ScrollAxis,
): ScrollRange {
  const seen = along(view, axis);
  const content = drawn ? along(drawn, axis) : seen;
  const start = Math.min(seen.start, content.start) - seen.length;
  const end =
    Math.max(seen.start + seen.length, content.start + content.length) + seen.length;
  return { start, length: end - start };
}

export function scrollThumb(
  view: InkRect,
  range: ScrollRange,
  axis: ScrollAxis,
): { offset: number; size: number } {
  const seen = along(view, axis);
  const size = Math.min(1, Math.max(0.08, seen.length / range.length));
  const travel = range.length - seen.length;
  const share = travel > 0 ? (seen.start - range.start) / travel : 0;
  return { offset: Math.min(1, Math.max(0, share)) * (1 - size), size };
}

export function scrolledTo(
  view: InkRect,
  range: ScrollRange,
  axis: ScrollAxis,
  offset: number,
): InkRect {
  const { size } = scrollThumb(view, range, axis);
  const share = size < 1 ? Math.min(1, Math.max(0, offset / (1 - size))) : 0;
  const start = range.start + share * (range.length - along(view, axis).length);
  return axis === "x" ? { ...view, x: start } : { ...view, y: start };
}
