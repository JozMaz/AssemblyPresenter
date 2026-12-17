const SETTLE_MS = 700;

export const displayName = (display) =>
  display.label || `Display ${display.id}`;

const idsOf = (displays) => new Set(displays.map((d) => d.id));

const byId = (displays, id) => displays.find((d) => d.id === id);

const sameBounds = (a, b) =>
  a.x === b.x &&
  a.y === b.y &&
  a.width === b.width &&
  a.height === b.height;

const findReturned = (displays, { target, lost }) =>
  byId(displays, target.id) ??
  displays.find((d) => d.label === target.label && !lost.others.has(d.id));

export function createProjectors({
  listDisplays,
  operatorDisplayId,
  openWindow,
  onChange,
}) {
  const outputs = new Map();
  let knownIds = new Set();
  let settleTimer = null;

  function detach(output) {
    const { win } = output;
    output.win = null;
    if (win && !win.isDestroyed()) win.destroy();
  }

  function show(variant, output, display) {
    detach(output);
    const win = openWindow(variant, display.bounds);
    Object.assign(output, { win, target: display, lost: null });
    win.on("closed", () => {
      if (output.win !== win) return;
      outputs.delete(variant);
      onChange();
    });
  }

  function remove(variant) {
    const output = outputs.get(variant);
    if (!output) return;
    outputs.delete(variant);
    detach(output);
  }

  function open(variant, displayId) {
    remove(variant);
    const displays = listDisplays();
    knownIds = idsOf(displays);
    const display = byId(displays, displayId);
    if (display) {
      const output = {};
      outputs.set(variant, output);
      show(variant, output, display);
    }
    onChange();
  }

  function close(variant) {
    remove(variant);
    onChange();
  }

  function closeAll() {
    clearTimeout(settleTimer);
    for (const variant of [...outputs.keys()]) remove(variant);
  }

  function settle() {
    const displays = listDisplays();
    for (const [variant, output] of outputs) {
      if (output.win) {
        const display = byId(displays, output.target.id);
        if (display && !sameBounds(display.bounds, output.target.bounds)) {
          show(variant, output, display);
        }
        continue;
      }
      const display = findReturned(displays, output);
      if (display && display.id !== operatorDisplayId()) {
        show(variant, output, display);
      }
    }
    onChange();
  }

  function displaysChanged() {
    const displays = listDisplays();
    for (const output of outputs.values()) {
      if (!output.win || byId(displays, output.target.id)) continue;
      detach(output);
      output.lost = { at: Date.now(), others: knownIds };
    }
    knownIds = idsOf(displays);
    onChange();
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_MS);
  }

  function windowOf(variant) {
    const win = outputs.get(variant)?.win;
    return win && !win.isDestroyed() ? win : null;
  }

  function status(variant) {
    const output = outputs.get(variant);
    if (!output) return { state: "off", displayId: null, name: "", lostAt: 0 };
    return {
      state: output.win ? "on" : "waiting",
      displayId: output.target.id,
      name: displayName(output.target),
      lostAt: output.lost?.at ?? 0,
    };
  }

  return { open, close, closeAll, displaysChanged, windowOf, status };
}
