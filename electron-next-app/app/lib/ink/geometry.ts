import type { InkRect, InkStroke } from "./model";

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

export interface Point {
  x: number;
  y: number;
}

export const MIN_SCALE = 0.05;
export const MAX_SCALE = 16;

export const clampScale = (scale: number): number =>
  Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

export const toWorld = (camera: Camera, at: Point): Point => ({
  x: camera.x + at.x / camera.scale,
  y: camera.y + at.y / camera.scale,
});

export const visibleRect = (
  camera: Camera,
  width: number,
  height: number,
): InkRect => ({
  x: camera.x,
  y: camera.y,
  w: width / camera.scale,
  h: height / camera.scale,
});

export function cameraShowing(
  rect: InkRect,
  width: number,
  height: number,
): Camera {
  const scale = Math.min(width / rect.w, height / rect.h);
  return {
    scale,
    x: rect.x + rect.w / 2 - width / scale / 2,
    y: rect.y + rect.h / 2 - height / scale / 2,
  };
}

export function zoomAround(camera: Camera, at: Point, factor: number): Camera {
  const scale = clampScale(camera.scale * factor);
  const world = toWorld(camera, at);
  return { scale, x: world.x - at.x / scale, y: world.y - at.y / scale };
}

export function pinch(
  start: { camera: Camera; a: Point; b: Point },
  a: Point,
  b: Point,
): Camera {
  const spread = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
  const middle = (p: Point, q: Point) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const from = Math.max(1, spread(start.a, start.b));
  const scale = clampScale((start.camera.scale * Math.max(1, spread(a, b))) / from);
  const world = toWorld(start.camera, middle(start.a, start.b));
  const now = middle(a, b);
  return { scale, x: world.x - now.x / scale, y: world.y - now.y / scale };
}

export function strokeBounds(stroke: InkStroke): InkRect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < stroke.points.length; i += 2) {
    minX = Math.min(minX, stroke.points[i]);
    maxX = Math.max(maxX, stroke.points[i]);
    minY = Math.min(minY, stroke.points[i + 1]);
    maxY = Math.max(maxY, stroke.points[i + 1]);
  }
  const pad = stroke.width;
  return {
    x: minX - pad,
    y: minY - pad,
    w: maxX - minX + pad * 2,
    h: maxY - minY + pad * 2,
  };
}

export const overlaps = (a: InkRect, b: InkRect): boolean =>
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

export function boundsOfAll(strokes: InkStroke[]): InkRect | null {
  if (strokes.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const stroke of strokes) {
    const box = strokeBounds(stroke);
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.w);
    bottom = Math.max(bottom, box.y + box.h);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

function pointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const along =
    length === 0
      ? 0
      : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - ax - along * dx, py - ay - along * dy);
}

export function strokeTouched(
  stroke: InkStroke,
  from: Point,
  to: Point,
  radius: number,
): boolean {
  const reach = radius + stroke.width / 2;
  const swept: InkRect = {
    x: Math.min(from.x, to.x) - reach,
    y: Math.min(from.y, to.y) - reach,
    w: Math.abs(to.x - from.x) + reach * 2,
    h: Math.abs(to.y - from.y) + reach * 2,
  };
  if (!overlaps(swept, strokeBounds(stroke))) return false;
  const steps = Math.max(
    1,
    Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / Math.max(radius / 2, 1e-6)),
  );
  const p = stroke.points;
  for (let n = 0; n <= steps; n++) {
    const x = from.x + ((to.x - from.x) * n) / steps;
    const y = from.y + ((to.y - from.y) * n) / steps;
    for (let i = 0; i < p.length; i += 2) {
      const next = i + 2 < p.length ? i + 2 : i;
      if (pointToSegment(x, y, p[i], p[i + 1], p[next], p[next + 1]) <= reach) {
        return true;
      }
    }
  }
  return false;
}
