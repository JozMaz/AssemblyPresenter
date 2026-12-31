import { getStroke } from "perfect-freehand";
import { overlaps, strokeBounds, visibleRect, type Camera } from "./geometry";
import type { InkRect, InkStroke } from "./model";

const UNIT = 16;
const MAX_PIXEL_RATIO = 2;
export const FADE_MS = 180;

interface Shape {
  path: Path2D;
  bounds: InkRect;
  length: number;
}

interface Fading {
  stroke: InkStroke;
  from: number;
  to: number;
  since: number;
}

export function outlinePath(stroke: InkStroke): string {
  const [ox, oy] = stroke.points;
  const k = UNIT / stroke.width;
  const points: [number, number][] = [];
  for (let i = 0; i < stroke.points.length; i += 2) {
    points.push([(stroke.points[i] - ox) * k, (stroke.points[i + 1] - oy) * k]);
  }
  const reach = Math.max(...points.map(([x, y]) => Math.hypot(x, y)));
  if (reach < 1) {
    const r = UNIT / 2;
    return `M ${-r} 0 A ${r} ${r} 0 1 0 ${r} 0 A ${r} ${r} 0 1 0 ${-r} 0 Z`;
  }
  const outline = getStroke(points, {
    size: UNIT,
    thinning: 0,
    smoothing: 0.6,
    streamline: 0.4,
    simulatePressure: false,
    last: true,
  });
  if (outline.length < 3) return "";
  const n = (value: number) => value.toFixed(2);
  let d = `M ${n(outline[0][0])} ${n(outline[0][1])} Q`;
  outline.forEach(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    d += ` ${n(x)} ${n(y)} ${n((x + nx) / 2)} ${n((y + ny) / 2)}`;
  });
  return `${d} Z`;
}

export class InkPainter {
  private dry: HTMLCanvasElement;
  private wet: HTMLCanvasElement;
  private shapes = new WeakMap<InkStroke, Shape>();
  private fading = new Map<string, Fading>();
  private width = 1;
  private height = 1;
  private ratio = 1;
  private dryDirty = true;
  private wetWasEmpty = true;
  private lastCamera = "";

  constructor(dry: HTMLCanvasElement, wet: HTMLCanvasElement) {
    this.dry = dry;
    this.wet = wet;
  }

  resize(width: number, height: number, ratio: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.ratio = Math.min(MAX_PIXEL_RATIO, Math.max(1, ratio));
    for (const canvas of [this.dry, this.wet]) {
      canvas.width = Math.round(this.width * this.ratio);
      canvas.height = Math.round(this.height * this.ratio);
    }
    this.dryDirty = true;
  }

  invalidate(): void {
    this.dryDirty = true;
  }

  fadeOut(stroke: InkStroke, now: number): void {
    this.fading.set(stroke.id, { stroke, from: 1, to: 0, since: now });
    this.dryDirty = true;
  }

  fadeIn(stroke: InkStroke, now: number): void {
    this.fading.set(stroke.id, { stroke, from: 0, to: 1, since: now });
    this.dryDirty = true;
  }

  forget(id: string): void {
    this.fading.delete(id);
  }

  settle(): void {
    this.fading.clear();
    this.dryDirty = true;
  }

  finished(stroke: InkStroke, camera: Camera): void {
    if (this.dryDirty || this.fading.size > 0) {
      this.dryDirty = true;
      return;
    }
    const ctx = this.dry.getContext("2d");
    if (ctx) this.draw(ctx, stroke, camera, 1);
  }

  paint(strokes: InkStroke[], wetIds: ReadonlySet<string>, camera: Camera, now: number): boolean {
    const key = `${camera.x},${camera.y},${camera.scale}`;
    if (key !== this.lastCamera) {
      this.lastCamera = key;
      this.dryDirty = true;
    }
    for (const [id, fade] of this.fading) {
      if (now - fade.since >= FADE_MS) {
        this.fading.delete(id);
        this.dryDirty = true;
      }
    }
    if (this.dryDirty) this.paintDry(strokes, wetIds, camera);
    this.paintWet(strokes, wetIds, camera, now);
    return this.fading.size > 0;
  }

  private paintDry(strokes: InkStroke[], wetIds: ReadonlySet<string>, camera: Camera): void {
    const ctx = this.dry.getContext("2d");
    if (!ctx) return;
    this.wipe(ctx, this.dry);
    const view = visibleRect(camera, this.width, this.height);
    for (const stroke of strokes) {
      if (wetIds.has(stroke.id) || this.fading.has(stroke.id)) continue;
      if (!overlaps(this.shape(stroke).bounds, view)) continue;
      this.draw(ctx, stroke, camera, 1);
    }
    this.dryDirty = false;
  }

  private paintWet(
    strokes: InkStroke[],
    wetIds: ReadonlySet<string>,
    camera: Camera,
    now: number,
  ): void {
    const empty = wetIds.size === 0 && this.fading.size === 0;
    if (empty && this.wetWasEmpty) return;
    const ctx = this.wet.getContext("2d");
    if (!ctx) return;
    this.wipe(ctx, this.wet);
    this.wetWasEmpty = empty;
    if (empty) return;
    for (const { stroke, from, to, since } of this.fading.values()) {
      const share = Math.min(1, Math.max(0, (now - since) / FADE_MS));
      this.draw(ctx, stroke, camera, from + (to - from) * share);
    }
    for (const stroke of strokes) {
      if (wetIds.has(stroke.id)) this.draw(ctx, stroke, camera, 1);
    }
  }

  private wipe(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  private shape(stroke: InkStroke): Shape {
    const known = this.shapes.get(stroke);
    if (known && known.length === stroke.points.length) return known;
    const shape = {
      path: new Path2D(outlinePath(stroke)),
      bounds: strokeBounds(stroke),
      length: stroke.points.length,
    };
    this.shapes.set(stroke, shape);
    return shape;
  }

  private draw(
    ctx: CanvasRenderingContext2D,
    stroke: InkStroke,
    camera: Camera,
    alpha: number,
  ): void {
    if (stroke.points.length < 2 || alpha <= 0) return;
    const { path } = this.shape(stroke);
    const zoom = camera.scale * this.ratio;
    const k = (zoom * stroke.width) / UNIT;
    ctx.setTransform(
      k,
      0,
      0,
      k,
      (stroke.points[0] - camera.x) * zoom,
      (stroke.points[1] - camera.y) * zoom,
    );
    ctx.globalAlpha = alpha;
    ctx.fillStyle = stroke.color;
    ctx.fill(path);
    ctx.globalAlpha = 1;
  }
}
