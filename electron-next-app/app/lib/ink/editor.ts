import {
  boundsOfAll,
  cameraShowing,
  clampScale,
  pinch,
  strokeTouched,
  toWorld,
  visibleRect,
  zoomAround,
  type Camera,
  type Point,
} from "./geometry";
import {
  copyStroke,
  INK_COLORS,
  INK_WIDTHS,
  InkStrokes,
  MAX_INK_NUMBERS,
  type InkBoard,
  type InkOp,
  type InkStroke,
  type InkTool,
  type InkToolState,
} from "./model";

export type InkPointerKind = "touch" | "pen" | "mouse";

export interface InkSurface {
  changed: () => void;
  finished: (stroke: InkStroke) => void;
  removed: (strokes: InkStroke[]) => void;
  restored: (strokes: InkStroke[]) => void;
  reset: () => void;
}

const HISTORY = 300;
const MIN_STEP_PX = 0.75;
const HOLD_BACK_PX = 6;
const HOLD_BACK_MS = 90;
const TAKE_BACK_MS = 250;
const TAKE_BACK_PX = 28;
const ERASER_PX = 14;
const FIT_MARGIN = 0.08;
const GLIDE_MS = 260;
const HOME: Camera = { x: 0, y: 0, scale: 1 };

interface Drawing {
  pointer: number;
  kind: InkPointerKind;
  stroke: InkStroke;
  startedAt: number;
  travelled: number;
  last: Point;
  announced: boolean;
  unsent: number[];
}

interface Erasing {
  pointer: number;
  last: Point;
  removed: InkStroke[];
}

export class InkEditor {
  readonly strokes = new InkStrokes();
  camera: Camera = { ...HOME };
  private width = 1;
  private height = 1;
  private measured = false;
  private pointers = new Map<number, Point>();
  private drawing: Drawing | null = null;
  private erasing: Erasing | null = null;
  private grip: { camera: Camera; a: Point; b: Point; ids: [number, number] } | null = null;
  private moving: { pointer: number; camera: Camera; from: Point } | null = null;
  private resting = false;
  private glide: { from: Camera; to: Camera; since: number } | null = null;
  private history: InkOp[][] = [];
  private outbox: InkOp[] = [];
  private viewSent = "";
  private listeners = new Set<() => void>();
  private surface: InkSurface | null = null;
  private numbers = 0;
  private ids = 0;
  private prefix: string;
  private now: () => number;
  private snapshot: InkToolState = {
    tool: "pen",
    color: INK_COLORS[0].value,
    width: INK_WIDTHS[1],
    canUndo: false,
    empty: true,
    full: false,
  };

  constructor(prefix: string, now: () => number = () => performance.now()) {
    this.prefix = prefix;
    this.now = now;
  }

  getSnapshot = (): InkToolState => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  attach(surface: InkSurface | null): void {
    this.surface = surface;
  }

  wetIds(): ReadonlySet<string> {
    return new Set(this.drawing ? [this.drawing.stroke.id] : []);
  }

  resize(width: number, height: number): void {
    if (width < 1 || height < 1) return;
    if (this.measured) {
      const rect = visibleRect(this.camera, this.width, this.height);
      this.camera = cameraShowing(rect, width, height);
      this.camera.scale = clampScale(this.camera.scale);
    }
    this.width = width;
    this.height = height;
    this.measured = true;
    this.surface?.changed();
  }

  load(board: InkBoard): void {
    this.release();
    this.strokes.clear();
    for (const stroke of board.strokes) this.strokes.put(copyStroke(stroke));
    this.numbers = this.strokes.numbers();
    this.history = [];
    this.outbox = [];
    this.viewSent = "";
    this.camera = board.view
      ? cameraShowing(board.view, this.width, this.height)
      : { ...HOME };
    this.surface?.reset();
    this.publish();
  }

  board(): InkBoard {
    const unfinished = this.drawing && !this.drawing.announced ? this.drawing.stroke.id : "";
    return {
      strokes: this.strokes.list().filter((stroke) => stroke.id !== unfinished),
      view: visibleRect(this.camera, this.width, this.height),
    };
  }

  takeOps(): InkOp[] {
    this.announce();
    if (this.measured) {
      const view = visibleRect(this.camera, this.width, this.height);
      const key = JSON.stringify(view);
      if (key !== this.viewSent) {
        this.viewSent = key;
        this.outbox.push({ t: "view", view });
      }
    }
    const ops = this.outbox;
    this.outbox = [];
    return ops;
  }

  dropOps(): void {
    if (this.drawing?.announced) this.drawing.unsent = [];
    this.outbox = [];
  }

  setTool(tool: InkTool): void {
    this.patch({ tool });
  }

  setColor(color: string): void {
    this.patch({ color, tool: "pen" });
  }

  setWidth(width: number): void {
    this.patch({ width, tool: "pen" });
  }

  down(pointer: number, kind: InkPointerKind, at: Point, pan = false): void {
    this.glide = null;
    if (kind === "touch" && this.drawing?.kind === "pen") return;
    if (kind === "pen" && this.pointers.size > 0) this.release();
    this.pointers.set(pointer, at);
    if (this.pointers.size === 1) {
      this.resting = false;
      if (pan) this.moving = { pointer, camera: this.camera, from: at };
      else if (this.snapshot.tool === "eraser") {
        this.erasing = { pointer, last: toWorld(this.camera, at), removed: [] };
        this.erase(toWorld(this.camera, at));
      } else this.begin(pointer, kind, at);
      return;
    }
    if (this.pointers.size === 2) {
      this.interrupt();
      this.hold();
    }
  }

  move(pointer: number, path: Point[]): void {
    const at = path.at(-1);
    if (!at || !this.pointers.has(pointer)) return;
    this.pointers.set(pointer, at);
    if (this.grip) {
      const a = this.pointers.get(this.grip.ids[0]);
      const b = this.pointers.get(this.grip.ids[1]);
      if (a && b) {
        this.camera = pinch(this.grip, a, b);
        this.surface?.changed();
      }
      return;
    }
    if (this.moving?.pointer === pointer) {
      const { camera, from } = this.moving;
      this.camera = {
        scale: camera.scale,
        x: camera.x - (at.x - from.x) / camera.scale,
        y: camera.y - (at.y - from.y) / camera.scale,
      };
      this.surface?.changed();
      return;
    }
    if (this.erasing?.pointer === pointer) {
      for (const point of path) this.erase(toWorld(this.camera, point));
      return;
    }
    if (this.drawing?.pointer === pointer) this.extend(path);
  }

  up(pointer: number, cancelled = false): void {
    if (!this.pointers.delete(pointer)) return;
    if (this.drawing?.pointer === pointer) {
      if (cancelled && this.canTakeBack()) this.takeBack();
      else this.finish();
    }
    if (this.erasing?.pointer === pointer) this.finishErasing();
    if (this.moving?.pointer === pointer) this.moving = null;
    if (this.grip?.ids.includes(pointer)) {
      this.grip = null;
      this.resting = true;
      if (this.pointers.size >= 2) this.hold();
    }
    if (this.pointers.size === 0) this.resting = false;
  }

  release(): void {
    this.interrupt();
    this.pointers.clear();
    this.grip = null;
    this.moving = null;
    this.resting = false;
  }

  wheel(at: Point, dx: number, dy: number, zoom: boolean): void {
    this.glide = null;
    if (this.pointers.size > 0) return;
    this.camera = zoom
      ? zoomAround(this.camera, at, Math.exp(-dy * 0.0015))
      : {
          ...this.camera,
          x: this.camera.x + dx / this.camera.scale,
          y: this.camera.y + dy / this.camera.scale,
        };
    this.surface?.changed();
  }

  zoomBy(factor: number): void {
    const from = this.glide?.to ?? this.camera;
    this.glideTo(zoomAround(from, { x: this.width / 2, y: this.height / 2 }, factor));
  }

  zoomAt(world: Point, factor: number): void {
    if (this.pointers.size > 0) return;
    const from = this.glide?.to ?? this.camera;
    const at = { x: (world.x - from.x) * from.scale, y: (world.y - from.y) * from.scale };
    this.glideTo(zoomAround(from, at, factor));
  }

  centreOn(world: Point): void {
    if (this.pointers.size > 0) return;
    this.glide = null;
    const { scale } = this.camera;
    this.camera = {
      scale,
      x: world.x - this.width / scale / 2,
      y: world.y - this.height / scale / 2,
    };
    this.surface?.changed();
  }

  showAll(): void {
    const all = boundsOfAll(this.strokes.list());
    if (!all) {
      this.glideTo({ ...HOME });
      return;
    }
    const padX = all.w * FIT_MARGIN;
    const padY = all.h * FIT_MARGIN;
    const camera = cameraShowing(
      { x: all.x - padX, y: all.y - padY, w: all.w + padX * 2, h: all.h + padY * 2 },
      this.width,
      this.height,
    );
    const scale = Math.min(1, clampScale(camera.scale));
    this.glideTo({
      scale,
      x: all.x + all.w / 2 - this.width / scale / 2,
      y: all.y + all.h / 2 - this.height / scale / 2,
    });
  }

  advance(): boolean {
    if (!this.glide) return false;
    const { from, to, since } = this.glide;
    const share = Math.min(1, (this.now() - since) / GLIDE_MS);
    const eased = 1 - Math.pow(1 - share, 3);
    const scale = from.scale * Math.pow(to.scale / from.scale, eased);
    const centre = (camera: Camera) => ({
      x: camera.x + this.width / camera.scale / 2,
      y: camera.y + this.height / camera.scale / 2,
    });
    const a = centre(from);
    const b = centre(to);
    this.camera =
      share >= 1
        ? { ...to }
        : {
            scale,
            x: a.x + (b.x - a.x) * eased - this.width / scale / 2,
            y: a.y + (b.y - a.y) * eased - this.height / scale / 2,
          };
    if (share >= 1) this.glide = null;
    return this.glide !== null;
  }

  undo(): void {
    this.release();
    const ops = this.history.pop();
    if (!ops) return;
    for (const op of ops) {
      if (op.t === "drop") {
        const removed = op.ids.flatMap((id) => this.strokes.remove(id) ?? []);
        this.surface?.removed(removed);
      } else if (op.t === "put") {
        const back = op.strokes.map(copyStroke);
        for (const stroke of back) this.strokes.put(stroke);
        this.surface?.restored(back);
      }
      this.outbox.push(op);
    }
    this.numbers = this.strokes.numbers();
    this.publish();
  }

  clear(): void {
    this.release();
    if (this.strokes.size === 0) return;
    const all = this.strokes.clear();
    this.numbers = 0;
    this.remember([{ t: "put", strokes: all }]);
    this.outbox.push({ t: "clear" });
    this.surface?.removed(all);
    this.publish();
  }

  private patch(change: Partial<InkToolState>): void {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }

  private publish(): void {
    const next = {
      canUndo: this.history.length > 0,
      empty: this.strokes.size === 0,
      full: this.numbers >= MAX_INK_NUMBERS,
    };
    const now = this.snapshot;
    if (
      next.canUndo !== now.canUndo ||
      next.empty !== now.empty ||
      next.full !== now.full
    ) {
      this.patch(next);
    }
  }

  private remember(ops: InkOp[]): void {
    this.history.push(ops);
    if (this.history.length > HISTORY) this.history.shift();
  }

  private precise(value: number): number {
    const digits = Math.min(6, Math.max(0, Math.ceil(Math.log10(this.camera.scale)) + 2));
    return Number(value.toFixed(digits));
  }

  private begin(pointer: number, kind: InkPointerKind, at: Point): void {
    if (this.numbers >= MAX_INK_NUMBERS) return;
    const world = toWorld(this.camera, at);
    this.ids += 1;
    const stroke: InkStroke = {
      id: `${this.prefix}-${this.ids}`,
      z: this.strokes.topZ() + 1,
      color: this.snapshot.color,
      width: Number((this.snapshot.width / this.camera.scale).toPrecision(5)),
      points: [this.precise(world.x), this.precise(world.y)],
    };
    this.strokes.put(stroke);
    this.drawing = {
      pointer,
      kind,
      stroke,
      startedAt: this.now(),
      travelled: 0,
      last: at,
      announced: false,
      unsent: [],
    };
    this.surface?.changed();
  }

  private extend(path: Point[]): void {
    const drawing = this.drawing;
    if (!drawing) return;
    for (const point of path) {
      const step = Math.hypot(point.x - drawing.last.x, point.y - drawing.last.y);
      if (step < MIN_STEP_PX) continue;
      drawing.travelled += step;
      drawing.last = point;
      const world = toWorld(this.camera, point);
      const x = this.precise(world.x);
      const y = this.precise(world.y);
      drawing.stroke.points.push(x, y);
      if (drawing.announced) drawing.unsent.push(x, y);
    }
    this.surface?.changed();
  }

  private announce(force = false): void {
    const drawing = this.drawing;
    if (!drawing) return;
    if (!drawing.announced) {
      const settled =
        force ||
        drawing.travelled > HOLD_BACK_PX ||
        this.now() - drawing.startedAt > HOLD_BACK_MS;
      if (!settled) return;
      const { id, z, color, width, points } = drawing.stroke;
      drawing.announced = true;
      this.outbox.push({ t: "begin", id, z, color, width, p: [...points] });
      return;
    }
    if (drawing.unsent.length === 0) return;
    this.outbox.push({ t: "add", id: drawing.stroke.id, p: drawing.unsent });
    drawing.unsent = [];
  }

  private finish(): void {
    if (!this.drawing) return;
    this.announce(true);
    const { stroke } = this.drawing;
    this.drawing = null;
    this.outbox.push({ t: "end", id: stroke.id });
    this.numbers += stroke.points.length;
    this.remember([{ t: "drop", ids: [stroke.id] }]);
    this.surface?.finished(stroke);
    this.publish();
  }

  private canTakeBack(): boolean {
    const drawing = this.drawing;
    return (
      !!drawing &&
      (this.now() - drawing.startedAt < TAKE_BACK_MS || drawing.travelled < TAKE_BACK_PX)
    );
  }

  private takeBack(): void {
    if (!this.drawing) return;
    const { stroke, announced } = this.drawing;
    this.drawing = null;
    this.strokes.remove(stroke.id);
    if (announced) this.outbox.push({ t: "drop", ids: [stroke.id] });
    this.surface?.changed();
    this.publish();
  }

  private interrupt(): void {
    if (this.drawing) {
      if (this.canTakeBack()) this.takeBack();
      else this.finish();
    }
    this.finishErasing();
    this.moving = null;
  }

  private hold(): void {
    const [first, second] = [...this.pointers.entries()];
    if (!first || !second) return;
    this.grip = {
      camera: this.camera,
      a: first[1],
      b: second[1],
      ids: [first[0], second[0]],
    };
  }

  private erase(to: Point): void {
    const erasing = this.erasing;
    if (!erasing) return;
    const radius = ERASER_PX / this.camera.scale;
    const hit = this.strokes
      .list()
      .filter((stroke) => strokeTouched(stroke, erasing.last, to, radius));
    erasing.last = to;
    if (hit.length === 0) return;
    for (const stroke of hit) this.strokes.remove(stroke.id);
    erasing.removed.push(...hit);
    this.outbox.push({ t: "drop", ids: hit.map((stroke) => stroke.id) });
    this.surface?.removed(hit);
  }

  private finishErasing(): void {
    if (!this.erasing) return;
    const { removed } = this.erasing;
    this.erasing = null;
    if (removed.length === 0) return;
    this.numbers = this.strokes.numbers();
    this.remember([{ t: "put", strokes: removed }]);
    this.publish();
  }

  private glideTo(to: Camera): void {
    this.release();
    this.glide = { from: this.camera, to, since: this.now() };
    this.surface?.changed();
  }
}
