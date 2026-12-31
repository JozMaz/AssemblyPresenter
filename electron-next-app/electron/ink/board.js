const ID = /^[A-Za-z0-9_-]{1,48}$/;
const SESSION = /^[A-Za-z0-9_-]{8,48}$/;
const COLOR = /^#[0-9a-f]{6}$/;
const MAX_OPS = 5000;
const MAX_STROKES = 20000;
export const MAX_NUMBERS = 600000;
const FAR = 1e8;
const GROWING = new Set(["begin", "add", "put"]);

const finite = (value) =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) < FAR;

const goodPoints = (points) =>
  Array.isArray(points) &&
  points.length >= 2 &&
  points.length % 2 === 0 &&
  points.length <= MAX_NUMBERS &&
  points.every(finite);

const goodIds = (ids) =>
  Array.isArray(ids) &&
  ids.length <= MAX_STROKES &&
  ids.every((id) => typeof id === "string" && ID.test(id));

const goodPen = (raw) =>
  typeof raw?.id === "string" &&
  ID.test(raw.id) &&
  finite(raw.z) &&
  typeof raw.color === "string" &&
  COLOR.test(raw.color) &&
  finite(raw.width) &&
  raw.width > 0;

function readStroke(raw) {
  if (!goodPen(raw) || !goodPoints(raw.points)) return null;
  const { id, z, color, width, points } = raw;
  return { id, z, color, width, points };
}

function readView(raw) {
  if (![raw?.x, raw?.y, raw?.w, raw?.h].every(finite) || raw.w <= 0 || raw.h <= 0) {
    return null;
  }
  const { x, y, w, h } = raw;
  return { x, y, w, h };
}

function readOp(raw) {
  switch (raw?.t) {
    case "begin": {
      if (!goodPen(raw) || !goodPoints(raw.p)) return null;
      const { id, z, color, width, p } = raw;
      return { t: "begin", id, z, color, width, p };
    }
    case "add":
      return goodIds([raw.id]) && goodPoints(raw.p) ? { t: "add", id: raw.id, p: raw.p } : null;
    case "end":
      return goodIds([raw.id]) ? { t: "end", id: raw.id } : null;
    case "drop":
      return goodIds(raw.ids) ? { t: "drop", ids: raw.ids } : null;
    case "put": {
      if (!Array.isArray(raw.strokes) || raw.strokes.length > MAX_STROKES) return null;
      const strokes = raw.strokes.map(readStroke);
      return strokes.includes(null) ? null : { t: "put", strokes };
    }
    case "clear":
      return { t: "clear" };
    case "view": {
      const view = readView(raw.view);
      return view ? { t: "view", view } : null;
    }
    default:
      return null;
  }
}

export function readOps(raw) {
  if (!Array.isArray(raw) || raw.length > MAX_OPS) return null;
  const ops = raw.map(readOp);
  return ops.includes(null) ? null : ops;
}

export function readSpeaker(raw) {
  if (!raw || (raw.tool !== "pen" && raw.tool !== "eraser")) return null;
  if (typeof raw.color !== "string" || !COLOR.test(raw.color) || !finite(raw.width)) return null;
  return {
    active: raw.active === true,
    tool: raw.tool,
    color: raw.color,
    width: raw.width,
    canUndo: raw.canUndo === true,
    empty: raw.empty === true,
    full: raw.full === true,
  };
}

export function createStrokes() {
  let strokes = new Map();
  let view = null;
  let numbers = 0;

  const put = (stroke) => {
    remove(stroke.id);
    strokes.set(stroke.id, { ...stroke, points: [...stroke.points] });
    numbers += stroke.points.length;
  };
  const remove = (id) => {
    numbers -= strokes.get(id)?.points.length ?? 0;
    strokes.delete(id);
  };

  return {
    apply(ops) {
      for (const op of ops) {
        if (op.t === "begin") {
          const { id, z, color, width, p } = op;
          put({ id, z, color, width, points: p });
        } else if (op.t === "add") {
          const stroke = strokes.get(op.id);
          if (!stroke) continue;
          for (const value of op.p) stroke.points.push(value);
          numbers += op.p.length;
        } else if (op.t === "drop") op.ids.forEach(remove);
        else if (op.t === "put") op.strokes.forEach(put);
        else if (op.t === "clear") {
          strokes = new Map();
          numbers = 0;
        } else if (op.t === "view") view = op.view;
      }
    },
    board: () => ({ strokes: [...strokes.values()].sort((a, b) => a.z - b.z), view }),
    has: (id) => strokes.has(id),
    fits: () => numbers <= MAX_NUMBERS && strokes.size <= MAX_STROKES,
    empty: () => strokes.size === 0,
  };
}

export function createInkBoard({ onOps, onEnter, onOwner = () => {}, refusal = () => null }) {
  let strokes = createStrokes();
  let owner = null;
  let last = 0;

  const refuse = (reason) => ({ ok: false, reason });

  function enter({ session, seq, quiet }) {
    const keep = owner === session && seq === last;
    if (owner !== session) {
      owner = session;
      onOwner(owner);
    }
    if (quiet !== true) onEnter();
    if (keep) return { ok: true, keep: true };
    last = seq;
    return { ok: true, keep: false, board: strokes.board() };
  }

  function receive(batch) {
    if (
      !batch ||
      typeof batch.session !== "string" ||
      !SESSION.test(batch.session) ||
      !Number.isInteger(batch.seq) ||
      batch.seq < 0
    ) {
      return null;
    }
    const reason = refusal();
    if (reason) return refuse(reason);
    if (batch.enter === true) return enter(batch);
    if (owner !== null && owner !== batch.session) return refuse("taken");

    const ops = readOps(batch.ops);
    if (!ops) return null;
    if (batch.full === true) {
      const next = createStrokes();
      next.apply(ops);
      if (!next.fits()) return null;
      strokes = next;
      if (owner !== batch.session) {
        owner = batch.session;
        onOwner(owner);
      }
      last = batch.seq;
      onOps(null, strokes.board());
      return { ok: true };
    }
    if (owner === null) return refuse("sync");
    if (batch.seq === last) return { ok: true };
    if (batch.seq !== last + 1) return refuse("sync");
    if (!strokes.fits() && ops.some((op) => GROWING.has(op.t))) return refuse("denied");
    strokes.apply(ops);
    last = batch.seq;
    onOps(ops, null);
    return { ok: true };
  }

  function clear() {
    strokes = createStrokes();
    owner = null;
    last = 0;
    onOwner(owner);
    onOps(null, strokes.board());
  }

  return { receive, clear, board: () => strokes.board(), owner: () => owner };
}
