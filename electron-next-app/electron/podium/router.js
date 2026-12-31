export const PERMISSION_KEYS = [
  "gallery",
  "powerpoint",
  "song",
  "bible",
  "message",
  "text",
  "jump",
  "draw",
];

export const DEFAULT_PERMISSIONS = Object.freeze(
  Object.fromEntries(PERMISSION_KEYS.map((key) => [key, true])),
);

const FEED_KINDS = new Set(["gallery", "song", "bible", "message", "text"]);
const MEDIA_TILE = /^media\/[a-f0-9]{64}(?:-thumb)?\.(?:jpg|png|webp|gif|avif)$/;
const MAX_TILES = 2000;
const MAX_LINES = 4;
const MAX_TEXT = 200;

const text = (value, max = MAX_TEXT) =>
  typeof value === "string" ? value.slice(0, max) : "";

const seconds = (value) =>
  Number.isFinite(value) && value > 0 ? value : 0;

const wholeNumber = (value, fallback) =>
  Number.isInteger(value) ? value : fallback;

export function normalizePermissions(raw) {
  const out = { ...DEFAULT_PERMISSIONS };
  if (!raw || typeof raw !== "object") return out;
  for (const key of PERMISSION_KEYS) {
    if (typeof raw[key] === "boolean") out[key] = raw[key];
  }
  return out;
}

export function normalizeVideo(raw) {
  const id = text(raw?.id, 400);
  if (!id) return null;
  return {
    id,
    playing: raw.playing === true,
    position: seconds(raw.position),
    duration: seconds(raw.duration),
    at: seconds(raw.at),
  };
}

function normalizeTile(raw, index) {
  const tile = { label: text(raw?.label) || String(index + 1) };
  if (Array.isArray(raw?.lines)) {
    tile.lines = raw.lines.slice(0, MAX_LINES).map((line) => text(line));
  }
  if (typeof raw?.image === "string" && MEDIA_TILE.test(raw.image)) {
    tile.image = raw.image;
  }
  if (Number.isFinite(raw?.video)) tile.video = seconds(raw.video);
  return tile;
}

export function normalizeFeed(raw) {
  if (!raw || typeof raw !== "object") return null;
  const lang = text(raw.lang, 8);
  if (!FEED_KINDS.has(raw.kind)) return { kind: null, lang };
  const tiles = Array.isArray(raw.tiles)
    ? raw.tiles.slice(0, MAX_TILES).map(normalizeTile)
    : [];
  const index = wholeNumber(raw.index, -1);
  return {
    kind: raw.kind,
    title: text(raw.title),
    deck: text(raw.deck, 300),
    tiles,
    index: index >= 0 && index < tiles.length ? index : -1,
    blackout: raw.blackout === true,
    video: normalizeVideo(raw.video),
    lang,
  };
}

export const NO_POWERPOINT = Object.freeze({ running: false });

export function normalizePowerPoint(raw) {
  if (!raw || typeof raw !== "object" || raw.running !== true) {
    return NO_POWERPOINT;
  }
  const slides = Array.isArray(raw.slides)
    ? raw.slides.filter((n) => Number.isInteger(n) && n > 0).slice(0, MAX_TILES)
    : [];
  return {
    running: true,
    title: text(raw.title),
    deck: text(raw.deck, 64),
    slides,
    current: wholeNumber(raw.current, 0),
    clickIndex: Math.max(0, wholeNumber(raw.clickIndex, 0)),
    clickCount: Math.max(0, wholeNumber(raw.clickCount, 0)),
    black: raw.black === true,
    ended: raw.ended === true,
    foreground: raw.foreground === true,
    ready: raw.ready === true,
    video: normalizeVideo(raw.video),
  };
}

export function nextActive(active, previous, current) {
  if (!current.running) return "ap";
  if (!previous.running) return "ppt";
  if (current.foreground && !previous.foreground) return "ppt";
  return active;
}

const NO_INK = Object.freeze({ live: false, owner: null });

const EMPTY_STATE = {
  source: "none",
  title: "",
  deck: "",
  tiles: [],
  index: -1,
  clickIndex: 0,
  clickCount: 0,
  blackout: false,
  ended: false,
  allowed: false,
  canJump: false,
  preparing: false,
  locked: false,
  video: null,
  draw: { allowed: false, live: false, owner: null },
};

export function buildState({ active, feed, ppt, permissions, locked = false, ink = NO_INK }) {
  const state = {
    ...sourceState({ active, feed, ppt, permissions }),
    draw: {
      allowed: !locked && normalizePermissions(permissions).draw,
      live: ink.live === true,
      owner: ink.owner ?? null,
    },
  };
  return locked ? { ...state, locked: true, allowed: false, canJump: false } : state;
}

function sourceState({ active, feed, ppt, permissions }) {
  const perms = normalizePermissions(permissions);
  const lang = feed?.lang ?? "";
  if (active === "ppt" && ppt.running) {
    const allowed = perms.powerpoint;
    return {
      ...EMPTY_STATE,
      source: "powerpoint",
      title: ppt.title,
      deck: ppt.deck,
      tiles: ppt.slides.map((n) => ({
        label: String(n),
        ...(ppt.ready && ppt.deck ? { image: `ppt/${ppt.deck}/${n}.png` } : {}),
      })),
      index: ppt.slides.indexOf(ppt.current),
      clickIndex: ppt.clickIndex,
      clickCount: ppt.clickCount,
      blackout: ppt.black,
      ended: ppt.ended,
      allowed,
      canJump: allowed && perms.jump,
      preparing: !ppt.ready,
      video: ppt.video,
      lang,
    };
  }
  if (!feed?.kind) return { ...EMPTY_STATE, lang };
  const allowed = perms[feed.kind] === true;
  return {
    ...EMPTY_STATE,
    source: feed.kind,
    title: feed.title,
    deck: feed.deck,
    tiles: feed.tiles,
    index: feed.index,
    blackout: feed.blackout,
    allowed,
    canJump: allowed && perms.jump,
    video: feed.video,
    lang,
  };
}

export function resolveCommand(state, ppt, cmd) {
  if (!state || !cmd || typeof cmd !== "object") return null;
  if (state.locked || !state.allowed || state.blackout || state.source === "none") return null;
  const toPpt = state.source === "powerpoint";

  if (cmd.type === "step") {
    if (cmd.dir !== "next" && cmd.dir !== "prev") return null;
    if (toPpt) {
      if (state.ended && cmd.dir === "next") return null;
      return { target: "ppt", action: cmd.dir };
    }
    return { target: "ap", action: cmd.dir, deck: state.deck };
  }

  if (cmd.type === "video") {
    if (cmd.action !== "play" && cmd.action !== "pause") return null;
    if (!state.video || cmd.deck !== state.deck || cmd.video !== state.video.id) {
      return null;
    }
    return {
      target: toPpt ? "ppt" : "ap",
      action: cmd.action,
      deck: state.deck,
      video: state.video.id,
    };
  }

  if (cmd.type === "goto") {
    if (!state.canJump || cmd.deck !== state.deck) return null;
    const index = cmd.index;
    if (!Number.isInteger(index) || index < 0 || index >= state.tiles.length) {
      return null;
    }
    if (toPpt) {
      const slide = ppt.slides[index];
      return slide ? { target: "ppt", action: "goto", slide } : null;
    }
    return { target: "ap", action: "goto", index, deck: state.deck };
  }

  return null;
}

export function createPodiumRouter({ onState, onAp, onPowerPoint }) {
  let active = "ap";
  let feed = null;
  let ppt = NO_POWERPOINT;
  let permissions = { ...DEFAULT_PERMISSIONS };
  let locked = false;
  let ink = NO_INK;
  let state = buildState({ active, feed, ppt, permissions, locked, ink });
  let published = JSON.stringify(state);

  const publish = () => {
    state = buildState({ active, feed, ppt, permissions, locked, ink });
    const encoded = JSON.stringify(state);
    if (encoded === published) return;
    published = encoded;
    onState(state);
  };

  return {
    apFocused() {
      if (active === "ap") return;
      active = "ap";
      publish();
    },
    setFeed(raw) {
      feed = normalizeFeed(raw);
      publish();
    },
    setPowerPoint(raw) {
      const next = normalizePowerPoint(raw);
      active = nextActive(active, ppt, next);
      ppt = next;
      publish();
    },
    setPermissions(raw) {
      permissions = normalizePermissions(raw);
      publish();
    },
    setInk(patch) {
      ink = { ...ink, ...patch };
      publish();
    },
    setLocked(value) {
      locked = value === true;
      publish();
    },
    command(cmd) {
      const resolved = resolveCommand(state, ppt, cmd);
      if (!resolved) return false;
      if (resolved.target === "ppt") onPowerPoint(resolved);
      else onAp(resolved);
      return true;
    },
    state: () => state,
    active: () => active,
  };
}
