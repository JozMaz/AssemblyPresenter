import { cameraShowing, type Camera } from "./geometry";
import {
  copyStroke,
  InkStrokes,
  type InkMessage,
  type InkOp,
  type InkRect,
  type InkStroke,
} from "./model";
import type { InkPainter } from "./painter";

const VIEW_SETTLE_MS = 65;
const POINT_SETTLE_MS = 28;
const DEFAULT_VIEW: InkRect = { x: 0, y: 0, w: 1280, h: 720 };

interface Incoming {
  stroke: InkStroke;
  waiting: number[];
  ended: boolean;
}

export class InkFollower {
  readonly strokes = new InkStrokes();
  private incoming = new Map<string, Incoming>();
  private target: InkRect = DEFAULT_VIEW;
  private shown: InkRect = DEFAULT_VIEW;
  private painter: InkPainter;
  private smooth = false;
  private remote: InkRect = DEFAULT_VIEW;
  private leading = false;

  constructor(painter: InkPainter) {
    this.painter = painter;
  }

  setSmooth(smooth: boolean): void {
    this.smooth = smooth;
    if (!smooth) this.catchUp();
  }

  view(): InkRect {
    return this.shown;
  }

  lead(view: InkRect | null): void {
    this.leading = view !== null;
    this.target = view ?? this.remote;
    if (!this.smooth) this.shown = this.target;
  }

  receive(message: InkMessage, now: number): void {
    if (message.type === "reset") {
      this.strokes.clear();
      this.incoming.clear();
      for (const stroke of message.board.strokes) this.strokes.put(copyStroke(stroke));
      if (message.board.view) this.remote = message.board.view;
      this.target = this.remote;
      this.leading = false;
      this.shown = this.target;
      this.painter.settle();
    } else if (message.type === "ops") {
      for (const op of message.ops) this.apply(op, now);
    }
    if (!this.smooth) this.catchUp();
  }

  paint(width: number, height: number, now: number, elapsed: number): boolean {
    this.revealPoints(elapsed);
    const moving = this.followView(elapsed);
    const camera: Camera = cameraShowing(this.shown, width, height);
    const wet = new Set<string>();
    for (const [id, entry] of this.incoming) {
      if (entry.ended && entry.waiting.length === 0) {
        this.incoming.delete(id);
        this.painter.finished(entry.stroke, camera);
      } else wet.add(id);
    }
    const fading = this.painter.paint(this.strokes.list(), wet, camera, now);
    return moving || fading || this.incoming.size > 0;
  }

  private apply(op: InkOp, now: number): void {
    if (op.t === "begin") {
      const stroke = {
        id: op.id,
        z: op.z,
        color: op.color,
        width: op.width,
        points: op.p.slice(0, 2),
      };
      this.strokes.put(stroke);
      this.incoming.set(op.id, { stroke, waiting: op.p.slice(2), ended: false });
    } else if (op.t === "add") {
      const entry = this.incoming.get(op.id);
      const stroke = entry?.stroke ?? this.strokes.get(op.id);
      if (entry) entry.waiting.push(...op.p);
      else if (stroke) {
        this.incoming.set(op.id, { stroke, waiting: [...op.p], ended: false });
        this.painter.invalidate();
      }
    } else if (op.t === "end") {
      const entry = this.incoming.get(op.id);
      if (entry) entry.ended = true;
    } else if (op.t === "drop") {
      for (const id of op.ids) this.vanish(this.strokes.remove(id), now);
    } else if (op.t === "clear") {
      for (const stroke of this.strokes.clear()) this.vanish(stroke, now);
    } else if (op.t === "put") {
      for (const stroke of op.strokes) {
        const copy = copyStroke(stroke);
        this.strokes.put(copy);
        this.painter.fadeIn(copy, now);
      }
    } else if (op.t === "view") {
      this.remote = op.view;
      if (!this.leading) this.target = op.view;
    }
  }

  private vanish(stroke: InkStroke | undefined, now: number): void {
    if (!stroke) return;
    this.incoming.delete(stroke.id);
    this.painter.fadeOut(stroke, now);
  }

  private catchUp(): void {
    this.shown = this.target;
    for (const entry of this.incoming.values()) {
      entry.stroke.points.push(...entry.waiting);
      entry.waiting = [];
    }
    this.painter.settle();
  }

  private revealPoints(elapsed: number): void {
    const share = 1 - Math.exp(-elapsed / POINT_SETTLE_MS);
    for (const entry of this.incoming.values()) {
      const pairs = entry.waiting.length / 2;
      if (pairs === 0) continue;
      const count = Math.min(pairs, Math.max(1, Math.ceil(pairs * share)));
      entry.stroke.points.push(...entry.waiting.splice(0, count * 2));
    }
  }

  private followView(elapsed: number): boolean {
    const { shown, target } = this;
    if (shown === target) return false;
    const share = 1 - Math.exp(-elapsed / VIEW_SETTLE_MS);
    const size = (a: number, b: number) => a * Math.pow(b / a, share);
    const w = size(shown.w, target.w);
    const h = size(shown.h, target.h);
    const cx = shown.x + shown.w / 2;
    const cy = shown.y + shown.h / 2;
    const tx = target.x + target.w / 2;
    const ty = target.y + target.h / 2;
    const x = cx + (tx - cx) * share;
    const y = cy + (ty - cy) * share;
    const left = Math.max(
      Math.abs(tx - x) / target.w,
      Math.abs(ty - y) / target.h,
      Math.abs(w / target.w - 1),
      Math.abs(h / target.h - 1),
    );
    this.shown = left < 0.0002 ? target : { x: x - w / 2, y: y - h / 2, w, h };
    return this.shown !== target;
  }
}
