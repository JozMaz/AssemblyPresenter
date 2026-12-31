import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createInkBoard } from "../electron/ink/board.js";
import { createInkOutput, createInkOutputs } from "../electron/ink/outputs.js";
import { createPodiumHost } from "../electron/podium/host.js";
import { InkEditor } from "../app/lib/ink/editor.ts";
import { cameraShowing, visibleRect } from "../app/lib/ink/geometry.ts";
import { InkLink } from "../app/lib/ink/link.ts";
import { applyInkCommand } from "../app/lib/ink/remote.ts";
import { scrolledTo, scrollRange, scrollThumb } from "../app/lib/ink/scroll.ts";
import { inkScreenState } from "../app/lib/ink/screen.ts";

const SESSION = "session-one";
const OTHER = "session-two";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function until(check, what) {
  return (async () => {
    for (let i = 0; i < 400; i++) {
      if (await check()) return;
      await wait(5);
    }
    assert.fail(`${what} was never met`);
  })();
}

function clock() {
  let at = 1000;
  return { now: () => at, pass: (ms) => (at += ms) };
}

function newEditor(prefix = "a") {
  const time = clock();
  const editor = new InkEditor(prefix, time.now);
  editor.resize(1000, 600);
  return { editor, time };
}

function line(editor, time, from, to, pointer = 1) {
  editor.down(pointer, "touch", from);
  time.pass(100);
  editor.move(pointer, [
    { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
    to,
  ]);
  time.pass(400);
  editor.up(pointer);
}

const ids = (editor) => editor.board().strokes.map(({ id }) => id);

describe("drawing editor", () => {
  it("undoes strokes, the eraser and clearing", () => {
    const { editor, time } = newEditor();
    line(editor, time, { x: 100, y: 100 }, { x: 300, y: 100 });
    line(editor, time, { x: 100, y: 300 }, { x: 300, y: 300 });
    const both = ids(editor);
    assert.equal(both.length, 2);

    editor.setTool("eraser");
    line(editor, time, { x: 200, y: 60 }, { x: 200, y: 140 });
    assert.deepEqual(ids(editor), [both[1]]);
    editor.undo();
    assert.deepEqual(ids(editor), both);

    editor.clear();
    assert.equal(editor.getSnapshot().empty, true);
    editor.undo();
    assert.deepEqual(ids(editor), both);
    editor.undo();
    editor.undo();
    assert.deepEqual(ids(editor), []);
    assert.equal(editor.getSnapshot().canUndo, false);
  });

  it("drops a fresh stroke when a second finger lands and zooms instead", () => {
    const { editor, time } = newEditor();
    editor.down(1, "touch", { x: 400, y: 300 });
    time.pass(40);
    editor.move(1, [{ x: 404, y: 302 }]);
    editor.down(2, "touch", { x: 600, y: 300 });
    editor.move(1, [{ x: 300, y: 300 }]);
    editor.move(2, [{ x: 700, y: 300 }]);
    assert.ok(editor.camera.scale > 1.8);
    editor.up(1);
    editor.move(2, [{ x: 720, y: 400 }]);
    editor.up(2);
    assert.deepEqual(ids(editor), []);
    assert.equal(editor.getSnapshot().canUndo, false);
  });

  it("keeps the line equally wide on screen at any zoom", () => {
    const { editor, time } = newEditor();
    editor.wheel({ x: 500, y: 300 }, 0, -600, true);
    const { scale } = editor.camera;
    line(editor, time, { x: 100, y: 100 }, { x: 300, y: 100 });
    const [stroke] = editor.board().strokes;
    assert.ok(Math.abs(stroke.width * scale - editor.getSnapshot().width) < 0.01);
  });
});

describe("drawing view", () => {
  it("always shows everything the speaker sees, centred", () => {
    const rect = visibleRect({ x: 50, y: -20, scale: 2 }, 1366, 600);
    for (const [w, h] of [[1920, 1080], [1024, 768], [800, 1200]]) {
      const seen = visibleRect(cameraShowing(rect, w, h), w, h);
      assert.ok(seen.x <= rect.x + 1e-6 && seen.y <= rect.y + 1e-6);
      assert.ok(seen.x + seen.w >= rect.x + rect.w - 1e-6);
      assert.ok(seen.y + seen.h >= rect.y + rect.h - 1e-6);
      assert.ok(Math.abs(seen.x + seen.w / 2 - rect.x - rect.w / 2) < 1e-6);
    }
  });
});

const stroke = (id) => ({ t: "begin", id, z: 1, color: "#112233", width: 4, p: [0, 0] });

describe("drawing board", () => {
  const make = (refusal = () => null) => {
    const seen = [];
    const board = createInkBoard({
      onOps: (ops, full) => seen.push(ops ? "ops" : full ? "board" : "none"),
      onEnter: () => seen.push("enter"),
      refusal,
    });
    return { board, seen };
  };

  it("applies batches in order, ignores a repeat and asks again after a gap", () => {
    const { board, seen } = make();
    board.receive({ session: SESSION, seq: 0, enter: true });
    const first = { session: SESSION, seq: 1, ops: [stroke("a-1")] };
    assert.deepEqual(board.receive(first), { ok: true });
    assert.deepEqual(board.receive(first), { ok: true });
    assert.equal(seen.filter((x) => x === "ops").length, 1);
    assert.deepEqual(
      board.receive({ session: SESSION, seq: 3, ops: [{ t: "add", id: "a-1", p: [5, 5] }] }),
      { ok: false, reason: "sync" },
    );
    assert.deepEqual(board.board().strokes[0].points, [0, 0]);
  });

  it("refuses broken data", () => {
    const { board } = make();
    board.receive({ session: SESSION, seq: 0, enter: true });
    const bad = [
      [{ ...stroke("a-1"), color: "red" }],
      [{ ...stroke("a-1"), p: [0] }],
      [{ ...stroke("a-1"), p: [0, "1"] }],
      [{ ...stroke("a-1"), width: -1 }],
      [{ ...stroke("<b>") }],
      [{ t: "view", view: { x: 0, y: 0, w: 0, h: 1 } }],
      [{ t: "unknown" }],
      "nothing",
    ];
    for (const ops of bad) assert.equal(board.receive({ session: SESSION, seq: 1, ops }), null);
    assert.equal(board.receive({ session: "x", seq: 1, ops: [] }), null);
    assert.equal(board.receive(null), null);
    assert.equal(board.board().strokes.length, 0);
  });

  it("lets only the laptop that came last draw", () => {
    const { board } = make();
    board.receive({ session: SESSION, seq: 0, enter: true });
    board.receive({ session: SESSION, seq: 1, ops: [stroke("a-1")] });
    const reply = board.receive({ session: OTHER, seq: 0, enter: true });
    assert.equal(reply.keep, false);
    assert.equal(reply.board.strokes[0].id, "a-1");
    assert.deepEqual(board.receive({ session: SESSION, seq: 2, ops: [] }), {
      ok: false,
      reason: "taken",
    });
  });
});

describe("drawing link", () => {
  function pair() {
    const { editor, time } = newEditor();
    let reason = null;
    let answerLost = false;
    let online = true;
    let active = 0;
    let mostActive = 0;
    let board = createInkBoard({ onOps() {}, onEnter() {}, refusal: () => reason });
    const link = new InkLink(SESSION, editor, async (batch) => {
      active += 1;
      mostActive = Math.max(mostActive, active);
      await wait(2);
      active -= 1;
      if (!online) return { ok: false, reason: "offline" };
      const reply = board.receive(JSON.parse(JSON.stringify(batch)));
      if (answerLost) {
        answerLost = false;
        return { ok: false, reason: "offline" };
      }
      return reply ?? { ok: false, reason: "sync" };
    });
    const same = () =>
      JSON.stringify(board.board().strokes) === JSON.stringify(editor.board().strokes);
    return {
      editor,
      time,
      link,
      same,
      strokes: () => board.board().strokes,
      busiest: () => mostActive,
      setOnline: (value) => (online = value),
      loseAnswer: () => (answerLost = true),
      setReason: (value) => (reason = value),
      restart: () => {
        board = createInkBoard({ onOps() {}, onEnter() {}, refusal: () => reason });
      },
    };
  }

  it("sends one batch at a time and ends up with the same drawing", async () => {
    const p = pair();
    await p.link.enter();
    for (let i = 0; i < 20; i++) {
      line(p.editor, p.time, { x: 10, y: 20 * i }, { x: 400, y: 20 * i });
      p.link.flush();
      await wait(1);
    }
    await until(() => (p.link.flush(), p.same()), "the same drawing");
    assert.equal(p.strokes().length, 20);
    assert.equal(p.busiest(), 1);
  });

  it("sends everything again after an outage, a lost answer and a restart", async () => {
    const p = pair();
    const settle = (what) =>
      until(() => (p.time.pass(100), p.link.flush(), p.same()), what);
    const draw = (y) => line(p.editor, p.time, { x: 10, y }, { x: 400, y });
    let reached = 0;
    p.link.subscribe(() => (reached += 1));
    await p.link.enter();
    assert.ok(reached > 0);

    p.setOnline(false);
    draw(50);
    p.link.flush();
    await wait(10);
    draw(80);
    p.setOnline(true);
    await settle("drawing after the outage");

    p.loseAnswer();
    draw(120);
    p.link.flush();
    await wait(10);
    draw(150);
    await settle("drawing after the lost answer");

    p.restart();
    draw(200);
    await settle("drawing after the restart");
    assert.equal(p.strokes().length, 5);
  });

  it("waits while locked and gives up when drawing is not allowed", async () => {
    const p = pair();
    await p.link.enter();
    p.setReason("locked");
    line(p.editor, p.time, { x: 10, y: 10 }, { x: 400, y: 10 });
    p.link.flush();
    await wait(10);
    assert.equal(p.link.getSnapshot(), "ready");
    p.setReason(null);
    await until(() => (p.time.pass(300), p.link.flush(), p.same()), "drawing after unlock");
    p.setReason("denied");
    line(p.editor, p.time, { x: 10, y: 60 }, { x: 400, y: 60 });
    p.link.flush();
    await until(() => p.link.getSnapshot() === "lost", "leaving");
  });

  it("delivers the last strokes when the speaker leaves", async () => {
    const p = pair();
    await p.link.enter();
    p.editor.down(1, "touch", { x: 10, y: 10 });
    p.time.pass(300);
    p.editor.move(1, [{ x: 300, y: 300 }]);
    await p.link.leave();
    assert.equal(p.strokes().length, 1);
    assert.deepEqual(p.strokes()[0].points, [10, 10, 300, 300]);
  });
});

describe("drawing on the outputs", () => {
  it("keeps the delay and the order", async () => {
    const sent = [];
    const output = createInkOutput({ send: (m) => sent.push(m.type), delayMs: 40 });
    output.setLive(true);
    output.ops([stroke("a-1")]);
    assert.deepEqual(sent, []);
    assert.deepEqual(output.current()[1], { type: "live", on: false });
    await until(() => sent.length === 2, "delayed messages");
    assert.deepEqual(sent, ["live", "ops"]);
    assert.equal(output.current()[0].board.strokes.length, 1);
  });

  it("always shows the drawing on its own output", () => {
    const outputs = createInkOutputs({ sendOutput() {}, sendPreview() {} });
    outputs.changed([stroke("a-1")], null);
    assert.equal(outputs.current("out3")[1].on, true);
    assert.equal(outputs.current("out3")[0].board.strokes.length, 1);
    assert.equal(outputs.current("out1")[1].on, false);
  });

  it("shows it only on enabled outputs with graphics", () => {
    const out = (enabled, graphics) => ({ enabled, graphics, delayMs: 0, delayPreview: false });
    const outputs = { out1: out(true, true), out2: out(true, false) };
    const on = inkScreenState(true, false, outputs);
    assert.equal(on.outputs.out1.show, true);
    assert.equal(on.outputs.out2.show, false);
    assert.equal(on.visible, true);
    assert.equal(inkScreenState(true, true, outputs).visible, false);
    assert.equal(inkScreenState(false, false, outputs).outputs.out1.show, false);
  });
});

describe("drawing and PowerPoint", () => {
  it("takes the drawing off when a new slideshow starts, not while one runs", async () => {
    const sent = [];
    let report;
    const host = createPodiumHost({
      loadConfig: async () => ({ enabled: false }),
      saveConfig: async () => {},
      server: { setHandler() {}, want: async () => ({}), status: () => ({ running: false }) },
      createBeacon: () => ({ start() {}, stop() {}, refresh() {} }),
      createPowerPoint: (onState) => {
        report = onState;
        return { start() {}, stop() {} };
      },
      mediaPath: () => null,
      slidePath: () => null,
      sendToApp: (channel, cmd) => sent.push([channel, cmd]),
    });
    await host.init();
    host.setInk({ live: true, visible: true });
    assert.equal(host.state().draw.live, true);
    report({ running: true, slide: 1 });
    report({ running: true, slide: 2 });
    assert.deepEqual(sent, [["podium-cmd", { target: "ink", action: "off" }]]);
  });
});

describe("drawing controlled from the back", () => {
  it("changes the speaker's tools and refuses nonsense", () => {
    const { editor, time } = newEditor();
    line(editor, time, { x: 100, y: 100 }, { x: 300, y: 100 });
    applyInkCommand(editor, { action: "color", color: "#dc2626" });
    applyInkCommand(editor, { action: "width", width: 18 });
    assert.equal(editor.getSnapshot().color, "#dc2626");
    assert.equal(editor.getSnapshot().width, 18);
    applyInkCommand(editor, { action: "color", color: "url(x)" });
    applyInkCommand(editor, { action: "width", width: 9999 });
    applyInkCommand(editor, { action: "move", x: NaN, y: 0 });
    applyInkCommand(editor, { action: "zoom", factor: -1 });
    assert.equal(editor.getSnapshot().color, "#dc2626");
    assert.equal(editor.getSnapshot().width, 18);
    assert.deepEqual(editor.camera, { x: 0, y: 0, scale: 1 });
    applyInkCommand(editor, { action: "clear" });
    assert.equal(editor.getSnapshot().empty, true);
    applyInkCommand(editor, { action: "undo" });
    assert.equal(ids(editor).length, 1);
  });

  it("does not move the board under the speaker's finger", () => {
    const { editor, time } = newEditor();
    editor.down(1, "touch", { x: 100, y: 100 });
    time.pass(300);
    editor.move(1, [{ x: 300, y: 100 }]);
    applyInkCommand(editor, { action: "move", x: 5000, y: 0 });
    applyInkCommand(editor, { action: "zoom", factor: 2, x: 0, y: 0 });
    assert.deepEqual(editor.camera, { x: 0, y: 0, scale: 1 });
    editor.up(1);
    applyInkCommand(editor, { action: "move", x: 5000, y: 300 });
    assert.deepEqual(editor.camera, { x: 4500, y: 0, scale: 1 });
  });

  it("scrolls to where the thumb is dragged and always leaves room to go on", () => {
    const view = { x: 100, y: 50, w: 1000, h: 600 };
    for (const axis of ["x", "y"]) {
      const range = scrollRange(view, { x: -400, y: 0, w: 900, h: 300 }, axis);
      const { offset, size } = scrollThumb(view, range, axis);
      assert.ok(offset > 0 && offset + size < 1);
      const same = scrolledTo(view, range, axis, offset);
      assert.ok(Math.abs(same[axis] - view[axis]) < 1e-6);
      assert.ok(scrolledTo(view, range, axis, 0)[axis] < view[axis]);
      assert.ok(scrolledTo(view, range, axis, 1)[axis] > view[axis]);
    }
  });

  it("prepares the board without putting it on the screen", () => {
    let shown = 0;
    const board = createInkBoard({ onOps() {}, onEnter: () => (shown += 1) });
    board.receive({ session: SESSION, seq: 0, enter: true, quiet: true });
    assert.equal(shown, 0);
    board.receive({ session: SESSION, seq: 1, ops: [stroke("a-1")] });
    board.clear();
    const reply = board.receive({ session: SESSION, seq: 1, enter: true });
    assert.equal(shown, 1);
    assert.equal(reply.keep, false);
    assert.equal(reply.board.strokes.length, 0);
  });
});
