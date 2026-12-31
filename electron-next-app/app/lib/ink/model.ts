export interface InkStroke {
  id: string;
  z: number;
  color: string;
  width: number;
  points: number[];
}

export interface InkRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type InkOp =
  | { t: "begin"; id: string; z: number; color: string; width: number; p: number[] }
  | { t: "add"; id: string; p: number[] }
  | { t: "end"; id: string }
  | { t: "drop"; ids: string[] }
  | { t: "put"; strokes: InkStroke[] }
  | { t: "clear" }
  | { t: "view"; view: InkRect };

export interface InkBoard {
  strokes: InkStroke[];
  view: InkRect | null;
}

export type InkMessage =
  | { type: "reset"; board: InkBoard }
  | { type: "ops"; ops: InkOp[] }
  | { type: "live"; on: boolean };

export interface InkOutputMessage {
  output: string;
  message: InkMessage;
}

export type InkTool = "pen" | "eraser";

export interface InkToolState {
  tool: InkTool;
  color: string;
  width: number;
  canUndo: boolean;
  empty: boolean;
  full: boolean;
}

export interface InkSpeaker extends InkToolState {
  active: boolean;
}

export type InkCommand =
  | { action: "enter" | "leave" | "undo" | "clear" | "showAll" }
  | { action: "tool"; tool: InkTool }
  | { action: "color"; color: string }
  | { action: "width"; width: number }
  | { action: "zoom"; factor: number; x?: number; y?: number }
  | { action: "move"; x: number; y: number };

export interface InkBatch {
  session: string;
  seq: number;
  ops?: InkOp[];
  enter?: boolean;
  full?: boolean;
  quiet?: boolean;
  status?: InkSpeaker;
}

export type InkRefusal = "sync" | "taken" | "locked" | "denied" | "offline";

export type InkReply =
  | { ok: true; keep?: boolean; board?: InkBoard }
  | { ok: false; reason: InkRefusal };

export const INK_COLORS = [
  { key: "black", value: "#111111" },
  { key: "red", value: "#dc2626" },
  { key: "orange", value: "#f97316" },
  { key: "yellow", value: "#facc15" },
  { key: "green", value: "#16a34a" },
  { key: "blue", value: "#2563eb" },
  { key: "purple", value: "#9333ea" },
] as const;

export type InkColorKey = (typeof INK_COLORS)[number]["key"];

export const INK_WIDTHS = [4, 9, 18] as const;

export const MAX_INK_NUMBERS = 500_000;

export const copyStroke = (stroke: InkStroke): InkStroke => ({
  ...stroke,
  points: [...stroke.points],
});

export class InkStrokes {
  private byId = new Map<string, InkStroke>();
  private sorted: InkStroke[] | null = [];

  get(id: string): InkStroke | undefined {
    return this.byId.get(id);
  }

  get size(): number {
    return this.byId.size;
  }

  list(): InkStroke[] {
    this.sorted ??= [...this.byId.values()].sort((a, b) => a.z - b.z);
    return this.sorted;
  }

  put(stroke: InkStroke): void {
    this.byId.set(stroke.id, stroke);
    this.sorted = null;
  }

  remove(id: string): InkStroke | undefined {
    const stroke = this.byId.get(id);
    if (!stroke) return undefined;
    this.byId.delete(id);
    this.sorted = null;
    return stroke;
  }

  clear(): InkStroke[] {
    const all = this.list();
    this.byId = new Map();
    this.sorted = [];
    return all;
  }

  topZ(): number {
    return this.list().at(-1)?.z ?? 0;
  }

  numbers(): number {
    let total = 0;
    for (const stroke of this.byId.values()) total += stroke.points.length;
    return total;
  }
}

export function mergeOps(ops: InkOp[]): InkOp[] {
  const out: InkOp[] = [];
  const lastView = ops.findLastIndex((op) => op.t === "view");
  ops.forEach((op, index) => {
    if (op.t === "view" && index !== lastView) return;
    const previous = out.at(-1);
    if (
      op.t === "add" &&
      previous &&
      (previous.t === "add" || previous.t === "begin") &&
      previous.id === op.id
    ) {
      out[out.length - 1] = { ...previous, p: [...previous.p, ...op.p] };
      return;
    }
    out.push(op);
  });
  return out;
}
