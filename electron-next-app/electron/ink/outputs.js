import { createStrokes } from "./board.js";

export function createInkOutput({ send, delayMs = 0, live = false, schedule = setTimeout, cancel = clearTimeout }) {
  let strokes = createStrokes();
  let shown = live;
  let wanted = live;
  let delay = delayMs;
  let queue = [];
  let timer = null;

  function release(message) {
    if (message.type === "reset") {
      strokes = createStrokes();
      strokes.apply([{ t: "put", strokes: message.board.strokes }]);
      if (message.board.view) strokes.apply([{ t: "view", view: message.board.view }]);
    } else if (message.type === "ops") strokes.apply(message.ops);
    else shown = message.on;
    send(message);
  }

  function pump() {
    timer = null;
    const now = Date.now();
    while (queue.length && queue[0].at <= now) release(queue.shift().message);
    if (queue.length) timer = schedule(pump, Math.max(0, queue[0].at - now));
  }

  function push(message) {
    if (delay <= 0 && queue.length === 0) {
      release(message);
      return;
    }
    queue.push({ message, at: Date.now() + delay });
    if (!timer) timer = schedule(pump, delay);
  }

  function flush() {
    if (timer) cancel(timer);
    timer = null;
    for (const { message } of queue.splice(0)) release(message);
  }

  return {
    ops: (ops) => push({ type: "ops", ops }),
    reset: (board) => push({ type: "reset", board }),
    setLive(on) {
      if (on === wanted) return;
      wanted = on;
      push({ type: "live", on });
    },
    setDelay(ms) {
      if (ms === delay) return;
      flush();
      delay = ms;
    },
    current: () => [
      { type: "reset", board: strokes.board() },
      { type: "live", on: shown },
    ],
    stop() {
      if (timer) cancel(timer);
      timer = null;
      queue = [];
    },
  };
}

export const DRAWING_OUTPUT = "out3";

const toDelay = (value) =>
  Number.isFinite(value) ? Math.min(20000, Math.max(0, Math.round(value))) : 0;

export function createInkOutputs({ sendOutput, sendPreview }) {
  const outputs = {
    out1: createInkOutput({ send: (message) => sendOutput("out1", message) }),
    out2: createInkOutput({ send: (message) => sendOutput("out2", message) }),
    [DRAWING_OUTPUT]: createInkOutput({
      send: (message) => sendOutput(DRAWING_OUTPUT, message),
      live: true,
    }),
  };
  const previews = {
    out1: createInkOutput({ send: (message) => sendPreview("out1", message) }),
    out2: createInkOutput({ send: (message) => sendPreview("out2", message) }),
    [DRAWING_OUTPUT]: createInkOutput({
      send: (message) => sendPreview(DRAWING_OUTPUT, message),
      live: true,
    }),
  };
  const all = [...Object.values(outputs), ...Object.values(previews)];

  return {
    changed(ops, board) {
      for (const output of all) {
        if (ops) output.ops(ops);
        else output.reset(board);
      }
    },
    configure(config) {
      for (const id of ["out1", "out2"]) {
        const def = config?.[id];
        const on = def?.show === true;
        const delay = toDelay(def?.delayMs);
        outputs[id].setDelay(delay);
        previews[id].setDelay(def?.delayPreview === true ? delay : 0);
        outputs[id].setLive(on);
        previews[id].setLive(on);
      }
    },
    current: (id) => outputs[id]?.current() ?? [],
    preview: (id) => previews[id]?.current() ?? [],
    stop: () => all.forEach((output) => output.stop()),
  };
}
